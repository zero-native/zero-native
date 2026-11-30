// Every page of the site in one Markdown file, in sidebar order.
import type { APIRoute } from "astro"
import { getCollection } from "astro:content"
import SECTIONS from "../sections.json"
import { pageMarkdown } from "./[...slug].md"

export const GET: APIRoute = async () => {
  const docs = new Map((await getCollection("docs")).map((d) => [d.id, d]))
  const parts = SECTIONS.flatMap((s) => s.pages).flatMap((p) => (docs.has(p.slug) ? [pageMarkdown(docs.get(p.slug)!)] : []))
  return new Response(parts.join("\n---\n\n"), { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
