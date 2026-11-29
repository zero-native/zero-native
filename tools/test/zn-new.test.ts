import { expect, test } from "bun:test"
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, relative, resolve, sep } from "node:path"
import { className, keepFromBlocks, keepIosBlocks, newApp, PACKAGE_URL, packaged, title, znPaths } from "../zn-new"

const root = resolve(import.meta.dir, "../..")

/** [f] relative to [dir], with "/" on every OS (Windows' relative() gives "\\"). */
const rel = (dir: string, f: string) => relative(dir, f).split(sep).join("/")

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((e) => (statSync(join(dir, e)).isDirectory() ? files(join(dir, e)) : [join(dir, e)]))
}

test("zn new fills every name in templates/app", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "zn-new-")), "my-app")
  const app = newApp(dir, { id: "com.example.myapp" })
  expect(app.name).toBe("my-app")
  const all = files(app.dir)
  for (const f of all) {
    if (f.endsWith(".jar")) continue
    expect({ file: rel(app.dir, f), left: readFileSync(f, "utf8").match(/__[A-Z_]+__|<!-- \/?(ios|zn):/g) }).toEqual({ file: rel(app.dir, f), left: null })
  }
  expect(all.map((f) => rel(app.dir, f))).toContain("android/app/src/main/java/com/example/myapp/MainActivity.kt")
  // gradlew stays executable (NTFS has no exec bit, so not on Windows)
  if (process.platform !== "win32") expect(statSync(join(app.dir, "android/gradlew")).mode & 0o111).not.toBe(0)
  expect(readFileSync(join(app.dir, "ios/CMakeLists.txt"), "utf8")).toContain("add_executable(MyApp MACOSX_BUNDLE")
})

test("the template's Gradle wrapper, properties and plugin versions are the framework's", () => {
  const t = join(root, "templates/app/android")
  const a = join(root, "android")
  for (const f of ["gradlew", "gradlew.bat", "gradle/wrapper/gradle-wrapper.jar", "gradle/wrapper/gradle-wrapper.properties"]) {
    expect({ f, same: Buffer.compare(readFileSync(join(t, f)), readFileSync(join(a, f))) === 0 }).toEqual({ f, same: true })
  }
  expect(readFileSync(join(t, "gradle.properties"), "utf8").startsWith(readFileSync(join(a, "gradle.properties"), "utf8"))).toBe(true)
  const versions = (s: string) => Object.fromEntries([...s.matchAll(/id\("([^"]+)"\) version "([^"]+)"/g)].map((m) => [m[1], m[2]]))
  const framework = versions(readFileSync(join(a, "build.gradle.kts"), "utf8"))
  for (const [id, v] of Object.entries(versions(readFileSync(join(t, "build.gradle.kts"), "utf8")))) expect({ id, v }).toEqual({ id, v: framework[id]! })
})

test("zn new refuses bad names, a folder that isn't empty, and a folder inside zero-native", () => {
  const base = mkdtempSync(join(tmpdir(), "zn-new-"))
  expect(() => newApp(join(base, "a"), { name: "My App" })).toThrow(/app name/)
  expect(() => newApp(join(base, "b"), { id: "myapp" })).toThrow(/id "myapp"/)
  expect(() => newApp(join(root, "examples/x"))).toThrow(/inside zero-native/)
  newApp(join(base, "c"))
  expect(() => newApp(join(base, "c"))).toThrow(/not empty/)
  expect(className("my-app-2")).toBe("MyApp2")
  expect(title("my-app")).toBe("My App")
})

test("the app names zero-native by a relative path when they share a parent, else by its full path", () => {
  if (process.platform === "win32") return
  expect(znPaths("/home/me/code/my-app", "/home/me/code/zero-native")).toEqual({ znDir: "../zero-native", znDirSub: "../../zero-native" })
  expect(znPaths("/home/runner/work/_temp/ci-app", "/home/runner/work/zn/zn")).toEqual({ znDir: "../../zn/zn", znDirSub: "../../../zn/zn" })
  expect(znPaths("/tmp/T/my-app", "/opt/zero-native")).toEqual({ znDir: "/opt/zero-native", znDirSub: "/opt/zero-native" })
})

test("--ios packages: a plain Xcode project on the Swift package, no CMake, every name filled", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "zn-new-")), "pkg-app")
  const app = newApp(dir, { id: "com.example.pkgapp", ios: "packages" })
  expect(app.ios).toBe("packages")
  const all = files(app.dir).map((f) => rel(app.dir, f))
  expect(all).toContain("ios/PkgApp.xcodeproj/project.pbxproj")
  expect(all).toContain("ios/App/AppDelegate.swift")
  expect(all).not.toContain("ios/CMakeLists.txt")
  for (const f of files(app.dir)) {
    if (f.endsWith(".jar")) continue
    const text = readFileSync(f, "utf8")
    expect({ file: rel(app.dir, f), left: text.match(/__[A-Z_]+__|<!-- \/?(ios|zn):/g) }).toEqual({ file: rel(app.dir, f), left: null })
  }
  const pbx = readFileSync(join(app.dir, "ios/PkgApp.xcodeproj/project.pbxproj"), "utf8")
  expect(pbx).toContain("XCLocalSwiftPackageReference")
  expect(pbx).toContain("productName = ZnRuntime;")
  expect(pbx).toContain("PRODUCT_BUNDLE_IDENTIFIER = com.example.pkgapp;")
  expect(readFileSync(join(app.dir, "tools/ios.ts"), "utf8")).toContain("xcodebuild")
  const readme = readFileSync(join(app.dir, "README.md"), "utf8")
  expect(readme).toContain("ios/PkgApp.xcodeproj")
  expect(readme).not.toContain("CMakeLists.txt")
})

test("the default iOS host is still CMake, and its README has no packages text", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "cm-app"))
  expect(app.ios).toBe("cmake")
  expect(files(app.dir).map((f) => rel(app.dir, f))).toContain("ios/CMakeLists.txt")
  const readme = readFileSync(join(app.dir, "README.md"), "utf8")
  expect(readme).toContain("ios/CMakeLists.txt")
  expect(readme).not.toContain(".xcodeproj")
})

test("keepIosBlocks keeps one host's blocks without their markers", () => {
  const t = "a\n<!-- ios:cmake -->\nC\n<!-- /ios:cmake -->\n<!-- ios:packages -->\nP\n<!-- /ios:packages -->\nb\n"
  expect(keepIosBlocks(t, "cmake")).toBe("a\nC\nb\n")
  expect(keepIosBlocks(t, "packages")).toBe("a\nP\nb\n")
  // A Windows checkout (git's autocrlf) has "\r\n"
  const crlf = t.replaceAll("\n", "\r\n")
  expect(keepIosBlocks(crlf, "cmake")).toBe("a\r\nC\r\nb\r\n")
  expect(keepIosBlocks(crlf, "packages")).toBe("a\r\nP\r\nb\r\n")
})

test("zn dev on a real iPhone: both iOS hosts add the Local Network keys to Debug builds only, with one text and type", () => {
  const cmake = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "lan-app"))
  const cm = readFileSync(join(cmake.dir, "ios/CMakeLists.txt"), "utf8")
  expect(cm).toContain('include("${ZN_IOS}/cmake/ZnDev.cmake")')
  expect(cm).toContain('zn_dev_info_plist(LanApp "${CMAKE_CURRENT_SOURCE_DIR}/App/Info.plist")')
  // App Store builds never ask: the app's own Info.plist has none of them.
  for (const plist of [join(cmake.dir, "ios/App/Info.plist"), join(root, "ios/Sample/Info.plist")]) {
    expect(readFileSync(plist, "utf8")).not.toMatch(/NSLocalNetworkUsageDescription|NSBonjourServices|ZNDevHost/)
  }
  const pkg = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "lan-pkg"), { ios: "packages" })
  const pbx = readFileSync(join(pkg.dir, "ios/LanPkg.xcodeproj/project.pbxproj"), "utf8")
  expect(pbx).toContain('[ \\"$CONFIGURATION\\" = \\"Debug\\" ] || exit 0')
  expect(pbx.match(/5B7E2C914D8A3F6E01C2B4D7 \/\* zn dev keys \(Debug\) \*\//g)?.length).toBe(2) // listed and defined
  expect(pbx).toContain('"$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)",') // after Xcode writes the Info.plist
  // One text and one Bonjour type everywhere: the CMake module, the Xcode build phase, the app and the server.
  const module = readFileSync(join(root, "ios/cmake/ZnDev.cmake"), "utf8")
  const text = module.match(/<key>NSLocalNetworkUsageDescription<\/key>[^<]*<string>([^<]+)<\/string>/)?.[1]
  expect(text).toBeTruthy()
  expect(pbx).toContain(`Add :NSLocalNetworkUsageDescription string ${text}`)
  expect(module).toContain("<string>_zn-dev._tcp</string>")
  expect(pbx).toContain("string _zn-dev._tcp")
  expect(readFileSync(join(root, "ios/ZnRuntime/Swift/ZnDevWire.swift"), "utf8")).toContain('bonjourType = "_zn-dev._tcp"')
  expect(readFileSync(join(root, "tools/zn-dev.ts"), "utf8")).toContain("_zn-dev._tcp local")
  // The Mac the build was made on (the app prefers its server), in both hosts.
  expect(module).toContain("<key>ZNDevMac</key>")
  expect(pbx).toContain("Add :ZNDevMac string $mac")
  // zn dev says the app's bundle name (zn-build's --name), so an iPhone knows the server is its app's.
  const scripts = JSON.parse(readFileSync(join(cmake.dir, "package.json"), "utf8")).scripts
  expect(scripts.dev).toContain("--name lan-app")
  expect(scripts["app:js:ios"]).toContain("--name lan-app")
})

// The CMake module on its own (cmake's Makefile generator, no Xcode): what a Debug Info.plist gets.
test.skipIf(!Bun.which("cmake"))("ZnDev.cmake fills in the Debug Info.plist as Release's and merges an app's own Local Network keys", () => {
  const dir = mkdtempSync(join(tmpdir(), "zn-dev-cmake-"))
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n\t<key>V</key>\n\t<string>${MACOSX_BUNDLE_SHORT_VERSION_STRING} $(EXECUTABLE_NAME)</string>\n'
  const plists: Record<string, string> = {
    plain: head,
    own: head + "\t<key>NSLocalNetworkUsageDescription</key>\n\t<string>Mine</string>\n\t<key>NSBonjourServices</key>\n\t<array>\n\t\t<string>_ipp._tcp</string>\n\t</array>\n",
    empty: head + "\t<key>NSBonjourServices</key>\n\t<array/>\n",
    bad: head + "\t<key>ZNDevHost</key>\n\t<string>x</string>\n",
  }
  for (const [name, body] of Object.entries(plists)) writeFileSync(join(dir, `${name}.plist`), body + "</dict>\n</plist>\n")
  writeFileSync(join(dir, "CMakeLists.txt"), [
    "cmake_minimum_required(VERSION 3.20)",
    "project(t NONE)",
    `include("${join(root, "ios/cmake/ZnDev.cmake")}")`,
    "add_custom_target(T)",
    "set_target_properties(T PROPERTIES MACOSX_BUNDLE_SHORT_VERSION_STRING 1.2.3)",
    'zn_dev_info_plist(T "${CMAKE_CURRENT_SOURCE_DIR}/${PLIST}")',
  ].join("\n"))
  const configure = (name: string) =>
    Bun.spawnSync(["cmake", "-S", dir, "-B", join(dir, `b-${name}`), `-DPLIST=${name}.plist`], { stdout: "pipe", stderr: "pipe" })
  const debug = (name: string) => {
    expect(configure(name).exitCode).toBe(0)
    return readFileSync(join(dir, `b-${name}`, "T-Info-Debug.plist"), "utf8")
  }
  const plain = debug("plain")
  expect(plain).toContain("<string>1.2.3 $(EXECUTABLE_NAME)</string>") // ${...} filled in, $(...) left to Xcode
  expect(plain).toContain("<string>Debug builds connect to zn dev on your Mac for live reload.</string>")
  expect(plain).toMatch(/<key>NSBonjourServices<\/key>\s*<array>\s*<string>_zn-dev\._tcp<\/string>\s*<\/array>/)
  expect(plain).toContain("<key>ZNDevHost</key>\n\t<string>$(ZN_DEV_HOST)</string>")
  expect(plain).toMatch(/<key>ZNDevMac<\/key>\n\t<string>[^<]*<\/string>/)
  const own = debug("own")
  expect(own).toContain("<string>Mine</string>")
  expect(own).not.toContain("Debug builds connect")
  expect(own.match(/NSBonjourServices/g)?.length).toBe(1)
  expect(own).toMatch(/<array>\s*<string>_zn-dev\._tcp<\/string>\s*<string>_ipp\._tcp<\/string>\s*<\/array>/)
  expect(debug("empty")).toMatch(/<key>NSBonjourServices<\/key>\s*<array>\s*<string>_zn-dev\._tcp<\/string>\s*<\/array>/)
  const bad = configure("bad")
  expect(bad.exitCode).not.toBe(0)
  expect(bad.stderr.toString()).toContain("has ZNDevHost or ZNDevMac")
}, 60_000)

test("an unknown --ios is refused", () => {
  expect(() => newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "x-app"), { ios: "spm" as never })).toThrow(/cmake or packages/)
})

test("--from npm: exact versions, zn build and zn dev, the Swift package by URL at the exact version, no checkout named", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "pub-app"), { from: "npm", version: "0.1.0", id: "com.example.pubapp" })
  expect(app).toMatchObject({ from: "npm", ios: "packages", version: "0.1.0", znDir: undefined })
  const all = files(app.dir).map((f) => rel(app.dir, f))
  expect(all).toContain(".gitignore")
  expect(all).toContain("ios/PubApp.xcodeproj/project.pbxproj")
  expect(all).not.toContain("ios/CMakeLists.txt")
  // Only the Android host's files may still name a checkout, until its template has zn:npm blocks.
  for (const f of app.notReady) expect(f.startsWith("android/")).toBe(true)
  for (const f of files(app.dir)) {
    const file = rel(app.dir, f)
    if (f.endsWith(".jar") || app.notReady.includes(file)) continue
    expect({ file, left: readFileSync(f, "utf8").match(/__[A-Z_]+__|<!-- \/?(ios|zn):|"link:|\.\.\/zero-native/g) }).toEqual({ file, left: null })
  }
  const pkg = JSON.parse(readFileSync(join(app.dir, "package.json"), "utf8"))
  expect(pkg.dependencies).toEqual({ "@zeronative/core": "0.1.0", "@zeronative/ui": "0.1.0" })
  expect(pkg.devDependencies).toEqual({ "@zeronative/cli": "0.1.0", typescript: "5.9.3" })
  expect(pkg.scripts["app:js"]).toBe("zn build app --name pub-app --assets android/app/src/main/assets")
  expect(pkg.scripts["app:js:ios"]).toBe("zn build app --name pub-app --assets ios/bundle")
  expect(pkg.scripts.dev).toBe("zn dev app --name pub-app")
  // As "\n" on every OS: a Windows checkout with git's autocrlf has the template with "\r\n".
  const pbx = readFileSync(join(app.dir, "ios/PubApp.xcodeproj/project.pbxproj"), "utf8").replaceAll("\r\n", "\n")
  expect(pbx).not.toContain("XCLocalSwiftPackageReference")
  expect(pbx).toContain(`/* XCRemoteSwiftPackageReference "zero-native" */ = {\n\t\t\tisa = XCRemoteSwiftPackageReference;\n\t\t\trepositoryURL = "${PACKAGE_URL}";\n\t\t\trequirement = {\n\t\t\t\tkind = exactVersion;\n\t\t\t\tversion = 0.1.0;\n\t\t\t};`)
  expect(PACKAGE_URL).toBe("https://github.com/zero-native/zero-native.git")
  // The product names its package (a remote one must), and the project lists the package.
  expect(pbx).toContain('isa = XCSwiftPackageProductDependency;\n\t\t\tpackage = 0C3C269E5CA0FDF4924065CB /* XCRemoteSwiftPackageReference "zero-native" */;\n\t\t\tproductName = ZnRuntime;')
  expect(pbx).toContain('packageReferences = (\n\t\t\t\t0C3C269E5CA0FDF4924065CB /* XCRemoteSwiftPackageReference "zero-native" */,\n\t\t\t);')
  const ios = readFileSync(join(app.dir, "tools/ios.ts"), "utf8")
  expect(ios).not.toContain("existsSync")
  expect(ios).toContain("xcodebuild")
  const readme = readFileSync(join(app.dir, "README.md"), "utf8")
  expect(readme).toContain("zero-native 0.1.0")
  expect(readme).toContain("/zero-native/blob/v0.1.0/docs/guides/plugins.md")
  expect(readme).not.toContain("checkout")
  // A test tag in a local clone (tools/test-published-new.ts) is reached through ZN_TEST_SWIFT_PACKAGE_URL / packageUrl.
  const local = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "url-app"), { from: "npm", version: "0.1.0", packageUrl: "file:///tmp/zn/zero-native.git" })
  expect(readFileSync(join(local.dir, "ios/UrlApp.xcodeproj/project.pbxproj"), "utf8")).toContain('repositoryURL = "file:///tmp/zn/zero-native.git";')
})

test("ZN_TEST_SWIFT_PACKAGE_URL: a file:// URL only, and the app says it names it", () => {
  const base = mkdtempSync(join(tmpdir(), "zn-new-"))
  const was = process.env.ZN_TEST_SWIFT_PACKAGE_URL
  try {
    process.env.ZN_TEST_SWIFT_PACKAGE_URL = "https://example.com/zero-native.git"
    expect(() => newApp(join(base, "a"), { from: "npm", version: "0.1.0" })).toThrow(/a file:\/\/ URL only/)
    process.env.ZN_TEST_SWIFT_PACKAGE_URL = "file:///tmp/zn/zero-native.git"
    expect(newApp(join(base, "b"), { from: "npm", version: "0.1.0" }).packageUrl).toBe("file:///tmp/zn/zero-native.git")
    delete process.env.ZN_TEST_SWIFT_PACKAGE_URL
    expect(newApp(join(base, "c"), { from: "npm", version: "0.1.0" }).packageUrl).toBe(PACKAGE_URL)
  } finally {
    if (was === undefined) delete process.env.ZN_TEST_SWIFT_PACKAGE_URL
    else process.env.ZN_TEST_SWIFT_PACKAGE_URL = was
  }
})

test("in a checkout, zn new is the checkout's, even while tools/pack.ts has the templates in tools/templates", () => {
  expect(packaged).toBe(false)
})

test("--from npm refuses the CMake host and a version that was never released, and writes nothing", () => {
  const base = mkdtempSync(join(tmpdir(), "zn-new-"))
  expect(() => newApp(join(base, "a"), { from: "npm", version: "0.1.0", ios: "cmake" })).toThrow(/--ios cmake needs a zero-native checkout/)
  // This checkout's CLI is 0.0.0: never released, so a published app can't name it.
  expect(() => newApp(join(base, "b"), { from: "npm" })).toThrow(/0\.0\.0 isn't a released version/)
  expect(() => newApp(join(base, "c"), { from: "npm", version: "0.1" })).toThrow(/isn't a released version/)
  expect(() => newApp(join(base, "d"), { from: "git" as never })).toThrow(/npm or checkout/)
  expect(readdirSync(base)).toEqual([])
})

test("a checkout app is as before: link: to the checkout, its tools, the local Swift package", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "co-app"), { ios: "packages" })
  expect(app).toMatchObject({ from: "checkout", notReady: [] })
  const pkg = JSON.parse(readFileSync(join(app.dir, "package.json"), "utf8"))
  expect(pkg.dependencies["@zeronative/core"]).toBe(`link:${app.znDir}/packages/core`)
  expect(pkg.devDependencies).toEqual({ typescript: "5.9.3" })
  expect(pkg.scripts["app:js"]).toBe(`bun run ${app.znDir}/tools/zn-build.ts app --name co-app --assets android/app/src/main/assets`)
  const pbx = readFileSync(join(app.dir, "ios/CoApp.xcodeproj/project.pbxproj"), "utf8")
  expect(pbx).not.toContain("XCRemoteSwiftPackageReference")
  expect(pbx).not.toContain("package = ")
  expect(readFileSync(join(app.dir, "tools/ios.ts"), "utf8")).toContain('existsSync(join(zn, "Package.swift"))')
  expect(readFileSync(join(app.dir, "README.md"), "utf8")).not.toMatch(/__ZN_VERSION__|blob\/v/)
})

// Turns on by itself once the Android template has zn:npm blocks (its files are done on the Android side).
const androidReady = files(join(root, "templates/app/android")).some((f) => !f.endsWith(".jar") && readFileSync(f, "utf8").includes("<!-- zn:npm -->"))
test.skipIf(!androidReady)("--from npm: the Android host names no checkout and asks for the runtime at the version", () => {
  const app = newApp(join(mkdtempSync(join(tmpdir(), "zn-new-")), "and-app"), { from: "npm", version: "0.1.0" })
  expect(app.notReady).toEqual([])
  expect(readFileSync(join(app.dir, "android/app/build.gradle.kts"), "utf8")).toContain('implementation("io.github.zero-native:runtime:0.1.0")')
  expect(readFileSync(join(app.dir, "android/settings.gradle.kts"), "utf8")).not.toContain("includeBuild")
  expect(readFileSync(join(app.dir, "android/gradle.properties"), "utf8")).not.toContain("zeroNativeDir")
})

test("keepFromBlocks keeps one mode's blocks without their markers, indented ones too", () => {
  const t = "a\n<!-- zn:checkout -->\nC\n<!-- /zn:checkout -->\n\t\t<!-- zn:npm -->\n\t\tN\n\t\t<!-- /zn:npm -->\nb\n"
  expect(keepFromBlocks(t, "checkout")).toBe("a\nC\nb\n")
  expect(keepFromBlocks(t, "npm")).toBe("a\n\t\tN\nb\n")
  expect(keepFromBlocks(t.replaceAll("\n", "\r\n"), "npm")).toBe("a\r\n\t\tN\r\nb\r\n")
  // An ios block inside a zn block (README.md)
  const both = "<!-- zn:npm -->\n<!-- ios:packages -->\nP\n<!-- /ios:packages -->\n<!-- /zn:npm -->\n"
  expect(keepIosBlocks(keepFromBlocks(both, "npm"), "packages")).toBe("P\n")
  expect(keepIosBlocks(keepFromBlocks(both, "checkout"), "packages")).toBe("")
})

test("keepFromBlocks takes a marker inside a // or # line comment and drops its whole line", () => {
  // A .kts file: the markers are Kotlin comments, so the template stays valid Kotlin.
  const kts = 'a\n    // <!-- zn:checkout -->\n    includeBuild(dir)\n    // <!-- /zn:checkout -->\n    //<!-- zn:npm -->\n    implementation("x:1")\n    //\t<!-- /zn:npm -->\nb\n'
  expect(keepFromBlocks(kts, "checkout")).toBe("a\n    includeBuild(dir)\nb\n")
  expect(keepFromBlocks(kts, "npm")).toBe('a\n    implementation("x:1")\nb\n')
  // A .properties file, CRLF, and one bare marker closing a # one.
  const props = "# <!-- zn:checkout -->\r\nzeroNativeDir=..\r\n<!-- /zn:checkout -->\r\nk=v\r\n"
  expect(keepFromBlocks(props, "npm")).toBe("k=v\r\n")
  expect(keepFromBlocks(props, "checkout")).toBe("zeroNativeDir=..\r\nk=v\r\n")
  // Only a comment start may come before the marker: other text keeps the line (and newApp then refuses it).
  const other = "x = 1 // <!-- zn:npm -->\nN\n// <!-- /zn:npm -->\n"
  expect(keepFromBlocks(other, "checkout")).toBe(other)
  // Nothing may come after the marker.
  const after = "// <!-- zn:npm --> note\nN\n// <!-- /zn:npm -->\n"
  expect(keepFromBlocks(after, "checkout")).toBe(after)
})

test("a zn or ios block with a typo in its close stays whole: it doesn't run on to the next close", () => {
  const typo = "<!-- zn:checkout -->\nC\n<!-- /zn:checkuot -->\n<!-- zn:npm -->\nN\n<!-- /zn:npm -->\n<!-- zn:checkout -->\nC2\n<!-- /zn:checkout -->\n"
  // The broken first block is left (with its markers, for newApp's leftover check); the good blocks still work.
  expect(keepFromBlocks(typo, "npm")).toBe("<!-- zn:checkout -->\nC\n<!-- /zn:checkuot -->\nN\n")
  const ios = "<!-- ios:cmake -->\nX\n<!-- /ios:cmak -->\n<!-- ios:packages -->\nP\n<!-- /ios:packages -->\n"
  expect(keepIosBlocks(ios, "packages")).toBe("<!-- ios:cmake -->\nX\n<!-- /ios:cmak -->\nP\n")
})

test("ios markers in a comment drop their whole line too; indented # and doubled comment starts", () => {
  expect(keepIosBlocks("// <!-- ios:cmake -->\nX\n// <!-- /ios:cmake -->\nb\n", "cmake")).toBe("X\nb\n")
  expect(keepIosBlocks("// <!-- ios:cmake -->\nX\n// <!-- /ios:cmake -->\nb\n", "packages")).toBe("b\n")
  expect(keepFromBlocks("\t# <!-- zn:npm -->\n\tN\n\t# <!-- /zn:npm -->\n", "npm")).toBe("\tN\n")
  // `///` and `##` aren't comment starts the rules take: the lines stay, for newApp's leftover check.
  for (const t of ["/// <!-- zn:npm -->\nN\n/// <!-- /zn:npm -->\n", "## <!-- zn:npm -->\nN\n## <!-- /zn:npm -->\n"]) {
    expect(keepFromBlocks(t, "checkout")).toBe(t)
  }
})
