// `bun run updates …`: the release command for zn-updates (docs/zn-updates-server.md). It builds on this computer,
// signs with the key on this computer, and talks to the server. The dashboard does every channel / rule action too;
// builds (an OTA bundle, a store build's built-in bundle) run only here.
//
//   bun run updates login --server https://appupdates.example.com --token <ADMIN_TOKEN> --by Pavan
//   bun run updates keygen [--name main|backup]          a signing key pair (private key in ~/.zero-native/keys)
//   bun run updates app --keys <main.pub>,<backup.pub> [--name "ZeroBill"] [--store '<json>']   create / update the app
//   bun run updates release                              build the app's JS, upload it as a new bundle (never publishes)
//   bun run updates publish --channel staging --bundle 12 [--rollout 100] [--priority high|critical] [--reason "…"]
//       priority: normal = next start (default), high = may update at the splash, critical = update now
//   bun run updates stable --bundle 12 [--note "checked login + pay on the Lava"]
//   bun run updates publish --channel production --bundle 12 --rollout 5        (asks to type PRODUCTION #12)
//   bun run updates rollout --channel production --percent 50
//   bun run updates kill --channel production --reason "…"                     (asks to type KILL PRODUCTION)
//   bun run updates delete --bundle 12      marks it for delete: gone with its patches and source map in 30 days. If
//       staging serves it, kills staging first (asks to type KILL STAGING); refused while production serves it.
//       --bundle 3,4,5 or 3-7 for several; --now removes them today, no undo (asks to type DELETE #3 #4 NOW)
//   bun run updates keep --bundle 12        takes the delete mark off
//   bun run updates store-build --os android --channel production --label "production AAB" --version-code 170 --version-name 1.7.0
//   bun run updates store-build --os ios --channel production --label "production IPA" --version-code 170 --version-name 1.7.0 --into ios/bundle
//       builds the JS once (serial 0) to learn its SHA-256, takes the serial for those bytes (the same JS, from an OTA
//       release or an earlier store build, gets the same number), builds the built-in bundle into the host's assets with
//       it, records the store build, and uploads the built-in bundle as the base for OTA patches; then build the AAB / IPA as usual
//   bun run updates builtin [--flavor dev|staging|production] [--into ios/bundle]
//       the normal JS build for any APK / IPA (an app's `app:js`): builds into the host's assets and gives the built-in
//       bundle a real serial, never 0 (the serial the same bytes already have, else the next free one, not taken).
//       Offline: dev keeps serial 0 with a warning; staging / production stop. Play / App Store builds use store-build.
//   bun run updates base --serial 14 [--into ios/bundle] uploads the base for an older store build (from the assets folder;
//       the folder must hold that build's built-in bundle: the SHA-256 must match)
//   bun run updates patches --bundle 12                  makes the patches of a bundle again and prints them
//   bun run updates rule --os android --version 170 --critical 2 [--channel production] [--test] [--title …] [--message …]
//       (a rule is for one channel, default production; forced asks FORCE UPDATE 170; saving it sends the "check now" push)
//   bun run updates push --channel staging                                       ("check now" push to the channel's phones)
//   bun run updates dashboard [--print]                                         (opens the dashboard, signed in, for 12 h)
//   bun run updates maps                                 uploads the source maps kept on this computer (each build
//       uploads its own; this sends older ones, or one whose upload failed)
//   bun run updates status
//
// Options: --app-dir <dir> (default: the current folder; holds zn-updates.json), --key <private key PEM>,
// --confirm "<text>" (for scripts). Settings come from <app-dir>/zn-updates.json:
//   { "app": "zerobill", "server": "https://appupdates.example.com",
//     "build": ["zn", "build", "app", "--name", "zerobill"],
//     "assets": "android/app/src/main/assets" }
// The token comes from `login` (~/.zero-native/updates.json) or ZN_UPDATES_TOKEN; who you are from --by / ZN_UPDATES_BY.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { readBundleInfo, setBundleSerial } from "../bundle-info"
import { BUILT_IN, generateKeys, keyId, publicKeyOf } from "../ota/signing"
import { PRIORITIES, type Priority } from "../ota/core"
import { type Capabilities, missing } from "../ota/decide"
import { type Conn, type PatchInfo, type PushResult, call, changeChannel, remakePatches, uploadBase, uploadBuilt } from "./client"

/** Opens [url] in the default browser. False when there is no way to (then the CLI prints it). */
function openInBrowser(url: string): boolean {
  // Windows: rundll32 hands the URL to the browser as is (cmd's `start` would read & and ^ in it as commands)
  const cmd = process.platform === "win32" ? ["rundll32", "url.dll,FileProtocolHandler", url] : process.platform === "darwin" ? ["open", url] : ["xdg-open", url]
  try {
    return Bun.spawnSync(cmd, { stdout: "ignore", stderr: "ignore" }).exitCode === 0
  } catch {
    return false
  }
}

/** One line about the "check now" push the server sent after a change. */
/** [what]: "bundle" (a channel change: phones download, it runs from their next start) or "rule" (a store rule). */
function pushNote(p: PushResult | null | undefined, what: "bundle" | "rule" = "bundle") {
  if (!p) return
  const after = what === "rule" ? "the app shows the store update after that check" : "only downloads; it runs from their next start"
  if (p.sent) console.log(`  push → ${p.topic}: phones check within ${Math.round((p.delayMs ?? 0) / 1000)} s (${after})`)
  else console.log(`  no push to ${p.topic}: ${p.error ?? "not sent"} (phones still find it at their next check)`)
}

type StoreBuildFacts = {
  os: string; channel: string; label: string; versionCode: number; versionName: string; builtinSerial: number
  capabilities: Capabilities | null; deleteAt: string | null
}

/**
 * Warns (never blocks) about store builds whose app can't run bundle #[serial] that needs [requires]: their phones
 * keep their current bundle. Their capabilities come from the first phone that checked in with them; unknown ones are
 * named too. [channel]: only that channel's store builds (a publish); none = all (a release). Server decides per phone
 * from its own report anyway (decide.ts), so this is only a heads-up for the person releasing (2026-11-12).
 */
async function storeBuildWarnings(cc: Conn, app: string, serial: number, req: Parameters<typeof missing>[1] | null, channel?: string) {
  try {
    const st = await call<{ storeBuilds: StoreBuildFacts[]; bundles: { serial: number; manifest: { requires?: Parameters<typeof missing>[1] } }[] }>(
      cc, "GET", `/admin/apps/${app}/state`,
    )
    const requires = req ?? st.bundles.find((b) => b.serial === serial)?.manifest.requires
    if (!requires) return
    const builds = st.storeBuilds.filter((b) => !b.deleteAt && (!channel || b.channel === channel))
    const name = (b: StoreBuildFacts) => `${b.label} ${b.versionName} (${b.versionCode})`
    const cant = builds.flatMap((b) => {
      const why = b.capabilities ? missing(b.capabilities, requires) : null
      return why ? [`${name(b)} can't run #${serial}: ${why}`] : []
    })
    const unknown = builds.filter((b) => !b.capabilities).map(name)
    for (const line of cant) console.warn(`⚠ ${line}. Its phones keep the bundle they run now.`)
    if (unknown.length > 0) console.warn(`  not known yet whether ${unknown.join(", ")} can run #${serial} (no phone has checked in with ${unknown.length === 1 ? "it" : "them"})`)
  } catch (e) {
    console.warn(`  could not check the store builds: ${(e as Error).message}`)
  }
}

// `zn <command> --help` (or -h, or `zn updates help <command>`): what each command does and every flag it reads.
// Keep in step with the `case` list in main() and with docs/guides/ota-updates.md.
const COMMON = `
Every command:
  --app-dir <dir>      the folder with zn-updates.json (default: this folder)
  --server <url>       the zn-updates server (default: zn-updates.json's "server")
  --token <token>      admin token (default: from \`login\`, or ZN_UPDATES_TOKEN)
  --by <name>          who you are, for the history (default: from \`login\`, or ZN_UPDATES_BY)
  --confirm "<text>"   the confirmation text, for scripts (else the command asks for it)`
const HELP: Record<string, string> = {
  login: `zn login --server <url> --token <ADMIN_TOKEN> --by <your name>
  Signs this computer in to a zn-updates server (saved in ~/.zero-native/updates.json).`,
  keygen: `zn keygen [--name main|backup]
  Makes a signing key pair. The private key goes to ~/.zero-native/keys, never into the repo.
  --name main|backup   which key (default: main)`,
  app: `zn app [--keys <main.pub>,<backup.pub>] [--name "<App name>"] [--store '<json>'] [--push '<json>']
  Creates the app on the server, or changes it.
  --keys <a>,<b>       the public keys phones trust (main, then backup)
  --name <text>        the app's name on the dashboard
  --store '<json>'     store links, e.g. '{"android":"https://play.google.com/…","ios":"https://apps.apple.com/…"}'
  --push '<json>'      the "check now" push, e.g. '{"fcmProject":"my-project","delayMs":{"staging":3000,"production":21600000}}'`,
  release: `zn release [--key <private key PEM>]
  Builds the app's JS and uploads it as a new bundle. It never publishes: run \`zn publish\` next.
  --key <file>         the private key (default: ~/.zero-native/keys/<app>-main.pem, or ZN_UPDATES_KEY)`,
  publish: `zn publish --channel <staging|production> --bundle <n> [--rollout <1-100>] [--priority normal|high|critical] [--reason "<text>"]
  Points a channel at a bundle. Production asks you to type PRODUCTION #<n>.
  --channel <name>     the channel
  --bundle <n>         the bundle's serial
  --rollout <1-100>    the share of phones that get it (staging default 100; production needs it)
  --priority <p>       normal (default): runs from the next start. high: may update at the splash. critical: updates now.
                       See "What the user sees" in docs/guides/ota-updates.md.
  --reason <text>      a note for the history
  --key <file>         the private key (as for release)`,
  rollout: `zn rollout --channel <name> --percent <1-100> [--reason "<text>"]
  Changes the share of phones that get the channel's bundle. The priority stays.`,
  stable: `zn stable --bundle <n> [--note "<what you checked>"]
  Marks a bundle stable (checked on staging).`,
  unstable: `zn unstable --bundle <n>
  Takes the stable mark off.`,
  title: `zn title --bundle <n> [--title "<text>"]
  The text the update screen shows for this bundle. No --title: none (a silent fix).`,
  kill: `zn kill --channel <name> [--reason "<text>"]
  Kill switch: the channel's phones go back to their built-in bundle. Asks you to type KILL <CHANNEL>.`,
  delete: `zn delete --bundle <n>[,<n>…|<from>-<to>] [--now]
  Marks bundles for delete: removed for good in 30 days, with their patches and source maps. \`zn keep\` undoes it.
  If staging serves one, staging goes back to the built-in bundle first. A bundle production serves can't go.
  --bundle <list>      one serial, a list (3,4,5) or a range (3-7)
  --now                remove them today, no undo (asks you to type DELETE #3 #4 NOW)`,
  keep: `zn keep --bundle <n>
  Takes the delete mark off.`,
  push: `zn push --channel <name>
  Sends the "check now" push to the channel's phones.`,
  dashboard: `zn dashboard [--print]
  Opens the dashboard in the browser, signed in for 12 h.
  --print              print the one-time link instead of opening it`,
  maps: `zn maps
  Uploads the source maps kept on this computer (each build uploads its own; this sends older ones).`,
  builtin: `zn builtin [--flavor dev|staging|production] [--into <dir>]
  The normal JS build for any APK / IPA: builds into the host's assets and gives the built-in bundle a real serial.
  Play / App Store builds use \`zn store-build\` instead.
  --flavor <f>         dev (default; offline it keeps serial 0), staging or production (offline: stops)
  --into <dir>         the host's folder (default: zn-updates.json's "assets"; iOS: ios/bundle)`,
  "store-build": `zn store-build --os android|ios --channel <name> --version-code <n> --version-name <x.y.z> [--label "<text>"] [--into <dir>]
  Builds the built-in bundle for a Play / App Store build, takes its serial for good, records the store build and
  uploads the bundle as the base for patches. Run it first, then build the AAB / IPA.
  See docs/guides/releasing-your-app.md.
  --os <os>            android (default) or ios
  --channel <name>     the channel this store build follows (production for Play / App Store)
  --version-code <n>   the build's versionCode (Android) or build number (iOS): must match the AAB / IPA
  --version-name <v>   the build's version name, e.g. 1.7.0
  --label <text>       its name on the dashboard (default: "<channel> AAB" or "<channel> IPA")
  --into <dir>         the host's folder (default: zn-updates.json's "assets"; iOS: ios/bundle)`,
  base: `zn base --serial <n> [--into <dir>]
  Uploads the base for patches of an older store build. The folder must hold that build's built-in bundle.`,
  patches: `zn patches --bundle <n>
  Makes a bundle's patches again and prints them.`,
  rule: `zn rule --os android|ios --version <v> --critical 0|1|2 [--channel <name>] [--test] [--title "<text>"] [--message "<text>"] [--note "<text>"]
  A store update rule for one app version: 0 no update, 1 optional, 2 forced (asks you to type FORCE UPDATE <v>).
  --channel <name>     default: production
  --test               a test version (no confirmation)`,
  status: `zn status
  Each channel's bundle, rollout and priority, and the last 10 bundles with their patches and delete marks.`,
  "public-key": `zn public-key
  Prints the public key of this computer's private key.`,
}

function printHelp(cmd: string | undefined): never {
  const h = cmd ? HELP[cmd] : undefined
  if (h) console.log(`${h}\n${COMMON}`)
  else console.log(`zn-updates commands (zn <command> --help for one):\n  ${Object.keys(HELP).join(", ")}\n${COMMON}`)
  process.exit(cmd && !h && cmd !== "help" ? 1 : 0)
}

let parsed: ReturnType<typeof parseOptions>
try {
  parsed = parseOptions()
} catch (e) {
  // An unknown flag: one line and where to look, not a stack trace.
  const cmd = process.argv[2]
  console.error(`✗ ${(e as Error).message}${cmd && HELP[cmd] ? `\n\n${HELP[cmd]}` : ""}`)
  process.exit(1)
}
const { values: a, positionals } = parsed
if (a.help || positionals[0] === "help") printHelp(positionals[0] === "help" ? positionals[1] : positionals[0])

function parseOptions() {
  return parseArgs({
  allowPositionals: true,
  options: {
    help: { type: "boolean", short: "h" },
    "app-dir": { type: "string" },
    key: { type: "string" },
    server: { type: "string" },
    token: { type: "string" },
    by: { type: "string" },
    name: { type: "string" },
    keys: { type: "string" },
    store: { type: "string" },
    push: { type: "string" },
    channel: { type: "string" },
    bundle: { type: "string" },
    rollout: { type: "string" },
    percent: { type: "string" },
    priority: { type: "string" },
    reason: { type: "string" },
    confirm: { type: "string" },
    note: { type: "string" },
    title: { type: "string" },
    message: { type: "string" },
    os: { type: "string" },
    label: { type: "string" },
    "version-code": { type: "string" },
    "version-name": { type: "string" },
    version: { type: "string" },
    serial: { type: "string" },
    critical: { type: "string" },
    flavor: { type: "string" },
    into: { type: "string" },
    test: { type: "boolean" },
    now: { type: "boolean" },
    print: { type: "boolean" },
  },
  })
}
const command = positionals[0]
const home = join(homedir(), ".zero-native")
const keysDir = join(home, "keys")
const loginFile = join(home, "updates.json")
const appDir = resolve(a["app-dir"] ?? process.cwd())
const repoRoot = resolve(import.meta.dir, "..", "..")

function fail(message: string): never {
  console.error(`✗ ${message}`)
  process.exit(1)
}

interface AppConfig {
  app: string
  server: string
  build?: string[]
  assets?: string
}

function config(): AppConfig {
  const file = join(appDir, "zn-updates.json")
  if (!existsSync(file)) fail(`no zn-updates.json in ${appDir} (pass --app-dir, or create it: see the top of tools/updates/cli.ts)`)
  const c = JSON.parse(readFileSync(file, "utf8")) as AppConfig
  if (!c.app || !c.server) fail(`${file} needs "app" and "server"`)
  return c
}

function conn(server?: string): Conn {
  const saved = existsSync(loginFile) ? (JSON.parse(readFileSync(loginFile, "utf8")) as Record<string, { token: string; by: string }>) : {}
  const s = (a.server ?? server ?? "").replace(/\/+$/, "")
  const login = saved[s]
  const token = a.token ?? process.env.ZN_UPDATES_TOKEN ?? login?.token
  if (!token) fail(`not signed in to ${s}: run \`bun run updates login --server ${s} --token <ADMIN_TOKEN> --by <your name>\``)
  return { server: s, token, by: a.by ?? process.env.ZN_UPDATES_BY ?? login?.by ?? "unknown" }
}

function privateKey(app: string): string {
  const path = a.key ?? process.env.ZN_UPDATES_KEY ?? join(keysDir, `${app}-main.pem`)
  if (!existsSync(path)) fail(`no private key at ${path}: run \`bun run updates keygen\` or pass --key`)
  if (resolve(path).toLowerCase().startsWith(repoRoot.toLowerCase())) fail(`the private key ${path} is inside the repo; keep it outside (${keysDir})`)
  return readFileSync(path, "utf8")
}

function confirmation(expected: string): string | undefined {
  if (a.confirm !== undefined) return a.confirm
  if (!process.stdin.isTTY) return undefined
  return prompt(`Type "${expected}" to go ahead:`) ?? undefined
}

function git(dir: string) {
  const run = (args: string[]) => Bun.spawnSync(["git", ...args], { cwd: dir }).stdout.toString().trim()
  return { commit: run(["rev-parse", "--short=10", "HEAD"]) || "unknown", dirty: run(["status", "--porcelain"]).length > 0, subject: run(["log", "-1", "--format=%s"]) }
}

/** Runs the app's build into [out] with [serial]; the source map goes to [map]. */
function build(c: AppConfig, out: string, serial: number, map: string) {
  if (!c.build?.length) fail(`zn-updates.json has no "build" command`)
  console.log(`… building ${c.app} (${c.build.join(" ")})`)
  // "zn" is this zn (it may not be on PATH when node_modules/.bin/zn is run by its path).
  const cmd = c.build[0] === "zn" ? ["bun", "run", join(import.meta.dir, "../zn.ts"), ...c.build.slice(1)] : c.build
  const p = Bun.spawnSync([...cmd, "--out", out, "--serial", String(serial), "--map", map], { cwd: appDir, stdout: "inherit", stderr: "inherit" })
  if (p.exitCode !== 0) fail("the build failed")
}

/**
 * Source maps, by bundle SHA (a stack trace from a phone names the SHA): kept on this computer, and uploaded to the
 * server ([cc]) into the same private storage as the zips (Pavan, 2026-11-10), so a lost laptop or a build on the Mac
 * never leaves a bundle's stacks without their TSX lines. A failed upload only warns: `updates maps` sends it later.
 */
async function keepMap(app: string, sha: string, mapFile: string, cc?: Conn) {
  if (!existsSync(mapFile)) return
  const dir = join(home, "maps", app)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${sha}.map`), readFileSync(mapFile))
  if (cc) await uploadMap(cc, app, sha, readFileSync(mapFile))
}

async function uploadMap(cc: Conn, app: string, sha: string, data: Uint8Array): Promise<boolean> {
  try {
    const form = new FormData()
    form.append("map", new Blob([new Uint8Array(data)], { type: "application/json" }), `${sha}.map`)
    await call(cc, "POST", `/admin/apps/${app}/maps/${sha}`, form)
    return true
  } catch (e) {
    console.warn(`⚠ the source map was not uploaded (${(e as Error).message}): run \`bun run updates maps\` later`)
    return false
  }
}

function channelArg(): string {
  if (!a.channel) fail("--channel staging|production")
  return a.channel
}

/** --priority: normal (default), high or critical. */
function priorityArg(): Priority {
  if (a.priority === undefined) return "normal"
  if (!PRIORITIES.includes(a.priority as Priority)) fail("--priority is normal, high or critical")
  return a.priority as Priority
}

/** "from #11 (bundle) 3 KB (0.4 % of the full 824 KB zip)": one patch in words. */
function patchLine(p: PatchInfo, fullSize: number, bundleSerials: Set<number>): string {
  const serial = Number(p.fromId.slice(p.fromId.lastIndexOf("_") + 1))
  const kind = bundleSerials.has(serial) ? "bundle" : "built-in"
  return `from #${serial} (${kind}) ${(p.size / 1024).toFixed(1)} KB, ${((p.size / fullSize) * 100).toFixed(1)} % of the full ${Math.round(fullSize / 1024)} KB zip`
}

function rolloutArg(channel: string, value = a.rollout): number {
  if (value === undefined) {
    if (channel === "production") fail("production needs an explicit --rollout (1–100): start small")
    return 100
  }
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > 100) fail("--rollout is 1–100")
  return n
}

async function main() {
  switch (command) {
    case "login": {
      if (!a.server || !a.token) fail("login --server <url> --token <ADMIN_TOKEN> --by <your name>")
      const c: Conn = { server: a.server.replace(/\/+$/, ""), token: a.token, by: a.by ?? "unknown" }
      const env = await call<{ version: string; database: string }>(c, "GET", "/admin/env")
      mkdirSync(home, { recursive: true })
      const saved = existsSync(loginFile) ? JSON.parse(readFileSync(loginFile, "utf8")) : {}
      saved[c.server] = { token: c.token, by: c.by }
      writeFileSync(loginFile, JSON.stringify(saved, null, 2), { mode: 0o600 })
      // The mode only counts when the file is made: one made earlier keeps its own (it holds admin tokens).
      chmodSync(loginFile, 0o600)
      console.log(`✓ signed in to ${c.server} (zn-updates ${env.version}, ${env.database}) as ${c.by}`)
      return
    }
    case "keygen": {
      const c = config()
      const name = a.name ?? "main"
      if (name !== "main" && name !== "backup") fail("--name is main or backup")
      const file = join(keysDir, `${c.app}-${name}.pem`)
      if (existsSync(file)) fail(`${file} exists; keys are never replaced by accident (move it away first)`)
      mkdirSync(keysDir, { recursive: true })
      const k = generateKeys()
      writeFileSync(file, k.privatePem, { mode: 0o600 })
      console.log(`✓ private key: ${file}  (keep it secret${name === "backup" ? "; move it offline after you note its public key" : ""})`)
      console.log(`  public key (${keyId(k.publicBase64)}): ${k.publicBase64}`)
      return
    }
    case "app": {
      const c = config()
      const keys = a.keys?.split(",").map((k) => k.trim()).filter(Boolean)
      const store = a.store ? (JSON.parse(a.store) as Record<string, unknown>) : undefined
      // --push '{"fcmProject":"my-firebase-project","delayMs":{"staging":3000,"production":21600000}}'
      const push = a.push ? (JSON.parse(a.push) as Record<string, unknown>) : undefined
      const saved = await call(conn(c.server), "POST", "/admin/apps", { id: c.app, name: a.name, publicKeys: keys, store, push })
      console.log(`✓ ${c.app}: ${JSON.stringify(saved)}`)
      return
    }
    case "release": {
      const c = config()
      const pem = privateKey(c.app)
      const g = git(appDir)
      const work = mkdtempSync(join(tmpdir(), "zn-updates-build-"))
      try {
        const out = join(work, "bundle")
        const map = join(work, "main.js.map")
        build(c, out, 0, map)
        const info = readBundleInfo(out)
        if (info.app !== c.app) fail(`the build is for app "${info.app}", zn-updates.json says "${c.app}"`)
        const cc = conn(c.server)
        await keepMap(c.app, info.sha256, map, cc)
        const r = await uploadBuilt(cc, out, pem, g)
        const m = r.manifest
        if (r.reused) console.log(`✓ same bytes as #${m.serial} (${m.id}): nothing new`)
        else console.log(`✓ uploaded #${m.serial} (${m.id}), zip ${Math.round(m.zip.size / 1024)} KB${g.dirty ? ", from uncommitted changes (staging only)" : ""}`)
        await storeBuildWarnings(cc, c.app, m.serial, info.requires ?? null)
        console.log(`  next: bun run updates publish --channel staging --bundle ${m.serial}`)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
      return
    }
    case "publish": {
      const c = config()
      const channel = channelArg()
      if (!a.bundle) fail("--bundle <serial>")
      const rollout = rolloutArg(channel)
      const serial = Number(a.bundle)
      const confirm = channel === "production" ? confirmation(`PRODUCTION #${serial}`) : undefined
      const cc = conn(c.server)
      const r = await changeChannel(cc, privateKey(c.app), {
        app: c.app, channel, target: serial, rollout, priority: priorityArg(), reason: a.reason, confirm,
      })
      console.log(`✓ ${channel} → #${serial} at ${rollout} % (${r.kind}, seq ${r.pointer.seq})`)
      pushNote(r.push)
      await storeBuildWarnings(cc, c.app, serial, null, channel)
      return
    }
    case "rollout": {
      const c = config()
      const channel = channelArg()
      const cc = conn(c.server)
      const st = await call<{ channels: { name: string; current: { pointer: { target: string; priority: Priority } } | null }[] }>(cc, "GET", `/admin/apps/${c.app}/state`)
      const now = st.channels.find((x) => x.name === channel)?.current?.pointer
      if (!now || now.target === BUILT_IN) fail(`${channel} serves no bundle to roll out`)
      const rollout = rolloutArg(channel, a.percent ?? a.rollout)
      const r = await changeChannel(cc, privateKey(c.app), { app: c.app, channel, target: now.target, rollout, priority: now.priority, reason: a.reason })
      console.log(`✓ ${channel} ${now.target} now at ${rollout} % (seq ${r.pointer.seq})`)
      pushNote(r.push)
      return
    }
    case "dashboard": {
      // The token never goes to the browser: the server gives a one-time code (60 s), the browser trades it for a
      // session cookie (12 h). Without a session the dashboard's address shows nothing.
      const c = config()
      const cc = conn(c.server)
      const r = await call<{ code: string; expiresInSeconds: number }>(cc, "POST", "/admin/login-links")
      const link = `${cc.server}/open?code=${r.code}#/overview?app=${encodeURIComponent(c.app)}`
      if (a.print || !openInBrowser(link)) {
        console.log(`Open this link within ${r.expiresInSeconds} s (it works once):
  ${link}`)
      } else {
        console.log(`✓ opening the dashboard for ${c.app} as ${cc.by} (the link works once, for ${r.expiresInSeconds} s; the session lasts 12 h)`)
      }
      return
    }
    case "push": {
      const c = config()
      const channel = channelArg()
      pushNote(await call<PushResult>(conn(c.server), "POST", `/admin/apps/${c.app}/channels/${channel}/push`))
      return
    }
    case "kill": {
      const c = config()
      const channel = channelArg()
      const confirm = confirmation(`KILL ${channel.toUpperCase()}`)
      const r = await changeChannel(conn(c.server), privateKey(c.app), { app: c.app, channel, target: BUILT_IN, rollout: 100, priority: "critical", reason: a.reason, confirm })
      console.log(`✓ ${channel}: kill switch on (seq ${r.pointer.seq}); phones go back to their built-in bundle. Publish a bundle to end it.`)
      pushNote(r.push)
      return
    }
    case "delete": {
      // Marks a bundle for delete: removed for good 30 days later with its patches and source map; `keep` undoes it.
      // The dashboard's rules (Pavan, 2026-11-12): if staging serves it, staging goes back to the built-in bundle first
      // (the kill switch: asks to type KILL STAGING); a bundle production serves, or the built-in bundle of a store
      // build marked live on the store, can't go. The server checks the same again.
      // --bundle takes a list (3,4,5 or 3-7). --now removes them at once, no 30-day hold, no undo (Pavan, 2026-11-12):
      // one confirmation, "DELETE #3 #4 NOW", that also covers staging's kill switch. Every bundle is checked before
      // anything changes.
      const c = config()
      if (!a.bundle) fail("delete --bundle <serial>[,<serial>…] (or 3-7) [--now]")
      const serials = [...new Set(a.bundle.split(",").flatMap((part) => {
        const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part)
        if (!m) fail(`--bundle: "${part}" is not a serial or a range like 3-7`)
        const from = Number(m[1]), to = Number(m[2] ?? m[1])
        if (to < from || to - from > 200) fail(`--bundle: bad range ${part}`)
        return Array.from({ length: to - from + 1 }, (_, i) => from + i)
      }))]
      const now = !!a.now
      const cc = conn(c.server)
      const st = await call<{
        bundles: { serial: number; liveOn: string[]; deleteAt: string | null }[]
        storeBuilds: { builtinSerial: number; label: string; liveAt: string | null; deleteAt: string | null }[]
      }>(cc, "GET", `/admin/apps/${c.app}/state`)
      const list = serials.map((serial) => {
        const b = st.bundles.find((x) => x.serial === serial)
        if (!b) fail(`no bundle #${serial}`)
        if (b.deleteAt && !now) fail(`#${serial} is already marked for delete (removed on ${b.deleteAt.slice(0, 10)}); \`keep --bundle ${serial}\` takes the mark off, --now removes it today`)
        const others = b.liveOn.filter((ch) => ch !== "staging")
        if (others.length) fail(`${others.join(" and ")} serves #${serial} now: publish another bundle there (or use the kill switch) first`)
        const live = st.storeBuilds.find((x) => x.builtinSerial === serial && x.liveAt && !x.deleteAt)
        if (live) fail(`#${serial} is built into "${live.label}", which is marked live on the store: its phones need it as a patch base`)
        return b
      })
      const onStaging = list.find((b) => b.liveOn.includes("staging"))
      // The confirmation: with --now one phrase for all (it also covers staging's kill switch); else KILL STAGING when needed
      let killConfirm: string | undefined
      if (now) {
        const phrase = `DELETE ${serials.map((n) => `#${n}`).join(" ")} NOW`
        console.log(`removes ${serials.map((n) => `#${n}`).join(", ")} now, with their patches and source maps: no undo${onStaging ? `; staging serves #${onStaging.serial}, so staging goes back to the built-in bundle first (kill switch)` : ""}`)
        if (confirmation(phrase) !== phrase) fail(`type the confirmation exactly: ${phrase} (nothing was changed)`)
        killConfirm = "KILL STAGING"
      } else if (onStaging) {
        console.log(`staging serves #${onStaging.serial}: staging goes back to the built-in bundle first (kill switch)`)
        killConfirm = confirmation("KILL STAGING")
      }
      if (onStaging) {
        const r = await changeChannel(cc, privateKey(c.app), {
          app: c.app, channel: "staging", target: BUILT_IN, rollout: 100, priority: "critical", reason: a.reason ?? `Delete #${onStaging.serial}`, confirm: killConfirm,
        })
        console.log(`✓ staging: kill switch on (seq ${r.pointer.seq}); its phones go back to their built-in bundle. Publish a bundle to end it.`)
        pushNote(r.push)
      }
      for (const b of list) {
        if (!b.deleteAt) {
          const r = await call<{ deleteAt: string | null }>(cc, "POST", `/admin/apps/${c.app}/bundles/${b.serial}/delete`, { on: true })
          if (!now) {
            console.log(`✓ #${b.serial} marked for delete: removed for good on ${r.deleteAt?.slice(0, 10)}, with its patches and source map. The number is never reused.`)
            console.log(`  undo until then: bun run updates keep --bundle ${b.serial}`)
            continue
          }
        }
        await call(cc, "POST", `/admin/apps/${c.app}/bundles/${b.serial}/delete-now`, { confirm: `DELETE #${b.serial} NOW` })
        console.log(`✓ #${b.serial} deleted now, with its patches and source map. The number is never reused.`)
      }
      return
    }
    case "keep": {
      const c = config()
      if (!a.bundle) fail("keep --bundle <serial>")
      await call(conn(c.server), "POST", `/admin/apps/${c.app}/bundles/${Number(a.bundle)}/delete`, { on: false })
      console.log(`✓ #${a.bundle} stays: delete mark taken off (it can be published again)`)
      return
    }
    case "stable":
    case "unstable": {
      const c = config()
      if (!a.bundle) fail("--bundle <serial>")
      await call(conn(c.server), "POST", `/admin/apps/${c.app}/bundles/${Number(a.bundle)}/stable`, { on: command === "stable", note: a.note })
      console.log(`✓ #${a.bundle} ${command === "stable" ? "marked stable" : "no longer stable"}`)
      return
    }
    case "maps": {
      // Uploads every source map kept on this computer (the ones made before maps went to the server, or whose upload
      // failed). The server keeps one per bundle SHA; sending one again is fine.
      const c = config()
      const dir = join(home, "maps", c.app)
      const files = existsSync(dir) ? readdirSync(dir).filter((f) => /^[0-9a-f]{64}\.map$/.test(f)) : []
      if (files.length === 0) fail(`no source maps in ${dir}`)
      const cc = conn(c.server)
      let ok = 0
      for (const f of files) if (await uploadMap(cc, c.app, f.slice(0, 64), readFileSync(join(dir, f)))) ok++
      console.log(`✓ ${ok} of ${files.length} source maps uploaded for ${c.app}`)
      return
    }
    case "title": {
      const c = config()
      if (!a.bundle) fail("--bundle <serial> --title <text>")
      await call(conn(c.server), "POST", `/admin/apps/${c.app}/bundles/${Number(a.bundle)}/title`, { title: a.title ?? "" })
      console.log(`✓ #${a.bundle} title: ${a.title ? `"${a.title}"` : "none (a silent fix)"}`)
      return
    }
    case "builtin": {
      // The app's normal JS build for any APK / IPA (ZeroBill's `bun run app:js`): the built-in bundle gets a real serial,
      // never 0. A serial-0 bundle is older than every OTA bundle, so a phone swaps the APK's newer JS for an older OTA
      // one (Lava, 2026-11-10: staging APK with today's JS ran OTA #14). Nothing is taken on the server: the same bytes
      // get the serial they already have; new bytes get the next free number, the one the next release or store build
      // takes (Pavan: test APKs are meaningless until something is published, so they all show the same next number).
      // A Play / App Store build still goes through `store-build`, which takes its number for good.
      const c = config()
      const flavor = a.flavor ?? "dev"
      if (!["dev", "staging", "production"].includes(flavor)) fail("--flavor dev|staging|production")
      const into = a.into ?? c.assets
      if (!into) fail(`zn-updates.json has no "assets" (the host's assets folder); or pass --into <dir>`)
      const dir = resolve(appDir, into)
      const work = mkdtempSync(join(tmpdir(), "zn-updates-builtin-"))
      try {
        const map = join(work, "main.js.map")
        const buildHere = { ...c, build: [...c.build!.filter((x, i, l) => !(x === "--assets" || l[i - 1] === "--assets"))] }
        build(buildHere, dir, 0, map)
        const built = readBundleInfo(dir)
        if (built.app !== c.app) fail(`the build is for app "${built.app}", zn-updates.json says "${c.app}"`)
        if (!built.requires) fail("the build's zn-bundle.json has no requires (rebuild with the current tools)")
        let peek: { serial: number; taken: boolean } | null = null
        let why = ""
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          const cc = conn(c.server)
          peek = await Promise.race([
            call<{ serial: number; taken: boolean }>(cc, "POST", `/admin/apps/${c.app}/serials/peek`, { sha256: built.sha256, requires: built.requires }),
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => reject(new Error("no answer in 15 s")), 15_000)
            }),
          ])
        } catch (e) {
          why = (e as Error).message
        } finally {
          clearTimeout(timer)
        }
        if (!peek) {
          // Offline: a dev build may go on with serial 0 (its phone may then run an older OTA bundle); others may not.
          if (flavor !== "dev") fail(`could not ask ${c.server} for the serial (${why}). A ${flavor} build must not ship with serial 0: try again when online. ${dir} now holds a serial-0 bundle, and Gradle refuses ${flavor} builds with it.`)
          console.warn(`⚠ could not ask ${c.server} for the serial (${why}): this dev build keeps serial 0, so any OTA bundle counts as newer on its phone`)
          await keepMap(c.app, built.sha256, map) // offline: kept here only (`updates maps` uploads it later)
          rmSync(work, { recursive: true, force: true })
          process.exit(0) // a request that never answered would keep the process open
        }
        // Not taken: zn-bundle.json says so, and the app's production release build refuses it (#223)
        const info = await setBundleSerial(dir, peek.serial, { taken: peek.taken })
        if (info.serial !== peek.serial || info.sha256 !== built.sha256) fail(`setting serial ${peek.serial} changed the bundle (${info.sha256.slice(0, 12)} vs ${built.sha256.slice(0, 12)})`)
        await keepMap(c.app, info.sha256, map, conn(c.server))
        console.log(
          peek.taken
            ? `✓ built-in bundle #${peek.serial} (${info.id}) for ${flavor}: the same bytes as #${peek.serial} on the server`
            : `✓ built-in bundle #${peek.serial} (${info.id}) for ${flavor}: the next serial, not taken (the next release or store build takes it)`,
        )
        if (flavor === "production" && !peek.taken) console.log("  a Play / App Store build: use `bun run updates store-build` instead (it takes the number and uploads the base for patches). A production release build refuses this bundle.")
        else if (flavor === "production") console.log("  a Play / App Store build: use `bun run updates store-build` instead (it takes the number and uploads the base for patches)")
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
      return
    }
    case "store-build": {
      const c = config()
      const os = a.os ?? "android"
      const channel = channelArg()
      const versionCode = Number(a["version-code"])
      const versionName = a["version-name"] ?? ""
      if (!Number.isInteger(versionCode) || versionCode <= 0 || !versionName) fail("--version-code <n> --version-name <x.y.z>")
      // --into: another host's folder (an IPA: ios/bundle); else zn-updates.json's "assets"
      const into = a.into ?? c.assets
      if (!into) fail(`zn-updates.json has no "assets" (the host's assets folder, e.g. android/app/src/main/assets); or pass --into <dir>`)
      const g = git(appDir)
      if (channel === "production" && g.dirty) fail("a production store build needs a clean working tree (commit first)")
      const cc = conn(c.server)
      const work = mkdtempSync(join(tmpdir(), "zn-updates-store-"))
      try {
        const map = join(work, "main.js.map")
        // The store build's own --assets (if the build command has one) is for the host's folder: we set it ourselves.
        const buildHere = { ...c, build: [...c.build!.filter((x, i, l) => !(x === "--assets" || l[i - 1] === "--assets"))] }
        // One bundle = one serial: build once with serial 0 (as `release` does) to learn the bytes, then take the serial for them.
        const probe = join(work, "probe")
        build(buildHere, probe, 0, join(work, "probe.js.map"))
        const probed = readBundleInfo(probe)
        if (probed.app !== c.app) fail(`the build is for app "${probed.app}", zn-updates.json says "${c.app}"`)
        if (!probed.requires) fail("the build's zn-bundle.json has no requires (rebuild with the current tools)")
        const reserved = await call<{ serial: number; existing: unknown }>(cc, "POST", `/admin/apps/${c.app}/serials`, {
          kind: "store",
          sha256: probed.sha256,
          requires: probed.requires,
        })
        const serial = reserved.serial
        if (reserved.existing) console.log(`  same bytes as the OTA bundle #${serial}: the store build gets that number`)
        // The build writes straight into the host's assets with the serial.
        build(buildHere, resolve(appDir, into), serial, map)
        const info = readBundleInfo(resolve(appDir, into))
        if (info.serial !== serial) fail(`the built-in bundle has serial ${info.serial}, expected ${serial}`)
        // The bundle's SHA-256 covers the file list only, never the serial: it must not change. If it did, a file holds the serial.
        if (info.sha256 !== probed.sha256) {
          fail(`the build with serial ${serial} has another bundle SHA-256 (${info.sha256.slice(0, 12)}) than the build with serial 0 (${probed.sha256.slice(0, 12)}): some file changed between the two builds (does the JS use the serial or the time?). Serial ${serial} is taken for the first bytes: run the command again after fixing it.`)
        }
        await keepMap(c.app, info.sha256, map, cc)
        await call(cc, "POST", `/admin/apps/${c.app}/store-builds`, {
          os, channel, label: a.label ?? `${channel} ${os === "ios" ? "IPA" : "AAB"}`, versionCode, versionName,
          builtinSerial: serial, builtinSha256: info.sha256, git: { commit: g.commit, dirty: g.dirty },
        })
        console.log(`✓ store build ${versionName} (${versionCode}) for ${channel}: built-in bundle #${serial} (${info.id}) is in ${into}`)
        // The built-in bundle is a base for patches: phones on this build then get small OTA downloads.
        try {
          const base = await uploadBase(cc, c.app, serial, resolve(appDir, into))
          console.log(`✓ base for patches uploaded (${Math.round(base.size / 1024)} KB)`)
        } catch (e) {
          fail(`the store build is recorded, but its base for patches was not uploaded: ${(e as Error).message}\n  Run \`bun run updates base --serial ${serial}${a.into ? ` --into ${a.into}` : ""}\` before you change the assets folder.`)
        }
        console.log(`  now build the ${os === "ios" ? "IPA" : "AAB"} as usual. Its family shows on the dashboard after the first phone checks.`)
      } finally {
        rmSync(work, { recursive: true, force: true })
      }
      return
    }
    case "base": {
      // The base for an older store build: the assets folder must still hold that build's built-in bundle.
      const c = config()
      const serial = Number(a.serial)
      if (!Number.isInteger(serial) || serial < 1) fail("base --serial <the store build's built-in serial>")
      // --into: another host's folder (an IPA: ios/bundle); else zn-updates.json's "assets"
      const into = a.into ?? c.assets
      if (!into) fail(`zn-updates.json has no "assets" (the host's assets folder, e.g. android/app/src/main/assets); or pass --into <dir>`)
      const dir = resolve(appDir, into)
      const cc = conn(c.server)
      const st = await call<{ storeBuilds: { builtinSerial: number; builtinSha256: string; label: string; baseSize: number | null }[] }>(cc, "GET", `/admin/apps/${c.app}/state`)
      const build = st.storeBuilds.find((b) => b.builtinSerial === serial)
      if (!build) fail(`no store build with built-in serial #${serial}`)
      const info = readBundleInfo(dir)
      if (info.sha256 !== build.builtinSha256) {
        fail(`${into} holds bundle ${info.sha256.slice(0, 12)} (#${info.serial}), the store build "${build.label}" has ${build.builtinSha256.slice(0, 12)}: check out that build's code and build it again, or point --app-dir at the right folder`)
      }
      const r = await uploadBase(cc, c.app, serial, dir)
      console.log(`✓ base for store build #${serial} ("${build.label}") uploaded (${Math.round(r.size / 1024)} KB)${build.baseSize ? " (it had one: replaced)" : ""}`)
      console.log(`  Patches use it for bundles made after it. To use it for an older one: bun run updates patches --bundle <n>`)
      return
    }
    case "patches": {
      const c = config()
      if (!a.bundle) fail("patches --bundle <serial>")
      const serial = Number(a.bundle)
      const cc = conn(c.server)
      const r = await remakePatches(cc, c.app, serial)
      const st = await call<{ bundles: { serial: number; manifest: { zip: { size: number } } }[] }>(cc, "GET", `/admin/apps/${c.app}/state`)
      const full = st.bundles.find((b) => b.serial === serial)?.manifest.zip.size ?? 1
      const serials = new Set(st.bundles.map((b) => b.serial))
      console.log(`✓ patches for #${serial}: ${r.patches.length} kept (${r.result.made.length} made now, ${r.result.tooBig.length} too big, ${r.result.failed.length} failed)`)
      for (const p of r.patches) console.log(`  ${patchLine(p, full, serials)}`)
      for (const t of r.result.tooBig) console.log(`  not kept: from ${t.from}, ${(t.size / 1024).toFixed(1)} KB is 60 % or more of the full zip`)
      for (const f of r.result.failed) console.log(`  ✗ from ${f.from}: ${f.error}`)
      return
    }
    case "rule": {
      const c = config()
      const os = a.os ?? "android"
      if (!a.version || a.critical === undefined) fail("rule --os android|ios --version <v> --critical 0|1|2 [--channel production] [--test]")
      const critical = Number(a.critical)
      const channel = a.channel ?? "production"
      const confirm = critical === 2 && !a.test ? confirmation(`FORCE UPDATE ${a.version}`) : undefined
      const r = await call<{ push: PushResult | null }>(conn(c.server), "POST", `/admin/apps/${c.app}/store-rules`, {
        os, channel, version: os === "ios" ? a.version : Number(a.version), critical, isTest: !!a.test, title: a.title, message: a.message, note: a.note, confirm,
      })
      console.log(`✓ ${os} ${a.version} on ${channel}: ${["no update", "optional update", "forced update"][critical]}${a.test ? " (test version)" : ""}`)
      pushNote(r.push, "rule")
      return
    }
    case "status": {
      const c = config()
      const st = await call<{
        channels: { name: string; current: { pointer: { target: string; rollout: number; seq: number; priority: Priority }; kind: string; at: string } | null }[]
        bundles: { serial: number; gitSubject: string; stableAt: string | null; liveOn: string[]; deleteAt: string | null; manifest: { zip: { size: number } }; patches: PatchInfo[] }[]
      }>(conn(c.server), "GET", `/admin/apps/${c.app}/state`)
      for (const ch of st.channels) {
        const p = ch.current?.pointer
        console.log(`${ch.name.padEnd(11)} ${p ? `${p.target === BUILT_IN ? "KILL SWITCH" : p.target} at ${p.rollout} % (seq ${p.seq}, ${ch.current!.kind}, ${p.priority} priority)` : "nothing published"}`)
      }
      const serials = new Set(st.bundles.map((b) => b.serial))
      for (const b of st.bundles.slice(0, 10)) {
        const del = b.deleteAt ? `  [delete on ${b.deleteAt.slice(0, 10)}]` : ""
        console.log(`  #${String(b.serial).padEnd(4)} ${b.stableAt ? "stable " : "       "}${b.liveOn.join(",").padEnd(19)} ${b.gitSubject}${del}`)
        for (const p of b.patches ?? []) console.log(`        patch ${patchLine(p, b.manifest.zip.size, serials)}`)
      }
      return
    }
    case "public-key": {
      const c = config()
      const pk = publicKeyOf(privateKey(c.app))
      console.log(`${keyId(pk)} ${pk}`)
      return
    }
    default:
      fail(`unknown command "${command ?? ""}". Commands: ${Object.keys(HELP).join(", ")} (zn <command> --help for one)`)
  }
}

await main()
