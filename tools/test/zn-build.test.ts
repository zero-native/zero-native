import { expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { newApp } from "../zn-new"
import { appRoot, versionProblems } from "../zn-build"

const write = (f: string, text: string) => {
  mkdirSync(join(f, ".."), { recursive: true })
  writeFileSync(f, text)
}

test("zn build's version check: a published app made by zn new is fine at its version, and every other place is named", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-build-")), "ver-app"), { from: "npm", version: "0.1.0" })
  expect(appRoot(join(app.dir, "app"))).toBe(app.dir)
  expect(versionProblems(app.dir, "0.1.0")).toEqual([])
  // The zn running is another version: every place says so.
  expect(versionProblems(app.dir, "0.2.0")).toEqual([
    'package.json: @zeronative/core is "0.1.0"',
    'package.json: @zeronative/ui is "0.1.0"',
    'package.json: @zeronative/cli is "0.1.0"',
    "ios/VerApp.xcodeproj: the zero-native package is 0.1.0",
    // The Android host names the runtime at the version (A135). Its commented plugin example is not a dependency.
    "android/app/build.gradle.kts: io.github.zero-native:runtime is 0.1.0",
  ])
  expect(readFileSync(join(app.dir, "android/app/build.gradle.kts"), "utf8")).toMatch(/^\s*\/\/.*"io\.github\.zero-native:plugin-location:0\.1\.0"/m)
  // A plugin added without --exact, one installed at another version, a plugin package in Xcode at another version
  // or a range, and Gradle coordinates.
  const pkgFile = join(app.dir, "package.json")
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8"))
  pkg.dependencies["@zeronative/location"] = "^0.1.0"
  writeFileSync(pkgFile, JSON.stringify(pkg))
  write(join(app.dir, "node_modules/@zeronative/ui/package.json"), JSON.stringify({ name: "@zeronative/ui", version: "0.1.1" }))
  const pbxFile = join(app.dir, "ios/VerApp.xcodeproj/project.pbxproj")
  const pbx = readFileSync(pbxFile, "utf8")
  writeFileSync(pbxFile, pbx.replace("/* End XCRemoteSwiftPackageReference section */", `		AA /* XCRemoteSwiftPackageReference "zero-native-firebase" */ = {
			isa = XCRemoteSwiftPackageReference;
			repositoryURL = "https://github.com/zero-native/zero-native-firebase";
			requirement = {
				kind = upToNextMajorVersion;
				minimumVersion = 0.1.0;
			};
		};
		BB /* XCRemoteSwiftPackageReference "zero-native-lottie" */ = {
			isa = XCRemoteSwiftPackageReference;
			repositoryURL = "https://github.com/zero-native/zero-native-lottie.git";
			requirement = {
				kind = exactVersion;
				version = 0.0.9;
			};
		};
		CC /* XCRemoteSwiftPackageReference "other" */ = {
			isa = XCRemoteSwiftPackageReference;
			repositoryURL = "https://github.com/someone/other.git";
			requirement = {
				kind = exactVersion;
				version = 9.9.9;
			};
		};
/* End XCRemoteSwiftPackageReference section */`))
  write(join(app.dir, "android/app/build.gradle.kts"), [
    'implementation("io.github.zero-native:runtime:0.1.0")',
    'implementation("io.github.zero-native:plugin-location:0.0.9")',
    'implementation("io.github.zero-native:plugin-media")',
  ].join("\n"))
  expect(versionProblems(app.dir, "0.1.0")).toEqual([
    "node_modules: @zeronative/ui 0.1.1 is installed",
    'package.json: @zeronative/location is "^0.1.0"',
    "ios/VerApp.xcodeproj: the zero-native-firebase package is upToNextMajorVersion",
    "ios/VerApp.xcodeproj: the zero-native-lottie package is 0.0.9",
    "android/app/build.gradle.kts: io.github.zero-native:plugin-location is 0.0.9",
  ])
})

test("zn build's version check leaves an app on a checkout alone (link: and workspace: ranges)", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-build-")), "co-app"), { ios: "packages" })
  expect(versionProblems(app.dir, "0.1.0")).toEqual([])
  const dir = mkdtempSync(join(tmpdir(), "zn-build-"))
  write(join(dir, "package.json"), JSON.stringify({ dependencies: { "@zeronative/core": "workspace:*", fflate: "0.8.2" } }))
  expect(versionProblems(dir, "0.0.0")).toEqual([])
})
