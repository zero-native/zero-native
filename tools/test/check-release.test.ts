import { expect, test } from "bun:test"
import { changelogSection, hermesPins, releaseProblems, type HermesPins } from "../check-release"

const pins: HermesPins = {
  fetchScript: "260318099.0.5",
  rootCompiler: "260318099.0.5",
  cliCompiler: "260318099.0.5",
  android: "260318099.0.5",
  packageSwift: "260318099.0.5",
  packageSwiftChecksum: "a".repeat(64),
}
const pkgs = [
  { name: "@zeronative/core", version: "0.1.0", dir: "packages/core" },
  { name: "@zeronative/cli", version: "0.1.0", dir: "tools" },
]
const at = (v: string) => pkgs.map((p) => ({ ...p, version: v }))
const changelog = "# Changelog\n\n## 0.2.0 (unreleased)\n\n- Lists.\n\n## 0.1.0 (2026-12-01)\n\nThe first release.\n"
const noSection = (v: string) => `CHANGELOG.md has no "## ${v}" section with text in it: the release notes take what changed from there`

test("ready when every package has the version, Hermes is one release everywhere and CHANGELOG.md has the version", () => {
  expect(releaseProblems("0.1.0", pkgs, pins, changelog)).toEqual([])
})

test("a package at another version, a Hermes mismatch, zeros for the checksum and a bad version are each named", () => {
  expect(releaseProblems("0.2.0", pkgs, pins, changelog)).toEqual([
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

test("the repo's own Hermes pins agree today", () => {
  const p = hermesPins()
  expect(new Set([p.fetchScript, p.rootCompiler, p.cliCompiler, p.android, p.packageSwift]).size).toBe(1)
  expect(p.packageSwiftChecksum).toMatch(/^[0-9a-f]{64}$/)
})
