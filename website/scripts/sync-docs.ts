// Copies the repo's Markdown pages (pages.ts) into src/content/docs/ for the site, so the docs keep one source in
// docs/ that reads well on GitHub. Run by `bun run dev` and `bun run build`; src/content/docs/ is not committed.
//
// On the way it:
// - takes the H1 as the page title (and the first paragraph as its description);
// - drops "**Status ..." / "Part of the zero-native spec ..." lines before the first ## (build records);
// - turns links to other pages into site links, and links to any other repo file into github.com links;
// - turns GitHub alerts (> [!NOTE]) into callouts;
// - turns a `<!-- tabs: key -->` block, whose sections are headings, into tabs that remember the reader's pick
//   (all blocks with the same key switch together, on every page):
//
//     <!-- tabs: platform -->
//     #### Android
//     ...
//     #### iOS
//     ...
//     <!-- /tabs -->
import { execFileSync } from "node:child_process"
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { dirname, join, posix } from "node:path"
import { BASE, PAGES, REPO, SECTIONS } from "../pages"

const site = join(import.meta.dir, "..")
const root = join(site, "..")
const out = join(site, "src", "content", "docs")

const bySrc = new Map(PAGES.map((p) => [p.src, p]))

/** Where a link from repo file `from` to `target` should go on the site. */
export function siteLink(from: string, target: string): string {
  if (target.startsWith("#")) return target
  let path = target
  const repoUrl = new RegExp(`^${REPO.replace(/[.]/g, "\\.")}/(?:blob|tree)/main/(.*)$`).exec(target)
  if (repoUrl) path = repoUrl[1]
  else if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return target
  const m = /^([^?#]*)(\?[^#]*)?(#.*)?$/.exec(path)!
  const [, file, query = "", hash = ""] = m
  const resolved = repoUrl ? file : posix.normalize(posix.join(posix.dirname(from), file))
  const page = bySrc.get(resolved)
  if (page && !query) return `${BASE}/${page.slug}/${hash}`
  const full = join(root, resolved)
  const kind = existsSync(full) && statSync(full).isDirectory() ? "tree" : "blob"
  return `${REPO}/${kind}/main/${resolved}${query}${hash}`
}

/** Applies `fn` to each line outside fenced code, with inline code spans kept as they are. */
function mapProse(text: string, fn: (line: string) => string): string {
  let fence = false
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fence = !fence
        return line
      }
      if (fence) return line
      const spans: string[] = []
      const masked = line.replace(/`+[^`]*`+/g, (s) => `\u0000${spans.push(s) - 1}\u0000`)
      return fn(masked).replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)])
    })
    .join("\n")
}

function rewriteLinks(from: string, text: string): string {
  return mapProse(text, (line) =>
    line
      .replace(/\]\(\s*<?([^)\s>]+)>?((?:\s+"[^"]*")?)\s*\)/g, (_, t, title) => `](${siteLink(from, t)}${title})`)
      .replace(/^(\s*\[[^\]]+\]:\s*)(\S+)/, (_, head, t) => head + siteLink(from, t)),
  )
}

const ALERTS: Record<string, string> = { NOTE: "note", TIP: "tip", IMPORTANT: "note", WARNING: "caution", CAUTION: "danger" }

function alerts(text: string): string {
  return text.replace(/^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n((?:>.*\n?)*)/gm, (_, kind, body: string) => {
    const inner = body.replace(/^> ?/gm, "").trimEnd()
    return `:::${ALERTS[kind]}\n${inner}\n:::\n`
  })
}

function tabs(text: string): string {
  return text.replace(/<!-- tabs: ([\w-]+) -->\n([\s\S]*?)<!-- \/tabs -->/g, (_, key, body: string) => {
    const level = /^(#{2,6}) /m.exec(body)?.[1]
    if (!level) return body
    const parts: { label: string; lines: string[] }[] = []
    let fence = false
    for (const line of body.split("\n")) {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      const h = fence ? null : new RegExp(`^${level} (.+)$`).exec(line)
      if (h) parts.push({ label: h[1].trim(), lines: [] })
      else parts.at(-1)?.lines.push(line)
    }
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
    const panes = parts.map((p) => `<div data-tab="${esc(p.label)}">\n\n${p.lines.join("\n").trim()}\n\n</div>`)
    return `<zn-tabs data-key="${esc(key)}">\n${panes.join("\n")}\n</zn-tabs>\n`
  })
}

/** Drops build-record lines (status, spec pointers) from the part before the first ## heading. */
function dropStatus(text: string): string {
  const i = text.search(/^## /m)
  const head = i < 0 ? text : text.slice(0, i)
  const rest = i < 0 ? "" : text.slice(i)
  const kept = head
    .split(/\n{2,}/)
    .filter((para) => !/^(\*\*Status|Part of the zero-native spec)/.test(para.trim()))
    .join("\n\n")
  return kept.trim() + "\n\n" + rest
}

function plain(md: string): string {
  return md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[`*_]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function description(body: string): string | undefined {
  for (const para of body.split(/\n{2,}/)) {
    const p = para.trim()
    if (!p || /^(#|>|\||-|\*\s|```|<|:::|\d+\.)/.test(p)) continue
    const text = plain(p)
    if (text.endsWith(":")) continue // "make it this:" leads into a block; the next paragraph says more
    return text.length > 200 ? text.slice(0, text.lastIndexOf(" ", 197)) + "…" : text
  }
}

function lastChange(src: string): string | undefined {
  try {
    return execFileSync("git", ["log", "-1", "--format=%cI", "--", src], { cwd: root, encoding: "utf8" }).trim() || undefined
  } catch {
    return undefined
  }
}

const yaml = (s: string) => JSON.stringify(s)

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

for (const page of PAGES) {
  const text = readFileSync(join(root, page.src), "utf8").replace(/\r\n/g, "\n")
  const h1 = /^# (.+)\n/m.exec(text)
  const title = plain(h1?.[1] ?? page.label ?? page.slug)
  let body = h1 ? text.slice(h1.index + h1[0].length) : text
  if (page.src.startsWith("docs/") && !page.src.startsWith("docs/guides/")) body = dropStatus(body)
  body = tabs(alerts(rewriteLinks(page.src, body.trim())))
  const fm = [
    `title: ${yaml(title)}`,
    description(body) && `description: ${yaml(description(body)!)}`,
    `editUrl: ${yaml(`${REPO}/edit/main/${page.src}`)}`,
    lastChange(page.src) && `lastUpdated: ${lastChange(page.src)}`,
    page.platforms && `platforms: [${page.platforms.map(yaml).join(", ")}]`,
  ].filter(Boolean)
  const file = join(out, `${page.slug}.md`)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `---\n${fm.join("\n")}\n---\n\n${body}\n`)
}
copyFileSync(join(site, "src", "home.mdx"), join(out, "index.mdx"))
// The page endpoints (llms.txt) are bundled away from pages.ts's folder, so they read the sections from here.
writeFileSync(join(site, "src", "sections.json"), JSON.stringify(SECTIONS, null, 2) + "\n")
console.log(`synced ${PAGES.length} pages into src/content/docs/`)
