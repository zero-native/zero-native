// Makes an app the way an app author will once a version is out (`bunx @zeronative/cli new my-app`), from this
// commit and nothing published: npm from a local Verdaccio, the Swift package from a local git tag, and (Android,
// --android) the runtime from a local Maven folder. Then it builds the app and runs it with `zn dev` on a simulator.
// docs/releasing.md has when to run it.
//
//   bun run tools/test-published-new.ts --device "<simulator name>" [--version 0.1.0] [--android] [--keep]
//
// --device:  the iOS simulator to run the app on, by name (booted here if it isn't, and shut down again after).
// --version: the version to test as (default 0.1.0). Never 0.0.0: zn new refuses it.
// --android: also the Android half (Windows): publishes the runtime and plugins to a Maven folder in the work folder
//            and builds the app's debug APK against it, installs it on the emulator or phone adb lists
//            (ANDROID_SERIAL when there are several), checks zn dev reaches it and a change gets there, and
//            uninstalls it. Off by default.
// --no-ios:  skip the simulator half (for --android on a computer without Xcode).
// --keep:    keep the work folder (it is kept anyway when a step fails).
// ZN_BUILD_LOCK=<file>: run each Xcode build under `lockf -k <file>` (several sessions sharing one Mac).
//
// Nothing outside the work folder changes, and nothing is pushed or published:
// - a clone of this checkout's HEAD (commit first: changes not committed aren't in it), with the version set by
//   check-release.ts --set and committed there, packed by tools/pack.ts;
// - a bare clone of it with the tag v<version>, which the app's Xcode project names by a file:// URL
//   (ZN_TEST_SWIFT_PACKAGE_URL, read by zn new);
// - Verdaccio (pinned below) on 127.0.0.1 with its own storage: @zeronative/* only from there, everything else
//   from npmjs through it;
// - Bun's install cache and temp folder in the work folder. Bun keys its cache and bunx's installs by name and
//   version, not by registry: with the real ones, a later real `bunx @zeronative/cli@0.1.0` could get these test
//   packages. The end checks that none got into the real ones (cached()).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { publishable } from "./pack"

/** Verdaccio, pinned (6.x line, released 2026-10-24). */
const VERDACCIO = "verdaccio@6.11.1"
const repo = resolve(import.meta.dir, "..")

const { values } = parseArgs({
  options: {
    device: { type: "string" },
    version: { type: "string", default: "0.1.0" },
    android: { type: "boolean", default: false },
    "no-ios": { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
  },
})
const version = values.version!
const ios = !values["no-ios"]
if (!/^\d+\.\d+\.\d+$/.test(version) || version === "0.0.0") throw new Error(`--version: like 0.1.0, not "${version}"`)
if (ios && !values.device) {
  console.error('usage: bun run tools/test-published-new.ts --device "<simulator name>" [--version 0.1.0] [--android] [--no-ios] [--keep]')
  process.exit(1)
}
const device = values.device!
const lock = process.env.ZN_BUILD_LOCK ? ["/usr/bin/lockf", "-k", process.env.ZN_BUILD_LOCK] : []

// A failed (or --keep) run keeps its work folder for a look, 1.7 GB with Android. The next run removes the ones older
// runs kept, once they are 3 hours old (so a run going on at the same time keeps its own).
for (const old of readdirSync(tmpdir())) {
  if (!old.startsWith("zn-published-")) continue
  const dir = join(tmpdir(), old)
  try {
    if (Date.now() - statSync(dir).birthtimeMs > 3 * 60 * 60 * 1000) rmSync(dir, { recursive: true, force: true })
  } catch {
    // In use or already gone: leave it.
  }
}
const work = mkdtempSync(join(tmpdir(), "zn-published-"))
const src = join(work, "src")
const npmDir = join(work, "npm")
const bare = join(work, "git/zero-native.git")
const apps = join(work, "apps")
const app = join(apps, "my-app")
const realTmp = tmpdir()
for (const d of [npmDir, apps, join(work, "tmp"), join(work, "bun-cache")]) mkdirSync(d, { recursive: true })

const children: Bun.Subprocess[] = []
let booted = false
let failed = true

function step(what: string) {
  console.log(`\n== ${what}`)
}

function run(cmd: string[], opts: { cwd: string; env?: Record<string, string | undefined>; ok?: boolean } = { cwd: work }): string {
  const p = Bun.spawnSync(cmd, { cwd: opts.cwd, env: opts.env ?? process.env, stdout: "pipe", stderr: "pipe" })
  const out = p.stdout.toString() + p.stderr.toString()
  if (out.trim()) console.log(out.trimEnd().split("\n").map((l) => `  ${l}`).join("\n"))
  if (p.exitCode !== 0 && !opts.ok) throw new Error(`failed (exit ${p.exitCode}): ${cmd.join(" ")}`)
  return out
}

/**
 * Starts [cmd] and keeps its output, line by line, for waitFor. It gets its own process group, so stop() can end
 * what it starts too (`bun run dev` → sh → zn → zn-dev.ts; `bunx verdaccio` → node): killing only [cmd] leaves those.
 */
function start(cmd: string[], cwd: string, env: Record<string, string | undefined>, tag: string) {
  const p = Bun.spawn(cmd, { cwd, env, stdout: "pipe", stderr: "pipe", detached: process.platform !== "win32" })
  children.push(p)
  const lines: string[] = []
  for (const stream of [p.stdout, p.stderr]) {
    ;(async () => {
      const dec = new TextDecoder()
      let rest = ""
      for await (const chunk of stream) {
        rest += dec.decode(chunk)
        const parts = rest.split("\n")
        rest = parts.pop()!
        for (const l of parts) {
          lines.push(l)
          console.log(`  [${tag}] ${l}`)
        }
      }
    })()
  }
  return { p, lines }
}

/** Stops [p] and everything it started. */
function stop(p: Bun.Subprocess) {
  if (p.exitCode !== null || p.signalCode !== null) return
  if (process.platform === "win32") Bun.spawnSync(["taskkill", "/T", "/F", "/PID", String(p.pid)])
  else {
    try {
      process.kill(-p.pid, "SIGTERM")
    } catch {
      p.kill()
    }
  }
}

/** Stops the children and shuts down a simulator this run booted: on the way out, and on Ctrl-C. */
function cleanUp() {
  for (const c of children) stop(c)
  if (booted) Bun.spawnSync(["xcrun", "simctl", "shutdown", device])
  booted = false
}
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    cleanUp()
    console.log(`\nstopped: work folder kept: ${work}`)
    process.exit(130)
  })
}

async function waitFor(lines: string[], test: (l: string) => boolean, seconds: number, what: string, from = 0): Promise<number> {
  for (let i = 0; i < seconds * 4; i++) {
    const at = lines.findIndex((l, j) => j >= from && test(l))
    if (at >= 0) return at
    await Bun.sleep(250)
  }
  throw new Error(`no ${what} after ${seconds} s`)
}

async function freePort(): Promise<number> {
  const s = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data() {} } })
  const port = s.port
  s.stop(true)
  return port
}

/**
 * Where a run could leave @zeronative packages for later real runs to pick up: bunx's install folders (in Bun's
 * cache, .bunx-<uid>, and in older Bun in the temp folder, bunx-<uid>-<name>) and Bun's install cache.
 */
function cached(): string[] {
  const cache = process.env.BUN_INSTALL_CACHE_DIR || join(homedir(), ".bun/install/cache")
  const list = (dir: string, keep: (f: string) => boolean = () => true) => (existsSync(dir) ? readdirSync(dir).filter(keep).map((f) => join(dir, f)) : [])
  return [
    ...list(realTmp, (f) => f.startsWith("bunx-") && f.includes("@zeronative")),
    ...list(cache, (f) => f.startsWith(".bunx-")).flatMap((d) => list(join(d, "@zeronative"))),
    ...list(join(cache, "@zeronative")).flatMap((d) => list(d)),
  ]
}

try {
  const before = cached()

  step(`a clone of this checkout's HEAD at ${version}`)
  if (run(["git", "status", "--porcelain"], { cwd: repo }).trim()) console.log("  (this checkout has changes not committed: they are not in the test)")
  const head = run(["git", "rev-parse", "HEAD"], { cwd: repo }).trim()
  run(["git", "clone", "--quiet", "--no-hardlinks", repo, src])
  run(["git", "checkout", "--quiet", head], { cwd: src })
  run(["bun", "run", "tools/check-release.ts", "--set", version], { cwd: src })
  // As release.yml installs: bun.lock as committed (its workspace versions may still say 0.0.0; pack takes each
  // workspace:* version from the package.json files, not from bun.lock).
  run(["bun", "install", "--frozen-lockfile"], { cwd: src })
  // Nothing to commit when HEAD is already the release commit (docs/releasing.md step 2).
  const id = ["-c", "user.name=zn test", "-c", "user.email=zn-test@localhost"]
  if (run(["git", "status", "--porcelain"], { cwd: src }).trim()) run(["git", ...id, "commit", "--quiet", "-am", `test: version ${version}`], { cwd: src })
  // -f: the clone has this checkout's tags, maybe a real v<version> already; this clone's tag never leaves the work folder.
  run(["git", "tag", "-f", `v${version}`], { cwd: src })
  run(["git", "clone", "--quiet", "--bare", src, bare])
  run(["bun", "run", "tools/pack.ts", "--out", npmDir], { cwd: src })

  step(`${VERDACCIO} on 127.0.0.1, its own storage`)
  const port = await freePort()
  const registry = `http://127.0.0.1:${port}/`
  const vd = join(work, "verdaccio")
  mkdirSync(vd, { recursive: true })
  writeFileSync(join(vd, "config.yaml"), [
    `storage: ${join(vd, "storage")}`,
    "auth:",
    "  htpasswd:",
    `    file: ${join(vd, "htpasswd")}`,
    "uplinks:",
    "  npmjs:",
    "    url: https://registry.npmjs.org/",
    "packages:",
    // Ours only from here, never from npmjs.
    "  '@zeronative/*':",
    "    access: $all",
    "    publish: $authenticated",
    "  '**':",
    "    access: $all",
    "    publish: $authenticated",
    "    proxy: npmjs",
    "log: { type: stdout, format: pretty, level: warn }",
    "",
  ].join("\n"))
  const verdaccio = start(["bunx", VERDACCIO, "--config", join(vd, "config.yaml"), "--listen", `127.0.0.1:${port}`], vd, process.env, "verdaccio")
  for (let i = 0; ; i++) {
    if (await fetch(`${registry}-/ping`).then((r) => r.ok, () => false)) break
    // Up to 5 minutes: bunx first downloads Verdaccio's ~600 packages into this run's own empty cache (60 s ran out
    // on a slower connection, 2026-12-03).
    if (i > 1200) throw new Error("Verdaccio didn't start in 5 minutes")
    await Bun.sleep(250)
  }
  // A user of this Verdaccio only, for npm publish.
  const user = await fetch(`${registry}-/user/org.couchdb.user:zntest`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "zntest", password: crypto.randomUUID() }),
  }).then((r) => r.json() as Promise<{ token?: string }>)
  if (!user.token) throw new Error(`Verdaccio gave no token: ${JSON.stringify(user)}`)
  const npmrc = join(work, "npmrc")
  writeFileSync(npmrc, `registry=${registry}\n//127.0.0.1:${port}/:_authToken=${user.token}\n`)

  step("npm publish every package there, dependencies first")
  for (const p of publishable()) {
    const tgz = join(npmDir, `${p.name.replace(/^@/, "").replace("/", "-")}-${version}.tgz`)
    run(["npm", "publish", tgz, "--registry", registry, "--userconfig", npmrc, "--loglevel", "warn"], { cwd: work })
  }

  // What an app author's computer would have: the registry, and a Bun with no cache of these versions.
  const env = {
    ...process.env,
    BUN_CONFIG_REGISTRY: registry,
    NPM_CONFIG_REGISTRY: registry,
    BUN_INSTALL_CACHE_DIR: join(work, "bun-cache"),
    TMPDIR: join(work, "tmp"),
    BUN_TMPDIR: join(work, "tmp"),
    ZN_TEST_SWIFT_PACKAGE_URL: `file://${bare}`,
  }

  step(`bunx @zeronative/cli@${version}: does it run the package's only bin, zn?`)
  const bare1 = run(["bunx", `@zeronative/cli@${version}`, "help"], { cwd: apps, env, ok: true })
  const bareWorks = bare1.includes("zn: zero-native tools")
  const pkgForm = run(["bunx", "--package", `@zeronative/cli@${version}`, "zn", "help"], { cwd: apps, env, ok: true })
  console.log(`  bunx @zeronative/cli: ${bareWorks ? "runs zn" : "does not run zn"}; bunx --package @zeronative/cli zn: ${pkgForm.includes("zn: zero-native tools") ? "runs zn" : "does not run zn"}`)

  step(`zn new my-app (from npm, ${version})`)
  run(bareWorks ? ["bunx", `@zeronative/cli@${version}`, "new", "my-app"] : ["bunx", "--package", `@zeronative/cli@${version}`, "zn", "new", "my-app"], { cwd: apps, env })
  const pkg = JSON.parse(readFileSync(join(app, "package.json"), "utf8"))
  if (pkg.dependencies["@zeronative/core"] !== version || pkg.devDependencies["@zeronative/cli"] !== version) throw new Error(`package.json doesn't ask for ${version}`)

  step("bun install, typecheck, the JS for both hosts")
  run(["bun", "install"], { cwd: app, env })
  run(["bun", "run", "typecheck"], { cwd: app, env })
  run(["bun", "run", "app:js"], { cwd: app, env })
  run(["bun", "run", "app:js:ios"], { cwd: app, env })

  step("zn build stops on a version that doesn't match (a ^ range)")
  const pkgFile = join(app, "package.json")
  const pkgText = readFileSync(pkgFile, "utf8")
  writeFileSync(pkgFile, pkgText.replace(`"@zeronative/ui": "${version}"`, `"@zeronative/ui": "^${version}"`))
  const refused = run(["bun", "run", "app:js:ios"], { cwd: app, env, ok: true })
  writeFileSync(pkgFile, pkgText)
  if (!refused.includes(`package.json: @zeronative/ui is "^${version}"`)) throw new Error("zn build didn't stop on a ^ range")

  if (values.android) {
    // The Android half, for Windows. The runtime and plugins at <version> go to a Maven folder here (never ~/.m2),
    // and an init script adds that folder to the app's repositories, so the app's own files stay pure Central.
    step("Android: the runtime and plugins to a local Maven folder, then the app's debug build")
    const m2 = join(work, "m2")
    // By its full path: a bare gradlew.bat isn't looked for in cwd.
    const gradlew = (dir: string) => join(dir, process.platform === "win32" ? "gradlew.bat" : "gradlew")
    run([gradlew(join(src, "android")), "publishToMavenLocal", `-Dmaven.repo.local=${m2}`], { cwd: join(src, "android"), env })
    const init = join(work, "maven-folder.init.gradle.kts")
    writeFileSync(init, `settingsEvaluated {
    dependencyResolutionManagement.repositories.maven { url = uri("${m2.replaceAll("\\", "/")}") }
}
`)
    run([gradlew(join(app, "android")), ":app:assembleDebug", "--init-script", init], { cwd: join(app, "android"), env })

    // The debug APK on an emulator or phone (ANDROID_SERIAL picks one when adb lists several), then zn dev reaches it
    // and a change shows up, as the iOS half below. `bun run android` isn't used: its installDebug can't be given the
    // init script above, and 0.1.0 isn't on Maven Central yet.
    step("Android: install the debug APK, zn dev reaches it, a change gets there")
    const serials = run(["adb", "devices"], { cwd: work }).split("\n").slice(1).map((l) => l.trim().split(/\s+/)).filter((p) => p[1] === "device").map((p) => p[0]!)
    const serial = process.env.ANDROID_SERIAL ?? (serials.length === 1 ? serials[0] : undefined)
    if (!serial) throw new Error(`Android: ${serials.length ? `several devices (${serials.join(", ")}): set ANDROID_SERIAL` : "no emulator or phone on adb: start one"}`)
    const adb = (...args: string[]) => ["adb", "-s", serial, ...args]
    const appId = readFileSync(join(app, "android/app/build.gradle.kts"), "utf8").match(/applicationId = "([^"]+)"/)?.[1]
    if (!appId) throw new Error("no applicationId in android/app/build.gradle.kts")
    run(adb("install", "-r", join(app, "android/app/build/outputs/apk/debug/app-debug.apk")), { cwd: work })
    // The text on screen now, read with uiautomator (which app is in front, and whether the change got there).
    const screenText = () => {
      Bun.spawnSync(adb("shell", "uiautomator", "dump", "/sdcard/zn-published-test.xml"))
      return new TextDecoder().decode(Bun.spawnSync(adb("exec-out", "cat", "/sdcard/zn-published-test.xml")).stdout)
    }
    const waitForText = async (text: string, seconds: number, what: string) => {
      for (let i = 0; i < seconds / 2; i++) {
        if (screenText().includes(text)) return
        await Bun.sleep(2000)
      }
      throw new Error(`no ${what} on the Android screen after ${seconds} s`)
    }
    const homeA = join(app, "app/src/HomeScreen.tsx")
    const homeText = readFileSync(homeA, "utf8")
    // The app only knows port 8082; adb reverse sends it to this zn dev's own port (another zn dev may have 8082).
    const androidPort = await freePort()
    const devA = start(["bun", "run", "dev"], app, { ...env, ZN_DEV_PORT: String(androidPort), ZN_DEV_ADB: "0" }, "zn dev")
    try {
      await waitFor(devA.lines, (l) => l.includes("built in"), 120, "first zn dev build")
      run(adb("reverse", "tcp:8082", `tcp:${androidPort}`), { cwd: work })
      // Started from the launcher's intent, as a tap on the icon does. (Never am force-stop: on MediaTek phones it puts
      // the app on DuraSpeed's suppress list. The app is uninstalled at the end instead.)
      run(adb("shell", "monkey", "-p", appId, "-c", "android.intent.category.LAUNCHER", "1"), { cwd: work })
      await waitFor(devA.lines, (l) => l.startsWith("phone connected:"), 120, "the Android app connected in zn dev")
      await waitForText("Edit app/src/HomeScreen.tsx", 30, "the new app's home screen")
      writeFileSync(join(work, "android-1-started.png"), Bun.spawnSync(adb("exec-out", "screencap", "-p")).stdout)
      const fromA = devA.lines.length
      writeFileSync(homeA, homeText.replace("Edit app/src/HomeScreen.tsx, then build again.", "Changed by zn dev."))
      // Any count: another zn debug app on the same device (an older build of another app) may be connected too, so
      // the screen is what proves the change got to this one.
      await waitFor(devA.lines, (l) => / built in .*→ [1-9]\d* phone/.test(l), 60, "a rebuild sent to the Android app", fromA)
      await waitForText("Changed by zn dev.", 30, "the change")
      writeFileSync(join(work, "android-2-changed.png"), Bun.spawnSync(adb("exec-out", "screencap", "-p")).stdout)
      console.log(`  screenshots: ${join(work, "android-1-started.png")}, ${join(work, "android-2-changed.png")}`)
    } finally {
      writeFileSync(homeA, homeText) // as it was, for the iOS half
      stop(devA.p)
      run(adb("reverse", "--remove", "tcp:8082"), { cwd: work, ok: true })
      run(adb("uninstall", appId), { cwd: work, ok: true })
    }
  }

  if (ios) {
    step(`iOS: the simulator build (the Swift package from the tag v${version}, by ${env.ZN_TEST_SWIFT_PACKAGE_URL})`)
    run([...lock, "bun", "run", "ios", "--build-only"], { cwd: app, env })

    step(`iOS: ${device}, zn dev, a change reaches the app`)
    const state = run(["xcrun", "simctl", "list", "devices"], { cwd: work })
    const line = state.split("\n").find((l) => l.trim().startsWith(`${device} (`))
    if (!line) throw new Error(`no simulator named "${device}"`)
    if (!line.includes("(Booted)")) {
      run(["xcrun", "simctl", "boot", device], { cwd: work })
      booted = true
    }
    run(["xcrun", "simctl", "bootstatus", device, "-b"], { cwd: work })
    // Its own port, so another zn dev on this Mac (8082) can't answer; the app is told by ZN_DEV_HOST.
    const devPort = await freePort()
    const dev = start(["bun", "run", "dev"], app, { ...env, ZN_DEV_PORT: String(devPort), ZN_DEV_ADB: "0" }, "zn dev")
    await waitFor(dev.lines, (l) => l.includes("built in"), 120, "first zn dev build")
    // Installed and started as `bun run ios --device` does, but without its xcodebuild (the build above did that,
    // under the lock): so the lock isn't held the whole time the app runs.
    const products = join(app, "ios/build/Build/Products/Debug-iphonesimulator")
    const appDir = readdirSync(products).find((f) => f.endsWith(".app"))
    if (!appDir) throw new Error(`no .app in ${products}`)
    run(["xcrun", "simctl", "install", device, join(products, appDir)], { cwd: work })
    const bundleId = run(["/usr/libexec/PlistBuddy", "-c", "Print :CFBundleIdentifier", join(products, appDir, "Info.plist")], { cwd: work }).trim()
    const runIos = start(["xcrun", "simctl", "launch", "--console-pty", "--terminate-running-process", device, bundleId], app, { ...env, SIMCTL_CHILD_ZN_DEV_HOST: `127.0.0.1:${devPort}` }, "ios")
    await waitFor(dev.lines, (l) => l.startsWith("phone connected:"), 300, "phone connected in zn dev")
    await Bun.sleep(3000)
    run(["xcrun", "simctl", "io", device, "screenshot", join(work, "1-started.png")], { cwd: work })
    const home = join(app, "app/src/HomeScreen.tsx")
    const from = dev.lines.length
    writeFileSync(home, readFileSync(home, "utf8").replace("Edit app/src/HomeScreen.tsx, then build again.", "Changed by zn dev."))
    await waitFor(dev.lines, (l) => / built in .*→ 1 phone/.test(l), 60, "a rebuild sent to the phone", from)
    await Bun.sleep(3000)
    run(["xcrun", "simctl", "io", device, "screenshot", join(work, "2-changed.png")], { cwd: work })
    stop(runIos.p)
    stop(dev.p)
    run(["xcrun", "simctl", "terminate", device, bundleId], { cwd: work, ok: true })
    console.log(`  screenshots: ${join(work, "1-started.png")}, ${join(work, "2-changed.png")}`)
  }

  stop(verdaccio.p)
  step("nothing got out")
  const left = cached().filter((f) => !before.includes(f))
  if (left.length) throw new Error(`new outside the work folder: ${left.join(", ")}`)
  console.log(`  no @zeronative package new in Bun's own cache or temp folder (this run's cache: ${join(work, "bun-cache")})`)
  failed = false
  console.log(`\nPASS: an app made by bunx @zeronative/cli@${version} new builds${ios ? `, runs on ${device} and takes zn dev` : ""}${values.android ? "; Android builds, runs and takes zn dev" : ""}`)
} catch (e) {
  console.error(`\nFAIL: ${(e as Error).message}`)
} finally {
  cleanUp()
  if (failed || values.keep) console.log(`work folder kept: ${work}`)
  else rmSync(work, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
