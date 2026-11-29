// swift-tools-version: 6.0
// zero-native for iOS as a Swift package (docs/publishing-plan.md §2.3). An app adds this repo as a package and picks
// ZnRuntime and the plugins it uses. The CMake build in ios/ (the sample, the core tests) stays as it is.
//
// Hermes, the first of these that applies:
// - ZN_HERMES_ZIP=<zip inside this repo>: that zip (the release workflow builds the sample against its new zip with it);
// - a fetched local copy (bun run tools/fetch-hermes-apple.ts release): what working on the framework uses;
// - the zip on this repo's GitHub Release hermes-<version>-signed.<n> (.github/workflows/hermes-release.yml, the
//   XCFramework code-signed): what apps get. The url and checksum come from that run's summary (docs/releasing.md).
//   Now hermes-260318099.0.5-signed.1 (2026-11-29, made at de77429, signed by the Apple Distribution certificate of
//   team YRH827C76K with a secure timestamp).
// SwiftPM caches this file's result: after fetching or removing Hermes, reset the package caches (docs/releasing.md).
import Foundation
import PackageDescription

let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().path
let localHermes = "ios/third_party/hermes/release/destroot/Library/Frameworks/universal/hermesvm.xcframework"
let hermes: Target
if let zip = ProcessInfo.processInfo.environment["ZN_HERMES_ZIP"], !zip.isEmpty {
  hermes = .binaryTarget(name: "hermesvm", path: zip)
} else if FileManager.default.fileExists(atPath: "\(root)/\(localHermes)/Info.plist") {
  hermes = .binaryTarget(name: "hermesvm", path: localHermes)
} else {
  hermes = .binaryTarget(
    name: "hermesvm",
    url: "https://github.com/zero-native/zero-native/releases/download/hermes-260318099.0.5-signed.1/hermesvm.xcframework.zip",
    checksum: "89b5ecb02b9e28eff78f5de79dccd314cd88bb7a2e14b6ab792137a614b598ea")
}

/// Each plugin's iOS code (plugins/<folder>/ios) is the target and product ZnPlugin<Name>. [uses]: plugins whose types
/// it uses. The plugins that need Firebase or Lottie are packages of their own: ios/packages/firebase and
/// ios/packages/lottie (docs/releasing.md).
let plugins: [(name: String, folder: String, uses: [String])] = [
  ("AndroidPlayAuth", "android-play-auth", []),
  ("AppUpdates", "app-updates", []),
  ("DeviceInfo", "device-info", []),
  ("DocumentScanner", "document-scanner", []),
  ("ImageViewer", "image-viewer", []),
  ("Location", "location", []),
  ("Media", "media", []),
  ("Notifications", "notifications", []),
  ("Pdf", "pdf", []),
  ("Scanner", "scanner", []),
  ("WebView", "webview", []),
]

let swift5: [SwiftSetting] = [.swiftLanguageMode(.v5)]

var targets: [Target] = [
  hermes,
  // MMKV's C++ core (BSD-3), as core/CMakeLists.txt builds it: FORCE_POSIX, so Apple uses the same C++ API as Android.
  // Its public headers are spm-include/MMKV (copies; MMKV's CMake makes Core/include at configure time, not in git).
  .target(
    name: "ZnMMKV",
    path: "core/third_party/mmkv",
    exclude: [
      "Core/CMakeLists.txt", "Core/crc32/CMakeLists.txt", "Core/cbridge", "Core/fakeinclude",
      "Core/MMKV_Android.cpp", "Core/MMKVLog_Android.cpp", "Core/InterProcessLock_Android.cpp",
      "Core/InterProcessLock_Win32.cpp", "Core/MemoryFile_Android.cpp", "Core/MemoryFile_Linux.cpp",
      "Core/MemoryFile_Win32.cpp", "Core/ThreadLock_Win32.cpp",
    ],
    sources: ["Core"],
    publicHeadersPath: "spm-include",
    cxxSettings: [.define("FORCE_POSIX"), .headerSearchPath("Core")],
    linkerSettings: [.linkedLibrary("z")]),
  // The shared C++ core (ARCHITECTURE.md §4) and its Hermes adapter.
  .target(
    name: "ZnCore",
    dependencies: ["ZnMMKV", "hermesvm"],
    path: "core",
    exclude: ["CMakeLists.txt", "tests", "third_party"],
    sources: ["src"],
    publicHeadersPath: "include",
    cxxSettings: [
      .define("FORCE_POSIX"),
      .headerSearchPath("third_party/jsi"),
      .headerSearchPath("third_party/hermes/include"),
    ]),
  // The Objective-C++ host: Hermes, the core and the main thread (what Swift sees: ZNHost.h).
  .target(
    name: "ZnHost",
    dependencies: ["ZnCore"],
    path: "ios/ZnRuntime/Host",
    exclude: ["ZnRuntime-Bridging-Header.h"],
    publicHeadersPath: ".",
    linkerSettings: [.linkedFramework("QuartzCore")]),
  // The Swift runtime, with zero-native's privacy manifest (the same file the CMake apps copy in their privacy bundle).
  .target(
    name: "ZnRuntime",
    dependencies: ["ZnHost"],
    path: "ios/ZnRuntime",
    exclude: ["Host", "ZnRuntime_Privacy.bundle/Info.plist"],
    sources: ["Swift"],
    resources: [.copy("ZnRuntime_Privacy.bundle/PrivacyInfo.xcprivacy")],
    swiftSettings: swift5,
    // useTilt's gravity. Swift links it by itself when imported; said here as the CMake builds say it.
    linkerSettings: [.linkedFramework("CoreMotion")]),
]
for p in plugins {
  let deps: [Target.Dependency] = ["ZnRuntime"] + p.uses.map { .target(name: "ZnPlugin\($0)") }
  targets.append(.target(name: "ZnPlugin\(p.name)", dependencies: deps, path: "plugins/\(p.folder)/ios", swiftSettings: swift5))
}
// The notification service extension's code (plugins/firebase-messaging/ios-service): an app's push extension links it.
// It needs neither the runtime nor Firebase, so it is here, for any app that shows pushes with pictures.
targets.append(.target(name: "ZnNotificationService", path: "plugins/firebase-messaging/ios-service", swiftSettings: swift5))
var products: [Product] = [
  .library(name: "ZnRuntime", targets: ["ZnRuntime"]),
  .library(name: "ZnNotificationService", targets: ["ZnNotificationService"]),
]
for p in plugins { products.append(.library(name: "ZnPlugin\(p.name)", targets: ["ZnPlugin\(p.name)"])) }

let package = Package(
  name: "ZeroNative",
  platforms: [.iOS(.v17)],
  products: products,
  targets: targets,
  cxxLanguageStandard: .cxx20
)
