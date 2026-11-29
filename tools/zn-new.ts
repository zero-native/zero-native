// `zn new <dir>`: starts an app outside this repo from templates/app (docs/guide-notes.md §34).
//
//   bunx @zeronative/cli new my-app                 from npm: an app on the published packages
//   bun run tools/zn.ts new ../my-app               from a checkout: an app on this checkout
//   zn new ../my-app --name my-app --id com.example.myapp
//
// --name: the app's name: the JS bundle's app name (keep it the same as the OTA app name), the package name and the
//         link scheme (my-app://app/about). a-z, 0-9 and -, starting with a letter. Default: the folder's name.
// --id:   the Android application id and the iOS bundle id. Default: com.example.<name without dashes>.
// --ios:  the iOS host. `cmake`: an Xcode project made by CMake that compiles zero-native's sources in (checkout apps
//         only; their default). `packages`: a plain Xcode project on zero-native's Swift package (Package.swift;
//         templates/app-ios-packages; the only host of a published app).
// --from: what the app is built on. `npm` (the default when this file comes from npm): the published packages at this
//         CLI's version: @zeronative/* from npm, the Swift package from GitHub at the tag v<version>, the Android
//         runtime from Maven Central. `checkout` (the default in a checkout): this checkout, so it works before a release.
//
// A checkout app names the checkout (package.json, android/gradle.properties, ios/CMakeLists.txt, tools/ios.ts). The
// path is relative when the two folders share a parent below the top of the disk (../zero-native), else absolute.
// Move one of them, and change the path.
//
// One template serves both. Lines between `<!-- zn:checkout -->` and `<!-- /zn:checkout -->` are kept in a checkout app
// only, lines between `<!-- zn:npm -->` and `<!-- /zn:npm -->` in a published app only (keepFromBlocks). Tokens:
// __ZN_DIR__ and __ZN_DIR_SUB__ (checkout: the checkout's folder from the app's folder, and from its android/ and ios/
// folders), __ZN_VERSION__ (npm: the version, as 0.1.0) and __ZN_PACKAGE_URL__ (npm: the Swift package's git URL).
// A token of the other kind outside its blocks is refused.
//
// From npm, the templates are in the package next to this file: tools/pack.ts copies them in (.gitignore as gitignore).
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs"
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path"
import { parseArgs } from "node:util"

// Real paths: macOS's temp folder (/var/...) is a link to /private/var/..., and CMake and Gradle read the real one.
const here = realpathSync(import.meta.dir)
/** The zero-native checkout, when this runs in one. */
const root = realpathSync(resolve(here, ".."))
/**
 * True when this file comes from npm (@zeronative/cli), with the templates next to it. Judged by the checkout, not by
 * tools/templates: tools/pack.ts makes that folder in a checkout while it packs, and a stopped pack can leave it.
 */
export const packaged = !(existsSync(join(root, "templates/app")) && existsSync(join(root, "tools/zn-new.ts")))
const templates = packaged ? join(here, "templates") : join(root, "templates")
const template = join(templates, "app")
/** The Swift package iOS host: replaces templates/app's ios/CMakeLists.txt and tools/ios.ts. */
const packagesTemplate = join(templates, "app-ios-packages")
/** This CLI's version (tools/package.json: 0.0.0 in a checkout until a release sets it). */
export const cliVersion: string = JSON.parse(readFileSync(join(here, "package.json"), "utf8")).version
/** zero-native's Swift package: a published app's Xcode project adds it at the exact version. */
export const PACKAGE_URL = "https://github.com/zero-native/zero-native.git"

/** Files copied as they are (no names filled in). */
const BINARY = /\.(jar|png|jpg|jpeg|webp|gif|ttf|otf|zip)$/i

export type IosHost = "cmake" | "packages"
export type From = "checkout" | "npm"

export interface NewAppOptions {
  name?: string
  id?: string
  /** The iOS host (default "cmake" for a checkout app; a published app has "packages" only). */
  ios?: IosHost
  /** What the app is built on (default "npm" when this file comes from npm, else "checkout"). */
  from?: From
  /** Tests only: the version a published app asks for, instead of this CLI's own. */
  version?: string
  /**
   * Tests only: the Swift package's git URL, instead of PACKAGE_URL. Also env ZN_TEST_SWIFT_PACKAGE_URL, a file:// URL
   * only (a local test tag, tools/test-published-new.ts).
   */
  packageUrl?: string
}

export interface NewApp {
  dir: string
  name: string
  id: string
  /** The zero-native folder, as the app's files name it: relative to the app's folder, or absolute (checkout apps). */
  znDir?: string
  /** The zero-native version the app asks for (published apps). */
  version?: string
  /** The Swift package's git URL the Xcode project names (published apps). */
  packageUrl?: string
  ios: IosHost
  from: From
  /**
   * Files that still name a checkout in a published app, because their template has no `zn:npm` blocks yet. Only the
   * Android host's files may be here (its template is done on the Android side); any other file is refused.
   */
  notReady: string[]
}

// A block marker line: spaces or tabs, then maybe a `//` or `#` comment start. A block's body never holds a marker of
// its own kind, so a close with a typo (or a stray one) leaves the block in place for newApp's leftover check, instead
// of the block running on to the next close and taking the blocks between with it.
const MARK = String.raw`^[ \t]*(?:(?:\/\/|#)[ \t]*)?`
const block = (kind: string, names: string) =>
  new RegExp(String.raw`${MARK}<!-- ${kind}:(${names}) -->\r?\n((?:(?!<!-- \/?${kind}:)[\s\S])*?)${MARK}<!-- \/${kind}:\1 -->\r?\n`, "gm")
const IOS_BLOCK = block("ios", "cmake|packages")
const FROM_BLOCK = block("zn", "checkout|npm")

/**
 * Keeps the `<!-- ios:<host> -->` blocks of [host] (without the markers) and drops the other host's. The markers follow
 * the same line rules as keepFromBlocks' (a line of their own, maybe in a `//` or `#` comment). Line ends may be "\n" or
 * "\r\n" (a Windows checkout with git's autocrlf).
 */
export function keepIosBlocks(text: string, host: IosHost): string {
  return text.replace(IOS_BLOCK, (_m, h: string, body: string) => (h === host ? body : ""))
}


/**
 * Keeps the `<!-- zn:<from> -->` blocks of [from] (without the markers) and drops the other kind's. Each marker is a
 * line of its own, and spaces or tabs may come before it (a block can sit indented in a pbxproj or a Gradle file).
 * The marker may sit in a `//` or `#` line comment (`// <!-- zn:npm -->` in a .kts file, `# <!-- zn:npm -->` in a
 * .properties file), so the template file stays valid for anyone who opens it; the whole marker line goes.
 * Line ends may be "\n" or "\r\n".
 */
export function keepFromBlocks(text: string, from: From): string {
  return text.replace(FROM_BLOCK, (_m, f: string, body: string) => (f === from ? body : ""))
}

const NAME = /^[a-z][a-z0-9-]{0,63}$/
// Letters and digits only: Android ids forbid "-", and iOS bundle ids forbid "_".
const ID = /^[a-zA-Z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/

/** "my-app" → "MyApp": the Xcode project, target and Swift module. */
export function className(name: string): string {
  return name.split("-").filter(Boolean).map((p) => p[0]!.toUpperCase() + p.slice(1)).join("")
}

/** "my-app" → "My App": what the phone shows under the icon. */
export function title(name: string): string {
  return name.split("-").filter(Boolean).map((p) => p[0]!.toUpperCase() + p.slice(1)).join(" ")
}

/**
 * How the app's files name zero-native: [znDir] from the app's folder, [znDirSub] from its android/ and ios/ folders.
 * Always with "/" (Gradle, CMake and Bun read them on every OS). Relative when the two share a parent other than the
 * top of the disk (../zero-native), else absolute.
 */
export function znPaths(appDir: string, znRoot: string): { znDir: string; znDirSub: string } {
  const top = (p: string) => relative(parse(p).root, p).split(sep)[0]
  const rel = relative(appDir, znRoot)
  const shared = parse(appDir).root === parse(znRoot).root && top(appDir) === top(znRoot) && !isAbsolute(rel)
  const znDir = (shared ? rel || "." : znRoot).split(sep).join("/")
  return { znDir, znDirSub: shared ? `../${znDir}` : znDir }
}

/** Makes the app in [dirArg]. Throws with a message for the user when something is wrong. */
export function newApp(dirArg: string, opts: NewAppOptions = {}): NewApp {
  let dir = resolve(dirArg)
  const name = opts.name ?? basename(dir).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "")
  if (!NAME.test(name)) throw new Error(`app name "${name}": use a-z, 0-9 and -, starting with a letter (--name)`)
  const id = opts.id ?? `com.example.${name.replace(/-/g, "")}`
  if (!ID.test(id)) throw new Error(`id "${id}": use parts of a-z, A-Z and 0-9, each starting with a letter, joined by dots (--id; no "_", which iOS forbids, and no "-", which Android forbids)`)
  const from: From = opts.from ?? (packaged ? "npm" : "checkout")
  if (from !== "checkout" && from !== "npm") throw new Error(`--from "${from}": use npm or checkout`)
  if (from === "checkout" && packaged) {
    throw new Error("--from checkout needs a zero-native checkout: run zn new there (bun run tools/zn.ts new ...)")
  }
  const ios: IosHost = opts.ios ?? (from === "npm" ? "packages" : "cmake")
  if (ios !== "cmake" && ios !== "packages") throw new Error(`--ios "${ios}": use cmake or packages`)
  if (ios === "cmake" && from === "npm") {
    throw new Error("--ios cmake needs a zero-native checkout (its CMake project compiles zero-native's sources in). An app on the published packages uses --ios packages.")
  }
  const version = from === "npm" ? (opts.version ?? cliVersion) : undefined
  if (version !== undefined && (!/^\d+\.\d+\.\d+$/.test(version) || version === "0.0.0")) {
    throw new Error(`zero-native ${version} isn't a released version, and an app on the published packages needs one. Run zn new from npm (bunx @zeronative/cli new my-app), or make an app on this checkout (--from checkout).`)
  }
  const testUrl = process.env.ZN_TEST_SWIFT_PACKAGE_URL
  if (from === "npm" && testUrl && !testUrl.startsWith("file://")) {
    throw new Error(`ZN_TEST_SWIFT_PACKAGE_URL is "${testUrl}": it is for a local test tag, a file:// URL only. Unset it.`)
  }
  const packageUrl = from === "npm" ? (opts.packageUrl ?? (testUrl || PACKAGE_URL)) : undefined
  if (existsSync(dir) && readdirSync(dir).length > 0) throw new Error(`${dir} is not empty`)
  // The app's folder as a real path (from the closest folder that exists). In a checkout: is it inside zero-native?
  let probe = dir
  while (!existsSync(probe)) probe = dirname(probe)
  const real = join(realpathSync(probe), relative(probe, dir))
  if (!packaged && (real === root || real.startsWith(root + sep))) {
    throw new Error(`${dir} is inside zero-native (${root}). zn new makes an app outside it: pick a folder elsewhere.`)
  }

  const paths = from === "checkout" ? znPaths(real, root) : undefined
  const tokens: Record<string, string | undefined> = {
    __APP_NAME__: name,
    __APP_TITLE__: title(name),
    __APP_CLASS__: className(name),
    __APP_ID__: id,
    __APP_PACKAGE_DIR__: id.split(".").join("/"),
    __ZN_DIR__: paths?.znDir,
    __ZN_DIR_SUB__: paths?.znDirSub,
    __ZN_VERSION__: version,
    __ZN_PACKAGE_URL__: packageUrl,
  }
  // A token this mode has no value for stays as it is, and is found below.
  const fill = (s: string) =>
    s.replace(/__(APP_NAME|APP_TITLE|APP_CLASS|APP_ID|APP_PACKAGE_DIR|ZN_DIR_SUB|ZN_DIR|ZN_VERSION|ZN_PACKAGE_URL)__/g, (t) => tokens[t] ?? t)

  // Everything is filled in first and written after, so a refused template leaves no half-made app.
  const out: { file: string; text?: string; src?: string; mode: number }[] = []
  // The packages host has its own Xcode project and tools/ios.ts; the CMake ones are left out.
  const cmakeOnly = new Set([join(template, "ios/CMakeLists.txt"), join(template, "tools/ios.ts")])
  const collect = (folder: string, to: string) => {
    for (const entry of readdirSync(folder).sort()) {
      const src = join(folder, entry)
      if (ios === "packages" && cmakeOnly.has(src)) continue
      // npm packs and installs a .gitignore oddly, so the package has it as gitignore (tools/pack.ts).
      const file = to + (entry === "gitignore" ? ".gitignore" : fill(entry))
      const st = statSync(src)
      if (st.isDirectory()) collect(src, `${file}/`)
      else if (BINARY.test(entry)) out.push({ file, src, mode: st.mode & 0o777 })
      else out.push({ file, text: fill(keepFromBlocks(keepIosBlocks(readFileSync(src, "utf8"), ios), from)), mode: st.mode & 0o777 })
    }
  }
  collect(template, "")
  if (ios === "packages") collect(packagesTemplate, "")

  const notReady: string[] = []
  const wrong = from === "npm" ? /__ZN_DIR(_SUB)?__/ : /__ZN_(VERSION|PACKAGE_URL)__/
  for (const f of out) {
    // A marker left over is one the block rules didn't match (text after it, or a block not closed).
    const marker = f.text?.match(/<!-- \/?(ios|zn):[^>]*-->.*/)
    if (marker) throw new Error(`the template's ${f.file} has "${marker[0].trim()}" left: a block marker is a whole line of its own, and each block is closed`)
    const hit = f.text?.match(wrong)
    if (!hit) continue
    if (from === "npm" && f.file.startsWith("android/")) notReady.push(f.file)
    else throw new Error(`the template's ${f.file} has ${hit[0]} outside a <!-- zn:${from === "npm" ? "checkout" : "npm"} --> block`)
  }

  mkdirSync(dir, { recursive: true })
  dir = realpathSync(dir)
  for (const f of out) {
    const dst = join(dir, f.file)
    mkdirSync(dirname(dst), { recursive: true })
    if (f.src) copyFileSync(f.src, dst)
    else writeFileSync(dst, f.text!)
    chmodSync(dst, f.mode) // gradlew stays executable (tools/pack.ts packs it as 0755)
  }
  return { dir, name, id, znDir: paths?.znDir, version, packageUrl, ios, from, notReady }
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: "string" },
      id: { type: "string" },
      ios: { type: "string" },
      from: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  })
  if (values.help || positionals.length !== 1) {
    console.log("usage: zn new <dir> [--name <app name>] [--id <application / bundle id>] [--ios cmake|packages] [--from npm|checkout]")
    process.exit(values.help ? 0 : 1)
  }
  let app: NewApp
  try {
    app = newApp(positionals[0]!, { name: values.name, id: values.id, ios: values.ios as IosHost | undefined, from: values.from as From | undefined })
  } catch (e) {
    console.error(`zn new: ${(e as Error).message}`)
    process.exit(1)
  }
  const shown = positionals[0]!
  console.log(`zn new: made ${app.name} (${app.id}) in ${shown}, using ${app.from === "npm" ? `zero-native ${app.version}` : `zero-native at ${app.znDir}`}`)
  if (app.packageUrl && app.packageUrl !== PACKAGE_URL) console.log(`(the Xcode project names zero-native at ${app.packageUrl}, from ZN_TEST_SWIFT_PACKAGE_URL: for a test only)`)
  if (app.notReady.length) {
    console.log(`\nThe Android host can't build from the published packages yet: ${app.notReady.join(", ")} still names a zero-native checkout. iOS can.`)
  }
  if (app.from === "checkout" && !existsSync(join(root, "node_modules"))) console.log(`\nzero-native has no node_modules yet. Once, in ${root}:\n  bun install`)
  console.log(`
Next:
  cd ${shown}
  bun install
  bun run ios        iOS simulator (needs Xcode 26${app.ios === "cmake" ? " and CMake" : "; the host is ios/" + className(app.name) + ".xcodeproj"})
  bun run android    a phone or emulator on adb (needs the Android SDK)

More in ${shown}/README.md.`)
}
