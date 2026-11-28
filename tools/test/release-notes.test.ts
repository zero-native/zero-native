import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { absoluteLinks, changelogSection, unwrapLines } from "../release-notes"

const changelog = `# Changelog

Intro.

## 0.2.0 (unreleased)

- Two.

## 0.1.0 (2026-12-01)

The first release.

### Known issues
- One.

## 0.0.9
- Old.
`

test("a version's section runs from its heading to the next one, whatever follows the number on the heading line", () => {
  expect(changelogSection(changelog, "0.2.0")).toBe("- Two.")
  expect(changelogSection(changelog, "0.1.0")).toBe("The first release.\n\n### Known issues\n- One.")
  expect(changelogSection(changelog, "0.0.9")).toBe("- Old.")
})

test("no section, an empty one, or a version that only starts the same gives null", () => {
  expect(changelogSection(changelog, "0.3.0")).toBeNull()
  expect(changelogSection("## 0.1.0\n\n## 0.0.9\n- Old.", "0.1.0")).toBeNull()
  expect(changelogSection("## 0.1.00\n- Not this.", "0.1.0")).toBeNull()
  expect(changelogSection("## 0x1x0\n- Not this.", "0.1.0")).toBeNull()
})

test("repo links point at the tag; web links, anchors and mailto stay", () => {
  expect(absoluteLinks("[Lists](docs/guides/components.md#5-virtualized-lists)", "v0.1.0")).toBe(
    "[Lists](https://github.com/zero-native/zero-native/blob/v0.1.0/docs/guides/components.md#5-virtualized-lists)",
  )
  const kept = "[a](https://bun.sh) [b](#known-issues) [c](mailto:x@example.com) [d](/zero-native)"
  expect(absoluteLinks(kept, "v0.1.0")).toBe(kept)
})

test("an image points at the file itself; links in code spans and code blocks stay", () => {
  expect(absoluteLinks("![Logo](docs/logo.png) and [Guide](docs/a.md)", "v0.1.0")).toBe(
    "![Logo](https://github.com/zero-native/zero-native/raw/v0.1.0/docs/logo.png) and " +
      "[Guide](https://github.com/zero-native/zero-native/blob/v0.1.0/docs/a.md)",
  )
  const code = "Write `[a](b.md)` here.\n```md\n[c](d.md)\n```\n[e](f.md)"
  expect(absoluteLinks(code, "v1")).toBe(
    "Write `[a](b.md)` here.\n```md\n[c](d.md)\n```\n[e](https://github.com/zero-native/zero-native/blob/v1/f.md)",
  )
})

test("hard-wrapped paragraphs and list items become one line each; headings, tables and code blocks stay", () => {
  const md = [
    "### Known issues",
    "- One that goes",
    "  on here.",
    "- Two.",
    "",
    "A paragraph",
    "(that wraps).",
    "",
    "| a | b |",
    "|---|---|",
    "```",
    "keep",
    "  this",
    "```",
    "1. First",
    "   still first.",
  ].join("\n")
  expect(unwrapLines(md)).toBe(
    [
      "### Known issues",
      "- One that goes on here.",
      "- Two.",
      "",
      "A paragraph (that wraps).",
      "",
      "| a | b |",
      "|---|---|",
      "```",
      "keep",
      "  this",
      "```",
      "1. First still first.",
    ].join("\n"),
  )
})

test("the repo's CHANGELOG.md has a 0.1.0 section, and its links name files that exist", () => {
  const root = join(import.meta.dir, "../..")
  const section = changelogSection(readFileSync(join(root, "CHANGELOG.md"), "utf8"), "0.1.0")
  expect(section).toContain("### Known issues")
  const paths = [...section!.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)].map((m) => m[1]!).filter((p) => !/^https?:/.test(p))
  expect(paths.length).toBeGreaterThan(5)
  for (const p of paths) expect(() => readFileSync(join(root, p))).not.toThrow()
})
