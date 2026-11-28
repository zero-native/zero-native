# Changelog

What changes for app authors in each release. One version covers everything: the npm packages (`@zeronative/*`),
the Android libraries (`io.github.zero-native:*`) and the Swift packages.

## 0.1.0 (unreleased)

The first release. Pre-1.0: APIs can still change.

### What you get
- **Screens in TSX**, compiled to binary templates and Hermes bytecode, drawn by Jetpack Compose on Android and
  SwiftUI / UIKit on iOS. Signals update only what changed; there is no React and no virtual DOM at runtime.
  [Core concepts](docs/guides/core-concepts.md).
- **Components** (`@zeronative/ui`): `Column`, `Row`, `Stack`, `Box`, `Scroll`, `Text`, `Pressable`, `TextField`,
  `OtpInput`, `Image`, `Icon`, `Svg`, `Canvas`, `Switch`, `Checkbox`, `Spinner`, `Progress`, `Shimmer`, `Tabs`,
  `Sheet`, `Modal`, `Carousel`, `StatusBar`, `NativeView`, and React Native names such as `View`, `FlatList` and
  `TouchableOpacity`. `Alert` and `toast` come from `@zeronative/core`. A style key that isn't supported fails the
  build. [Components](docs/guides/components.md), [Styling and layout](docs/guides/styling-and-layout.md).
- **Navigation**: typed routes, push, modal and fade transitions, bottom tabs, deep links, back handling, and screens
  restored after the OS kills the app. [Navigation](docs/guides/navigation.md).
- **Lists**: `<List>` (or `<FlatList>`) is virtualized, with row kinds, grids, inverted lists, sticky headers,
  pull-to-refresh, drag to reorder and scroll commands. [Lists](docs/guides/components.md#5-virtualized-lists).
- **Motion and gestures** on the UI thread, with no JS per frame: `animate`, `enter` and `exit`; `useMotion`,
  `derive()`, `usePan` and the other gestures, `animateLayout` and `sharedTag`. On both OSes.
  [Motion and gestures](docs/guides/motion-and-gestures.md).
- **Data**: `fetch` (OkHttp on Android, URLSession on iOS: timeouts, `FormData`, progress), `WebSocket`, `storage`
  and `persistedSignal` (MMKV), `SecureStore` (Android Keystore, iOS Keychain), and `FlowStore` for a multi-step flow
  that must survive the app being killed. [Data and networking](docs/guides/data-and-networking.md).
- **OTA updates**: signed bundles and channel pointers (ECDSA P-256, with a backup key), and a phone only takes a
  bundle it can run. Rollback, kill switch, staged rollout, bsdiff patches, a launch gate for critical updates, and
  an update check started by a silent push. `zn-updates` is the self-hosted server: Bun, Postgres, a folder or Google
  Cloud Storage, and a web dashboard. [OTA updates](docs/guides/ota-updates.md).
- **Plugins** (20): scanner, document scanner, PDF, WebView, image viewer, Lottie, Markdown (JS only), location,
  media, notifications, device info, app updates, Android Play auth, Android ad id (Android only), and Firebase: app,
  Crashlytics, Analytics, Messaging, Remote Config and Performance. On iOS, the Firebase plugins and Lottie are Swift
  packages of their own (`zero-native-firebase`, `zero-native-lottie`), so an app downloads only the SDKs it uses.
  [Plugins](docs/guides/plugins.md).
- **The `zn` command** (`@zeronative/cli`, runs on Bun 1.3+): `zn new` makes an app with an Android and an iOS host;
  `zn dev` live-reloads to an Android phone, the iOS simulator, and with `--lan` an iPhone on the same Wi-Fi;
  `zn build` builds the JS bundle; `zn release`, `zn store-build`, `zn status` and the other commands drive
  `zn-updates`. [Getting started](docs/guides/getting-started.md), [tools/README.md](tools/README.md).
- **Android 7.0 (API 24) and later; iOS 17.0 and later.** Android is the reference. iOS has every feature in the
  parity table; what still differs is listed in [Platform differences](docs/guides/platform-differences.md).
  Building needs AGP 9.2, Kotlin 2.4, compileSdk 37 and Java 21 for Android, and Xcode 26 for iOS.

### Known issues
- **iOS: a server close right at connect can be lost on an iPhone.** JS gets `close` 1006 instead of the server's
  code and reason, and the messages sent with it are dropped. A socket that is already open is not affected. Turn a
  bad token away in the handshake (HTTP 401) instead. 0.1.0 keeps `URLSessionWebSocketTask`.
  [fetch.md §8](docs/fetch.md#8-websocket-shares-the-fetch-client).
- **`zn new` needs a zero-native checkout.** From npm, `zn new`, `zn ota` and `zn server` stop and say so. The app
  `zn new` makes builds against that checkout (linked packages, a Gradle composite build, a local Swift package or
  CMake). [tools/README.md](tools/README.md).
- **iOS: some things are checked on the simulator only**, not yet on an iPhone: a real background launch, secure
  screens under a real screenshot or recording, an OTA rollback, and motion cost on a 120 Hz screen.
  [Platform differences §3](docs/guides/platform-differences.md#before-you-ship-to-ios-the-ones-that-matter-most).
- **Android: a `Switch` or `Checkbox` inside a `Pressable`** fires both the control and the row (A53). On iOS the
  control wins.
- **Android: `numberOfLines={0}`** is passed to Compose, which refuses it (A105). Leave `numberOfLines` out for no
  limit.
- **Android: `accessibilityHidesBelow`** is ignored, so TalkBack still reaches the screens under a see-through
  screen (A100).
