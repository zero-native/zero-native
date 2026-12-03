// Finds the links in the repo's markdown that don't open (gate 3 of docs/publishing-plan.md §11).
//
//   bun run check:links      lists every bad link; exits 1 if there is one
//
// A link is bad when:
// - it ends in :NN (GitHub gives a 404; write path#LNN for a line);
// - its file or folder is not tracked by git, or its case differs (GitHub's paths are case-sensitive);
// - its #LNN is past the end of the file;
// - its #LNN is on a .md file without ?plain=1 (GitHub renders the .md, so the line doesn't open);
// - its #anchor is not a heading of the .md file it points to (GitHub's heading ids);
// - it is a file: link (a path on someone's disk);
// - it is relative (not only #anchor) in the README of a package published to npm (tools/pack.ts publishable()):
//   on npmjs.com the README is shown without the repo around it, so those use
//   https://github.com/zero-native/zero-native/blob/main/... links.
// Links to this repo on GitHub (blob/main, tree/main) are checked as repo files too. Other web links (https:,
// mailto:, ...) are not fetched. Links inside code spans and fenced code are skipped.
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join, posix, resolve } from "node:path"
import { publishable } from "./pack"

const root = resolve(import.meta.dir, "..")

/** GitHub's id for a heading: lower case, punctuation dropped, spaces to dashes. */
export function headingId(heading: string): string {
  // HTML tags drop out, but not inside a code span: `<Sheet>` is text there, so GitHub's id keeps "sheet".
  return heading
    .split(/(`[^`]*`)/)
    .map((part) => (part.startsWith("`") ? part.slice(1, -1) : part.replace(/<[^>]+>/g, "")))
    .join("")
    .replace(/`/g, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N} _-]/gu, "")
    .replace(/ /g, "-")
}

/** The ids of a markdown file's headings; a repeated heading gets -1, -2, ... as on GitHub. */
export function headingIds(text: string): Set<string> {
  const ids = new Set<string>()
  const seen = new Map<string, number>()
  let fence = false
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    const m = fence ? null : /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line)
    if (!m) continue
    const id = headingId(m[1].replace(/\*\*|__/g, ""))
    const n = seen.get(id) ?? 0
    seen.set(id, n + 1)
    ids.add(n ? `${id}-${n}` : id)
  }
  return ids
}

/** The link targets of a markdown text with their line numbers, outside code. */
export function linksIn(text: string): { line: number; target: string }[] {
  const out: { line: number; target: string }[] = []
  let fence = false
  text.split("\n").forEach((raw, i) => {
    if (/^\s*(```|~~~)/.test(raw)) {
      fence = !fence
      return
    }
    if (fence) return
    const line = raw.replace(/`[^`]*`/g, (s) => " ".repeat(s.length))
    for (const m of line.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|^\s*\[[^\]]+\]:\s*(\S+)/g)) {
      out.push({ line: i + 1, target: m[1] ?? m[2] })
    }
  })
  return out
}

/** Links to this repo on GitHub: checked as files of the repo. */
export const REPO_URL = "https://github.com/zero-native/zero-native/"
const REPO_FILE = /^https:\/\/github\.com\/zero-native\/zero-native\/(?:blob|tree)\/main\/(.*)$/

/**
 * What is wrong with one link from `file` (a path in the repo), or null. `read` gives a repo file's text. `npm`: the
 * file is the README of a package published to npm, where a relative link has no repo to point into.
 */
export function linkProblem(
  file: string,
  target: string,
  exists: (p: string) => boolean,
  read: (p: string) => string | null,
  npm = false,
): string | null {
  if (/^file:/i.test(target)) return "a file: link (a path on one disk)"
  const repoFile = REPO_FILE.exec(target)
  if (repoFile) return linkProblem("", `/${repoFile[1]}`, exists, read)
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null
  if (npm && !target.startsWith("#")) return `a relative link in a README published to npm: use ${REPO_URL}blob/main/...`
  const hash = target.indexOf("#")
  const beforeHash = hash < 0 ? target : target.slice(0, hash)
  const anchor = hash < 0 ? "" : target.slice(hash + 1)
  const q = beforeHash.indexOf("?")
  const pathPart = q < 0 ? beforeHash : beforeHash.slice(0, q)
  const query = q < 0 ? "" : beforeHash.slice(q + 1)
  let p = pathPart
  try {
    p = decodeURIComponent(p)
  } catch {}
  // Repo paths as git writes them (forward slashes), so posix joins: node's join gives backslashes on Windows.
  const to = p === "" ? file : posix.join(p.startsWith("/") ? "" : posix.dirname(file), p).replace(/^\/+/, "")
  if (to.startsWith("..")) return "points outside the repo"
  if (!exists(to)) {
    const colon = /^(.*):\d+(-\d+)?$/.exec(to)
    return colon && exists(colon[1]) ? "ends in :NN, which GitHub can't open: use #LNN" : "no such file"
  }
  if (!anchor) return null
  const text = read(to)
  if (text === null) return null
  const line = /^L(\d+)(-L\d+)?$/.exec(anchor)
  if (line) {
    if (to.endsWith(".md") && !/(^|&)plain=1(&|$)/.test(query)) return `#${anchor} on a .md file: GitHub renders it, so use ?plain=1#${anchor} or a heading`
    return +line[1] > text.split("\n").length ? `#${anchor} is past the end of the file` : null
  }
  if (!to.endsWith(".md")) return null
  return headingIds(text).has(anchor.toLowerCase()) ? null : `no heading #${anchor}`
}

/** The repo's tracked files and every folder above them, with git's spelling (GitHub only serves these). */
export function trackedPaths(files: string[]): { files: Set<string>; all: Set<string> } {
  const all = new Set<string>([""])
  for (const f of files) {
    all.add(f)
    for (let d = posix.dirname(f); d !== "." && !all.has(d); d = posix.dirname(d)) all.add(d)
  }
  return { files: new Set(files), all }
}

/** Every bad link in the repo's tracked markdown files, as "file:line: target (why)". */
export function badLinks(): string[] {
  const listed = execFileSync("git", ["ls-files", "-z"], { cwd: root }).toString().split("\0").filter(Boolean)
  const tracked = trackedPaths(listed)
  const files = listed.filter((f) => f.endsWith(".md"))
  const exists = (p: string) => tracked.all.has(p.replace(/\/+$/, ""))
  const read = (p: string) => (tracked.files.has(p) ? readFileSync(join(root, p), "utf8") : null)
  const npmReadmes = new Set(publishable().map((p) => `${p.dir}/README.md`))
  const out: string[] = []
  for (const file of files) {
    for (const { line, target } of linksIn(readFileSync(join(root, file), "utf8"))) {
      const why = linkProblem(file, target, exists, read, npmReadmes.has(file))
      if (why) out.push(`${file}:${line}: ${target} (${why})`)
    }
  }
  return out
}

if (import.meta.main) {
  const bad = badLinks()
  for (const b of bad) console.log(b)
  console.log(bad.length ? `${bad.length} bad links` : "no bad links")
  process.exit(bad.length ? 1 : 0)
}
