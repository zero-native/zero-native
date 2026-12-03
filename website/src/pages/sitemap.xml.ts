// sitemap.xml: the name search engines and people try first. Starlight already writes the full list as
// sitemap-index.xml (→ sitemap-0.xml) because the site has a `site` URL; this points to the same list, so both names
// work. A robots.txt can't announce it: robots.txt is read only at the domain's root (zero-native.github.io), not under
// /zero-native/.
import type { APIRoute } from "astro"
import { BASE, SITE } from "../../pages"

export const GET: APIRoute = () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${SITE}${BASE}/sitemap-0.xml</loc></sitemap>
</sitemapindex>
`
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8" } })
}
