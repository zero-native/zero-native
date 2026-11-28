// The GitHub Release notes for a zero-native version (release.yml; repo-only, not in @zeronative/cli): where to get it, the
// four contract numbers an app author needs (docs/publishing-plan.md §6): the registry, the host API, the Hermes
// bytecode format and Hermes; then what changed, from CHANGELOG.md's section for that version.
//
//   bun run tools/release-notes.ts --version 0.1.0 [--bytecode <main.hbc of any built bundle>]
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { HOST_API_VERSION, NATIVE_ONLY_HOST_API } from "../packages/core/src/host-api"
import { REGISTRY_VERSION } from "../packages/template/src/registry"
import { bytecodeVersion } from "./hermesc"
import { hermesPins } from "./check-release"

const root = resolve(import.meta.dir, "..")
const REPO_URL = "https://github.com/zero-native/zero-native"

/**
 * The text of [changelog]'s section for [version]: from its heading (`## 0.1.0`, with anything after the number on that
 * line, such as "(unreleased)" or a date) to the next `## ` heading, trimmed. Null when there is no such section or it
 * is empty.
 */
export function changelogSection(changelog: string, version: string): string | null {
  const lines = changelog.split(/\r?\n/)
  const heading = new RegExp(`^## ${version.replace(/\./g, "\\.")}(\\s|$)`)
  const start = lines.findIndex((l) => heading.test(l))
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => l.startsWith("## "))
  const body = (end < 0 ? rest : rest.slice(0, end)).join("\n").trim()
  return body || null
}

/**
 * [markdown] with its repo-relative links made absolute, at [ref] (the release's tag): a GitHub Release page has no
 * folder to resolve them against. A link goes to the file's page (`blob/`), an image to the file itself (`raw/`), so it
 * still shows. Web links, `#` anchors, `mailto:`, links from the site root and anything in code stay as they are.
 */
export function absoluteLinks(markdown: string, ref: string): string {
  const link = /(!?)\[([^\]\n]*)\]\((?!https?:|#|mailto:|\/)([^)\s]+)\)/g
  const fix = (text: string) =>
    text.replace(link, (_, bang: string, label: string, path: string) =>
      `${bang}[${label}](${REPO_URL}/${bang ? "raw" : "blob"}/${ref}/${path})`)
  let fence = false
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) fence = !fence
      if (fence || /^\s*(```|~~~)/.test(line)) return line
      // Code spans (`...`) stay; the text between them is fixed.
      return line.split(/(`[^`]*`)/).map((part) => (part.startsWith("`") ? part : fix(part))).join("")
    })
    .join("\n")
}

/**
 * [markdown] with its hard-wrapped lines joined, so a paragraph or a list item is one line: GitHub can show every newline
 * of a release body as a line break, as it does in comments. Blank lines, headings, list items, quotes, tables and
 * code blocks stay where they are.
 */
export function unwrapLines(markdown: string): string {
  const out: string[] = []
  let fence = false
  let joinable = false // the last line may take the next one
  for (const line of markdown.split("\n")) {
    const isFence = /^\s*(```|~~~)/.test(line)
    if (isFence) fence = !fence
    if (fence || isFence) {
      out.push(line)
      joinable = false
      continue
    }
    const t = line.trim()
    const starts = t === "" || /^(#|>|\||[-*+]\s|\d+[.)]\s)/.test(t)
    if (joinable && !starts) out[out.length - 1] += ` ${t}`
    else out.push(line)
    joinable = t !== "" && !/^(#|\|)/.test(t)
  }
  return out.join("\n")
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { version: { type: "string" }, bytecode: { type: "string" } } })
  const v = (values.version ?? "").replace(/^v/, "")
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error("--version <x.y.z>")
  const hbc = values.bytecode ?? join(root, "android/sample/src/main/assets/main.hbc")
  const bytecode = await bytecodeVersion(hbc)
  const hermes = hermesPins().fetchScript
  // The number apps of this release say (kHostApiVersion): the bundles' one plus its native-only steps, if any.
  let nativeHostApi = HOST_API_VERSION
  while (NATIVE_ONLY_HOST_API.includes(nativeHostApi + 1)) nativeHostApi++
  const hostApi = nativeHostApi === HOST_API_VERSION ? `${HOST_API_VERSION}` : `${HOST_API_VERSION} (apps say ${nativeHostApi}: a native-only step, bundles still need ${HOST_API_VERSION})`
  // What changed. A missing section only leaves it out: this job runs after npm and Maven have published.
  const changelogFile = join(root, "CHANGELOG.md")
  const section = existsSync(changelogFile) ? changelogSection(readFileSync(changelogFile, "utf8"), v) : null
  if (!section) console.error(`release-notes: CHANGELOG.md has no section for ${v}, so the notes leave it out`)

  // One line per paragraph and list item, so the page can't break the hard-wrapped lines where they are.
  console.log(unwrapLines(`zero-native ${v}.

| | |
|---|---|
| Registry | ${REGISTRY_VERSION} |
| Host API | ${hostApi} |
| Hermes bytecode | ${bytecode} |
| Hermes | ${hermes} |

An OTA bundle runs on an app only when the app has at least this registry and host API and the same bytecode format
(docs/ota.md). A release that raises the registry or the host API needs a new store build of the app.

- npm: \`@zeronative/core@${v}\`, \`@zeronative/ui@${v}\`, \`@zeronative/cli@${v}\` (the \`zn\` command) and the plugins
- Maven Central: \`io.github.zero-native:runtime:${v}\` and \`io.github.zero-native:plugin-<name>:${v}\`
- Swift packages, all at exactly ${v}: \`https://github.com/zero-native/zero-native.git\`, and for Firebase or Lottie
  \`zero-native-firebase\`, \`zero-native-lottie\`
${section ? `\n${absoluteLinks(section, `v${v}`)}\n` : ""}`))
}
