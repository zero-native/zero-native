// Packs every package we publish to npm into one folder, the way `npm publish` would send them
// (docs/publishing-plan.md §2.1, §7). Nothing is uploaded.
//
//   bun run tools/pack.ts [--out <dir>]        default: build/npm
//
// A package is published when it isn't "private" (the root, the sample, the server and device-test are). Each gets
// the repo's LICENSE and NOTICE for the pack, removed again after. `bun pm pack` turns `workspace:*` into the exact
// version, so the packages only work with each other at one version (§6). After packing, each tarball is checked:
// no `workspace:` left, no test files, and its `main` / `bin` files are in it.
//
// @zeronative/cli also carries zn new's templates (templateFiles()): the files git has in templates/app and
// templates/app-ios-packages, copied into tools/templates for the pack and removed after. Only tracked files, so
// nothing made locally (a node_modules, a build) ships. Each .gitignore goes in as gitignore, because npm and Bun pack
// and install a .gitignore oddly (zn new names it back), and each file gets git's mode (gradlew 0755).
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs"
import { basename, dirname, join, resolve } from "node:path"
import { parseArgs } from "node:util"

const root = resolve(import.meta.dir, "..")

export interface Publishable {
  name: string
  version: string
  dir: string
}

/** The workspace packages that aren't private, in the order they must be published (dependencies first). */
export function publishable(): Publishable[] {
  const rootPkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { workspaces: string[] }
  const dirs: string[] = []
  for (const w of rootPkg.workspaces) {
    if (w.endsWith("/*")) {
      const parent = join(root, w.slice(0, -2))
      for (const d of readdirSync(parent).sort()) if (existsSync(join(parent, d, "package.json"))) dirs.push(join(w.slice(0, -2), d))
    } else dirs.push(w)
  }
  const out: (Publishable & { deps: string[] })[] = []
  for (const dir of dirs) {
    const p = JSON.parse(readFileSync(join(root, dir, "package.json"), "utf8"))
    if (p.private) continue
    const deps = Object.keys({ ...p.dependencies, ...p.peerDependencies })
    out.push({ name: p.name, version: p.version, dir, deps })
  }
  // Dependencies first, so a release that stops half way never leaves a package whose dependency isn't there yet.
  const names = new Set(out.map((p) => p.name))
  const done = new Set<string>()
  const ordered: Publishable[] = []
  while (ordered.length < out.length) {
    const next = out.filter((p) => !done.has(p.name) && p.deps.every((d) => !names.has(d) || done.has(d)))
    if (next.length === 0) throw new Error(`a dependency loop among: ${out.filter((p) => !done.has(p.name)).map((p) => p.name).join(", ")}`)
    for (const p of next) {
      done.add(p.name)
      ordered.push({ name: p.name, version: p.version, dir: p.dir })
    }
  }
  return ordered
}

/** The package folder that carries the templates. */
export const TEMPLATES_PACKAGE = "tools"
const TEMPLATE_DIRS = ["templates/app", "templates/app-ios-packages"]

export interface TemplateFile {
  /** In the repo, from its root. */
  from: string
  /** In the package, from its folder (templates/app/gitignore). */
  to: string
  executable: boolean
}

/** zn new's template files as git has them (git ls-files), with their place in @zeronative/cli. */
export function templateFiles(): TemplateFile[] {
  const r = Bun.spawnSync(["git", "ls-files", "-s", "-z", "--", ...TEMPLATE_DIRS], { cwd: root, stdout: "pipe", stderr: "pipe" })
  if (r.exitCode !== 0) throw new Error(`git ls-files failed: ${r.stderr.toString()}`)
  // "<mode> <object> <stage>\t<path>", ended by NUL.
  return r.stdout.toString().split("\0").filter(Boolean).map((line) => {
    const [meta, from] = line.split("\t") as [string, string]
    const to = from.split("/").map((part) => (part === ".gitignore" ? "gitignore" : part)).join("/")
    return { from, to, executable: meta.startsWith("100755") }
  })
}

/** The files of a `tar -tvzf` [listing] that should be executable and aren't. */
export function notExecutable(listing: string, executables: string[]): string[] {
  const modes = new Map<string, string>()
  for (const line of listing.split(/\r?\n/)) {
    const m = /^(\S{10})\s.*\spackage\/(.+)$/.exec(line.trim())
    if (m) modes.set(m[2]!, m[1]!)
  }
  return executables.filter((f) => !/^-..x/.test(modes.get(f) ?? ""))
}

/** What is wrong with one packed package.json and its file list (empty: fine). [need]: more files it must have. */
export function packProblems(pkg: Record<string, any>, files: string[], need: string[] = []): string[] {
  const problems: string[] = []
  for (const field of ["dependencies", "peerDependencies", "devDependencies"]) {
    for (const [name, range] of Object.entries((pkg[field] ?? {}) as Record<string, string>)) {
      if (range.startsWith("workspace:") || range.startsWith("link:")) problems.push(`${field} ${name}: "${range}"`)
    }
  }
  for (const f of files) if (/\.test\.tsx?$/.test(f)) problems.push(`a test file: ${f}`)
  const needed = [pkg.main, ...Object.values((pkg.bin ?? {}) as Record<string, string>)].filter(Boolean) as string[]
  for (const f of needed) if (!files.includes(f.replace(/^\.\//, ""))) problems.push(`${f} is not in the package`)
  for (const f of ["LICENSE", "NOTICE", "package.json"]) if (!files.includes(f)) problems.push(`no ${f}`)
  for (const f of need) if (!files.includes(f)) problems.push(`${f} is not in the package`)
  // Each plain file or folder its `files` names is in it (a glob or a "!" one is left to npm).
  for (const f of (pkg.files ?? []) as string[]) {
    if (/[*!]/.test(f)) continue
    const name = f.replace(/^\.\//, "").replace(/\/$/, "")
    if (!files.some((g) => g === name || g.startsWith(`${name}/`))) problems.push(`${f} (in "files") is not in the package`)
  }
  for (const f of files) if (/^templates\/(.*\/)?\.(gitignore|npmignore)$/.test(f)) problems.push(`a template dotfile npm mishandles: ${f}`)
  return problems
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { out: { type: "string" } } })
  const out = resolve(values.out ?? join(root, "build/npm"))
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  let failed = false
  for (const p of publishable()) {
    const dir = join(root, p.dir)
    const added = ["LICENSE", "NOTICE"].filter((f) => !existsSync(join(dir, f)))
    for (const f of added) copyFileSync(join(root, f), join(dir, f))
    const templates = p.dir === TEMPLATES_PACKAGE ? templateFiles() : []
    const templatesDir = join(dir, "templates")
    if (templates.length) {
      rmSync(templatesDir, { recursive: true, force: true }) // only ever made here
      for (const t of templates) {
        mkdirSync(dirname(join(dir, t.to)), { recursive: true })
        copyFileSync(join(root, t.from), join(dir, t.to))
        chmodSync(join(dir, t.to), t.executable ? 0o755 : 0o644)
      }
    }
    try {
      const r = Bun.spawnSync(["bun", "pm", "pack", "--destination", out, "--quiet"], { cwd: dir, stderr: "pipe", stdout: "pipe" })
      if (r.exitCode !== 0) throw new Error(`bun pm pack failed in ${p.dir}:\n${r.stderr.toString()}`)
    } finally {
      for (const f of added) rmSync(join(dir, f), { force: true })
      if (templates.length) rmSync(templatesDir, { recursive: true, force: true })
    }
    const tgz = join(out, `${p.name.replace(/^@/, "").replace("/", "-")}-${p.version}.tgz`)
    // tar is run in [out] with the bare file name: GNU tar (Git Bash on Windows) reads "C:/..." as host:path. Windows'
    // bsdtar ends lines with "\r\n".
    const tarName = basename(tgz)
    const list = Bun.spawnSync(["tar", "-tzf", tarName], { cwd: out }).stdout.toString().trim().split(/\r?\n/)
      .map((f) => f.replace(/^package\//, ""))
    const packed = JSON.parse(Bun.spawnSync(["tar", "-xzOf", tarName, "package/package.json"], { cwd: out }).stdout.toString())
    const problems = packProblems(packed, list, templates.map((t) => t.to))
    // Not on Windows: NTFS has no exec bit, so a pack made there has no 0755 to check. The release packs on Linux.
    if (templates.length && process.platform !== "win32") {
      const listing = Bun.spawnSync(["tar", "-tvzf", tarName], { cwd: out }).stdout.toString()
      for (const f of notExecutable(listing, templates.filter((t) => t.executable).map((t) => t.to))) problems.push(`${f} is not executable`)
    }
    const kb = (Bun.file(tgz).size / 1024).toFixed(0)
    console.log(`${problems.length ? "✗" : "✓"} ${p.name}@${p.version}: ${list.length} files, ${kb} KB`)
    for (const problem of problems) console.log(`    ${problem}`)
    if (problems.length) failed = true
  }
  console.log(`\nin ${out}`)
  if (failed) process.exit(1)
}
