// Every page as Markdown (the "Copy page" button, AI tools): /get-started.md and so on.
import type { APIRoute, GetStaticPaths } from "astro"
import { getCollection } from "astro:content"
import { BASE, SITE } from "../../pages"

export const getStaticPaths: GetStaticPaths = async () =>
  (await getCollection("docs")).map((d) => ({ params: { slug: d.id || "index" }, props: { d } }))

/** The page's Markdown with site links made absolute. */
export function pageMarkdown(d: { data: { title: string; description?: string }; body?: string }): string {
  const body = (d.body ?? "")
    .replaceAll(`](${BASE}/`, `](${SITE}${BASE}/`)
    // tabs back to their headings (scripts/sync-docs.ts made them)
    .replace(/<div data-tab="([^"]*)">/g, (_, label) => `#### ${label.replace(/&quot;/g, '"').replace(/&amp;/g, "&")}`)
    .replace(/^<\/?zn-tabs[^>]*>$|^<\/div>$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
  return `# ${d.data.title}\n\n${body.trim()}\n`
}

export const GET: APIRoute = ({ props }) =>
  new Response(pageMarkdown(props.d), { headers: { "Content-Type": "text/markdown; charset=utf-8" } })
