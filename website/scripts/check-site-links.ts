// Checks the built site (dist/): every link to a page of the site opens, and its #anchor is an id on that page.
// The Markdown links in docs/ are checked by `bun run check:links` at the repo root; this checks what the site
// build made of them (scripts/sync-docs.ts rewrites them).
//
//   bun run check:links    (in website/, after `bun run build`) exits 1 if a link is bad
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { BASE } from "../pages"

const dist = join(import.meta.dir, "..", "dist")

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return name === "pagefind" || name === "_astro" ? [] : htmlFiles(p)
    return name.endsWith(".html") ? [p] : []
  })
}

const ids = new Map<string, Set<string>>()
function idsOf(file: string): Set<string> {
  if (!ids.has(file)) ids.set(file, new Set([...readFileSync(file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])))
  return ids.get(file)!
}

/** The file a site path is served from, or null. */
function fileFor(path: string): string | null {
  const rel = decodeURIComponent(path.slice(BASE.length))
  for (const f of [join(dist, rel), join(dist, rel, "index.html")]) if (existsSync(f) && statSync(f).isFile()) return f
  return null
}

const bad: string[] = []
for (const file of htmlFiles(dist)) {
  const html = readFileSync(file, "utf8")
  for (const [, href] of html.matchAll(/\shref="([^"]+)"/g)) {
    const url = href.replace(/&amp;/g, "&")
    if (!url.startsWith(`${BASE}/`) && !url.startsWith("#")) continue
    const [path, hash] = url.startsWith("#") ? ["", url.slice(1)] : url.split("#")
    const target = path ? fileFor(path.split("?")[0]) : file
    const where = file.slice(dist.length)
    if (!target) bad.push(`${where}: ${url} (no such page)`)
    else if (hash && target.endsWith(".html") && !idsOf(target).has(decodeURIComponent(hash))) bad.push(`${where}: ${url} (no #${hash} on that page)`)
  }
}
if (bad.length) {
  console.log(bad.join("\n"))
  console.log(`\n${bad.length} bad link(s)`)
  process.exit(1)
}
console.log("no bad links in the built site")
