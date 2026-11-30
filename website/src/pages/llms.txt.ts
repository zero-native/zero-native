// llms.txt (https://llmstxt.org): the site's pages for AI tools, each linking to its Markdown.
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"
import { BASE, SITE } from "../../pages"
import SECTIONS from "../sections.json"

export const GET: APIRoute = async () => {
  const docs = new Map((await getCollection("docs")).map((d) => [d.id, d]))
  const lines = [
    "# zero-native",
    "",
    "> A mobile framework: screens written in TypeScript/TSX are compiled to binary templates plus Hermes bytecode and drawn natively by Jetpack Compose on Android and SwiftUI/UIKit on iOS. Signals, no React at runtime, signed OTA updates. Packages: @zeronative/* on npm.",
    "",
    `The whole site in one file: ${SITE}${BASE}/llms-full.txt`,
  ]
  for (const s of SECTIONS) {
    lines.push("", `## ${s.label}`, "")
    for (const p of s.pages) {
      const d = docs.get(p.slug)
      if (!d) continue
      const desc = d.data.description ? `: ${d.data.description}` : ""
      lines.push(`- [${d.data.title}](${SITE}${BASE}/${p.slug}.md)${desc}`)
    }
  }
  return new Response(lines.join("\n") + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
