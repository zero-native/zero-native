import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { changelogHeading, changelogSection, hermesPins, hermesTag, releaseProblems, type HermesPins } from "../check-release"

const pins: HermesPins = {
  fetchScript: "260318099.0.5",
  rootCompiler: "260318099.0.5",
  cliCompiler: "260318099.0.5",
  android: "260318099.0.5",
  packageSwift: "260318099.0.5",
  packageSwiftTag: "hermes-260318099.0.5-signed.1",
  packageSwiftChecksum: "a".repeat(64),
}
const pkgs = [
  { name: "@zeronative/core", version: "0.1.0", dir: "packages/core" },
  { name: "@zeronative/cli", version: "0.1.0", dir: "tools" },
]
const at = (v: string) => pkgs.map((p) => ({ ...p, version: v }))
const changelog = "# Changelog\n\n## 0.2.0 (unreleased)\n\n- Lists.\n\n## 0.1.0 (2026-12-01)\n\nThe first release.\n"
const dated = changelog.replace("0.2.0 (unreleased)", "0.2.0 (2027-01-04)")
const noSection = (v: string) => `CHANGELOG.md has no "## ${v}" section with text in it: the release notes take what changed from there`

test("ready when every package has the version, Hermes is one signed release everywhere and CHANGELOG.md has the version", () => {
  expect(releaseProblems("0.1.0", pkgs, pins, changelog)).toEqual([])
})

test("a package at another version, a Hermes mismatch, zeros for the checksum and a bad version are each named", () => {
  expect(releaseProblems("0.2.0", pkgs, pins, dated)).toEqual([
    "@zeronative/core (packages/core/package.json) is 0.1.0, not 0.2.0",
    "@zeronative/cli (tools/package.json) is 0.1.0, not 0.2.0",
  ])
  expect(releaseProblems("0.1.0", pkgs, { ...pins, android: "260318099.0.8" }, changelog)[0]).toMatch(/^Hermes differs: .*hermes-android = 260318099\.0\.8/)
  expect(releaseProblems("0.1.0", pkgs, { ...pins, packageSwiftChecksum: "0".repeat(64) }, changelog)).toEqual([
    "Package.swift has no real Hermes checksum: run the Hermes release first (docs/releasing.md)",
  ])
  expect(releaseProblems("v0.1", pkgs, pins, changelog)[0]).toMatch(/like 0\.1\.0/)
})

test("a release needs CHANGELOG.md's section for its version, with text in it; the dry run's 0.0.0 doesn't", () => {
  expect(releaseProblems("0.3.0", at("0.3.0"), pins, changelog)).toEqual([noSection("0.3.0")])
  expect(releaseProblems("0.1.0", pkgs, pins, null)).toEqual([noSection("0.1.0")])
  // A heading with nothing under it doesn't count, nor a heading of another version that starts the same
  expect(releaseProblems("0.1.0", pkgs, pins, "## 0.1.0 (unreleased)\n\n## 0.0.9\n- x\n")).toEqual([noSection("0.1.0")])
  expect(releaseProblems("0.1.0", pkgs, pins, "## 0.1.0.1\n- x\n\n## 0.1.01\n- y\n")).toEqual([noSection("0.1.0")])
  expect(changelogSection(changelog, "0.2.0")).toBe("- Lists.")
  expect(releaseProblems("0.0.0", at("0.0.0"), pins, null)).toEqual([])
  // A tag the workflow lets through (v*.*.*) with regex characters in it is a bad version, not a crash
  expect(releaseProblems("1.2.3-rc(1", pkgs, pins, changelog)).toEqual([
    'the version must be like 0.1.0, got "1.2.3-rc(1"',
    "@zeronative/core (packages/core/package.json) is 0.1.0, not 1.2.3-rc(1",
    "@zeronative/cli (tools/package.json) is 0.1.0, not 1.2.3-rc(1",
    noSection("1.2.3-rc(1"),
  ])
})

test("a release's CHANGELOG heading has the release date, not unreleased; 0.0.0 is never asked", () => {
  expect(releaseProblems("0.2.0", at("0.2.0"), pins, changelog)).toEqual([
    `CHANGELOG.md's heading "## 0.2.0 (unreleased)" still says unreleased: make it "## 0.2.0 (YYYY-MM-DD)", with the release date`,
  ])
  expect(releaseProblems("0.2.0", at("0.2.0"), pins, changelog.replace("(unreleased)", "(Unreleased)"))[0]).toMatch(/still says unreleased/)
  expect(releaseProblems("0.2.0", at("0.2.0"), pins, dated)).toEqual([])
  // No date, something else in the brackets, or a date that isn't one
  const undated = ["0.2.0", "0.2.0 (soon)", "0.2.0 (TBD)", "0.2.0 (2027-1-4)", "0.2.0 (2027-13-04)", "0.2.0 (2027-02-30)"]
  for (const h of [...undated, "0.2.0 2027-01-04"]) {
    expect(releaseProblems("0.2.0", at("0.2.0"), pins, changelog.replace("0.2.0 (unreleased)", h))).toEqual([
      `CHANGELOG.md's heading "## ${h}" has no release date: make it "## 0.2.0 (YYYY-MM-DD)", with the release date`,
    ])
  }
  const spaced = changelog.replace("0.2.0 (unreleased)", "0.2.0 (2027-01-04)  ")
  expect(releaseProblems("0.2.0", at("0.2.0"), pins, spaced)).toEqual([])
  expect(releaseProblems("0.0.0", at("0.0.0"), pins, "## 0.0.0 (unreleased)\n- x\n")).toEqual([])
  expect(changelogHeading(changelog, "0.1.0")).toBe("## 0.1.0 (2026-12-01)")
  expect(changelogHeading("## 0.1.00\n## 0x1x0", "0.1.0")).toBeNull()
})

test("Hermes tags: Meta's version, signed or not; any other name is null", () => {
  expect(hermesTag("hermes-260318099.0.5")).toEqual({ version: "260318099.0.5", signed: null })
  expect(hermesTag("hermes-260318099.0.5-signed.1")).toEqual({ version: "260318099.0.5", signed: 1 })
  expect(hermesTag("hermes-260318099.0.5-signed.12")).toEqual({ version: "260318099.0.5", signed: 12 })
  for (const t of ["hermes-260318099.0.5-signed", "hermes-260318099.0.5-signed.0", "hermes-260318099.0.5-rc.1", "v0.1.0"]) {
    expect(hermesTag(t)).toBeNull()
  }
})

test("Package.swift's Meta version is read without -signed.<n>; another suffix reads as a different version", () => {
  const files = (tag: string) => (f: string) =>
    ({
      "Package.swift":
        `url: "https://github.com/zero-native/zero-native/releases/download/${tag}/hermesvm.xcframework.zip",\n` +
        `checksum: "${"b".repeat(64)}")`,
      "tools/fetch-hermes-apple.ts": 'const VERSION = "260318099.0.5"',
      "package.json": '{"devDependencies":{"hermes-compiler":"260318099.0.5"}}',
      "tools/package.json": '{"dependencies":{"hermes-compiler":"260318099.0.5"}}',
      "android/runtime/build.gradle.kts": '"com.facebook.hermes:hermes-android:260318099.0.5"',
    })[f]!
  const signed = hermesPins(files("hermes-260318099.0.5-signed.2"))
  expect(signed.packageSwift).toBe("260318099.0.5")
  expect(signed.packageSwiftTag).toBe("hermes-260318099.0.5-signed.2")
  expect(releaseProblems("0.1.0", pkgs, signed, changelog)).toEqual([])
  const other = hermesPins(files("hermes-260318099.0.5-rc"))
  expect(other.packageSwift).toBe("260318099.0.5-rc")
  expect(releaseProblems("0.1.0", pkgs, other, changelog).join("\n")).toMatch(/Hermes differs: .*Package\.swift's Hermes release = 260318099\.0\.5-rc/)
})

test("a real version needs a signed Hermes in Package.swift; the dry run's 0.0.0 doesn't", () => {
  const unsigned = { ...pins, packageSwiftTag: "hermes-260318099.0.5" }
  expect(releaseProblems("0.1.0", pkgs, unsigned, changelog)).toEqual([
    "Package.swift's Hermes release hermes-260318099.0.5 is not a signed one (hermes-<version>-signed.<n>): run the " +
      `Hermes release and put its url and checksum in Package.swift (docs/releasing.md, "Signing")`,
  ])
  expect(releaseProblems("0.0.0", at("0.0.0"), unsigned, null)).toEqual([])
})

test("a pushed tag never releases 0.0.0; any other version from a tag is checked as usual", () => {
  expect(releaseProblems("0.0.0", at("0.0.0"), pins, changelog, { fromTag: true })).toEqual([
    "a tag can't release 0.0.0, the version before the first release: --set the version, commit, and tag that commit",
  ])
  expect(releaseProblems("0.1.0", pkgs, pins, changelog, { fromTag: true })).toEqual([])
})

test("the repo's own Hermes pins agree today, and the dry run's 0.0.0 passes", () => {
  const p = hermesPins()
  expect(new Set([p.fetchScript, p.rootCompiler, p.cliCompiler, p.android, p.packageSwift]).size).toBe(1)
  expect(p.packageSwiftChecksum).toMatch(/^[0-9a-f]{64}$/)
  expect(hermesTag(p.packageSwiftTag!)?.version).toBe(p.fetchScript!)
  const version = JSON.parse(readFileSync(join(import.meta.dir, "../../packages/core/package.json"), "utf8")).version
  if (version === "0.0.0") expect(releaseProblems("0.0.0")).toEqual([])
})
