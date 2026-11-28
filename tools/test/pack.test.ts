import { expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { notExecutable, packProblems, publishable, templateFiles } from "../pack"

test("the packages we publish: all under @zeronative, one version, dependencies before what uses them", () => {
  const list = publishable()
  const names = list.map((p) => p.name)
  expect(names.length).toBe(25)
  expect(names.every((n) => n.startsWith("@zeronative/"))).toBe(true)
  expect(new Set(list.map((p) => p.version)).size).toBe(1)
  for (const kept of ["@zeronative/device-test", "@zeronative/updates-server", "@zeronative/example-sample"]) expect(names).not.toContain(kept)
  const at = (n: string) => names.indexOf(n)
  expect(at("@zeronative/core")).toBeLessThan(at("@zeronative/template"))
  expect(at("@zeronative/template")).toBeLessThan(at("@zeronative/compiler"))
  expect(at("@zeronative/notifications")).toBeLessThan(at("@zeronative/firebase-messaging"))
  expect(at("@zeronative/compiler")).toBeLessThan(at("@zeronative/cli"))
})

test("a packed package.json with a workspace range, a test file or a missing main is refused", () => {
  const ok = { main: "src/index.ts", dependencies: { "@zeronative/core": "0.1.0" } }
  const files = ["package.json", "LICENSE", "NOTICE", "src/index.ts"]
  expect(packProblems(ok, files)).toEqual([])
  expect(packProblems({ ...ok, peerDependencies: { "@zeronative/ui": "workspace:*" } }, files)).toEqual(['peerDependencies @zeronative/ui: "workspace:*"'])
  expect(packProblems(ok, [...files, "src/a.test.ts"])).toEqual(["a test file: src/a.test.ts"])
  expect(packProblems({ bin: { zn: "zn.ts" } }, files)).toEqual(["zn.ts is not in the package"])
  expect(packProblems(ok, ["package.json", "src/index.ts"])).toEqual(["no LICENSE", "no NOTICE"])
})

test("@zeronative/cli carries zn new's templates: the files git has, .gitignore as gitignore, gradlew executable", () => {
  const t = templateFiles()
  const to = t.map((f) => f.to)
  for (const f of [
    "templates/app/package.json",
    "templates/app/gitignore",
    "templates/app/android/gradlew",
    "templates/app/android/gradle/wrapper/gradle-wrapper.jar",
    "templates/app-ios-packages/ios/__APP_CLASS__.xcodeproj/project.pbxproj",
    "templates/app-ios-packages/tools/ios.ts",
  ]) expect(to).toContain(f)
  expect(to.some((f) => /(^|\/)\.gitignore$/.test(f))).toBe(false)
  expect(t.find((f) => f.to === "templates/app/gitignore")!.from).toBe("templates/app/.gitignore")
  expect(t.filter((f) => f.executable).map((f) => f.to)).toEqual(["templates/app/android/gradlew"])
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, "../package.json"), "utf8"))
  expect(pkg.files).toContain("zn-new.ts")
  expect(pkg.files).toContain("templates")
})

test("a packed CLI without a template file, with a .gitignore in it, or with gradlew not executable is refused", () => {
  const files = ["package.json", "LICENSE", "NOTICE", "zn.ts", "templates/app/gitignore"]
  const pkg = { bin: { zn: "zn.ts" } }
  expect(packProblems(pkg, files, ["templates/app/gitignore"])).toEqual([])
  expect(packProblems(pkg, files, ["templates/app/android/gradlew"])).toEqual(["templates/app/android/gradlew is not in the package"])
  expect(packProblems(pkg, [...files, "templates/app/.gitignore"])).toEqual(["a template dotfile npm mishandles: templates/app/.gitignore"])
  // A file or folder `files` names must be there (firebase-app's firebase.gradle.kts, the CLI's templates).
  expect(packProblems({ ...pkg, files: ["zn.ts", "templates", "!x/*.ts"] }, files)).toEqual([])
  expect(packProblems({ ...pkg, files: ["zn.ts", "firebase.gradle.kts", "src"] }, files)).toEqual(['firebase.gradle.kts (in "files") is not in the package', 'src (in "files") is not in the package'])
  const listing = [
    "-rwxr-xr-x  0 0      0        8654 Oct 26  1985 package/templates/app/android/gradlew",
    "-rw-r--r--  0 0      0        2995 Oct 26  1985 package/templates/app/android/gradlew.bat",
  ].join("\n")
  expect(notExecutable(listing, ["templates/app/android/gradlew"])).toEqual([])
  expect(notExecutable(listing, ["templates/app/android/gradlew.bat", "templates/app/missing"])).toEqual(["templates/app/android/gradlew.bat", "templates/app/missing"])
})
