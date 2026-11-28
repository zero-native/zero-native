// Checks that the repo is ready to release a version (docs/publishing-plan.md §6, docs/releasing.md). The release
// workflow runs it first, on the tag's version; run it by hand before tagging.
//
//   bun run tools/check-release.ts --version 0.1.0     checks; exits 1 with every problem listed
//   ... --from-tag                                      the run is a pushed tag's (release.yml): 0.0.0 is refused
//   bun run tools/check-release.ts --set 0.1.0         writes 0.1.0 into every published package.json (then commit)
//
// Checks:
// - every package we publish (tools/pack.ts publishable()) has that version. Gradle reads the Android version from
//   packages/core/package.json, so there is no Gradle file to check.
// - Hermes is the same release everywhere: tools/fetch-hermes-apple.ts, hermes-compiler in package.json and
//   tools/package.json, hermes-android in android/runtime/build.gradle.kts, and Package.swift's release url.
// - Package.swift's Hermes checksum is a real one (not the zeros left before the first Hermes release).
// - Not for 0.0.0, the version the packages have before the first release (the dry run's version):
//   - CHANGELOG.md has a section for the version ("## 0.1.0 ..."), with text in it: the GitHub Release takes its notes
//     from there. Its heading is "## 0.1.0 (YYYY-MM-DD)", with the release date: not "(unreleased)" or no date.
//   - Package.swift's Hermes is a signed release, tagged hermes-<Meta's version>-signed.<n> (docs/releasing.md,
//     "Signing"). The unsigned hermes-<version> release stays for the apps that resolved it, but no zero-native
//     version uses it any more.
// - With --from-tag, the version isn't 0.0.0: a tag would publish the placeholder.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { parseArgs } from "node:util"
import { publishable } from "./pack"

const root = resolve(import.meta.dir, "..")
const read = (f: string) => readFileSync(join(root, f), "utf8")

export interface HermesPins {
  fetchScript: string | null
  rootCompiler: string | null
  cliCompiler: string | null
  android: string | null
  /** Meta's version in Package.swift's release tag, without "-signed.<n>" */
  packageSwift: string | null
  /** Package.swift's whole release tag, such as hermes-260318099.0.5-signed.1 */
  packageSwiftTag: string | null
  packageSwiftChecksum: string | null
}

/**
 * A Hermes release tag's parts: hermes-<Meta's version>, unsigned (the first release), or
 * hermes-<Meta's version>-signed.<n> for a signed zip, where n counts that Hermes version's signed releases from 1 (a
 * tag is never moved or reused, so a second signed zip of the same Hermes is .2). Null for any other name.
 */
export function hermesTag(tag: string): { version: string; signed: number | null } | null {
  const m = /^hermes-(\d+\.\d+\.\d+)(?:-signed\.([1-9]\d*))?$/.exec(tag)
  return m ? { version: m[1]!, signed: m[2] ? Number(m[2]) : null } : null
}

/** Where Hermes's version is written, as each file has it now. */
export function hermesPins(file: (f: string) => string = read): HermesPins {
  const m = (re: RegExp, text: string) => re.exec(text)?.[1] ?? null
  const swift = file("Package.swift")
  const tag = m(/releases\/download\/(hermes-[^/]+)\/hermesvm\.xcframework\.zip/, swift)
  return {
    fetchScript: m(/const VERSION = "([^"]+)"/, file("tools/fetch-hermes-apple.ts")),
    rootCompiler: JSON.parse(file("package.json")).devDependencies?.["hermes-compiler"] ?? null,
    cliCompiler: JSON.parse(file("tools/package.json")).dependencies?.["hermes-compiler"] ?? null,
    android: m(/com\.facebook\.hermes:hermes-android:([^"]+)"/, file("android/runtime/build.gradle.kts")),
    // A name that isn't a Hermes tag reads as all of it after "hermes-", so it differs from the other pins.
    packageSwift: tag ? (hermesTag(tag)?.version ?? tag.slice("hermes-".length)) : null,
    packageSwiftTag: tag,
    packageSwiftChecksum: m(/checksum: "([0-9a-f]{64})"/, swift),
  }
}

/** `## <version>` at the start of a line, with anything after the number ("(unreleased)", a date). */
function headingPattern(version: string): RegExp {
  return new RegExp(`^## ${version.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\s|$)`)
}

/**
 * The text of [changelog]'s section for [version]: from its heading (`## 0.1.0`, with anything after the number on that
 * line, such as "(unreleased)" or a date) to the next `## ` heading, trimmed. Null when there is no such section or it
 * is empty.
 */
export function changelogSection(changelog: string, version: string): string | null {
  const lines = changelog.split(/\r?\n/)
  const heading = headingPattern(version)
  const start = lines.findIndex((l) => heading.test(l))
  if (start < 0) return null
  const rest = lines.slice(start + 1)
  const end = rest.findIndex((l) => l.startsWith("## "))
  const body = (end < 0 ? rest : rest.slice(0, end)).join("\n").trim()
  return body || null
}

/** The heading line of [changelog]'s section for [version] (`## 0.1.0 (2026-12-01)`), or null. */
export function changelogHeading(changelog: string, version: string): string | null {
  const heading = headingPattern(version)
  return changelog.split(/\r?\n/).find((l) => heading.test(l))?.trim() ?? null
}

/** True for a real calendar date written YYYY-MM-DD, such as 2026-12-01 (not 2026-13-01 or 2026-2-1). */
function isDate(text: string | undefined): boolean {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const d = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text
}

/** CHANGELOG.md as it is now, or null when there is none. */
export function readChangelog(): string | null {
  const file = join(root, "CHANGELOG.md")
  return existsSync(file) ? readFileSync(file, "utf8") : null
}

/** The version the packages have before the first release. It is never tagged; the dry run checks it. */
export const UNRELEASED = "0.0.0"

/** Every problem with releasing [version] (empty: ready). [fromTag]: the run is a pushed tag's. */
export function releaseProblems(
  version: string,
  packages = publishable(),
  pins = hermesPins(),
  changelog = readChangelog(),
  { fromTag = false } = {},
): string[] {
  const problems: string[] = []
  if (!/^\d+\.\d+\.\d+$/.test(version)) problems.push(`the version must be like 0.1.0, got "${version}"`)
  if (fromTag && version === UNRELEASED) {
    problems.push(`a tag can't release ${UNRELEASED}, the version before the first release: --set the version, commit, and tag that commit`)
  }
  for (const p of packages) if (p.version !== version) problems.push(`${p.name} (${p.dir}/package.json) is ${p.version}, not ${version}`)
  const named: [string, string | null][] = [
    ["tools/fetch-hermes-apple.ts VERSION", pins.fetchScript],
    ["package.json hermes-compiler", pins.rootCompiler],
    ["tools/package.json hermes-compiler", pins.cliCompiler],
    ["android/runtime/build.gradle.kts hermes-android", pins.android],
    ["Package.swift's Hermes release", pins.packageSwift],
  ]
  for (const [where, v] of named) if (!v) problems.push(`no Hermes version found in ${where}`)
  const versions = new Set(named.map(([, v]) => v).filter(Boolean))
  if (versions.size > 1) problems.push(`Hermes differs: ${named.map(([w, v]) => `${w} = ${v}`).join("; ")}`)
  if (!pins.packageSwiftChecksum || /^0+$/.test(pins.packageSwiftChecksum)) {
    problems.push("Package.swift has no real Hermes checksum: run the Hermes release first (docs/releasing.md)")
  }
  if (version !== UNRELEASED) {
    if (pins.packageSwiftTag && hermesTag(pins.packageSwiftTag)?.signed == null) {
      problems.push(
        `Package.swift's Hermes release ${pins.packageSwiftTag} is not a signed one (hermes-<version>-signed.<n>): ` +
          `run the Hermes release and put its url and checksum in Package.swift (docs/releasing.md, "Signing")`,
      )
    }
    if (!changelogSection(changelog ?? "", version)) {
      problems.push(`CHANGELOG.md has no "## ${version}" section with text in it: the release notes take what changed from there`)
    } else {
      const heading = changelogHeading(changelog!, version)!
      const fix = `make it "## ${version} (YYYY-MM-DD)", with the release date`
      if (/unreleased/i.test(heading)) {
        problems.push(`CHANGELOG.md's heading "${heading}" still says unreleased: ${fix}`)
      } else if (!isDate(heading.slice(`## ${version}`.length).trim().match(/^\((.*)\)$/)?.[1])) {
        problems.push(`CHANGELOG.md's heading "${heading}" has no release date: ${fix}`)
      }
    }
  }
  return problems
}

/** Writes [version] into every published package.json. Internal `workspace:*` ranges stay: packing turns them exact. */
export function setVersion(version: string): string[] {
  const changed: string[] = []
  for (const p of publishable()) {
    const file = join(root, p.dir, "package.json")
    const text = readFileSync(file, "utf8")
    const next = text.replace(/("version":\s*")[^"]*(")/, `$1${version}$2`)
    if (next !== text) {
      writeFileSync(file, next)
      changed.push(`${p.dir}/package.json`)
    }
  }
  return changed
}

if (import.meta.main) {
  const { values } = parseArgs({
    options: { version: { type: "string" }, set: { type: "string" }, "from-tag": { type: "boolean" } },
  })
  if (values.set) {
    if (!/^\d+\.\d+\.\d+$/.test(values.set)) throw new Error(`--set must be like 0.1.0, got "${values.set}"`)
    const changed = setVersion(values.set)
    console.log(`${values.set} in ${changed.length} package.json files${changed.length ? ":\n  " + changed.join("\n  ") : ""}`)
    process.exit(0)
  }
  const version = (values.version ?? "").replace(/^v/, "")
  if (!version) {
    console.error("usage: bun run tools/check-release.ts --version <x.y.z> [--from-tag]   (or --set <x.y.z>)")
    process.exit(1)
  }
  const problems = releaseProblems(version, undefined, undefined, undefined, { fromTag: values["from-tag"] })
  if (problems.length) {
    console.error(`✗ not ready to release ${version}:`)
    for (const p of problems) console.error(`  - ${p}`)
    process.exit(1)
  }
  const pins = hermesPins()
  console.log(
    `✓ ready to release ${version}: ${publishable().length} packages at ${version}, Hermes ${pins.fetchScript} everywhere ` +
      `(${pins.packageSwiftTag})`,
  )
}
