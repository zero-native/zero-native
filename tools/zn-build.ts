// Builds an app's JS for its Android host:
//   src/*.tsx → zero-native compiler (Bun plugin) → one JS bundle + templates
//   assets/main.zn.ui (templates), assets/main.zn.ui.json (manifest), assets/main.hbc (Hermes bytecode),
//   assets/zn-bundle.json (bundle id + file hashes, docs/ota.md §3.1); the app's images in <appDir>/assets/ are copied
//   in too (`asset:images/x.png` = <appDir>/assets/images/x.png)
// For live reload while you work, use `bun run dev` instead (tools/zn-dev.ts).
//
//   bun run tools/zn-build.ts <appDir> --name myapp --assets <the host's src/main/assets>
//
// An app outside this repo runs it the same way (docs/guide-notes.md §34). The sample calls znBuild from its build.ts.
// Options: --serial N (bundle serial, default 0 = never released), --out DIR (write the bundle somewhere else, for
// example to copy it to the phone by hand as an OTA bundle), --map FILE (where the source map goes; default
// <appDir>/build/main.js.map). The map maps release stack traces back to TSX (`bun run ota symbolicate`, step 4.8); it is
// never part of the bundle, so it must not go inside --out.
import { basename, dirname, join, resolve } from "node:path"
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { parseArgs } from "node:util"
import { buildApp } from "@zeronative/compiler"
import { bytecodeVersion, hermesc } from "./hermesc"
import { writeBundleInfo } from "./bundle-info"

/** This CLI's version (0.0.0 in a checkout until a release sets it). */
const cliVersion: string = JSON.parse(readFileSync(join(import.meta.dir, "package.json"), "utf8")).version

/** The folder of the first package.json at or above [appDir]: the app's root (a `zn new` app's JS is in app/). */
export function appRoot(appDir: string): string | null {
  for (let d = resolve(appDir); ; d = dirname(d)) {
    if (existsSync(join(d, "package.json"))) return d
    if (dirname(d) === d) return null
  }
}

/**
 * Where an app on the published packages names a zero-native version other than [version] (empty: all match). The
 * JS packages, the Swift packages and the Maven runtime and plugins only work together at one version (one version
 * for everything, docs/publishing-plan.md §6), and a `^` range lets `bun update` move the JS alone. Looked at:
 * - package.json: every @zeronative/* exact, at [version], and the one installed in node_modules too;
 * - ios/<App>.xcodeproj: the zero-native Swift packages (zero-native, zero-native-firebase, zero-native-lottie) at
 *   exactVersion [version];
 * - android/app/build.gradle.kts: every io.github.zero-native coordinate that names a version, outside `//` comments.
 * An app on a checkout (link:, workspace: or file: ranges) has no versions to check, so nothing is.
 */
export function versionProblems(root: string, version: string): string[] {
  const problems: string[] = []
  const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
  const deps = Object.entries({ ...pkg.dependencies, ...pkg.devDependencies } as Record<string, string>).filter(([n]) => n.startsWith("@zeronative/"))
  const published = deps.filter(([, range]) => !/^(link|workspace|file):/.test(range))
  if (published.length === 0) return []
  for (const [name, range] of published) {
    if (range !== version) problems.push(`package.json: ${name} is "${range}"`)
    const installed = join(root, "node_modules", name, "package.json")
    const v = existsSync(installed) ? JSON.parse(readFileSync(installed, "utf8")).version : null
    if (v && v !== version) problems.push(`node_modules: ${name} ${v} is installed`)
  }
  const ios = join(root, "ios")
  for (const proj of existsSync(ios) ? readdirSync(ios).filter((f) => f.endsWith(".xcodeproj")) : []) {
    const pbx = join(ios, proj, "project.pbxproj")
    if (!existsSync(pbx)) continue
    const text = readFileSync(pbx, "utf8")
    for (const m of text.matchAll(/isa = XCRemoteSwiftPackageReference;\s*repositoryURL = "?([^";]+)"?;\s*requirement = \{([^}]*)\}/g)) {
      const repo = m[1]!.replace(/\/+$/, "").split("/").pop()!.replace(/\.git$/, "")
      if (!/^zero-native(-[a-z]+)?$/.test(repo)) continue
      const kind = /kind = (\w+);/.exec(m[2]!)?.[1]
      const v = /version = "?([^";]+)"?;/.exec(m[2]!)?.[1]
      if (kind !== "exactVersion" || v !== version) problems.push(`ios/${proj}: the ${repo} package is ${kind === "exactVersion" ? v : `${kind} ${v ?? ""}`.trim()}`)
    }
  }
  const gradle = join(root, "android/app/build.gradle.kts")
  if (existsSync(gradle)) {
    // A line comment is an example, not a dependency (the template's commented plugin line): an app that moves to a
    // new version keeps it as it was, and the build doesn't use it.
    const code = readFileSync(gradle, "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n")
    for (const m of code.matchAll(/"io\.github\.zero-native:([\w-]+):([^"]+)"/g)) {
      if (m[2] !== version) problems.push(`android/app/build.gradle.kts: io.github.zero-native:${m[1]} is ${m[2]}`)
    }
  }
  return problems
}

const BUILD_USAGE = `usage: zn build <appDir> --assets <dir> [--name N] [--serial N] [--out DIR] [--map FILE]
  Builds the app's JS (templates, Hermes bytecode, zn-bundle.json) into the host's assets.
  --assets <dir>   the host's assets folder (android/app/src/main/assets; iOS: ios/bundle)
  --name <N>       the bundle's name (default: the app folder's name)
  --serial <N>     the bundle serial (default 0 = never released; zn builtin / zn store-build set it for you)
  --out <dir>      write the bundle here instead of --assets
  --map <file>     where the source map goes (default <appDir>/build/main.js.map; never inside --out)`

export async function znBuild(defaults: { appDir?: string; name?: string; assets?: string } = {}) {
  let parsed
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: {
        name: { type: "string" },
        assets: { type: "string" },
        serial: { type: "string" },
        out: { type: "string" },
        map: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
    })
  } catch (e) {
    console.error(`zn build: ${(e as Error).message}

${BUILD_USAGE}`)
    process.exit(1)
  }
  const { values: args, positionals } = parsed
  if (args.help) {
    console.log(BUILD_USAGE)
    process.exit(0)
  }
  const dir = defaults.appDir ?? positionals[0]
  const assetsDir = args.out ?? args.assets ?? defaults.assets
  if (!dir || !assetsDir) {
    console.error(BUILD_USAGE)
    process.exit(1)
  }
  const appDir = resolve(dir)
  const root = appRoot(appDir)
  const problems = root ? versionProblems(root, cliVersion) : []
  if (problems.length) {
    console.error(`zn build: this app names zero-native versions other than ${cliVersion} (the zn building it):
${problems.map((p) => `  ${p}`).join("\n")}
zero-native's npm packages, Swift packages and Maven runtime only work together at one version. Name ${cliVersion}
exactly in each place (bun add --exact @zeronative/<name>@${cliVersion}; the package's exact version in Xcode; the
Gradle coordinate), then bun install.`)
    process.exit(1)
  }
  const name = args.name ?? defaults.name ?? basename(appDir)
  const serial = Number(args.serial ?? "0")
  const assets = resolve(assetsDir)
  const tmpDir = join(appDir, "build")
  mkdirSync(assets, { recursive: true })
  mkdirSync(tmpDir, { recursive: true })

  let app
  try {
    app = await buildApp(join(appDir, "src/main.ts"))
  } catch (e) {
    console.error((e as Error).message)
    // Bun's "Bundle failed" keeps the real reasons (our compiler's messages) in `errors`.
    for (const err of (e as { errors?: unknown[] }).errors ?? []) console.error((err as Error).message ?? String(err))
    process.exit(1)
  }

  await Bun.write(join(assets, "main.zn.ui"), app.templates)
  await Bun.write(join(assets, "main.zn.ui.json"), JSON.stringify(app.manifest, null, 2))
  console.log(`${name}: wrote main.zn.ui (${app.templates.length} bytes, components ${JSON.stringify(app.manifest.components)})`)

  const jsPath = join(tmpDir, "main.js")
  await Bun.write(jsPath, app.js)
  // hermesc writes to a temp file next to its output (main.hbc.<hex>) and renames it at the end. A stopped build
  // left one in the assets once, and it went into an AAB (R53, 2026-11-07). So hermesc writes into build/, the
  // finished file is copied in, and leftovers in the assets are deleted.
  for (const f of readdirSync(assets)) if (/^main\.hbc\..+/.test(f)) rmSync(join(assets, f), { force: true })
  const hbcBuilt = join(tmpDir, "main.hbc")
  await hermesc(jsPath, hbcBuilt)
  copyFileSync(hbcBuilt, join(assets, "main.hbc"))
  console.log(`${name}: wrote main.hbc`)

  // The app's own images (`asset:` paths) are part of the bundle, so an OTA update can change or add them too.
  const appAssets = join(appDir, "assets")
  const assetNames = existsSync(appAssets) ? readdirSync(appAssets) : []
  if (assetNames.length > 0) cpSync(appAssets, assets, { recursive: true })

  const names = ["main.hbc", "main.zn.ui", "main.zn.ui.json", ...assetNames]
  const requires = { ...app.requires, bytecode: await bytecodeVersion(join(assets, "main.hbc")) }
  const info = await writeBundleInfo(assets, { app: name, serial, names, requires, moduleFrom: app.moduleFrom })
  console.log(`${name}: wrote zn-bundle.json (${info.id}, sha256 ${info.sha256.slice(0, 12)}…, needs ${JSON.stringify(info.requires)})`)

  // The source map: main.js → the TSX files (named relative to the app's folder), and which bundle it belongs to.
  const mapPath = args.map ? resolve(args.map) : join(tmpDir, "main.js.map")
  const map = JSON.parse(app.sourceMap("main.js", appDir))
  await Bun.write(mapPath, JSON.stringify({ ...map, x_zn_bundle: { app: name, id: info.id, sha256: info.sha256 } }))
  console.log(`${name}: wrote ${args.map ? mapPath : "build/main.js.map"} (source map for ${info.sha256.slice(0, 12)})`)
}

if (import.meta.main) await znBuild()
