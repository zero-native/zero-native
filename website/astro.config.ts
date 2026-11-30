import starlight from "@astrojs/starlight"
import { defineConfig } from "astro/config"
import { BASE, REPO, SECTIONS, SITE } from "./pages"

export default defineConfig({
  site: SITE,
  base: BASE,
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "zero-native",
      description: "TSX screens, drawn natively by Jetpack Compose on Android and SwiftUI on iOS. Signals, Hermes, OTA updates.",
      logo: { light: "./src/assets/mark-light.svg", dark: "./src/assets/mark-dark.svg" },
      favicon: "/favicon.svg",
      social: [{ icon: "github", label: "GitHub", href: REPO }],
      customCss: ["./src/styles/theme.css"],
      components: { PageTitle: "./src/components/PageTitle.astro" },
      lastUpdated: false, // each page's date comes from its source file in the repo (scripts/sync-docs.ts)
      pagination: true,
      expressiveCode: { themes: ["github-dark-default", "github-light-default"] },
      head: [
        { tag: "link", attrs: { rel: "icon", href: `${BASE}/favicon.ico`, sizes: "32x32" } },
        { tag: "link", attrs: { rel: "apple-touch-icon", href: `${BASE}/brand/icon-180.png` } },
        { tag: "meta", attrs: { property: "og:image", content: `${SITE}${BASE}/brand/social-card.png` } },
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
        { tag: "script", attrs: { type: "module", src: `${BASE}/zn-tabs.js` } },
      ],
      sidebar: SECTIONS.map((s) => ({
        label: s.label,
        collapsed: s.collapsed ?? false,
        items: s.pages.map((p) => (p.label ? { label: p.label, slug: p.slug } : { slug: p.slug })),
      })),
    }),
  ],
})
