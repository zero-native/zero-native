// Which repo files are pages of the docs site, where they go, and the sidebar. Read by scripts/sync-docs.ts (which
// copies them into src/content/docs/) and by astro.config.mjs (the sidebar). A repo file that isn't listed here
// stays on GitHub only: links to it from a page go to github.com.
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

export const REPO = "https://github.com/zero-native/zero-native"
/** The path the site is served under (GitHub Pages project site). "" once it has its own domain. */
export const BASE = "/zero-native"
export const SITE = "https://zero-native.github.io"

export interface Page {
  /** Repo path of the Markdown source. */
  src: string
  /** URL path under BASE, without slashes at the ends. */
  slug: string
  /** Sidebar label; the page's H1 when left out. */
  label?: string
  /** Platform badges shown under the title. */
  platforms?: string[]
}

export interface Section {
  label: string
  pages: Page[]
  collapsed?: boolean
}


function pluginPages(): Page[] {
  const root = join(import.meta.dirname, "..")
  if (!existsSync(join(root, "plugins"))) return [] // bundled into the site build: only the constants are used
  const out: Page[] = []
  for (const name of readdirSync(join(root, "plugins")).sort()) {
    const dir = join(root, "plugins", name)
    if (!existsSync(join(dir, "README.md")) || !existsSync(join(dir, "package.json"))) continue
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"))
    if (pkg.private) continue
    const zn = pkg.zeroNative ?? {}
    // A plugin with no native code (markdown) runs wherever the app runs.
    const platforms: string[] = zn.platforms ?? ["android", "ios"]
    out.push({ src: `plugins/${name}/README.md`, slug: `plugins/${name}`, label: pkg.name.replace("@zeronative/", ""), platforms })
  }
  return out
}

export const SECTIONS: Section[] = [
  {
    label: "Get started",
    pages: [
      { src: "docs/guides/getting-started.md", slug: "get-started", label: "Installation" },
      { src: "docs/guides/core-concepts.md", slug: "get-started/core-concepts", label: "Core concepts" },
    ],
  },
  {
    label: "Guides",
    pages: [
      { src: "docs/guides/styling-and-layout.md", slug: "guides/styling-and-layout", label: "Styling & layout" },
      { src: "docs/guides/components.md", slug: "guides/components", label: "Components" },
      { src: "docs/guides/navigation.md", slug: "guides/navigation", label: "Navigation" },
      { src: "docs/guides/data-and-networking.md", slug: "guides/data-and-networking", label: "Data & networking" },
      { src: "docs/guides/motion-and-gestures.md", slug: "guides/motion-and-gestures", label: "Motion & gestures" },
      { src: "docs/guides/plugins.md", slug: "guides/plugins", label: "Plugins" },
      { src: "docs/guides/ota-updates.md", slug: "guides/ota-updates", label: "OTA updates" },
      { src: "docs/guides/platform-differences.md", slug: "guides/platform-differences", label: "Platform differences" },
    ],
  },
  {
    label: "Coming from",
    pages: [
      { src: "docs/guides/coming-from-react-native.md", slug: "coming-from/react-native", label: "React Native" },
      { src: "docs/rn-compatibility.md", slug: "coming-from/react-native-api-map", label: "React Native API map" },
      { src: "docs/guides/coming-from-flutter.md", slug: "coming-from/flutter", label: "Flutter" },
    ],
  },
  {
    label: "Reference",
    pages: [
      { src: "docs/components.md", slug: "reference/components", label: "Components" },
      { src: "docs/styling-and-layout.md", slug: "reference/styling-and-layout", label: "Styling rules" },
      { src: "docs/lists.md", slug: "reference/lists", label: "Lists" },
      { src: "docs/fetch.md", slug: "reference/fetch", label: "fetch" },
      { src: "docs/storage.md", slug: "reference/storage", label: "Storage" },
      { src: "docs/svg.md", slug: "reference/svg", label: "SVG" },
      { src: "docs/motion.md", slug: "reference/motion", label: "Motion & gestures" },
      { src: "docs/native-modules.md", slug: "reference/native-modules", label: "Native modules" },
      { src: "docs/startup-and-performance.md", slug: "reference/performance", label: "Startup & performance" },
      { src: "docs/zn-updates-server.md", slug: "reference/updates-server", label: "zn-updates server" },
    ],
  },
  { label: "Plugins", pages: pluginPages(), collapsed: true },
  {
    label: "About",
    pages: [
      { src: "story.md", slug: "about/story", label: "The story" },
      { src: "ARCHITECTURE.md", slug: "about/architecture", label: "How it works" },
      { src: "docs/guides/contributing.md", slug: "about/contributing", label: "Contributing" },
      { src: "docs/adding-components.md", slug: "about/adding-components", label: "Adding a component" },
      { src: "CHANGELOG.md", slug: "releases", label: "Releases" },
    ],
  },
]

export const PAGES: Page[] = SECTIONS.flatMap((s) => s.pages)
