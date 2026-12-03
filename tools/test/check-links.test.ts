import { expect, test } from "bun:test"
import { headingId, headingIds, linkProblem, linksIn, trackedPaths } from "../check-links"

const repo: Record<string, string> = {
  "docs/a.md": "# Title\n\n## 3. Navigation (stack)\n\n## Notes\n\n## Notes\n",
  "packages/core/src/tabs.ts": "line 1\nline 2\nline 3\n",
  "packages/core/README.md": "# @zeronative/core\n\n## API\n",
}
const dirs = new Set(["docs", "packages", "packages/core", "packages/core/src"])
const exists = (p: string) => p in repo || dirs.has(p)
const read = (p: string) => repo[p] ?? null
const problem = (target: string, from = "docs/b.md") => linkProblem(from, target, exists, read)

test("heading ids follow GitHub: lower case, punctuation dropped, spaces to dashes, repeats numbered", () => {
  expect(headingId("3. Navigation (stack)")).toBe("3-navigation-stack")
  expect(headingId("`useTabs` and [links](x.md)")).toBe("usetabs-and-links")
  // A tag inside a code span is text on GitHub; one outside drops out.
  expect(headingId("12. Bottom sheets: `<Sheet>` (built, step 2.5)")).toBe("12-bottom-sheets-sheet-built-step-25")
  expect(headingId("Badges <img src=\"x.svg\"> here")).toBe("badges--here")
  expect([...headingIds(repo["docs/a.md"])]).toEqual(["title", "3-navigation-stack", "notes", "notes-1"])
})

test("links in code spans and fenced code are skipped; reference links are read", () => {
  const text = "see [a](a.md) and `[b](b.md)`\n```\n[c](c.md)\n```\n[d]: ../d.md\n"
  expect(linksIn(text)).toEqual([
    { line: 1, target: "a.md" },
    { line: 5, target: "../d.md" },
  ])
})

test("good links: a file, a folder, a heading, a line in range, a web link", () => {
  for (const t of ["a.md", "../packages/core", "a.md#3-navigation-stack", "a.md#notes-1", "#title", "../packages/core/src/tabs.ts#L3", "https://example.com/x:1"]) {
    expect(problem(t, t.startsWith("#") ? "docs/a.md" : "docs/b.md")).toBeNull()
  }
})

test("bad links are each named", () => {
  expect(problem("after-foundations.md")).toBe("no such file")
  expect(problem("../packages/core/src/tabs.ts:2")).toMatch(/use #LNN/)
  expect(problem("../packages/core/src/tabs.ts#L40")).toMatch(/past the end/)
  expect(problem("a.md#4-bottom-tabs")).toBe("no heading #4-bottom-tabs")
  expect(problem("file:///c:/work/x.md")).toMatch(/file: link/)
  expect(problem("../../outside.md")).toBe("points outside the repo")
})

test("links to this repo on GitHub are checked as repo files", () => {
  const url = "https://github.com/zero-native/zero-native/"
  expect(problem(`${url}blob/main/docs/a.md#notes`)).toBeNull()
  expect(problem(`${url}tree/main/packages/core`)).toBeNull()
  expect(problem(`${url}blob/main/docs/after-foundations.md`)).toBe("no such file")
  expect(problem(`${url}blob/main/packages/core/src/tabs.ts#L9`)).toMatch(/past the end/)
})

test("a README published to npm takes only absolute links and #anchors", () => {
  const npm = (target: string) => linkProblem("packages/core/README.md", target, exists, read, true)
  expect(npm("../../docs/a.md")).toMatch(/published to npm: use https:\/\/github\.com\/zero-native\/zero-native\/blob\/main\//)
  expect(npm("src/tabs.ts")).toMatch(/published to npm/)
  expect(npm("#api")).toBeNull()
  expect(npm("#setup")).toBe("no heading #setup")
  expect(npm("https://github.com/zero-native/zero-native/blob/main/docs/a.md")).toBeNull()
})

test("a line of a .md file opens only with ?plain=1 (GitHub renders the .md)", () => {
  expect(problem("a.md#L3")).toMatch(/on a \.md file: GitHub renders it, so use \?plain=1#L3/)
  expect(problem("a.md?plain=1#L3")).toBeNull()
  expect(problem("a.md?plain=1#L40")).toMatch(/past the end/)
})

test("only tracked paths count, with git's case: an untracked or wrong-case file is missing", () => {
  const t = trackedPaths(["docs/README.md", "packages/core/src/tabs.ts"])
  const has = (p: string) => t.all.has(p)
  expect(["docs", "packages", "packages/core", "packages/core/src", "docs/README.md"].every(has)).toBe(true)
  expect(has("docs/readme.md")).toBe(false)
  expect(has("test-kit/offers-data.json")).toBe(false)
  expect(t.files.has("packages/core")).toBe(false)
  const exists = (p: string) => t.all.has(p.replace(/\/+$/, ""))
  expect(linkProblem("docs/b.md", "readme.md", exists, () => null)).toBe("no such file")
  expect(linkProblem("docs/b.md", "README.md", exists, () => null)).toBeNull()
  expect(linkProblem("docs/b.md", "../packages/core/", exists, () => null)).toBeNull()
})
