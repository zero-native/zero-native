# The docs website

The zero-native docs site, made with [Astro Starlight](https://starlight.astro.build). Its pages are the Markdown
files in [`docs/`](../docs) and a few others (README-like files, plugin READMEs, the changelog), listed in
[`pages.ts`](pages.ts) with the sidebar. Edit the docs there, not here: `scripts/sync-docs.ts` copies them into
`src/content/docs/` (not committed) on every build. The home page is [`src/home.mdx`](src/home.mdx).

```bash
cd website
bun install
bun run dev            # http://localhost:4321/zero-native/ (search works only in a build)
bun run build          # dist/, with the search index
bun run preview        # serves dist/
bun run check:links    # after a build: every link between pages opens
```

What the build does to a page (`scripts/sync-docs.ts`): the H1 becomes the title, links to other pages become site
links and links to any other repo file go to GitHub, `> [!NOTE]` becomes a callout, and a block like this becomes
tabs that remember the reader's pick on every page:

```md
<!-- tabs: platform -->
#### Android
...
#### iOS
...
<!-- /tabs -->
```

A page also comes as Markdown (`/zero-native/get-started.md`, the "Copy page" button), and `/llms.txt` and
`/llms-full.txt` list them for AI tools.

The icon is in `public/brand/` (SVG sources; `bun run brand` makes the PNGs and `favicon.ico`).
`.github/workflows/docs.yml` builds the site on PRs and deploys it to GitHub Pages from `main` once the repository
variable `DOCS_DEPLOY` is `true`.
