# Android issues found while building iOS

Problems in the Android side or the shared code that the iOS port turned up. iOS work happens on the `ios` branch; Pavan
forwards these entries to sessions on his other machine (Windows, the Lava phone), which check and land them on
Android. **Add an entry whenever the iOS work finds one**, newest last, and keep each entry readable on its own: a
session reading it has no other context.

Each entry says:
- **Status:** `open` (not fixed anywhere), `fixed on ios` (fixed on the `ios` branch, waiting for an Android check),
  `checked on Android` (the phone or the Android build confirmed it; say who and when), or `won't fix` (with why).
- **Problem**, **why it matters**, **fix** (what changed, files, commit once there is one), and **check on Android**:
  what the other machine must run to confirm, because this Mac has no Android SDK.

## Summary
| # | Found | Area | Problem | Status |
|---|---|---|---|---|
| A1 | 2026-11-07 | OTA | Bundle choice, health and signature rules exist only in Kotlin | open (iOS step i.0) |
| A2 | 2026-11-07 | Tools | Tools and docs assume Windows | open (core tests done, A2 below) |
| A3 | 2026-11-08 | Core tests | The "unknown NAV kind" test used kind 11, which is now `LAYER` | checked on Android 2026-11-28: test-only, nothing to change |
| A4 | 2026-11-08 | Sample | The sample doesn't build from a fresh clone (`offers-data.json` not in git) | checked on Android 2026-11-28: the sample builds from main |
| A5 | 2026-11-08 | Core build | Shared core assumed Android: `posix_fallocate`, MMKV headers, `liblog` | checked on Android 2026-11-28: Android build passes |
| A6 | 2026-11-08 | FlowStore | Without space reservation, the first write of a key rewrote the whole file and could fail on a full disk | checked on Android 2026-11-28: build and unit tests pass; full-disk path not run |
| A7 | 2026-11-08 | JS tests | `app-events.test.ts` (and since 2026-11-09 four in `calls.test.ts`) pass alone but fail in the full `bun test` run on the Mac | checked on Android 2026-11-28: JS suite passes on Windows |
| A8 | 2026-11-08 | Navigation | A back gesture that animates before JS answers (Android 13+ predictive back) cannot respect `useBack` | fixed; Android checked on the Lava 2026-11-08 (in main; predictive back on, second-opinions 184) |
| A9 | 2026-11-08 | JS (shared) | `Platform.OS` was hard-coded "android"; `Platform.select` never looked at `ios` | fixed on ios (no Android change expected) |
| A10 | 2026-11-08 | Events | An event from the first screen's skeleton (drawn before JS) can reach JS before the screen's handlers exist | not seen on Android (fixed on ios) |
| A11 | 2026-11-08 | Layout | New layout conformance screen to run on the Lava; `alignSelf: "stretch"` doesn't stretch on Android when `alignItems` doesn't; onLayout x / y inside padding; maxWidth on a stretched child | checked on Android 2026-11-28 (API 33 emulator): 122 / 124, only c48b / c48c fail (= A102) |
| A12 | 2026-11-08 | zn dev | A reload that adds a screen draws it from another screen's template | not run on Android 2026-11-28 (needs a throwaway lab screen) |
| A13 | 2026-11-08 | device-info (shared JS) | `hasDynamicIsland`, `isDisplayZoomed`, `getBrightness` now read native values (iOS); Android answers stay false / -1 | checked on Android 2026-11-28 (API 33 emulator): pass |
| A14 | 2026-11-08 | location (shared JS) | On iOS the plugin asks core's Permissions for "location" (iOS's name), not Android's two names | fixed on ios (no Android change expected) |
| A15 | 2026-11-09 | OTA (Updates) | With OTA off, `Updates.check()` answers without `status`, which its JS type promises; the sample's Updates screen throws on "Check now" | not run on Android 2026-11-28 (needs a test build with OTA off) |
| A16 | 2026-11-10 | Build (app:js, shared) | A plain `.ts` file that imports a `.tsx` file with components fails the build: "Cannot find package 'react'" (found by the ZeroBill session; worked around in ZeroBill) | checked on Android 2026-11-28: compiler tests pass on Windows |
| A17 | 2026-11-11 | updates CLI (shared) | `updates login` writes ~/.zero-native/updates.json with `mode: 0o600`, but Node applies the mode only when it creates the file: a file made earlier (another server's login) keeps its open mode (found as rw-rw-r-- on the Mac, holding the production admin token; set to 600 by hand). Fix: `chmodSync(loginFile, 0o600)` after the write | fixed on the Mac 2026-11-28 (tools/updates/cli.ts; no Android change) |
| A18 | 2026-11-11 | OTA needs (shared + Android runtime) | Every module a bundle calls counted for both OSes, so iOS refused every ZeroBill OTA bundle (AdId is Android-only). Per-OS needs written on the Mac, Kotlin included but not compiled there (Gradle couldn't download): docs/ota-requires-per-os.md | checked on Android 2026-11-10: 530 Android unit tests, OTA phone matrix 40 of 40 and updates:phone 7 of 7 on the Lava |
| A19 | 2026-11-11 | Repo (Android) | `android/gradlew` is mode 100644 in git: on the Mac `./gradlew` says "permission denied" (`bash ./gradlew` works). Fix: `git update-index --chmod=+x android/gradlew` | checked on Android 2026-11-28: git mode is 100755 |
| A20 | 2026-11-11 | Plugins (shared + Android) | Native module names didn't say their plugin (`Push` in firebase-messaging, `Auth` in android-play-auth): Pavan found the dashboard's needs list confusing. Renamed to `FirebaseMessaging`, `FirebaseAnalytics`, `FirebaseCrashlytics`, `FirebasePerf`, `FirebaseRemoteConfig`, `FirebaseApp`, `FirebaseInstallations`, `AndroidAdId`, `AndroidPlayAuth` (docs/plugins.md, "Module names"); Kotlin `ZnModuleBase(...)` names changed on the Mac, not compiled there | checked on Android 2026-11-10: unit tests, ZeroBill staging on the Lava, and three production AABs (168–170) built for Pavan's Play test |
| A21 | 2026-11-11 | ZeroBill JS (shared) | ZeroBill now listens to `Push.onNotificationOpenedApp` and `Push.getInitialNotification` (for pushes iOS shows itself). They run on Android too: a tap on a notification FCM showed itself (a message with a `notification` block) now opens the push's `action`. Today's server sends `notification: {}`, so Android shows ZeroBill's own and this path isn't hit. Also: the server change for iOS (an `apns` block) is written for Pavan; Android ignores `apns` | checked on the Lava 2026-11-10 (ZeroBill dev build at 8a6156e, pushes sent with tools/push-send.ts): a data-only push (ZeroBill shows it) and a push with a `notification` block (FCM shows it), each tapped with the app behind and after the app died: one notification, one `[Push] tap`, one open in all 4 |
| A22 | 2026-11-10 | Push (Android) | Pushes the phone showed itself: iOS reports shown, swipe and buttons; Android doesn't | open, a gap |
| A23 | 2026-11-16 | Scanner (shared) | The scanner's default button said "Allow camera" (App Review 5.1.1(iv)) | checked on Android 2026-11-28 (API 33 emulator): pass |
| A24 | 2026-11-18 | Sheet / Modal (Android) | A leaving screen's Sheet / Modal stays for the exit transition on Android | open, a difference |
| A25 | 2026-11-19 | Updates (Android) | The update screen's icon check used an Android 8 class on Android 7 | not run on Android 2026-11-28 (needs API 24 + a staging publish) |
| A26 | 2026-11-21 | Layout (Android) | A child's flex from a signal is read from the parent's instance | fixed on Android 2026-11-28 (d10041a, de2060e); API 33 emulator: pass; iOS 2026-11-28: lab's component rows pass on the simulator (1:1, 1:3) |
| A27 | 2026-11-21 | Layout (Android) | A "%" width from a signal inside a Row is a fraction of the room left, not of the Row | fixed on Android 2026-11-28 (3a00a70); API 33 emulator: pass; iOS 2026-11-28: 33/50% pass; 75/100% stick out of the Row on iOS (210/280 pt measured on screen; the Row stays 280), a difference |
| A28 | 2026-11-21 | Navigation (Android) | A transparent route with a transition other than "none" may animate the screen below it too | documented 2026-11-29 |
| A29 | 2026-11-21 | Sheet (Android) | A Sheet's backgroundColor may be painted twice (the card and the sheet's own content box) | fixed on Android 2026-11-28 (ef1dda3, 912feaf); API 33 emulator: pass; iOS 2026-11-28: platform-differences line right; iOS still paints twice (code read) |
| A30 | 2026-11-21 | Compiler (shared) | The Motion OTA gate's name list misses some motion APIs, so a bundle using only them doesn't declare Motion | checked on Android 2026-11-28 (API 33 emulator): pass |
| A31 | 2026-11-21 | Lists (Android) | A reorderable List row's `onLongPress` probably fires as the drag starts (Pavan: the long press only drags) | fixed on Android 2026-11-28 (c224e2b, 4037367, b19e5bc); API 33 emulator: pass |
| A32 | 2026-11-21 | TextField (Android) | An explicit `autoCapitalize="sentences"` gives no capitals on a field with a keyboardType or a secure field | fixed on Android 2026-11-28 (de1bc77, 967adc6); API 33 emulator: pass; iOS 2026-11-28: pass, except a secure field (iOS keyboard starts small; UIKit and SwiftUI fields) |
| A33 | 2026-11-21 | Motion (Android) | After a dev reload or in-place OTA, window values (env.width …) stay 0 in JS: `reset()` keeps the old watch jobs | fixed on Android 2026-11-28 (15851eb); API 33 emulator: pass |
| A34 | 2026-11-21 | Motion (Android) | `v.sequence([], { repeat: "forever" })` spins on the main thread (ANR) | fixed on Android 2026-11-28 (1a18b56); API 33 emulator: pass |
| A35 | 2026-11-21 | Motion (shared JS) | A motion value read in JS on a screen with no gesture never got native's values (fixed in core motion.ts) | checked on Android 2026-11-28 (API 33 emulator): pass |
| A36 | 2026-11-21 | fetch (Android) | A missing / unreadable FormData file part fails as `connection_lost` mid-upload, not `invalid_request` before sending | fixed on Android 2026-11-29 |
| A37 | 2026-11-21 | Background tasks (Android) | A kept task JS is still running may be aborted by a limit counted from `run()`, dropping its saved copy | open, possible |
| A38 | 2026-11-21 | Svg (Android) | Check the stacked drop-shadow fixture (shadow-skew.svg), especially the fallback path | fixed on Android 2026-11-29 |
| A39 | 2026-11-22 | Lists (Android) | An animated `scrollToOffset` to anything but 0 goes to an estimated place, off with rows of different heights | not reproduced on Android 2026-11-28 |
| A40 | 2026-11-22 | Lists (Android) | An inverted List with a ListHeaderComponent: "follow the newest" may test the header, not the newest row | fixed on Android 2026-11-29 |
| A41 | 2026-11-22 | Canvas (Android) | Canvas image loads restart on every new command list, so a slow picture never shows under a ticking chart | fixed on Android 2026-11-29 |
| A42 | 2026-11-22 | Canvas (Android) | Bad path data warns with Compose's own text, or none, and doesn't name `"d"` | fixed on Android 2026-11-28 (a871a81); API 33 emulator: pass (part) |
| A43 | 2026-11-22 | Canvas (Android) | A boolean `fontWeight` in a text command is dropped with no warning | fixed on Android 2026-11-28 (98e2168); API 33 emulator: pass |
| A44 | 2026-11-22 | Motion (Android) | A corner slot from a null value reads 0 instead of falling back to the written corner, then borderRadius | fixed on Android 2026-11-28 (4fc5ccd); API 33 emulator: pass |
| A45 | 2026-11-22 | Motion (Android) | `siteUsed` misses `cameraDistanceSlot`, so a cameraDistance from `self` / `parent` alone never changes | fixed on Android 2026-11-28 (338b7c0); API 33 emulator: pass; iOS 2026-11-28: lab card looks deeper on the simulator (one screenshot, not measured) |
| A46 | 2026-11-22 | Motion (Android) | A motion value put in a `<Text>` without `format` prints raw control characters | held until after the ZeroBill release; fixed on branch fix/r3-motion, waiting for Pavan; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A47 | 2026-11-22 | Motion (Android) | backgroundColor, width / height and corner formulas are read with no site, so `parent.*` / `self.*` read 0 there | fixed 2026-11-29 (unit test; Swift needs the Mac); iOS 2026-11-29: builds; the same formulas are refused as on Android (code read, flag checked in ios/tests/motion); the size is left unset; warned once per run (Android: once per type and prop) |
| A48 | 2026-11-22 | Motion (Android + iOS) | An `animate` `from` play towards a moving motion value restarts every frame and stays at `from` | open, a design question (Pavan to decide); after ZeroBill: follow RN (Pavan 2026-11-29) |
| A49 | 2026-11-22 | Text (Android) | `maxFontScale={0}` draws the text at size 0 (a negative value, a negative scale) | fixed on Android 2026-11-28 (c409b3c); API 33 emulator: pass; iOS 2026-11-28: lab lines pass on the simulator |
| A50 | 2026-11-22 | Accessibility (Android) | Pressable roles "link" / "text" and a tappable Text always read as a button | fixed on Android 2026-11-29 (TalkBack not run) |
| A51 | 2026-11-22 | Accessibility (Android) | A labelled Box with a Switch inside: check TalkBack reads the label, then the Switch | not run on Android 2026-11-28 (TalkBack hand test) |
| A52 | 2026-11-22 | Navigation (Android) | Predictive back on a see-through "push" route probably drags the screen below too | not run on Android 2026-11-28 (needs API 34+) |
| A53 | 2026-11-22 | Touch (Android) | A Switch or Checkbox inside a Pressable fires both onValueChange and onPress | fixed on Android 2026-11-28 (11ab89f, 028b504); API 33 emulator: pass |
| A54 | 2026-11-22 | Navigation (Android) | See-through lab: taps on the backdrop reach the screen below; a disabled Switch in a row only presses the row | checked on Android 2026-11-28 (API 33 emulator): pass |
| A55 | 2026-11-22 | Compiler (shared) | A white luminance mask whose shape has a `filter` is compiled into a clip, so the filter is lost (both platforms) | fixed 2026-11-29 (compiler) |
| A56 | 2026-11-22 | Compiler (shared) | A filter, mask or clip in object units on text alone gets an empty box, so the text vanishes (both platforms) | documented 2026-11-29 |
| A57 | 2026-11-22 | Svg (Android) | A blur with one side 0 still blurs that side about half a pixel (iOS copies it) | checked on Android 2026-11-28 (API 33 emulator): reproduced (minor) |
| A58 | 2026-11-22 | firebase-perf (Android) | The first `screen_<route>` trace may have no `zn_bundle` | fixed on Android 2026-11-28 (99e6a7c); unit tests only |
| A59 | 2026-11-22 | firebase-perf (Android) | Smaller: a frozen frame isn't also counted slow; the 64-trace check and a reused id aren't safe | fixed on Android 2026-11-28 (ed3be8b, 50bcb97); unit tests only |
| A60 | 2026-11-22 | webview (Android) | Media may keep playing while the page is paused | held until after the ZeroBill release; checked on Android 2026-11-28 (API 33 emulator): fail; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A61 | 2026-11-22 | webview (Android) | Uploads: a cancelled picker on Android 14+, showPicker() and shadow-root inputs | checked on Android 2026-11-28 (API 33 emulator): pass on API 33 |
| A62 | 2026-11-22 | webview (Android) | Reload of an inline (loadDataWithBaseURL) page may fetch the base URL instead | checked on Android 2026-11-28 (API 33 emulator): pass, nothing to fix |
| A63 | 2026-11-23 | Gestures (Android) | Pinch and rotation are measured in the node's own transformed space, so a node scaled or turned by its own gesture lags | fixed on Android 2026-11-29 (not run: needs two fingers) |
| A64 | 2026-11-23 | Gestures (Android) | useLongPress sends `begin` twice per touch | fixed 2026-11-29 (Android checked; iOS needs the Mac); iOS 2026-11-29: pass, one begin per touch (ios/tests/gestures; the gesture UI classes pass 3x) |
| A65 | 2026-11-23 | Gestures (Android + iOS) | After snapTo, a gesture doesn't rest on the anchor and follow it when the anchor moves | fixed 2026-11-29 (Android checked; iOS needs the Mac); iOS 2026-11-29: pass on the simulator (new UI test SnapToKeyboardTests, 3x; it fails without the attach) and in ios/tests/gestures |
| A66 | 2026-11-23 | Gestures (Android) | A settle re-attaches to its old anchor even when its runs were cancelled (snapTo or a grab during a settle) | fixed on Android 2026-11-28 (b24e346, bc609c4); TalkBack part needs a hand test; iOS 2026-11-28: code read; no UI test drives the action |
| A67 | 2026-11-23 | Gestures (Android) | A pan's velocity tracker never gets the up: hold still, then lift, keeps the last move's speed | fixed on Android 2026-11-28 (9aa3814, b81e0d7, 09e7ab4); API 33 emulator: pass |
| A68 | 2026-11-23 | Gestures (Android) | An after-edge panel being dragged through a list can be pulled back by a moving anchor | fixed on Android 2026-11-28 (99d2655); API 33 emulator: pass |
| A69 | 2026-11-23 | OTA (Android) | A patch zip's listed sizes are trusted until the end: a hostile patch can make Android allocate ~1.5 GB | fixed on Android 2026-11-28 (43c611f); unit tests only |
| A70 | 2026-11-23 | Impressions (Android) | A numeric impressionKey from a slot can reach JS as "7.0" (iOS sends "7") | fixed on Android 2026-11-28 (a363ed5, 5c23c03); API 33 emulator: pass; iOS 2026-11-28: unit tests pass |
| A71 | 2026-11-23 | Impressions (Android) | A keyed node composed before its screen's NAV IMPRESSIONS may never measure | fixed on Android 2026-11-28 (f9164d4); API 33 emulator: pass |
| A72 | 2026-11-23 | Impressions (Android) | A second configure of the same screen drops counted-but-unsent keys | fixed on Android 2026-11-28 (4ecbce0, c1d877e); API 33 emulator: pass; iOS 2026-11-28: unit tests pass |
| A73 | 2026-11-23 | firebase-perf (Android) | A network trace stops at the headers: no body time, and no size for chunked or gzip answers | fixed on Android 2026-11-29 |
| A74 | 2026-11-23 | firebase-perf (Android) | Only an IOException stops a network trace; another exception leaves it started | fixed on Android 2026-11-28 (3ef8f79); unit tests only |
| A75 | 2026-11-23 | Canvas (Android) | Canvas blur (BlurMaskFilter) and shadows (setShadowLayer) may not draw on hardware canvases before Android 9 | not run on Android 2026-11-28 (no x86_64 API 24-27 image) |
| A76 | 2026-11-23 | Motion (Android) | animateLayout: a style size change (`height: open ? 110 : 50`) jumps instead of animating | fixed on Android 2026-11-29 |
| A77 | 2026-11-23 | Motion (Android) | useTilt: x and y have the wrong sign in landscape | fixed on Android 2026-11-29; iOS 2026-11-29: test only; ios/tests/motion reads Android's new lines and passes; iOS code unchanged |
| A78 | 2026-11-23 | Motion (Android) | useTilt keeps its old lean for a new user or after a reload; its lifecycle observer stays | fixed on Android 2026-11-28 (c54ccea, 0b73acc); check blocked by older useTilt bugs (A119) |
| A79 | 2026-11-23 | Motion (Android) | A plugin Handle's second onDispose replaces the first | fixed on Android 2026-11-28 (5ecf57a, 682ff65); unit tests only |
| A80 | 2026-11-23 | Motion (both) | 3D turns: check the camera distance matches (iOS may turn harder than Android) | checked on Android 2026-11-28 (API 33 emulator): Android overflows too |
| A81 | 2026-11-24 | List (Android) | A List's scroll offset is estimated from the visible rows, so onScroll, paging and snapToInterval drift with mixed heights | documented 2026-11-29 |
| A82 | 2026-11-24 | List (Android) | A reorderable List row's onLongPress still runs when the drag starts | fixed on Android 2026-11-28 (c224e2b); API 33 emulator: pass |
| A83 | 2026-11-24 | List (Android) | A picture on screen whose preload is still running downloads twice | held until after the ZeroBill release; fixed on branch fix/r3-image-canvas, waiting for Pavan; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A84 | 2026-11-24 | List (Android) | With itemAnimation, a List's header, footer and empty item jump; iOS fades them | fixed on Android 2026-11-29 |
| A85 | 2026-11-24 | List (Android) | Check: rows JS adds while a reorder drag is held | checked on Android 2026-11-28 (API 33 emulator): pass |
| A86 | 2026-11-24 | Sample (both) | Check: MotionScreensDetail's "Scan & Pay" bar | fixed in the sample 2026-11-29; cause logged as A133 |
| A87 | 2026-11-24 | Gestures (Android) | useZoom: a drag right after a double tap turns the page instead of moving the photo | fixed on Android 2026-11-28 (05635b2, 1c276d6); API 33 emulator: pass |
| A88 | 2026-11-24 | Gestures (Android) | TalkBack can't move a plain bounded slider (no tap, zoom or anchors) | fixed on Android 2026-11-29 (TalkBack reading not run) |
| A89 | 2026-11-24 | Gestures (Android) | useZoom's TalkBack zoom in / out end without `accessibility: true` | fixed on Android 2026-11-28 (062cf4b); TalkBack part needs a hand test |
| A90 | 2026-11-24 | Gestures (Android) | Check: the order TalkBack lists gesture actions | checked on Android 2026-11-28 (API 33 emulator): pass |
| A91 | 2026-11-24 | Motion (shared) | Check: a motion value read outside derive() in a handler (env.width() gave 0 on iOS) | not run on Android 2026-11-28 (needs a temporary log line) |
| A92 | 2026-11-24 | image-viewer (Android) | Check: the image viewer page emits `error` before JS sends its props | checked on Android 2026-11-28 (API 33 emulator): pass |
| A93 | 2026-11-24 | TextField (both) | Check: typing fast into a field that onChangeText reformats loses a key on iOS | checked on Android 2026-11-28 (API 33 emulator): pass |
| A94 | 2026-11-24 | zn dev (Android) | zn dev on Android can only use adb reverse | open (feature gap) |
| A95 | 2026-11-24 | zn dev (Android) | zn dev's HELLO from Android has no `os`, `bytecode` or `app` | fixed on Android 2026-11-28 (f805082); API 33 emulator: pass |
| A96 | 2026-11-24 | Plugins (Android) | ZnPlugins.HOST_API's comment says it equals kHostApiVersion; they now differ on purpose | fixed on Android 2026-11-28 (399bed5); unit tests only |
| A97 | 2026-11-24 | OTA (Android) | Android store builds made after the motion gate report hostApi 10 | checked on Android 2026-11-28 (API 33 emulator): pass |
| A98 | 2026-11-24 | image-viewer (shared) | Check: the TSX image viewer on Android after the iOS fixes (window width, side insets) | checked on Android 2026-11-28 (API 33 emulator): pass |
| A99 | 2026-11-24 | image-viewer (both) | The image viewer's next / previous labels are never used: TalkBack has no next / previous actions | open |
| A100 | 2026-11-24 | Routes (both) | Screens under a see-through screen stay in the TalkBack tree | fixed on Android 2026-11-28 (311cc3e, 93ddbc1); TalkBack hand test left |
| A101 | 2026-11-24 | image-viewer (Android) | The image viewer's invisible ✕ takes taps while the viewer opens | fixed 2026-11-29 (TSX viewer) |
| A102 | 2026-11-24 | Layout (Android) | Check: a Column raised by minWidth stretches its children to that width (layout case 48) | held until after the ZeroBill release; checked on Android 2026-11-28 (API 33 emulator): fail (confirmed); after ZeroBill: follow RN (Pavan 2026-11-29) |
| A103 | 2026-11-24 | Touch (Android) | hitSlop shrinks a small Pressable's touch area below Compose's 48 dp minimum | fixed on Android 2026-11-28 (f79de8e, 35d821c); API 33 emulator: pass; iOS 2026-11-28: lab button passes on the simulator (44 pt) |
| A104 | 2026-11-24 | Layout (Android) | A rounded Pressable clips all its children, which React Native doesn't (iOS now matches Android) | documented 2026-11-29 |
| A105 | 2026-11-24 | Text (Android) | numberOfLines={0} probably throws (BasicText maxLines must be at least 1) | fixed on Android 2026-11-28 (780d8d6); API 33 emulator: pass |
| A106 | 2026-11-24 | TextField (Android) | returnKeyType: Done keeps focus; Next may land on a read-only field or wrap | held until after the ZeroBill release; part 2 fixed on Android 2026-11-29; Done is Pavan's call; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A107 | 2026-11-24 | Theme (Android) | colorScheme() reports the phone's night mode while the Light theme keeps windows and dialogs light | fixed 2026-11-29 (templates: 3c06998, b340b6a, b37005a); Android checked on the API 33 and API 28 emulators |
| A108 | 2026-11-24 | Navigation and touch (Android) | Check: the iOS polish round's labs (nav race, edge swipe over a rail, touch) | fixed on Android 2026-11-29 (scroll part) |
| A109 | 2026-11-24 | Lists (Android) | A reorderable inverted (or RTL horizontal) List likely picks and moves the wrong row | fixed on Android 2026-11-28 (5bb6eb6); API 33 emulator: pass |
| A110 | 2026-11-24 | TextField (Android) | Check: returnKeyType next in an inverted List (iOS goes down the screen; Android likely by row order) | checked on Android 2026-11-28 (API 33 emulator): pass (side finding A118) |
| A111 | 2026-11-24 | Layout and text (Android) | Check: round 6's lab cases (layout 50a-j and 51, text spacing, touch fixes, fade list) | checked on Android 2026-11-28 (API 33 emulator): touch part passes now (A53); WebSocket burst fails (A117) |
| A112 | 2026-11-24 | Shared (compiler) | <NativeView> allows testID and pointerEvents in its type, but the compiler rejects them | checked on Android 2026-11-28 (API 33 emulator): pass |
| A113 | 2026-11-25 | NativeView (Android) | <NativeView pointerEvents="none"> probably still takes touches on Android | fixed on Android 2026-11-28 (769092a, 62435ce); API 33 emulator: pass |
| A114 | 2026-11-25 | Layout and touch (Android) | Check: round 7's cases (layout 52, modal drag-down is iOS only, checks lab f/g, 3D turned field) | fixed on Android 2026-11-29, with a new gap (A132) |
| A115 | 2026-11-28 | Baseline profile (Android) | SampleJourney's backToHome() takes the text "Dev screens" to mean Home, but the Dev screen's own header says it too | fixed on Android 2026-11-28 (efdffd8); compiles, not run on a phone |
| A116 | 2026-11-28 | Sample (Android) | Check: iPhone round 2's sample changes (Dev screens search, push lab skips shown pushes, fetch/WebSocket labs never run on Android) | checked on Android 2026-11-28 (API 33 emulator): search pass; fetch 41/41; WebSocket 27/29 after A117 (one lab flake, one real bug A124); push not run |
| A117 | 2026-11-28 | WebSocket (Android) | After 64 open WebSockets, every fetch and every new socket waited until the app restarted (the lab's 80-socket burst showed it) | fixed on Android 2026-11-28 (84183d2, 09e7ab4); API 33 emulator: pass |
| A118 | 2026-11-28 | Text input (Android) | Next on the last field of a screen moves focus back to the first field (wraps) instead of closing the keyboard | fixed on Android 2026-11-29 |
| A119 | 2026-11-28 | Motion (Android) | useTilt stops for good after a rotation; leaving its screen never stops the sensor, and the old Activity stays in memory | fixed on Android 2026-11-29 |
| A120 | 2026-11-28 | Gestures (Android) | pan.snapTo() sends no settle, so onSettle never runs: the cards lab's like / skip buttons leave the card off screen | fixed 2026-11-29 (Android checked) · iOS 2026-11-29: checked on the simulator, new UI tests MotionCardsTests and MotionDrawerTests (4 of the 7 fail without the fix: the buttons, two likes and both VoiceOver actions); after-edge code read only; a release cut short still settles: A136 |
| A121 | 2026-11-28 | Sample (shared) | ImpressionsLab's clip-40 counts on a cold open, but the lab says it must never count | held until after the ZeroBill release; answered 2026-11-29: a layout difference (Pavan to decide); after ZeroBill: follow RN (Pavan 2026-11-29) |
| A122 | 2026-11-28 | OTA (Android, dev) | Reinstalling a debug APK with the same versionCode keeps a newer downloaded bundle, so the APK's own JS never runs | fixed on Android 2026-11-29 |
| A123 | 2026-11-28 | Dev overlay (Android) | Back on a screen's dev error overlay pops the screen under it and leaves the overlay up | fixed on Android 2026-11-29 |
| A124 | 2026-11-28 | WebSocket (Android) | After our close(), OkHttp's next ping (every 10 s, PAY-5) fails the socket: a server that answers the close late gets error + 1006 instead of a clean close | won't fix: the pings stay (Pavan 2026-11-29); documented · iOS 2026-11-29: WebSocket lab 30 / 30 on the simulator (twice); "our close never answered" ends at once, clean |
| A125 | 2026-11-28 | Gestures (Android) | A system cancel (a parent takes the touch, a dialog steals focus) ends a pan as a normal release, with speed, and onEnd says cancelled: false | fixed on Android 2026-11-29 |
| A126 | 2026-11-28 | WebSocket (Android) | Since A117 there is no limit on open WebSockets (one thread each): a JS leak uses threads and file descriptors with no cap | fixed on Android 2026-11-29 |
| A127 | 2026-11-29 | Maven (Android) | An app on the Maven runtime never had BuildConfig.DEBUG in its debug build | fixed on Android 2026-11-29 |
| A128 | 2026-11-29 | Release | The release dry run doesn't check that every artifact has both AARs | fixed on the Mac 2026-11-29; passed in the release dry run the same day |
| A129 | 2026-11-29 | Text input (Android) | A hardware Enter on the last field still wraps | fixed on Android 2026-11-29 |
| A130 | 2026-11-29 | Motion (shared JS) | format() with a prefix puts the minus before the prefix | open |
| A131 | 2026-11-29 | Activity (Android) | After a rotation one old Activity stays while a screen is open | open, check |
| A132 | 2026-11-29 | Touch (Android) | A turned TextField takes no taps near its drawn near edge after A114 | fixed in part on Android 2026-11-29 (bee743e); the strip drawn past the box is a known limit (3478626, platform-differences) |
| A133 | 2026-11-29 | Layout (Android) | A Stack's non-absolute child gets no height from flex: 1 | held until after the ZeroBill release; open, Pavan to decide; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A134 | 2026-11-29 | Lists (Android) | After Newest, an inverted List's header is left partly cut | open; after ZeroBill: follow RN (Pavan 2026-11-29) |
| A135 | 2026-11-29 | zn new (Android) | An app made by `bunx @zeronative/cli new`: its Android template still names a checkout | fixed on Android 2026-11-29; the published test passes on the emulator |
| A136 | 2026-11-29 | Gestures (shared) | A release whose spring is cut short (snapTo, a finger) still sends settle with the anchor it never got to: in the cards lab, ♥ tapped while a flicked card flies out left counts a skip and drops the like | fixed on both 2026-11-29 (00344a5) |
| A137 | 2026-11-29 | Text links (Android) | A link span that wraps takes taps on the row's words around it | open; touches ZeroBill code, waits for Pavan |
| A138 | 2026-11-29 | TextField (Android) | A growing composer low in a Scroll or List: its bottom edge and Send end up under the keyboard | fixed on Android 2026-11-29 |
| A139 | 2026-11-29 | Sheet (Android) | A Sheet doesn't rise with the keyboard: a field in it is covered | fixed on Android 2026-11-29 |

---

## A1. OTA decision logic exists only in Kotlin
- **Status:** open. Planned as iOS step i.0 (`milestones.md`).
- **Problem:** which bundle runs, the launch watchdog and blocking rules, and signature checks live in
  `ZnBundles.kt`, `ZnOtaHealth.kt`, `ZnOtaSignature.kt` and `ZnOta.kt` (about 2.1k lines). iOS needs the same rules.
- **Why it matters:** two copies of safety-net rules drift apart. A phone on one platform could keep running a bundle
  the other would block. These are the rules that stop a bad OTA from bricking the app.
- **Fix (proposed):** move the decisions into the C++ core; each platform only reports facts (Android:
  `ApplicationExitInfo` reasons; iOS: MetricKit reports on the next launch). Not started.
- **Check on Android:** the whole OTA phone matrix (`bun run ota:phone`, 38 cases) after the move.

## A2. Tools and docs assume Windows
- **Status:** open. Core tests are done.
- **Problem:** `tools/*.ps1` (`run-core-tests.ps1`, `measure-startup.ps1`, `measure-frames.ps1`) and the docs'
  `.\gradlew.bat` commands only work on Windows.
- **Why it matters:** iOS work happens on a Mac, and contributors on Mac or Linux can't run the checks.
- **Fix so far:** `tools/run-core-tests-apple.ts` builds and runs the core tests on a Mac and the iOS simulator
  (no phone). Still open: Mac versions of the measuring scripts and the docs' build commands.
- **Check on Android:** nothing yet.

## A3. Stale core test for unknown NAV kinds
- **Status:** checked on Android 2026-11-28: a C++ core test change only; the C++ core tests run on the Mac and in CI. Nothing to change on Android. *(Earlier: fixed on ios (commit `736b8eb`).)*
- **Problem:** `core/tests/core_tests.cpp` ("nav ops") sent NAV kind 11 and expected the runtime to drop it as
  unknown. Kind 11 became `LAYER` with the app layers (commit 96418b4), so the test has failed (2 checks) on the phone
  since then. Core tests only run by hand on the phone, so nobody saw it.
- **Why it matters:** a red core test nobody notices hides real failures. It's an argument for CI
  (`production-readiness.md` A3).
- **Fix:** the test sends kind 12 and expects "unknown kind 12".
- **Check on Android:** `.\tools\run-core-tests.ps1` on the phone: 166 checks, 0 failed.

## A4. The sample doesn't build from a fresh clone
- **Status:** checked on Android 2026-11-28: the sample debug APK builds from main on Windows, and CI builds it from a fresh clone on Linux. *(Earlier: fixed on ios (commit `736b8eb`).)*
- **Problem:** `examples/sample/src/offers.ts` imports `test-kit/offers-data.json`, which is in `.gitignore` (real
  offers). On a fresh clone `bun run sample:js` fails with "Cannot find module '../../../test-kit/offers-data.json'".
- **Why it matters:** anyone new (or a new machine) can't build the sample. It's a community project.
- **Fix:** `test-kit/offers-data.example.json` (made-up offers in the same shape) is committed;
  `examples/sample/build.ts` copies it to `offers-data.json` when that file is missing. A machine that has the real
  file keeps using it.
- **Check on Android:** none needed on a machine that has the real file. On a fresh clone: `bun run sample:js` works.

## A5. The shared core assumed Android
- **Status:** checked on Android 2026-11-28: the Android build of the shared core passes (Gradle, 371 runtime unit tests). *(Earlier: fixed on ios (commit `736b8eb`).)*
- **Problem:** three things in `core/` only built on Android:
  1. `flowstore.cpp` called `posix_fallocate`, which Apple platforms don't have.
  2. `storage.cpp` uses MMKV's C++ API. On Apple, MMKV's headers switch to their Objective-C API (`NSString` logs, a
     namespace) unless `FORCE_POSIX` is defined. MMKV's own CMake sets it, but only for MMKV's files, not ours.
  3. `core/CMakeLists.txt` linked `log` (Android's `liblog`) on every platform.
- **Fix:** `core/CMakeLists.txt` links `log` only `if(ANDROID)` and defines `FORCE_POSIX` for `zn_core_base`
  `if(APPLE)`. `flowstore.cpp` calls `posix_fallocate` only when not `__APPLE__` (Apple uses the fallback path, A6).
  The tests take their folder from `ZN_TEST_DIR` (default stays `/data/local/tmp`) and use `std::filesystem`
  instead of `std::system`, which iOS doesn't have.
- **Check on Android:** `.\gradlew.bat :sample:assembleDebug` (the CMake change), then `.\tools\run-core-tests.ps1`.

## A6. FlowStore: the first write of a key could fail on a full disk
- **Status:** checked on Android 2026-11-28: the Android build and unit tests pass with the change. The fallocate-unsupported full-disk path was not run on Android (not seen on the Lava). *(Earlier: fixed on ios (commit `736b8eb`).)*
- **Problem:** `reserve()` in `core/src/flowstore.cpp` makes sure every byte of a FlowStore file has a disk block, so a
  write into the memory map can't crash (SIGBUS) on a full disk. A file opened in a new process isn't marked reserved,
  so its first write calls `reserve()` again. Where `posix_fallocate` isn't supported, the fallback rewrites the whole
  file block by block, and on a full disk that rewrite fails, **although the write itself would fit**. This is the
  write made at payment time, right before opening the UPI app.
- **Where it happens:** on Android only on file systems where `posix_fallocate` returns `EOPNOTSUPP` / `ENOSYS` /
  `EINVAL` (not seen on the Lava). On Apple it is the only path.
- **How it was found:** the core test "a write that fits still works on the full disk" failed on the Mac.
- **Fix:** before the fallback rewrite, `reserve()` checks `fstat`: if the file is already big enough and
  `st_blocks * 512` covers it, there is nothing to fill. Side finding: APFS backs small files fully (a 16 KB file made
  with `ftruncate` has no hole; a 100 MB one does), so on Apple the test's "file with a hole" setup can't make a hole
  and prints a note instead. On Android the test still requires the hole.
- **Check on Android:** `.\tools\run-core-tests.ps1` ("flowstore: files have no holes ..." passes, no note printed).

## A7. A JS test depends on test file order
- **Status:** checked on Android 2026-11-28: the full `bun test` on Windows passes app-events and calls (1674 of 1678; the 4 failures are iOS project tests that also fail at 77314e5 on Windows). *(Earlier: fixed 2026-11-19 (4f4d6a1, "core: tests pass whatever order the files run in"). `bun test` runs every file in one process: motion.test.ts left Motion calls nobody answered (calls.test.ts counts pending calls), and earlier files' startApp left app-event handlers. Tests-only resets in `calls.ts` and `events.ts`, as resetNativeConstantsForTests. `bun run test`: 1582 pass, 0 fail then. Nothing to check on Android beyond `bun test` on Windows.)*
- **Problem:** on the Mac, `bun test packages plugins compiler tools` gives 1164 pass, 1 fail:
  `packages/core/test/app-events.test.ts` "native calls still settle after startApp". It passes when run alone
  (`bun test packages/core/test/app-events.test.ts`). In the full run its host logs about 50 lines like "app event 12
  already has a handler; the new one replaces it": an earlier test file leaves app-event handlers installed.
  Same result without the 2026-11-08 changes.
- **2026-11-09:** now 5 fail in the full run (1387 pass): in `packages/core/test/calls.test.ts` "a typed module call
  resolves …", "errors carry a code …", "abort rejects at once …", "a screen's calls are dropped quietly …", and the
  one above. `calls.test.ts` alone: 5 pass. Same with or without that day's iOS changes.
- **Why it matters:** a test that passes or fails depending on the order hides real breakage. The order likely differs
  between Windows and the Mac.
- **Fix (proposed):** find which file installs the handlers without resetting them (run `bun test packages` and
  bisect the file list), and reset app-event handlers in `installEvents()` or in that file's teardown.
- **Check on Android:** `bun test` on Windows, and the full run on the Mac.

## A8. Back gestures that animate before JS answers skip `useBack`
- **Status:** fixed on ios, **not committed, Android side not compiled** (2026-11-08). Not seen on Android before the
  fix: the Lava uses 3-button navigation, and predictive back was never tested.
  **Update (2026-11-08 night, Windows session):** in main, compiled and checked on the Lava with gesture navigation
  (sample and ZeroBill `.dev`). Predictive back was off on Android 13-15 (no `enableOnBackInvokedCallback`; only
  Android 16 turns it on for target 36), so the runtime's manifest now turns it on, and screens without a handler are
  popped natively when the gesture ends (`ZnNav.navDisplayBack`, second-opinions 184).
- **Fix as built:** `packages/core/src/nav.ts` sends NAV BACK_WANTED (existing kind 10, no host API change) for any
  screen while it has an app handler (`useBack`, `BackHandler`) or its tabs want Back (tabs' own handler doesn't
  count: `useBackUncounted`); once per change, after a screen build ends, never for a closed screen. JS tests: 1166
  pass (only A7 fails). Android `ZnNavHost.kt`: one `BackHandler`, now registered **after** NavDisplay (keyed by the top
  entry), enabled while the top screen wants Back; it replaces the old last-screen-only one. Sheets and modals are
  Dialogs, so they still get Back first. iOS: `ZnNavController` (window root) has its own edge pan that reads it
  (UIKit's built-in pop gesture often never began over our Pressables). Checked on the iOS simulator: no handler →
  interactive pop + FORCED_BACK; handler that lets go → popped by JS; handler that keeps → stays, "Discard ₹6?".
- **Behaviour change to check:** a root screen with `useBack` is now asked on Back (before: the app went to the
  background), and loses Android 14's predictive "back to home" while it has the handler.
- **Problem:** every back press goes to JS first (`ZnNav.systemBack` → BACK → `useBack` handlers may keep the screen).
  But `ZnNavHost` gives Navigation 3 a `predictivePopTransitionSpec`, so with gesture navigation on Android 14+ the pop
  preview (the previous screen sliding in) plays during the gesture, and JS is asked only when it commits. A screen
  whose `useBack` keeps it (the sample's amount screen with an amount typed: "Discard ₹6?") would show the preview,
  then stay. On iOS the same thing is worse: the swipe-back is interactive and cannot wait for JS at all.
- **Why it matters:** the amount screen's guard is a payment-flow guard. A preview that shows "leaving", then doesn't
  leave, looks broken; on iOS the swipe would skip the guard (or has to be turned off everywhere).
- **Fix (proposed, shared):** JS tells native which entries have back handlers right now (the `useBack` count per
  entry, like NAV BACK_WANTED but for any entry; a host API change). Entries without handlers get the native
  interactive back (Android predictive pop, iOS swipe); entries with handlers get no preview, and the gesture goes to
  JS as a plain BACK. iOS needs this before the swipe can be turned on (i.2).
- **Check on Android:** build (`.\gradlew.bat :sample:installDebug` after `bun run sample:js`). On a phone with gesture
  navigation (Android 14+): Dev → Amount keypad, type a digit, swipe back slowly: no preview of Dev, "Discard ₹…?"
  shows. Dev screens (no handler): the predictive preview plays as before. 3-button phone: Back on the amount screen
  still asks. A sheet open on the amount screen: Back closes the sheet first. Tabs lab: Back on a later tab goes to the
  first tab; on the first tab it leaves the app.

## A9. `Platform.OS` was always "android"
- **Status:** fixed on ios (2026-11-08, the native modules commit). Shared JS only; nothing changes on Android.
- **Problem:** `packages/core/src/platform.ts` had `OS: "android"` as a constant and `select` returned `android`,
  then `native`, then `default`, never `ios`.
- **Why it matters:** shared app code (and plugins) branch on `Platform.OS`; on iOS every branch would take the
  Android path.
- **Fix:** `OS` is a getter: "ios" when native gave `nativeConstants("Platform").os === "ios"` (iOS sets it before
  the main script, so top-level reads work), else "android" (Android sends no such constants, so nothing changes
  there). `select` picks the entry for the current OS. On iOS `Version` is the major iOS version as a number. New
  test in `packages/core/test/rn-basics.test.ts`; the Android test is unchanged and passes.
- **Also changed, shared sample:** `examples/sample/src/FetchScreen.tsx` "gzip offered" accepted only exactly
  `gzip` (OkHttp's header); it now accepts any Accept-Encoding list that has gzip (URLSession sends "gzip, deflate").
- **Check on Android:** `bun test packages/core/test/rn-basics.test.ts`; on the phone, RN basics lab → Platform
  shows `platform android <sdk> …`; Dev → fetch checks still 27 / 27 (or as many as before).

## A10. Events from the pre-JS skeleton can be dropped
- **Status:** not seen on Android (2026-11-08, Android session on the Lava: three cold starts into the RN props lab,
  every event arrived, no `no handler for event` lines); fixed on ios (the props lab commit). Keep the Android code
  as it is unless it shows up.
- **Shared difference from RN, seen on both runtimes:** onLayout can fire twice with the same frame for one node
  (RN sends it once per change). Harmless for the lab; an app that counts onLayout calls would see it.
- **Problem:** the first screen is drawn from its template before JS runs (ARCHITECTURE §8.1). If a node in that
  skeleton sends an event before JS has applied its first batch, JS has no handler yet: it logs
  `no handler for event N on instance <entry>` and the event is lost. On iOS a local `<Image src="asset:...">`
  loaded at once and its `onLoad` / `onError` / `onLoadEnd` were dropped this way (RN props lab, images row).
- **Why it matters:** an app that reacts to `onLoad` / `onError` / `onLayout` on its first screen (hide a
  placeholder, report a broken picture) would miss it, only at cold start, only when the picture is fast.
- **Fix on iOS:** `ZnApp.afterJSDrew { … }` holds such events until the first batch is applied
  (`ios/ZnRuntime/Swift/ZnApp.swift`, used by `ZnImage.swift`).
- **Check on Android:** likely rare: Coil loads asynchronously and its memory cache is empty at cold start. But
  `onLayout` and an Image with a disk-cached picture on the first screen could race the same way. Look for
  `no handler for event` in logcat right after a cold start of a screen with such nodes (RN props lab as the first
  screen: "Open this lab at next start"); if seen, hold skeleton events in `ZnRuntime` until START's first batch.

## A11. Layout conformance: run it on Android; alignSelf stretch
- **Status:** checked on Android 2026-11-28 (API 33 emulator): layout conformance is up from 48/48 to 122 of 124 with the merged fixes; the only misses are c48b and c48c, which are A102. *(Earlier: open. The screen is new (shared sample); iOS passes 46 / 46. Not run on Android (no SDK on this Mac).)*
- **What it is:** `examples/sample/src/LayoutLab.tsx`, route `layoutLab` (deep link `zn://sample/dev/layout`). 26
  small layouts with fixed sizes, one or more per zn flex rule (docs/styling-and-layout.md §5): each measured node
  reports its frame through onLayout and JS compares it with the frame the rules give (1 dp tolerance). It logs
  `layout-conformance FAIL <id> expected x,y,w,h got x,y,w,h` per miss, then `layout-conformance <n>/<total> pass`,
  and shows the same on screen. No text in the cases, so both platforms must match exactly.
- **Likely failures on Android** (read from the Kotlin, not run):
  1. **c19b, alignSelf stretch:** `ZnColumn` stretches a child only when the Column's `alignItems` is unset or
     `stretch` (`stretch && … && (alignSelf == -1 || alignSelf == STRETCH)`), so in an `alignItems: "flex-start"`
     Column a child with `alignSelf: "stretch"` and no width gets width 0. RN stretches it. Fix in
     `android/runtime/.../ZnRenderer.kt` ZnColumn: `stretched = definiteWidth && child.width == null && child.type
     != SPACER && (child.alignSelf == STRETCH || (child.alignSelf == -1 && (s.alignItems == -1 || s.alignItems ==
     STRETCH)))`. iOS has this fix (ZnRenderer.swift childLayout).
  2. **c10a, x / y in a padded parent:** RN's onLayout x / y are from the parent's top-left, its padding included
     (10, 10 here). `znOnLayout` uses `positionInParent()`, which may be measured from the parent's content box
     (inside its padding) and give 0, 0. If so, add the parent's padding (and border) or measure from the parent's
     outer box.
- **Also noted:** case 26 (a Row with a height and `alignItems` unset doesn't stretch) follows android/runtime; RN
  would stretch. Written into docs/platform-differences.md next to the Row stretch line.
- **Android session's reading (2026-11-08, Windows, read only):** (1) confirmed in the Kotlin, and the same gap is in
  the Stack and the vertical Scroll; a Row has a similar one (`alignSelf: "stretch"` without `alignItems: "stretch"`
  doesn't fill its height). (2) likely real: `positionInParent()` is measured from inside the parent's padding.
  A10: probably fine, as `ZnNav.startWith` posts START to the JS thread before Compose draws, so skeleton events queue
  behind it; to be checked in logcat. None of these is used by ZeroBill, so none blocks its release.
- **Added cases (iOS fixed, 48 / 48):** c27 (Stack with `alignItems: "center"`, a child with `alignSelf: "stretch"`
  and no width: expected 0,0,200,10) and c28 (Row with height 40 and `alignItems: "flex-start"`, a 50-wide child with
  `alignSelf: "stretch"`: expected 0,0,50,40). Expected on Android after the fixes: `48/48 pass`.
- **Check on Android:** `bun run sample:js`, install the sample, open `zn://sample/dev/layout`, read the
  `layout-conformance` lines in logcat (`adb logcat -s zn-js`). Expected after the fixes: `48/48 pass` (46 before c27 and c28 were added). Any other
  miss is either an Android layout difference or a wrong expectation in LayoutLab.tsx: say which in this entry.
- **Run on Android (2026-11-08, Android session, Lava, branch `opus/parity-fixes`, before any fix): 42 / 48.**
  - c10a expected 10,10,90,10 got 0,0,90,10 and c12a expected 4,4,10,10 got 0,0,10,10: item 2 above confirmed,
    x / y are measured inside the parent's padding and border.
  - c19b (Column) expected 0,10,200,10 got 0,10,0,10; c27a (Stack) expected 0,0,200,10 got 100,0,0,10; c28a (Row
    height) expected 0,0,50,40 got 0,0,50,0: item 1 above, in all three containers.
  - **New, A11-3:** c13a expected 0,0,80,10 got 0,0,200,10. On a stretched child `fillMaxWidth` is applied outside
    its `widthIn(max = …)`, so `maxWidth` is ignored. On `main` too (not from that branch's changes). iOS passes it.
    Fix: apply the max inside, i.e. the size limits before the fill (or clamp the stretched width to maxWidth).
  - None of these is used by ZeroBill (no alignSelf, onLayout or maxWidth there), so none blocks its release. The
    fixes are Pavan's call, in their own commit, re-run until 48 / 48.
- **Case 29 added (2026-11-08, after the merge of main into `ios`):** min beats max. c29a: a 50-wide child with
  `minWidth: 80, maxWidth: 60, alignSelf: "flex-start"` → 0,0,80,10. c29b: a stretched child with `minWidth: 120,
  maxWidth: 100` → 0,10,120,10. iOS 50 / 50. Expected on Android: `50/50 pass` (the A11-3 fix makes min beat max).

## A12. zn dev: a reload that adds a screen draws it from another screen's template
- **Status:** not run on Android 2026-11-28: the check needs a new screen file and route added while zn dev runs (a throwaway worktree). *(Earlier: open. Found by the Android session (2026-11-08, Lava) and not looked into; not tried on iOS.)*
- **Problem:** with `zn dev` running, adding a new screen and reloading drew that screen as a blank page showing
  another lab's text ("status: ready"). It looks like the template table kept the old component numbers, so the new
  screen's number points at an old template.
- **Why it matters:** dev only (a fresh install is fine), but it makes a new screen look broken and wastes time.
- **Likely place:** how the dev reload replaces the template table (compiler output → runtime): template ids are
  numbered in compile order, so adding a component shifts them; the runtime must drop the whole old table on reload,
  not merge by id. Check the dev server's reload path in `tools/` and both runtimes' template load.
- **Check:** start `zn dev` on the sample, add a screen with a route and a visible text, save, open it: it must show
  its own text. iOS has no `zn dev` yet (i.2), so it can't hit this today; whatever the fix, iOS's reload must
  follow it when it gets one.

## A13. device-info: three iOS-only getters read native values
- **Status:** checked on Android 2026-11-28 (API 33 emulator): matches what the entry expects. *(Earlier: changed on `ios` (2026-11-08, the device-info iOS commit). No Android behaviour change expected.)*
- **What changed (shared JS, `plugins/device-info/src/index.ts`):** `hasDynamicIsland()` and `isDisplayZoomed()` read
  the constants `hasDynamicIsland` / `isDisplayZoomed` (iOS gives them; Android doesn't, so they stay false), and
  `getBrightness()` calls a native `brightness` (iOS has it; Android has none, the call is refused "unavailable", so
  it stays -1). The test that pinned `getBrightness` to -1 now refuses the call; a new test covers iOS values.
  The sample's DeviceInfoLab prints `getSystemName()` instead of the word "Android" (same text on Android) and adds
  "island <bool>" to the type line.
- **Check on Android:** `bun test plugins/device-info` (9 pass); the Device info lab on the phone: the type line now
  ends "island false, emulator false"; Read changing values unchanged.

## A14. location: iOS's permission names in the shared JS
- **Status:** changed on `ios` (2026-11-08, the location iOS commit). No Android behaviour change expected.
- **What changed (`plugins/location/src/index.ts`):** when `Platform.OS === "ios"`, `status`, `requestPermission` and
  the denied → blocked check ask core's Permissions for `"location"` (and read `"location.precise"`), because
  Android's `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` mean nothing on iOS (always "denied" there). On Android
  the same two names as before, in the same order. `requestPermission({ precise: false })` changes nothing on iOS (the
  precise switch is in iOS's own dialog). New test: "iOS: one location permission …"; the Android tests are unchanged.
- **Check on Android:** `bun test plugins/location` (26 pass); the Location lab on the phone: Ask permission / Ask
  rough only behave as before.

## A15. Updates.check() leaves out `status` when OTA is off
- **Status:** not run on Android 2026-11-28: needs ZnOta.configure commented out in SampleApp.kt and a rebuild (a throwaway worktree). The fix in ZnOta.kt is unchanged.
- **Found:** 2026-11-09, on iOS, writing the "OTA off" Updates module (iOS has no OTA yet) to answer as Android does.
- **Problem:** `ZnOta.kt` Module `check`: `if (config == null) return@function call.resolve(JSONObject().put("action",
  "NONE").put("reason", "OFF"))` has no `status`, but `UpdateCheckResult.status` is not optional in
  `packages/core/src/updates.ts`. The sample's `UpdatesScreen.tsx` calls `show(r.status)` and throws ("Check now" on an
  app that didn't call `ZnOta.configure`: the error goes to `onError` as async). ZeroBill configures OTA, so it doesn't
  hit it.
- **Fix:** add `.put("status", status())` in that branch (status() is `{ enabled: false, phase: "off" }` then). iOS's
  `ZnUpdatesOff` already answers with it.
- **Check on Android:** the sample without OTA configured, route `updates`, Check now: "Check: NONE OFF", no error.

## A16. A `.ts` file that imports a `.tsx` file fails the build
- **Status:** checked on Android 2026-11-28: the compiler tests (part of `bun test`) pass on Windows. *(Earlier: fixed 2026-11-10 (Windows session). Shared build code, so Android and iOS both have the fix.)*
- **Found:** 2026-11-10 by the ZeroBill session. ZeroBill worked around it by keeping the state of its iOS store update
  screens in a plain `.ts` file (`app/src/system/storePrompt.ts`) apart from the views (`StoreUpdateViews.tsx`).
- **Problem:** the build error was "Cannot find package 'react' imported from <file>.tsx". It is not the bundler: Bun's
  bundler sends every `.tsx` file through the zero-native compiler, whoever imports it. The cause was the build-time
  load of design tokens: when a `.tsx` file imports names from a relative `.ts` file, `loadStaticImports` in
  `compiler/src/plugin.ts` runs that `.ts` file with `import()` to fold its values into the templates. If that `.ts`
  file imports a `.tsx` file (an `index.ts` that re-exports components, a service that imports views), Bun's runtime
  reads the `.tsx` file as React JSX and asks for `react/jsx-dev-runtime`.
- **Fix:** before that load, `reachesTsx` follows the `.ts` file's relative imports and re-exports (type-only ones
  don't count). If one reaches a `.tsx` / `.jsx` file, the `.ts` file is not loaded: its values are read at runtime,
  like any value not known at build time (a `gap={GAP}` becomes a slot). A tokens file with no `.tsx` import is folded
  as before. The sample's bundle and ZeroBill's build give the same bytes with and without the fix.
- **Test:** `compiler/test/build-app.test.ts` "a .ts file that imports a .tsx file (issue A16)", fixture
  `compiler/test/fixtures/ts-imports-tsx/` (fails with the old code with ZeroBill's error).

## A18. Every module a bundle calls counted for both OSes
- **Status:** written on the Mac 2026-11-11 (Pavan asked; plan and record: docs/ota-requires-per-os.md). Android
  side not compiled there: this Mac's Gradle couldn't download its distribution, and Pavan said to leave it to Windows.
- **Problem:** a bundle's `requires.modules` listed every native module any of its files calls, and a phone ran the
  bundle only if it had all of them. ZeroBill's bundle calls AdId (the `android-ad-id` plugin, Android only), so iOS
  refused every ZeroBill OTA bundle, though the same JS runs as the built-in bundle.
- **Fix:** `requires.os` holds modules from one-OS plugins (from the calling file's package); the signed line appends
  them; each phone checks both OSes' modules plus its own OS's. Android: `ZnBundles.Requires.os` and `from()`,
  `ZnOtaSignature.requiresLine`, `ZnCapabilities.os` / `missing`, `capabilities.os` in the check.
- **Check on Android (Windows):** `:runtime:testDebugUnitTest` (ZnBundlesTest `onlyThisOsPartCounts`,
  ZnOtaSignatureTest `perOsNeedsMatchTheCli`, ZnOtaInstall*); the OTA phone matrix on the Lava; ZeroBill's rebuilt
  bundle shows `"os":{"android":{"AdId":1}}`. Deploy the zn-updates server before the first bundle with OS parts; then
  ZeroBill's Play build and a new staging APK (an APK built before can't verify bundles with OS parts).

## A20. Native module names didn't say their plugin
- **Status:** written on the Mac 2026-11-11 (Pavan asked). Kotlin not compiled there (no Gradle).
- **Problem:** a bundle's needs list (and the dashboard) names native modules, and several had short names that hid
  their plugin and could clash with another plugin: `Push` (firebase-messaging), `Analytics`, `Crashlytics`, `Perf`,
  `RemoteConfig`, `Firebase` and `Installations` (firebase-app), `AdId` (android-ad-id), `Auth` (android-play-auth).
- **Fix:** each name starts with its package's first word: `FirebaseMessaging`, `FirebaseAnalytics`,
  `FirebaseCrashlytics`, `FirebasePerf`, `FirebaseRemoteConfig`, `FirebaseApp`, `FirebaseInstallations`, `AndroidAdId`,
  `AndroidPlayAuth`. Only the registered name changed (`ZnModuleBase("...")` in Kotlin, `super.init("...")` in Swift,
  `nativeModule("...")` in TS); classes and the JS objects (`Push`, `Analytics`, `AdId`...) keep their names.
  `plugins/module-names.test.ts` checks the rule and that TS, Kotlin and Swift agree. The bundle also gets
  `moduleFrom` (not signed) so the dashboard groups needs: framework, core, zero-native plugins, the app's own.
- **Check on Android (Windows):** the plugins' unit tests; ZeroBill's bundle needs the new names
  (`"os":{"android":{"AndroidAdId":1}}`, `FirebaseMessaging`...); ZeroBill starts on the Lava with its new built-in
  bundle (an app that registers old names refuses it). An APK built before this can't run bundles built after it
  (missing modules), and the reverse: make ZeroBill's Play build and a new staging APK after this lands, and redeploy
  zn-updates for the grouped needs.

## A21. ZeroBill reads taps on pushes the phone showed itself (from iOS work)
- **Status:** written on the Mac 2026-11-11 (Phase 3). JS only; Android not run.
- **Change:** `app/src/system/pushService.ts` listens to `Push.onNotificationOpenedApp` and, at start,
  `Push.getInitialNotification()`, mapping the message's data with `tapFromPush` (src/system/push.ts) to the same
  action as ZeroBill's own notifications. Needed for iOS, where iOS shows the push itself while the app is behind.
- **Android:** these fire only for a notification FCM showed itself (a message with a non-empty `notification` block).
  The worker sends `notification: {}` today, so ZeroBill shows its own and taps go through `Notifications.onPress` as
  before. If the server ever sends a real `notification` block, its taps now open the action instead of just the app.
- **Check on Android (Windows):** a staging push on the Lava shows once and its tap opens once (no double open).

## A22. Pushes the phone showed itself: iOS now reports shown, swipe and buttons; Android doesn't (from iOS work)
- **Status:** open, a gap, nothing broken. Found on the Mac 2026-11-10 (Phase 3).
- **iOS (i.19):** for a push iOS showed while the app was behind or closed, JS now gets `push.message` with
  `shown: true` / `shownAt` at the next start or return to the front, `onDismiss` for a swipe and `onAction` for a
  button (both with `provider: "fcm"`). The new fields are optional in `PushMessage` and the event types.
- **Android:** a message with a non-empty `notification` block is shown by FCM's SDK while the app is behind; JS hears
  only its tap. No shown, no swipe, no buttons. Apps that send `notification: {}` (ZeroBill) show their own and get
  every event already, so nothing changes for them.
- **If wanted later:** the Android plugin could report FCM-shown pushes from `getActiveNotifications()` at the return
  to the front, as iOS's fallback does. Not planned.

## A23. The scanner's default button said "Allow camera" (from iOS work)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): after a second deny the full scanner shows 'Turn on the camera ... in Settings' with an Open settings button. *(Earlier: changed on both, 2026-11-16. App Review rejected ZeroBill 1.6.2 again under 5.1.1(iv): a button before the system camera prompt said "Allow camera". ZeroBill passes `allowLabel="Continue"`, but the plugin's own defaults said "Allow camera" and "Allow the camera to scan codes.".)*
- **Change (shared, ScannerTexts on both):** the defaults are now "Continue" and "The camera is used to scan codes.".
  An app that passes its own words sees no change.
- **iOS only:** the permission message is made again when the view's words change, and after "Don't Allow" it offers
  Settings (it kept a "Continue" that did nothing).
- **Check on Android (Windows):** the sample scanner lab with no words passed shows "Continue".

## A24. A leaving screen's Sheet / Modal stays for the exit transition on Android (from iOS work, finding 20)
- **Status:** open, a difference, maybe nothing to change. Found on the Mac 2026-11-18.
- **iOS now:** a popped, replaced or reset screen's Sheets and Modals close at the nav step, with no slide, before the
  next screen's own can open (ZnPopups, second-opinions 231). Each layer closes alone (what is over it stays).
- **Android:** the leaving screen's Dialog stays (and may take touches) for its 300 ms exit transition. Check with the
  sample lab `zn://sample/dev/sheet-leave`: "Replace with a screen that opens a sheet", "Reset to a screen that opens
  a sheet", "Back: the screen below opens a sheet" (push another lab screen first), and "Close the payment sheet under
  this one" (from the sheet or the Modal over it). The new sheet must stay; the upper one must stay.
- **Measured on the Lava (Windows, 2026-11-20, debug sample, screen recording at 20 frames a second, 2 rounds each):**
  the new screen's sheet starts sliding in while the old one is still fully drawn. The old sheet then fades out and is
  gone about 250 ms (replace), 270 ms (reset) and 200 ms (back) after the new sheet first shows; from the tap that is
  about 450, 520 and 200 ms. So it is the 300 ms Dialog exit, as expected. To the eye it reads as a short cross-fade,
  not a stuck sheet. In all six rounds the new sheet stayed open. Not checked: whether the fading old sheet takes a tap.

## A25. The update screen's icon check used an Android 8 class on Android 7 (found by CI lint)
- **Status:** not run on Android 2026-11-28: needs the API 24 AVD and a bundle published to the local updates server, which would overwrite Pavan's ~/.zero-native login. Lint in CI already guards the class. *(Earlier: fixed on the Mac 2026-11-19, not run on a phone. CI's first lint run (GitHub Actions) failed with NewApi: `ZnOtaGate.kt` checked `icon is AdaptiveIconDrawable` (API 26) with minSdk 24.)*
- **Risk:** on Android 7 (API 24–25) that check can throw (the class isn't there) when the OTA update screen draws at
  launch.
- **Fix:** `Build.VERSION.SDK_INT >= 26 && icon is AdaptiveIconDrawable`; Android 7 uses the plain icon box (it has no
  adaptive icons). CI builds and lints it.
- **Check on Android (Windows):** an Android 7 emulator (API 24) with a high-priority update waiting: the update screen
  shows its icon, no crash.

## A26. A child's flex from a signal is read from the parent's instance (from iOS work, layout values from slots)
- **Status:** fixed on Android 2026-11-28 (d10041a, de2060e). Checked on the API 33 emulator: Row and Column children of a composite keep the same flex shares as plain Boxes, narrow and wide. *(Earlier: open. Found on the Mac 2026-11-21 in a review of the iOS layout-from-slots work; not run on Android.)* iOS 2026-11-28: the lab's new component rows (dl7-flex-comp, dl7-flex-comp-col) checked on the iOS 26 simulator (zn ci 17pro) with a temporary UI probe: 1:1 narrow, 1:3 wide (84 / 252 pt in the Row, 29 / 87 pt in the Column). No committed iOS UI test.
- **Problem:** `ZnRenderer.kt` reads a child's flex slot with the parent's `inst`: Row (`ZnRow`, the `childFlex` line,
  about line 230), Column (`ZnColumn`, about line 577) and the wrap row (about line 1674) all do
  `inst.finiteNum(child.flexSlot)`. When the child is a mounted component (its root node lives in another instance,
  `ref.instance`), that reads the slot with the same number in the parent's instance: the wrong value, or nothing.
- **Why it matters:** `<Row><MyCard style={{ flex: grow() ? 3 : 1 }} /></Row>` where the flex is decided inside the
  component gets a wrong or fixed weight on Android. iOS reads it from the child's own instance (`znSlotFlexes`, `r.inst`),
  so the two platforms differ.
- **Fix:** read `ref.instance.finiteNum(child.flexSlot)` in the three places (and anywhere else a child's slot is read
  with the parent's `inst`).
- **Check on Android (Windows):** a component whose root has `flex` from a signal, inside a Row and a Column, toggled
  at runtime: the weights change as on iOS (DynamicLayoutLab section 7's flex row is a plain Box, so it doesn't cover
  this; add a component case).

## A27. A "%" width from a signal inside a Row is a fraction of the room left, not of the Row (from iOS work)
- **Status:** fixed on Android 2026-11-28 (3a00a70). Checked on the API 33 emulator: bar widths 33/50/75/100% give 92.6 / 140 / 200 / 200 dp in a 280 dp row, as expected. *(Earlier: open, a difference. Found on the Mac 2026-11-21 in the same review; not run on Android.)* iOS 2026-11-28: on the iOS 26 simulator, measured from screenshot pixels in a temporary build where the bar is 20 pt tall (so the Row's own grey shows below it): the bar after the 80 pt box is 92 pt at 33% and 140 pt at 50% (pass). At 75% and 100% the bar is 210 and 280 pt while the Row's grey still ends 280 pt from its start, so the bar sticks out past the Row's end (at 100% past the card's border too), as RN, where nothing shrinks by default; Android stops it at the 200 dp left. Logged in platform-differences.md (`<Row>`); not an iOS regression. No committed iOS UI test.
- **Problem:** a static `width: "50%"` in a Row uses the Row's own width (`znPercentOfRow`, the 2026-11-09 fix), but a
  "%" that comes from a slot goes through `dynamicSize` → `resolveSizePx(value, constraints.maxWidth, …)`. In a Compose
  Row `constraints.maxWidth` is what is left after the children before it, so the same "50%" gives a smaller box when it
  changes at runtime. iOS (`ZnPercentKey`) and RN use the Row's full width in both cases.
- **Fix:** give the slot path the Row's width too (the saved `rowWidth`, as `znPercentOfRow` does) when the child sits
  in a Row; a Column's offered width is already the full width.
- **Check on Android (Windows):** DynamicLayoutLab section 3 ("Cycle Width %") with a fixed-width sibling before the
  bar in the same Row: 33 % and 50 % of the Row's width, as on iOS.

## A28. A transparent route with a transition other than "none" may animate the screen below it too (from iOS work)
- **Status:** documented 2026-11-29 (2932e2f): a transparent route with a push or slide may also move the screen below on Android; use transition "none" or "fade" for a see-through screen. *(Earlier: open, possible, not run on Android. Seen in the code on the Mac 2026-11-21 while mapping iOS's
  `transparent: true`.)*
- **Problem:** `ZnSeeThroughStrategy` (`ZnNavHost.kt` ~371) puts the screen below a transparent one in the same scene.
  When the transparent route has a transition other than `"none"`, the screen below appears in both the old and the new
  scene, so it may slide or fade along with the transparent screen instead of staying still. The code's own comment
  (`ZnNavHost.kt` ~333) expects transparent routes to use `"none"` and animate their own content.
- **Why it matters:** an app that gives a transparent route a `fade` or `slide` gets a moving background on Android.
  iOS will keep the screen below still.
- **Fix:** either keep the screen below out of the animation, or document that transparent routes should use
  `transition: "none"` (and maybe warn in the compiler).
- **Check on Android (Windows):** add `transition: "fade"` to the sample's `photoViewer` route (or any transparent
  route) and open it: does the screen below move or fade?
- **Update 2026-11-22:** iOS now has transparent routes (round 2b): only the see-through screen animates. Read again
  in `ZnNavHost.kt` ~289 and ~371-391, the Android problem looks real. Easier check: Dev > Core lab > "Open sliding
  see-through" (route `seeThroughSlide`, transition "push"): does the core lab move? Pavan to decide (the iOS job
  recommends fixing Android so only the see-through screen animates, and keeping the "use none" advice in the docs).

## A29. A Sheet's backgroundColor may be painted twice (from iOS work)
- **Status:** fixed on Android 2026-11-28 (ef1dda3, 912feaf). Checked on the API 33 emulator: a see-through Sheet (rgba white 0.8) paints its colour once. A faint ring 3-4 levels darker shows along the content box's padding, probably the shadow showing through the see-through card; not confirmed. *(Earlier: open, possible, minor (overdraw only). Seen in the code on the Mac 2026-11-21.)* iOS 2026-11-28: the new platform-differences line is right. From a code read (no sheet screenshot taken), iOS paints a see-through Sheet colour on the card and again on the content below the 20 pt grabber band (ZnSheetContent → ZnNodeView → ZnPaint), in both the UIKit and SwiftUI sheets. Not changed on iOS yet. ComponentsTests (its Sheet) pass 3 of 3, ScrollWinsTests and ModalDragTests 3 of 3.
- **Problem:** `ZnSheet.kt` paints `s.background` on the card (~377), and the sheet node's own style (which carries the
  same `backgroundColor`) is applied again to the inner content box. Nothing looks wrong; it is one extra full-size
  paint while the sheet is open or dragged.
- **Fix:** don't apply `backgroundColor` to the inner box when the card already paints it.
- **Check on Android (Windows):** Layout Inspector or "Debug GPU overdraw" on a Sheet with a backgroundColor.

## A30. The Motion OTA gate's name list misses some motion APIs (from iOS work, shared compiler)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): the needs in zn-bundle.json are right (the updates CLI has no dry-run mode, so the bundle file was read directly). *(Earlier: fixed in the compiler on the Mac (iOS round 1: `GATED_CORE_MODULES` plus compiler/test/modules.test.ts, with a test that every motion export of core is gated or named as plain JS); not run on Android. Two sample files now newly need Motion: `examples/sample/src/ImageViewerLab.tsx` and `plugins/device-test/src/index.ts`. On iOS this changes nothing yet: the iOS stub registers Motion version 1 until the real engine's gate step.)*
- **Problem:** `compiler/src/modules.ts` `GATED_CORE_MODULES` lists the motion names that make a bundle declare the
  `Motion` module, but leaves out `useElementMotion`, `useTilt`, `useFrame`, `nativeMotion`, `interpolateColor`,
  `self` and `parent`. A bundle that uses only those doesn't declare Motion, so a phone without Motion would accept it
  as an OTA update and then fail at runtime.
- **Why it matters:** on Android every host has Motion, so nothing breaks there today; it matters for iOS builds with
  the Motion stub, and for any future host that lacks a module.
- **Fix:** add the names (with compiler tests). Android sees bundles that now also declare Motion, which every Android
  host has.
- **Check on Android (Windows):** after it lands, build the sample and ZeroBill bundles and run the OTA upload check
  (`bun run updates` dry run): the Motion requirement should be the same version as before.

## A31. A reorderable List row's `onLongPress` probably fires as the drag starts (from iOS work)
- **Status:** fixed on Android 2026-11-28 (c224e2b, 4037367, b19e5bc). Checked on the API 33 emulator: rows in a reorderable List are no longer long-clickable and a drag runs no row onLongPress; a Sheet declared inside a reorderable row keeps its own onLongPress. The TalkBack long-press action was checked only through long-clickable=true, not with TalkBack running. *(Earlier: open, not run on Android. Found on the Mac 2026-11-21 (iOS round 1, reading the code).)*
- **Problem:** `ZnPress.kt` (~98-102) starts its own `delay(longPressTimeoutMillis)` and then sends `onLongPress`.
  `ZnReorder.kt` `modifier()` (~200-218) watches the touch at the Initial pass and takes nothing until the same
  timeout. So both happen: the row lifts for the drag and the row's `onLongPress` (a menu, say) fires too.
- **Pavan's decision (2026-11-21):** in a `<List reorderable>` the long press only drags; a row's `onLongPress` is
  ignored. The compiler now prints a build warning for this case (compiler/test/build-warnings.test.ts).
- **Fix:** in a reorderable list, `ZnPress` doesn't send `onLongPress` for a press inside a row (e.g. the list provides
  "reorder on" through a CompositionLocal and `longPressOn()` answers false); drop the row's accessibility long-click
  action too. Update docs/motion.md §11 ("compete" → "the long press only drags").
- **Check on Android (Windows):** a `<List reorderable>` whose row has `<Pressable onLongPress={() => log("long")}>`;
  long-press a row. Today: does "long" print as the row lifts? After the fix: the row lifts and nothing prints; with
  `reorderable={false}`, "long" prints.

## A32. An explicit `autoCapitalize="sentences"` gives no capitals with a keyboardType or a secure field (from iOS work)
- **Status:** fixed on Android 2026-11-28 (de1bc77, 967adc6). Checked on the API 33 emulator: a field with autoCapitalize sentences and keyboardType email gets inputType 0xc021 (caps sentences); without it 0x8021. *(Earlier: open, not run on Android. Found on the Mac 2026-11-21 (iOS round 1).)* iOS 2026-11-28: ZnUIRules matches (ios/tests/uirules 43 checks pass). On the iOS 26 simulator, with temporary fields and a UI probe reading the keyboard's shift key once each field had focus, the same with the UIKit field (the default) and the SwiftUI one (ZN_IOS_FIELD=swiftui): not written → shift on; "none" → off; email + "sentences" → on; email not written → off; secure + "sentences" → off; secure not written → off. So a written "sentences" works with a keyboardType, but on a secure field the keyboard starts small anyway: the rule gives sentences (uirules checks it) and the field passes it on (znApplyInputTraits, .textInputAutocapitalization); the probe did not read the trait back. Logged in platform-differences.md. No lab or UI test writes "sentences"; TextPolish, Input, A11yLab and ChecksLab UI tests pass 3 of 3.
- **Problem:** `ZnTextField.kt` ~147-152 maps `autoCapitalize`; an explicit `"sentences"` falls into the `else` branch
  and gives `None` on a field that has a `keyboardType` or is secure. RN capitalises sentences there. (Correction
  2026-11-28: iOS did not; its `ZnFieldRules.autocap` copied this Android rule. Both now use a written `"sentences"`
  as written: Android `ZnTextFieldCaps.kt`, iOS `ZnUIRules.swift`.)
- **Fix:** map `"sentences"` to `KeyboardCapitalization.Sentences` whatever the keyboard type; keep the default
  (not written) as today.
- **Check on Android (Windows):** `<TextField autoCapitalize="sentences" keyboardType="email-address">`: the keyboard
  should start in capitals.

## A33. Window values stay 0 in JS after a dev reload or an in-place OTA (from iOS work, Motion)
- **Status:** fixed on Android 2026-11-28 (15851eb). Checked on the API 33 emulator: after a zn dev reload a JS watch of env.width follows a rotation again. *(Earlier: open, not run on Android. Found on the Mac 2026-11-21 (iOS round 1, motion engine review).)*
- **Problem:** `ZnMotion.kt` `reset()` (~547) disposes only ids above `ENV_LAST`, so the `watching` jobs for the window
  ids 1-15 survive a reload. Then `watch()` (~748-755) returns early on `watching.containsKey(id)` and never sends the
  current value. The new JS starts its env entries at 0 (core motion.ts `envSource`), so `env.width` and the other
  window values read 0 in JS until the window changes.
- **Fix:** in `reset()`, cancel and clear every `watching` job; and a `watch(on)` for an id already watched sends its
  value now. iOS does both.
- **Check on Android (Windows):** a screen that reads `env.width` in JS (`v()` or `derive`), then a dev reload: it reads 0
  until a resize or rotation.

## A34. `v.sequence([], { repeat: "forever" })` spins on the main thread (from iOS work, Motion)
- **Status:** fixed on Android 2026-11-28 (1a18b56). Checked on the API 33 emulator: v.sequence([]) and an empty forever sequence finish in about 9 ms; no skipped frames, no ANR. *(Earlier: open, not run on Android. Found on the Mac 2026-11-21.)*
- **Problem:** `ZnMotion.kt` ~680: `while (plays < 0 || play < plays)` with no steps; `runSteps` returns true without
  suspending, so the coroutine never yields and the main thread freezes.
- **Fix:** an empty sequence finishes at once with `finished: true` (iOS does this).
- **Check on Android (Windows):** call `v.sequence([], { repeat: "forever" })` from any screen: today the app hangs (ANR).

## A35. A motion value read in JS on a screen with no gesture never got native's values (from iOS work, shared JS)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): the run param works as the query ?run=true. *(Earlier: fixed in shared JS on the Mac 2026-11-21 (`packages/core/src/motion.ts` `listen`: a source's first read calls `listen()`); not run on Android.)*
- **Problem:** before the fix, a value read in JS (`v()`, `derive`, `map`, `follow`) on a screen with no gesture never
  subscribed to native, so its JS copy stayed at its first value. Android has the same bug on builds before the fix.
- **Check on Android (Windows):** cold-start `zn://sample/dev/motion/engine` with `{"run":true}` before opening any
  gesture screen: on a build with the fix the "derive" and "map" checks pass (before it they stay at 0).

## A36. A missing FormData file part fails mid-upload as `connection_lost` (from iOS work, fetch)
- **Status:** fixed on Android 2026-11-29 (deed62a, e94c977): a FormData file whose open or read never returns fails at the timeout, once, with the same timeout error. Only calls with a file part change. Checked on the API 33 emulator with a pipe as the file: timeout at 2.0 s, and the whole fetch lab still passes (42 / 42). *(Earlier: fixed on Android 2026-11-28 (a0fba84, 83ce8a9). Checked on the API 33 emulator: a missing file is refused as invalid_request (before: connection_lost), the 3 MB and 200 MB parts stream, abort works, and a blocked file open no longer holds other fetches. **Left:** `timeout` does not cover a file open that blocks (a FIFO, a slow provider): ZnFetch rejects JS only from OkHttp's onFailure (ZnFetch.kt ~419-437), which waits for the open to return (seen 7 s and 30 s). Decision: reject JS when the call timeout fires, without waiting for onFailure. *(Earlier: open, not run on Android. Found on the Mac 2026-11-21 (iOS round 1).)*)*
- **Problem:** `ZnFetch.kt` `multipart` (~583-595) and `UriBody` (~637-650): a missing or unreadable `file://` /
  `content://` part isn't refused before sending. `contentLength()` swallows the error (-1, so the body goes chunked),
  then `writeTo` throws `FileNotFoundException` during the call, which `errorCode`'s else branch reports as
  `connection_lost` (or `offline`). iOS rejects `invalid_request` with the path before sending. Also, `UriBody` reads
  the length once and opens the stream again in `writeTo`: if the file changes in between, the declared length and the
  bytes differ (low priority).
- **Fix:** in `multipart()`, open each URI once (`openAssetFileDescriptor`, or `openInputStream` and close it) and
  reject `invalid_request` with the URI when that fails.
- **Check on Android (Windows):** `/dev/fetch` with `{"only":"missing file"}` (plus the lab's `port`/`dir` params): see
  which code "FormData missing file" prints. After the fix, make that lab case expect `invalid_request` on both.

## A37. A kept background task JS is still running may be aborted by its answer-by limit (from iOS work)
- **Status:** open, possible, not run on Android. Found on the Mac 2026-11-21 (iOS round 1, push and background review).
- **Problem:** on iOS a kept task that JS was already running got aborted at the caller's answer-by limit, which deleted
  its saved copy (fixed on iOS: the caller is answered in time, JS goes on to the task's own limit). On Android, check
  `ZnBackground.kt`'s time-limit path: can a task kept across process death be aborted by a limit counted from `run()`
  while JS is still running it? If so, its saved copy is lost the same way.
- **Check on Android (Windows):** a kept task that reaches JS late, with a handler longer than the time left: is the
  saved copy dropped before JS finishes?

## A38. Stacked SVG drop shadows: check the fixture on Android (from iOS work)
- **Status:** fixed on Android 2026-11-29 (b898577): drop shadows where filters can't run move by the offset in the group's units. Checked on the API 33 emulator in a pattern tile (the measured edge matches dy × scale, not dy × scale²). Not run: API 28. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): the SVG shadow fallback (before Android 12, run on API 28) is right at 40 dp but wrong at 96 dp: the offsets seem scaled twice or cached by size. *(Earlier: check only. Added 2026-11-21 with iOS's drop-shadow fallback.)*)*
- **Check on Android (Windows):** svgLab's `shadow-skew.svg` should show the dot's green shadow on its left and both
  stacked shadows to the right and below. Android 12+ runs the real filter (RenderEffect); also look at the fallback
  path (a pattern tile, or Android before 12).

## A39. An animated `scrollToOffset` to anything but 0 lands at an estimated place (from iOS work, Lists)
- **Status:** not reproduced on Android 2026-11-28 (API 33 emulator): the lab's only animated scrollToOffset list has equal 72 dp rows, so the estimate is exact. The A81 check with mixed heights found the related estimate error (see A81). *(Earlier: open, not run on Android. Found on the Mac 2026-11-22 (iOS round 2, List extras).)*
- **Problem:** `ZnRenderer.kt` ~820-828, ZnLazyList's scroll-command "offset" / "to" branch: an animated scrollToOffset
  uses `animateScrollBy` from `estimatedScrollPx`, the average size of the visible rows. With rows of different heights
  it lands off. iOS lands exactly, with a short correction while row sizes settle.
- **Check on Android (Windows):** in rnPropsLab's extras list, from the top, call `scrollToOffset({ offset: 600,
  animated: true })`, then the same with `animated: false`, and compare where each lands.

## A40. An inverted List with a ListHeaderComponent may not follow the newest row (from iOS work, Lists)
- **Status:** fixed on Android 2026-11-29 (058e45b, 693536a): an inverted List with a header follows a new row when the newest row is in view, also after the header scrolled out; a header scrolled further than 24 dp is not pulled back. Checked on the API 33 emulator in the chat lab (the tall-header case only by unit test: the lab's header is 14 dp). See A134. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): once the header is out of view, firstVisibleItemIndex is no longer 0, so the chat stops following new rows although the newest row is fully visible. *(Earlier: open, possible, not run on Android. Found on the Mac 2026-11-22.)*)*
- **Problem:** `ZnRenderer.kt` ~1112, ZnLazyList's follow-newest effect (`LaunchedEffect(firstKey) { if (follow ...)
  state.scrollToItem(0) }`). The header is lazy item 0, so a "follow" test based on `firstVisibleItemIndex == 0` may
  be about the header, not the newest row.
- **Check on Android (Windows):** chatLab, stay at the bottom and tap "Add message" a few times: each new message should
  stay in view above "Ravi is typing…".

## A41. Canvas image loads restart on every command list (from iOS work, Canvas)
- **Status:** fixed on Android 2026-11-29 (59f2818): a Canvas picture that failed is not asked for or warned about again while the lists use it, and one still loading goes on into the next list, as iOS. Checked on the API 33 emulator for the failed half (one warning per picture over ~25 lists); the loading half by code only. *(Earlier: open, a difference. Pavan to decide (the iOS job recommends making Android match iOS).)*
- **Problem:** `ZnCanvas.kt` ~1048-1051 with `ZnCanvasImage.kt` ~40-88 (`startCanvasImages` in
  `DisposableEffect(commands)`): each new list cancels the loads that haven't finished. A picture slower than the list's
  refresh never shows, and a failed picture is requested and warned about again on every list. iOS keeps a running
  load for the next list, doesn't retry a failed picture while the lists keep it, and retries after the Canvas leaves
  and comes back.
- **Check on Android (Windows):** CanvasLab tile 1 now has a picsum photo in its 500 ms list. Throttle the network to
  2G: the photo never appears while the ticks run, and a proxy shows a new request every 500 ms.

## A42. Bad Canvas path data doesn't name the field (from iOS work, Canvas)
- **Status:** fixed on Android 2026-11-28 (a871a81). Checked on the API 33 emulator: a path whose data makes Compose throw (an unknown command) logs one '"d" is not valid path data' warning and draws nothing. Data Compose accepts quietly (d='M 10 zz') gives no warning and, as a clipPath, clips everything away; not compared with iOS. *(Earlier: open, minor. Found on the Mac 2026-11-22.)*
- **Problem:** `ZnCanvas.kt` ~459 and ~478 (`pathParser.pathStringToNodes`): a bad `d` gives Compose's exception text,
  or none, and the warning doesn't say `"d"`. iOS says `"d" is not valid path data; skipped`.
- **Check on Android (Windows):** `draw.path("M 0 0 X 5 5", …)`, then read logcat.

## A43. A boolean Canvas `fontWeight` is dropped silently (from iOS work, Canvas)
- **Status:** fixed on Android 2026-11-28 (98e2168). Checked on the API 33 emulator: Canvas text with fontWeight: true logs one warning and draws at normal weight. *(Earlier: open, minor.)*
- **Problem:** `ZnCanvas.kt` ~508: a `fontWeight` given as a JSON boolean falls to `else -> null`, with no warning.
- **Check on Android (Windows):** `{"type":"text","text":"a","x":0,"y":10,"options":{"fontWeight":true}}` gives no
  logcat warning.

## A44. A motion corner from a null value reads 0 (from iOS work, Motion)
- **Status:** fixed on Android 2026-11-28 (4fc5ccd). Checked on the API 33 emulator: a motion corner set to null is read as 'no value' (the view's borderRadius), not 0. *(Earlier: open, not run on Android. Found on the Mac 2026-11-22 (iOS round 2, motion bindings).)*
- **Problem:** `ZnMotionUi.kt` ~129-137: a corner slot whose value is null reads 0 instead of falling back to the
  written corner, then `borderRadius`. iOS falls back.
- **Check on Android (Windows):** `borderRadius: v.map(...)` plus `borderTopLeftRadius` from a signal that is null: the
  top-left corner comes out square.

## A45. `siteUsed` misses `cameraDistanceSlot` (from iOS work, Motion)
- **Status:** fixed on Android 2026-11-28 (338b7c0). Checked on the API 33 emulator: measured edge heights fit camera distance 5.5 only (the derive), not the default 8. *(Earlier: open, not run on Android.)* iOS 2026-11-28: on the iOS 26 simulator the lab's mk4-camera-self card (cameraDistance self.width / 20) looks to turn with a deeper look than the card above it (one screenshot taken mid-turn: looked at, not measured). No committed iOS UI test.
- **Problem:** `ZnRenderer.kt` ~1241-1242 (`siteUsed`) lists the layer slots that read `self` / `parent` but not
  `cameraDistanceSlot`, so a node whose only site formula is its cameraDistance never gets its size.
- **Check on Android (Windows):** `cameraDistance: derive(() => self.width / 20)` alone on a turned box never changes.

## A46. A raw motion value in a `<Text>` prints control characters (from iOS work, Motion)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: show nothing plus a dev warning (fix/r3-motion), as React does for a function child. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). fixed on branch fix/r3-motion (2026-11-29, shared JS str()): a motion value in a <Text> without format() shows nothing, with one warning. Not merged: waits for Pavan's answer (nothing plus a warning, or a default number format). · **iOS 2026-11-28:** iOS shows the same 'function read() { [bytecode] }' (simulator "zn g3 b", /dev/motion/bindings g),
  testID raw-motion, label read by a UI test probe). Same JS path on both: the compiler turns `<Text>{t}</Text>` into
  `slot(i, s, () => str(t))`, and core `str()` (packages/core/src/view.ts) only knows `v.format()` labels, so a motion
  value (a function) goes through `String(v)`. A bun probe of `slot(() => str(t))` sends the function's source as the
  patch (under Hermes that source reads 'function read() { [bytecode] }'), while `slot(() => t)` sends "\u0000m100". So
  neither native fix is reached; iOS needs no change. Fix in core (shared, not done here): `str()` turns a motion value
  into "" (or its "\u0000m<id>" ref) and logs once "use v.format()", with a test in packages/core/test/motion.test.ts.
  The lab comment at MotionBindingsLab g) ("shows nothing (as on iOS)") is true only after that fix. *(Earlier: fixed on Android 2026-11-28 (d3dad69): native display() shows nothing for a raw motion value (unit test). **But** on the API 33 emulator `<Text>{t}</Text>` with a timeline still shows 'function read() { [bytecode] }' with no warning: JS turns the motion value (a function) into text before native sees it, so the fix is never reached. Needs a look at how a motion value in a Text child is sent from JS (packages/core), and what iOS shows. *(Earlier: open, minor.)*)*
- **Problem:** `ZnRenderer.kt` ~1322 (`display`): a "\u0000m<id>" string (a motion value put in a Text without
  `format`) is drawn as is. iOS shows "".
- **Fix:** show "" for such a string (and maybe a debug warning to use `v.format()`).
- **Check on Android (Windows):** `<Text>{v}</Text>` with a motion value `v`.

## A47. Some motion formulas are read with no site (from iOS work, Motion)
- **Status:** fixed 2026-11-29 (77f148b, Android and iOS): a width or height formula that reads self.width or self.height is refused (the size is not written) with one warning. Unit test ZnLayoutGuardsTest; no sample screen uses it, so not run on a device. Swift needs the Mac. *(Earlier: open, a gap. iOS matches Android today.)* iOS 2026-11-29: the Swift builds and ios/tests/motion passes (357 checks), with new checks of the flag (04a301c): sw and sh, alone, through a map, a colour map or a formula input, are flagged; pw, constants and plain values are not, as ZnLayoutGuardsTest. By code read, znBoundSize refuses the same formulas as resolveSizePx (only a width or height that follows a motion value). A refused size is not written, as if unset: the node takes its content's size, or fills where its parent stretches it, as on Android. The warning is logged once per run on iOS and once per element type and prop on Android (a small difference, left). parent.* in a size slot, and the backgroundColor and corner formulas, still read 0 with no site on iOS, as on Android (A47's other half, still open). The znBoundSize branch has no Mac test (SwiftUI) and no sample screen uses it, so it was not seen on the simulator.
- **Problem:** `parent.*` / `self.*` read 0 in these, because they are read with no site:
  - backgroundColor colour formulas: `ZnAnimation.kt` ~372-376 (`znBackground`);
  - `width` / `height`: `ZnRenderer.kt` `resolveSizePx`, `read(null)`;
  - motion corners: `ZnMotionUi.kt` ~135, `read(null)`.
- **Check on Android (Windows):** a box with `width: derive(() => p * parent.width)` stays 0 wide.
- **Fix (both platforms, later):** read them with the node's site, as opacity and transforms do.

## A48. An `animate` `from` play towards a moving motion value sits at `from` (from iOS work, Motion, both platforms)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: `from` is used once, then the play follows the moving target from where it is (RN tracking, Reanimated, Flutter TweenAnimationBuilder, Compose Animatable). open, a design question for Pavan (the iOS job recommends fixing both, Android first).
- **Problem:** `ZnAnimation.kt` ~508 (`znMotion` restart flow): a `from` play restarts on every change of `rest()`.
  With a rest that follows a playing motion value it restarts each frame and stays at `from`. iOS now does the same.
- **Check on Android (Windows):** `animate={{opacity:{from:0}}}` with `opacity: t.map(...)` while `t` plays.

## A49. `maxFontScale={0}` draws text at size 0 (from iOS work, Text)
- **Status:** fixed on Android 2026-11-28 (c409b3c). Checked on the API 33 emulator: the text-polish cases render with the font-scale cap. *(Earlier: open, not run on Android. Found on the Mac 2026-11-22 (iOS round 2, text and accessibility).)* iOS 2026-11-28: on the iOS 26 simulator at the largest text size, tp-cap-none, tp-cap-zero and tp-cap-negative are all 47.3 pt tall (pass). No committed iOS UI test.
- **Problem:** `ZnTemplate.kt` ~441-444 (`fontScaleCap`): a cap of 0 gives a scale of 0, and a negative cap a negative
  scale. iOS, like React Native's `maxFontSizeMultiplier=0`, treats a cap of 0 or less as no cap.
- **Check on Android (Windows):** `<Text maxFontScale={0}>` with the phone's font size above 1.0: the text disappears.

## A50. Pressable roles "link" and "text" read as a button (from iOS work, accessibility)
- **Status:** fixed on Android 2026-11-29 (88ad76a): roles "link" and "text" get no role instead of Button (Compose has no link role), so TalkBack reads "Terms, double tap to activate". Not run: needs TalkBack and a person (uiautomator shows the same class either way). *(Earlier: open, a difference. Pavan to decide (iOS reads them as a link and as text, as React Native on iOS).)*
- **Problem:** `ZnPress.kt` ~75-76: roles "link", "text" and any role not listed fall to `else -> Role.Button`, so
  TalkBack says "button". A tappable Text (the TEXT clickable in `ZnRenderer.kt`) is always `Role.Button`.
- **Check on Android (Windows):** /dev/a11y with TalkBack on. In section 5 "Terms" and "Read only", and in section 11
  "Privacy policy" and "Skip", all read as buttons today.

## A51. A labelled Box with a Switch inside: check TalkBack (from iOS work, accessibility)
- **Status:** not run on Android 2026-11-28: adb input does not reach TalkBack on the emulator. Needs a person. *(Earlier: check only.)*
- **Check on Android (Windows):** /dev/a11y section 6, "Card settings", with TalkBack: it should read "Card settings",
  then the Switch "Card on" on its own. iOS does this now.

## A52. Predictive back on a see-through "push" route probably drags the screen below too (from iOS work, navigation)
- **Status:** not run on Android 2026-11-28: needs an API 34+ image with predictive back. *(Earlier: open, possible, not run on Android. Found on the Mac 2026-11-22 (iOS round 2b, transparent routes).)*
- **Problem:** `ZnNavHost.kt` ~289 and ~371: the see-through scene holds the screen below, so a predictive back gesture
  on a transparent route with transition "push" probably drags the whole scene. iOS drags only the see-through screen.
- **Check on Android (Windows):** Dev > Core lab > "Open sliding see-through" (route `seeThroughSlide`), then a slow
  predictive back: does the core lab move with it?

## A53. A Switch or Checkbox inside a Pressable fires both (from iOS work, touch)
- **Status:** fixed on Android 2026-11-28 (11ab89f, 028b504). Checked on the API 33 emulator: a Switch, Checkbox or rail switch inside a pressable row or card now gets the tap alone (no row press, no row highlight while held); a sideways drag from the rail switch scrolls the rail. A tap on the exact bottom-edge pixel of the control goes to the row only (1 px edge). *(Earlier: open, a design question for Pavan (the iOS job recommends "the innermost wins" on both platforms; until he decides, iOS keeps its old behaviour).)*
- **Problem:** `ZnSwitch.kt` ~91-103 and `ZnCheckbox.kt` ~94-105 with `ZnPress.kt` ~91 and ~116: the toggle's
  pointerInput never consumes the down or the up, so the parent Pressable's `awaitFirstDown()` /
  `waitForUpOrCancellation()` sees an unconsumed up, and both onValueChange and onPress fire.
- **Check on Android (Windows):** `<Pressable onPress={log}><Switch value onValueChange={log2} /></Pressable>`: tap the
  Switch and look for both log lines.

## A54. See-through lab: what taps should do (from iOS work, check only)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): pass, same as iOS.
- **Check on Android (Windows):** Dev > Core lab > "Open see-through screen": a tap on the dim backdrop over "Run task"
  should reach the core lab ("core-lab task lab.echo"), as on iOS. In "Row with a disabled switch", a tap on the
  disabled Switch should log "see-through-lab row press" only.

## A55. A white mask whose shape has a `filter` becomes a clip (from iOS work, shared compiler)
- **Status:** fixed 2026-11-29 (45c89cb, b537c3a, f55a3fb): a white mask whose shape has a filter, or a difference / exclusion blend, stays a mask; other blend modes stay a clip (Android fills a luminance mask with black first). Checked by compiling the sample SVG (MK kept with its blur) and svg.test.ts. *(Earlier: open. Both platforms draw it wrong. Pavan to decide (the iOS job recommends the one-line fix).)*
- **Problem:** `compiler/src/svg.ts` ~1602 (`whiteMask`, used at ~1580) rejects shapes with clip-path or mask, but not
  ones with `filter` (and probably `mix-blend-mode`), although its comment says "no effects". So a luminance mask of
  opaque white shapes, one blurred, is compiled into a clip and the blur is lost: a hard edge where browsers show a
  soft one.
- **Fix:** also reject a shape with `filter` (and `mix-blend-mode`) in `whiteMask`.
- **Check (any machine):** in `examples/sample/src/svg/r13/filter-in-pattern.svg`, change the `#dotMask` circle's fill
  from `#FFFFFE` to `#FFFFFF`: the compiled data loses its second `FL` filter and the mask becomes a clip of the
  circle path. On Android, use that blurred mask outside a pattern to see its edge go sharp.

## A56. A filter, mask or clip in object units on text alone hides the text (from iOS work, shared compiler)
- **Status:** documented 2026-11-29 (a70e99f, d4ea753): docs/svg.md says a filter, mask or clip on text alone needs userSpaceOnUse. *(Earlier: open, both platforms. Pavan to decide: estimate a text box in the compiler (the iOS job's recommendation)
  or document "use userSpaceOnUse".)*
- **Problem:** `compiler/src/svg.ts` contentBox (~1620, called from userBox and filterOf ~1272) ignores `<text>`, so a
  `<g filter>` holding only text, with the default objectBoundingBox units, gets an empty box and is hidden.
- **Check:** in `examples/sample/src/svg/r13/filter-blend.svg`, remove `filterUnits="userSpaceOnUse"` and the
  x/y/width/height from `#glow`: the "zn" text vanishes.

## A57. A blur with one side 0 still blurs that side slightly (from iOS work, Svg)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): about 2 partly-covered px per edge where a plain edge has 1. The radiusY 0 trial needs a code change. *(Earlier: open, minor. iOS copies it for parity.)*
- **Problem:** `ZnSvgEffects.kt` ~209-212: a zero side passes radius 0.01, about a 0.5 px blur, so `stdDeviation="4 0"`
  is a little soft vertically. (`ZnSvgEffects.kt` ~224-228, plus as BlendMode.PLUS, is correct: don't change it.)
- **Check on Android (Windows):** zoom into svgLab's "across only" bar and look at its top and bottom edges.

## A58. The first `screen_<route>` trace may have no `zn_bundle` (from iOS work, firebase-perf)
- **Status:** fixed on Android 2026-11-28 (99e6a7c). Unit tests only (no unit test for bundleKnown either); the emulator check needs the bundle label to come after the first screen trace (a test build). Not run. *(Earlier: open, not run on Android. It happened on iOS and was fixed there (an open trace gets the label when it arrives).)*
- **Problem:** `plugins/firebase-perf/android/.../PerfPlugin.kt` ~58 and ~138-141 set `zn_bundle` only when a screen
  trace starts. If the first route comes before `ZnBundles.watchRunning` delivers the label, that trace has none.
- **Check on Android (Windows):** start with `-e ZN_ROUTE perfLab` and `firebase_performance_logcat_enabled`, and read
  the first `screen_` trace's attributes.

## A59. firebase-perf: smaller issues (from iOS work)
- **Status:** fixed on Android 2026-11-28 (ed3be8b, 50bcb97). Unit tests only (OpenTracesTest); the emulator path needs a JS reload during an open trace. *(Earlier: open, minor; read the code.)*
- `PerfPlugin.kt` ~221-225 (`PerfRules.frameKind`): a frozen frame isn't also counted as slow (Firebase's own
  `_fr_slo` counts both). The shared README now says `frames_slow` leaves out frozen frames, so either keep that or
  change both.
- `PerfPlugin.kt` ~166-176: the 64-trace check and the insert aren't atomic, and a reused `id` replaces a running trace
  without stopping it.

## A60. webview: media may keep playing while the page is paused (from iOS work)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: keep pausing media (stricter than RN and Flutter); fix the page reloading on return. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). checked on Android 2026-11-28 (API 33 emulator): a WebView under a pushed zn screen stops its sound, but the page never reports 'media paused', and on return it loads from scratch (new ready and load, page state lost). *(Earlier: open, not run on Android. iOS suspends media while paused.)*
- **Problem:** `WebViewPage.kt` ~280-290 (`resume()` / `pause()`).
- **Check on Android (Windows):** WebViewLab > Inline upload > "Play tone" > "Open fake screen": the page should report
  "media paused".

## A61. webview uploads: checks on Android (from iOS work)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): on API 33 a Back out of the chooser answers 0. The Android 14+ cancelled-picker part was not run (no API 34 image). *(Earlier: check only.)*
- **Check on Android (Windows):**
  - Android 14+: WebViewLab > Inline upload > "Pick files", then back out of the picker: the lab should log "upload
    answered: 0" (`WebViewPage.kt` ~373-431, pickFiles).
  - Uploads off: the new showPicker, open shadow and closed shadow buttons should each log "upload answered: 0" with
    no chooser (`WebViewPage.kt` ~383-389, onShowFileChooser). With uploads on they should be counted.

## A62. webview: reload of an inline page (from iOS work)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): a WebView reload of a loadDataWithBaseURL page reloads the inline html, even after pushState; it does not fetch the base URL. *(Earlier: open, possible, not run on Android.)*
- **Problem:** after `loadDataWithBaseURL`, does reload reload the html or fetch the base URL? iOS had this bug and now
  tracks the inline navigation.
- **Check on Android (Windows):** WebViewLab > Inline upload, then "#frag" or "pushState", then Reload: the page should
  still show "Pick files", with no load error. "Upload, bare base", then Reload, should behave the same.

## A63. Pinch and rotation are measured in the node's own transformed space, so a node scaled or turned by its own gesture lags (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-29 (1bcdd10, 32fb93a): a pinch and a rotation measure the fingers in the window, as iOS. Not run: the emulator image refuses sendevent, so it needs two fingers on the Lava (GestureLab c, two 60° turns in a row). *(Earlier: open, Pavan to decide (rec: fix Android). Found on the Mac 2026-11-23.)*
- **Problem:** `ZnGesture.kt` ~870-874 (`PinchRec.spread`) and ~931-934 (`RotateRec.angleOf`) measure the fingers in the
  node's transformed space. When the node's scale or rotation follows the same gesture, the pinch converges to about the
  square root of the finger spread and the rotation lags. iOS measures in the window.
- **Check on Android (Windows):** GestureLab (`/dev/motion/gestures`) c: turn two fingers 60°; onEnd's angle isn't 60.
  MotionVideoLab: the card grows slower than the fingers.

## A64. useLongPress sends `begin` twice per touch (from iOS work, round 3)
- **Status:** fixed 2026-11-29 (8395b23, Android and iOS): a long press sends one begin per touch. Checked on the API 33 emulator with the cards lab's story card (dc647f4 logs each begin): one line per touch. The Swift change and ios/tests/gestures need the Mac. *(Earlier: open, Pavan to decide (rec: fix). Found on the Mac 2026-11-23.)* iOS 2026-11-29: pass. The Swift builds; ios/tests/gestures (229 checks) passes with ["begin", "start"] for a long press and ["begin"] for one that moved. By code read the only begin left is the session's, one per leaf per touch (ZnGestureSession.init), and no accessibility action sends one. The UI classes that drive gestures (ChecksLab, ScrollWins, ModalDrag, TouchLab, CarouselZoom, ImageViewer, EdgeSwipe, NavRace, Components) pass 3 times each on the iOS 26 simulator; of these only ScrollWins drives useLongPress (ChecksLab's reorder long press is the List's own, not the code A64 changed), so the main proof is ios/tests/gestures. The cards lab's begin lines were not counted on iOS (no UI test reads the console).
- **Problem:** `ZnGesture.kt` ~1077 (`LongPressRec` sends "begin") and ~1434 (`leaves.forEach { it.send("begin") }`) both
  fire, so onBegin runs twice. The iOS job says iOS does the same today (copied); fix both together.
- **Check:** `useLongPress({ onBegin: () => console.log("b") })` logs twice per long press.

## A65. After snapTo, a gesture doesn't rest on the anchor and follow it when the anchor moves (from iOS work, round 3)
- **Status:** fixed 2026-11-29 (0bfae48, Android and iOS): after snapTo gets to an anchor the gesture rests there and follows it. Checked on the API 33 emulator: a card placed by snapTo moved up with the keyboard and back. Swift needs the Mac. *(Earlier: open, Pavan to decide (rec: fix both). Found on the Mac 2026-11-23.)* iOS 2026-11-29: pass. The Swift builds; ios/tests/gestures (229 checks) passes, with Windows' new check that after snapTo the pan follows its anchor. New UI test SnapToKeyboardTests (0226bd1, MotionVideoLab): the card that snapTo put at br rises above the keyboard and goes back down when it closes; it passes 3 times on the iOS 26 simulator and fails with the attach line taken out (the card stays under the keyboard). By code read it matches Android: attach only when every run finished, so a second snapTo or a finger during the run does not attach the old anchor (A66), and a magnet id attaches nothing.
- **Problem:** `ZnGesture.kt` ~480-501 (`snapTo`) never calls `attach()`, so a gesture placed by snapTo doesn't follow a
  moving anchor (keyboard, resize).
- **Check:** MotionVideoLab without dragging the card first: tap the field; the card at br stays under the keyboard.

## A66. A settle re-attaches to its old anchor even when its runs were cancelled (snapTo or a grab during a settle) (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (b24e346, bc609c4). Unit tests pass. The TalkBack anchor action needs a person: adb input does not reach TalkBack on the emulator (Android 13, TalkBack 14.2). *(Earlier: open, fixed on iOS. Found on the Mac 2026-11-23.)* iOS 2026-11-28: ZnAccessibility go() now detaches before its settle, as snapTo does, so the settle's finish attaches the new anchor. Read only: the gestures unit suite (226 checks) passes, but no UI test drives a VoiceOver anchor action.
- **Problem:** `ZnGesture.kt` ~474 (`settle`) calls `attach(t.id)` after the joins even when the runs were cancelled, so
  snapTo during a settle ends at, or follows, the old anchor; a grab during a settle can re-attach too.
- **Fix (as iOS):** attach only when every run finished.
- **Check:** release slide-to-pay so it springs back, call snapTo("paid") within 100 ms, then open the keyboard: it should
  stay at "paid".

## A67. A pan's velocity tracker never gets the up: hold still, then lift, keeps the last move's speed (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (9aa3814, then b81e0d7 and 09e7ab4 after the emulator check and a review). The first fix (the lift as a speed sample) made every fast flick spring back: on the emulator the lift's movement pointed backward (+17.5 px on a left swipe). Now: (1) the lift is not a sample; a lift more than 40 ms after the last move gives no speed (Android's own VelocityTracker uses the same 40 ms "finger stopped" rule); (2) the tracker takes every sample from the down on, not only once the pan is active, including the samples the screen groups into one event (with more fingers, their centroid), because Compose's tracker gives no speed with fewer than 3 samples; (3) useZoom gets the same held-still rule (it had the same bug). Checked on the API 33 emulator with monkey flicks that carry real event times: dish card flicks like / skip, a drag held 300 ms ends with no speed and comes back, a feed row opens on a quick flick and closes on a quick flick back; a zoomed photo dragged and held stays put, flicked it glides and stops. adb `input swipe` is not a fair test there: on the busy emulator its UP came 386-827 ms after the last move, so the app rightly saw a held finger. Not done: FlingRec (useFling) still uses the lift's own movement (not checked whether that is wrong there: its element doesn't move with the finger); a system cancel ends a pan as a normal release (A125, older); iOS uses UIKit's own pause rule, so vx / vy at the end can differ for a 0-40 ms pause. *(Earlier: open, low. Found on the Mac 2026-11-23.)*
- **Problem:** `ZnGesture.kt` ~776 (`PanRec`): the tracker gets only moves, not the up.
- **Check:** slide-to-pay, drag halfway, hold 300 ms, lift: end's vx should be 0.

## A68. An after-edge panel being dragged through a list can be pulled back by a moving anchor (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (99d2655). Checked on the API 33 emulator: an after-edge panel dragged through its inner list is not pulled back by a moving keyboard anchor. Side note: usePan's onStart did not fire for that hand-over drag (onBegin and onEnd did); not checked whether that is by design. *(Earlier: open. Found on the Mac 2026-11-23.)*
- **Problem:** `ZnGesture.kt` ~1558-1571 (`ZnNestedPan.nested`) interrupts y but never calls `g.detach()`.
- **Check:** a panel whose anchors depend on keyboardHeight: open the keyboard, then drag the list.

## A69. A patch zip's listed sizes are trusted until the end: a hostile patch can make Android allocate ~1.5 GB (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (43c611f). Unit tests only (ZnOtaInstallPatchTest: a hostile listed size is refused before any file is made); the patch-OTA emulator check needs two published bundles. *(Earlier: open (rec: check early, as iOS). Found on the Mac 2026-11-23.)*
- **Problem:** `ZnOtaInstall.kt` ~241-285 with `ZnBsPatch.kt` ~50: buildFromPatch trusts the sizes in the patch zip's
  `zn-bundle.json` until `finish`, so `ByteArray(newSize.toInt())` can try ~1.5 GB, ends in an OutOfMemoryError ("out of
  memory") and installs the full zip. No wrong bundle, but a huge allocation.
- **Fix (as iOS):** check the listed sizes and SHAs against `m.bundleSha256` right after `readInfo`.
- **Check:** a JVM test in ZnOtaInstallPatchTest with main.hbc's listed size and the patch header's newSize at 1.5e9.

## A70. A numeric impressionKey from a slot can reach JS as "7.0" (iOS sends "7") (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (a363ed5, 5c23c03). Checked on the API 33 emulator: impression keys 1234567890123456 and 7 are sent as written (before: 1.234567890123456E15 and 7.0). *(Earlier: open. Found on the Mac 2026-11-23.)* iOS 2026-11-28: ZnImpressionsCore.numberKey (whole numbers up to 2^53 - 1, was under 1e15) and its 7 checks pass in ios/tests/impressions (47 checks). No impressions UI test on iOS.
- **Problem:** `ZnRenderer.kt` ~617: `.toString()` on whatever number type the slot holds.
- **Check:** `impressionKey={someNumberSignal()}` on a screen with useImpressions; read the keys the handler gets.

## A71. A keyed node composed before its screen's NAV IMPRESSIONS may never measure (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (f9164d4). Checked on the API 33 emulator: rows drawn before useImpressions is called count without a scroll. *(Earlier: open, possible. Found on the Mac 2026-11-23.)*
- **Problem:** `ZnImpressions.kt` ~56 and `ZnRenderer.kt` ~618: `tracking(entry)` reads a plain HashMap, not Compose
  state, so such a node gets an empty Modifier until something recomposes it.
- **Check:** a screen whose useImpressions runs after its first draw, with static cards that never recompose: do they
  ever count?

## A72. A second configure of the same screen drops counted-but-unsent keys (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (4ecbce0, c1d877e). Checked on the API 33 emulator: configuring useImpressions again first sends the keys already counted. *(Earlier: open. Found on the Mac 2026-11-23.)* iOS 2026-11-28: configure flushes the unsent keys first; the new checks pass in ios/tests/impressions. In the app the screen's generation goes up on configure, so the probes measure again and visible keys count again. No impressions UI test on iOS.
- **Problem:** `ZnImpressions.kt` ~53: `tracks[entry] = Track(...)` drops keys not yet sent (a `flush()` first would keep
  them), and nodes that had counted stop at the `done` early return until their next onGloballyPositioned.
- **Check:** count some keys, rebuild the screen within 500 ms, keep still: does the first batch reach JS, and do visible
  keys count again?

## A73. A network trace stops at the headers: no body time, and no size for chunked or gzip answers (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-29 (4cd8167): firebase-perf network traces stop after the body is read, and a gzip or chunked answer gets its size from the bytes read, as iOS; a WebSocket 101 still stops at once. Unit tests only (the sample does not build this plugin). *(Earlier: open (Pavan: rec make Android measure the body, as iOS). Found on the Mac 2026-11-23.)*
- **Problem:** `plugins/firebase-perf/android/.../PerfPlugin.kt` ~92-96 stops the HTTPMetric when the headers arrive.
- **Check:** with Perf on, fetch `/big` and `/gzip` from tools/fetch-test-server.ts: the payload size is missing and the
  time is about the time to first byte.

## A74. Only an IOException stops a network trace; another exception leaves it started (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (3ef8f79). Unit tests only (none; the change is small); the emulator check needs a throwing interceptor in the sample. Not run. *(Earlier: open. Found on the Mac 2026-11-23.)*
- **Problem:** `PerfPlugin.kt` ~88: a RuntimeException from another interceptor leaves an HTTPMetric never stopped. A
  `finally` fixes it. (Also a difference, not a bug: `ZnFetch.kt` ~106 `addInterceptor` refuses after the first fetch,
  so a late PerfPlugin gets no traces; iOS's observer hears calls from when it is added.)
- **Check:** add an interceptor that throws IllegalStateException: no trace is logged for that call.

## A75. Canvas blur (BlurMaskFilter) and shadows (setShadowLayer) may not draw on hardware canvases before Android 9 (from iOS work, round 3)
- **Status:** not run on Android 2026-11-28: no x86_64 API 24-27 image here (the API 24 AVD is 32-bit x86, the sample can't install there). *(Earlier: check (likely). Found on the Mac 2026-11-23.)*
- **Problem:** `ZnCanvas.kt` ~178-179 on a hardware-accelerated canvas, minSdk 24. docs/svg.md already says "Android 9+"
  for the SVG equivalents; the Canvas docs don't.
- **Check:** CanvasLab tile 18 and the blur and shadow tiles on an API 24-27 emulator: is the bottom row soft, and do the
  shadows show?

## A76. animateLayout: a style size change (`height: open ? 110 : 50`) jumps instead of animating (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-29 (b046740, 496a7f9): animateLayout animates a width or height from style. Checked on the API 33 emulator with screenrecord frames: 50 → 110 dp over about 10 frames and back, ending on the exact size. *(Earlier: open, Pavan to decide (rec: animate, as iOS). Found on the Mac 2026-11-23.)*
- **Problem:** `ZnTemplate.kt` ~815 (with `ZnRenderer.kt` ~1270 and `ZnMotionUi.kt` ~167): `animateContentSize` comes
  after the fixed `.width` / `.height` modifiers (~754-760).
- **Check:** `/dev/motion/core` §7: tap the "50 tall" box; if it snaps to 110, it's real.

## A77. useTilt: x and y have the wrong sign in landscape (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-29 (7e27194, d12cb50): useTilt in landscape leans the same way as iOS. Checked on the API 33 emulator with its sensors in both landscape turns (ROTATION_90 and 270). *(Earlier: open, Pavan to decide (rec: fix Android). Found on the Mac 2026-11-23.)* iOS 2026-11-29: test only. ios/tests/motion (357 checks) passes: it reads Android's three Surface.ROTATION_ lines, which now match the reference that iOS's own lean is checked against. No iOS code changed.
- **Problem:** `ZnMotionApi.kt` ~174-177 (`ZnTilt.onSensorChanged`): ROTATION_90 gives (ax, ay) = (-ay, ax), but the
  reference (AccelerometerPlay) is ax = ay, ay = -ax; ROTATION_270 the reverse. The iOS Mac suite (ios/tests/motion)
  reads these three lines and fails if they change: update that check with the fix.
- **Check:** landscape with the phone's top on the left, lower the screen's right edge: x should go positive.

## A78. useTilt keeps its old lean for a new user or after a reload; its lifecycle observer stays (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (c54ccea, 0b73acc) (remove/reset only). The API 33 emulator check could not reach the fixed path: older useTilt bugs stop it (A119: tilt stops for good after a rotation, and leaving the screen never stops the sensor). *(Earlier: open. Found on the Mac 2026-11-23.)*
- **Problem:** `ZnMotionApi.kt` ~149-152 (`ZnTilt.remove`) and `reset()` never reset sx / sy; the observer stays on the
  activity after the last user (a leak per activity).
- **Check:** tilt, close and reopen a useTilt screen while the phone lies flat: does x start from the old value?

## A79. A plugin Handle's second onDispose replaces the first (from iOS work, round 3)
- **Status:** fixed on Android 2026-11-28 (5ecf57a, 682ff65). Unit tests only (ZnMotionTest); the optional emulator step needs a test build of the device-test plugin. *(Earlier: open. Found on the Mac 2026-11-23.)*
- **Problem:** `ZnMotionApi.kt` ~48-50 (`Handle.onDispose`): `DeviceModule.orbit` called twice for one id leaves the first
  frame job running after JS drops the value. iOS chains them.
- **Check:** call `orbit` twice with one id, close the screen: does a frame job keep running (a log in its block)?

## A80. 3D turns: check the camera distance matches (iOS may turn harder than Android) (from iOS work, round 3)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): GestureLab a)'s turned card (rotateY 40, default camera) also draws far past its box, as on the iOS simulator. Screenshots for the side-by-side call are in the Windows session's scratch folder (A80-a-gesture-lab.png, A80-b-bindings-*.png). *(Earlier: check, from iOS. Found on the Mac 2026-11-23.)*
- **Why:** `ios/ZnRuntime/Swift/ZnDepth.swift` puts the camera at cameraDistance × 72 device pixels (576 px for the
  default 8). If Compose's layer scales cameraDistance by the screen density before HWUI uses it, Android's camera is
  that many times further away and its turns look milder. On the iOS simulator GestureLab a)'s card (rotateY 40, default
  camera) is drawn far past its box, over its title.
- **Check on Android (Windows):** a screenshot of GestureLab (`/dev/motion/gestures`) a) and MotionBindingsLab b), to put
  side by side with iOS's. If Android's card stays inside its box, the iOS camera is too close.

## A81. A List's scroll offset is estimated from the visible rows, so onScroll, paging and snapToInterval drift with mixed heights (from iOS work, round 4)
- **Status:** documented 2026-11-29 (23374f2): platform-differences.md says onScroll y on Android is exact over rows that were laid out and an estimate for rows never laid out (scrolling stays cheap). *(Earlier: fixed on Android 2026-11-28 (5e85e5e, 9314ac8). Checked on the API 33 emulator with a mixed-height list (40/120/72 dp): for rows that were laid out, onScroll, scrollToOffset and 'scrollToOffset to the current y' agree exactly. **Left:** an animated scrollToOffset across rows never laid out lands at the right place but onScroll y is 116.6 dp off (1116.6 for 1000) until they are measured; rows added at index 0 of an inverted list are estimated (25.6 dp off) and correct with a 22-57 dp jump. Snap drift (a) and (d) not run. *(Earlier: open. Found on the Mac 2026-11-24.)*)*
- **Problem:** `ZnScrollExtras.kt` ~58-75 (`ZnLazyPos`) works out a List's offset and max from the average size of the
  visible items. With rows of different heights the onScroll y, paging and snapToInterval targets drift. iOS reads the
  exact offset.
- **Check:** ScrollLab b) or ListsTwoLab (`/dev/lists2`) Scroll tab with rows of mixed heights and snapToInterval: fling,
  then compare the momentum-end y with the row starts.

## A82. A reorderable List row's onLongPress still runs when the drag starts (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-28 (c224e2b). Checked on the API 33 emulator: a reorder drag leaves the row's onLongPress at 0; the header's long press still runs. *(Earlier: open (decision 7 says it is ignored; the compiler warns). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnPress.kt` with `ZnReorder.kt` ~208-231: the row's long press fires as the reorder drag starts.
- **Check:** ListsTwoLab Reorder tab: drag a row; the "onLongPress ran N times" counter should stay at 0.

## A83. A picture on screen whose preload is still running downloads twice (from iOS work, round 4)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: join an in-flight image request, as Fresco and Flutter's ImageCache. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). fixed on branch fix/r3-image-canvas (2026-11-29): a picture that comes on screen while its List preload downloads waits for that download, so it is downloaded once. Not merged: in ZeroBill's lists it is one download fewer and the picture shows at the same time or sooner, which is a change, so Pavan decides. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): 5 of 6 rows that came on screen while their preload ran were downloaded twice. *(Earlier: check (likely). Found on the Mac 2026-11-24.)*)*
- **Problem:** `ZnImagePreload.kt` ~31-33: Coil doesn't join a running preload, so the on-screen request downloads again.
  iOS joins it.
- **Check:** `/dev/image-list` with `tools/repro/http-stall.ts list`: does the server log show a URL fetched twice?

## A84. With itemAnimation, a List's header, footer and empty item jump; iOS fades them (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-29 (dfdf5b9, fc41b14): a List's header, footer and empty item get its itemAnimation. Checked on the API 33 emulator with frames in the lists lab (dc647f4 adds a footer, an empty item and Clear): the empty item fades in over ~6 frames, the footer glides over ~9. *(Earlier: open, Pavan to decide (rec: add animateItem to the extras on Android). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnRenderer.kt` ~897-899 and ~943 give the header, footer and empty item no `znItemAnimation`.
- **Check:** ListsTwoLab Animate tab with a ListHeaderComponent: empty the data and fill it again.

## A85. Check: rows JS adds while a reorder drag is held (from iOS work, round 4)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): the drag survives rows added meanwhile, the dragged row doesn't jump, the order is right. *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** iOS holds rows that come during a drag and puts them in after the drop. Android's reorderable LazyColumn may
  jump or drop the drag.
- **Check:** ListsTwoLab Reorder tab: tap "Add 3 in 2 s", then hold a dragged row for more than 2 s, and drop it.

## A86. Check: MotionScreensDetail's "Scan & Pay" bar (from iOS work, round 4)
- **Status:** fixed in the sample 2026-11-29 (e5c1b81, ab488a1): the store page keeps no bottom safe area, and its outer box is a Column, so the white Scan & Pay bar reaches the screen's bottom edge with dark navigation icons. Checked on the API 33 emulator. The cause (a Stack's flex: 1 child gets no height on Android) is A133. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): the dark strip shows on Android too, so it is shared, not iOS-only: the inner Stack seems to end at its content height instead of filling the outer one. *(Earlier: check, from iOS. Found on the Mac 2026-11-24.)*)*
- **Why:** iOS draws a dark strip under the bar on `motionScreensDetail`. It is likely an iOS issue; a screenshot of the
  Android screen tells which side is right.
- **Check (Windows):** a screenshot of `motionScreensDetail` on Android.

## A87. useZoom: a drag right after a double tap turns the page instead of moving the photo (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-28 (05635b2, 1c276d6). Checked on the API 33 emulator: a drag right after a double tap moves the photo (the tween is cut and ends with cancelled: true) instead of turning the page. *(Earlier: open. Found on the Mac 2026-11-24.)*
- **Problem:** `ZnGesture.kt` ~1196-1199 (ZoomRec's slop check) reads `g.scale.value` while the 280 ms double-tap tween is
  still near 1x and fails, so the pager takes the drag. iOS decides by where the tween is going and jumps to it.
- **Check:** MotionMediaLab: double tap the photo, then drag sideways within about 100 ms. The page turns.

## A88. TalkBack can't move a plain bounded slider (no tap, zoom or anchors) (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-29 (3487fe4, 266d084): a labelled one-axis pan with both bounds and no anchors is a slider for TalkBack, named by its a11yLabel. Checked on the API 33 emulator: the MotionPayLab knobs show as SeekBar "Loan amount", "Lowest price", "Highest price". Not run: TalkBack's percent and swipe (needs a person). *(Earlier: open, Pavan to decide (rec: add an adjustable action on Android, still not for pans with anchors). Found on
  the Mac 2026-11-24.)*
- **Problem:** `ZnGesture.kt` ~1502-1543 (semantics): a gesture with an a11yLabel but no tap, zoom or anchors
  (MotionPayLab "Loan amount", the price thumbs) gets no TalkBack action. iOS makes a one-axis pan with both bounds and no
  anchors adjustable (swipe up / down moves a tenth). Pans with anchors stay rotor actions on both, so one swipe can't
  complete a slide to pay.
- **Check:** TalkBack on, MotionPayLab b) and c): nothing moves the knobs.

## A89. useZoom's TalkBack zoom in / out end without `accessibility: true` (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-28 (062cf4b). Needs a person with TalkBack (zoom in / out from the actions menu; the end event should say accessibility: true). adb input does not reach TalkBack on the emulator. *(Earlier: open. Found on the Mac 2026-11-24.)*
- **Problem:** `ZnGesture.kt` ~1513-1527: tap and anchor actions send onEnd with `accessibility: true`, the zoom actions
  don't. iOS sends it.
- **Check:** run "Photo: zoom in" with onEnd logging `e.accessibility`.

## A90. Check: the order TalkBack lists gesture actions (from iOS work, round 4)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): order is start before paid; the paid action works. *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** iOS hands its actions over reversed so VoiceOver lists them in Android's order (`ZnGesture.kt` ~1504-1538).
- **Check:** TalkBack on, MotionPayLab a): "start" should come before "paid".

## A91. Check: a motion value read outside derive() in a handler (env.width() gave 0 on iOS) (from iOS work, round 4)
- **Status:** not run on Android 2026-11-28: the check needs a temporary log line in a lab (a throwaway worktree). *(Earlier: check (likely shared, packages/core). Found on the Mac 2026-11-24.)*
- **Why:** with the engine on, `env.width()` in an event handler returned 0 on iOS. It looks like the open "`peek()` of an
  unwatched value" issue in packages/core.
- **Check:** `console.info(env.width())` in a Pressable's onPress should print the window width, not 0.

## A92. Check: the image viewer page emits `error` before JS sends its props (from iOS work, round 4)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): no page failed with an empty link before its props came. *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** `ViewerPage.kt` ~57 reads `props.optString("uri", "")`, so a page composed before its props arrive may make Coil
  fail with no data and emit `error`. iOS reports an empty link only when JS sent it.
- **Check:** log `error` events while the TSX viewer opens: none should come before `loaded`.

## A93. Check: typing fast into a field that onChangeText reformats loses a key on iOS (from iOS work, round 4)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): no key lost in 20 runs; the iOS key loss looks iOS-only. *(Earlier: check (shared code if Android loses keys too). Found on the Mac 2026-11-24.)*
- **Why:** XCUITest's typeText of "1234567" into the sample's amount field (`examples/sample/src/InputScreen.tsx` ~110)
  showed "1,23,456" in about half the runs. The cause isn't found yet.
- **Check:** emulator, `/input`, focus the "₹0" field, `adb shell input text 1234567`: it should show "12,34,567".

## A94. zn dev on Android can only use adb reverse (from iOS work, round 4)
- **Status:** open (a feature gap). Found on the Mac 2026-11-24.
- **Problem:** `ZnDev.kt` ~104 connects to a fixed `InetSocketAddress("127.0.0.1", PORT)`. iOS now finds `zn dev --lan`
  over Bonjour (`_zn-dev._tcp`, TXT `app=` and `mac=`) or a `ZN_DEV_HOST`.
- **Fix idea:** a debug-only host override, and NSD for `_zn-dev._tcp` that reads `app=` from the TXT, as iOS does.
- **Check:** `bun run dev --lan` with no adb reverse and the phone on the same Wi-Fi: the phone never connects.

## A95. zn dev's HELLO from Android has no `os`, `bytecode` or `app` (from iOS work, round 4)
- **Status:** fixed on Android 2026-11-28 (f805082). Checked on the API 33 emulator: `zn dev --name someotherapp` shows the red 'runs the app "sample"' warning; a normal run still connects and reloads. *(Earlier: open. Found on the Mac 2026-11-24.)*
- **Problem:** `ZnDev.kt` HELLO sends only `device` and `hash`, so the server can't warn about a Hermes bytecode mismatch
  or a phone running another app. iOS sends `"os":"ios"`, `bytecode` and `app` (zn-bundle.json's app).
- **Fix:** add `"os":"android"`, `"bytecode"` and `"app"` to HELLO.

## A96. ZnPlugins.HOST_API's comment says it equals kHostApiVersion; they now differ on purpose (from iOS work, round 5)
- **Status:** fixed on Android 2026-11-28 (399bed5). Unit tests only (comment-only change in ZnPlugins.HOST_API); nothing to run. *(Earlier: open (comment only). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnPlugins.kt` ~73-76 says HOST_API is "the same as kHostApiVersion in core/include/zn/engine.h". Since the
  motion gate kHostApiVersion is 10, a native-only step (`NATIVE_ONLY_HOST_API` in packages/core/src/host-api.ts), while
  HOST_API rightly stays 9: it is the JS contract number (packages/core/test/host-api.test.ts checks it).
- **Fix:** reword the comment: "the JS host API (HOST_API_VERSION), kHostApiVersion less its native-only steps".

## A97. Android store builds made after the motion gate report hostApi 10 (from iOS work, round 5)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): the build reports hostApi 10 (oldest 1); a bundle that needs 9 installs and is marked healthy. *(Earlier: check (information, no code change). Found on the Mac 2026-11-24.)*
- **Why:** `jni_bridge.cpp` ~155 reads the shared `kHostApiVersion`, so a rebuilt Android app says 10 in its OTA check,
  and the server's familyOf puts new Android store builds in a new family. Bundles still need 9, so older apps keep
  getting them.
- **Check:** an Android build's OTA check against server/src/local.ts: `capabilities.hostApi` is 10, and a bundle built
  for 9 is still offered to it.

## A98. Check: the TSX image viewer on Android after the iOS fixes (window width, side insets) (from iOS work, round 5)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): all expected points hold. A quick 1000 px / 300 ms swipe in landscape often doesn't turn the page; 1400 px / 500 ms does. *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** `plugins/image-viewer/src/ImageViewerScreen.tsx` now follows the window width (the pages read it once before)
  and pads the bar by `env.insets.start` / `end`. Shared JS, only run on iOS.
- **Check:** open the viewer on photo 2, turn the phone, page, and check the ✕ clears the side insets in landscape.

## A99. The image viewer's next / previous labels are never used: TalkBack has no next / previous actions (from iOS work, round 5)
- **Status:** open (both platforms; Pavan's call: an `accessibilityActions` core API after release). Found on the Mac
  2026-11-24.
- **Problem:** `ImageViewerScreen.tsx` accepts `nextLabel` / `previousLabel` but nothing reads them.
- **Check:** TalkBack on the viewer: the actions menu has no next / previous.

## A100. Screens under a see-through screen stay in the TalkBack tree (from iOS work, round 5)
- **Status:** fixed on Android 2026-11-28 (311cc3e, 93ddbc1). Needs a person with TalkBack: swipe through the image viewer, focus must never reach the lab under it. adb and emulator-console input do not reach TalkBack on the emulator. *(Earlier: open, Pavan to decide (rec: a route option, on by default for the viewer). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnNavHost.kt` ~382-391 (ZnSeeThroughScene) leaves the screens below reachable. iOS has the same gap.
- **Check:** TalkBack, open the TSX viewer and swipe through: the lab's buttons are reached.

## A101. The image viewer's invisible ✕ takes taps while the viewer opens (from iOS work, round 5)
- **Status:** fixed 2026-11-29 (cbb5d12): the TSX image viewer's bar with the X takes no taps until it starts to show. Checked on the API 33 emulator: a tap before start() leaves the viewer open, and the X closes it once shown. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): a tap on the X 120-260 ms after opening, during the 0.4 s fade-in, closes the viewer. The shared fix (pointerEvents none on the bar until it shows) is still needed. *(Earlier: check. Found on the Mac 2026-11-24.)*)*
- **Why:** on Android an absolute layer takes taps at any alpha, so a tap in the first 0.4 s can close a viewer the user
  can't see yet. iOS answers only once it shows (UIKit skips alpha below 0.01). A fix for both may be `pointerEvents`
  "none" on the bar until it shows.
- **Check:** tap the top-left corner right after tapping a thumbnail.

## A102. Check: a Column raised by minWidth stretches its children to that width (layout case 48) (from iOS work, 2026-11-24)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: a stretching child gets the Column's minWidth, as Yoga / CSS. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). checked on Android 2026-11-28 (API 33 emulator): c48b and c48c: the stretching child gets width 0; c48a passes. Android needs widthIn(min = the Column's inner minWidth). *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** iOS now stretches a stretching child (no width, alignItems unset or stretch) of a Column whose width comes
  only from `minWidth` to the raised width, as Yoga does (docs/styling-and-layout.md §5 rule 4). Before, iOS left it at
  its content width: ZeroBill's notification badge pill (flexGrow in an absolute ring with minWidth 18) was narrow. By
  reading `ZnRenderer.kt` ZnColumn (~566-590), Android follows the old rule too (no `fillMaxWidth` without a definite
  width); Compose may still give a `weight()` child the Column's min width.
- **Check:** `/dev/layout`: case 48 (c48a-c). If c48b or c48c fail, Android needs the same rule: a stretching child of a
  Column with only minWidth gets `widthIn(min = the Column's inner minWidth)`.

## A103. hitSlop shrinks a small Pressable's touch area below Compose's 48 dp minimum (from iOS work, 2026-11-24)
- **Status:** fixed on Android 2026-11-28 (f79de8e, 35d821c). Checked on the API 33 emulator: a 24 dp control with hitSlop 4 keeps the 48 dp minimum touch size (needs the APK's built-in bundle; see A122). *(Earlier: open. Found on the Mac 2026-11-24 (reading the code).)* iOS 2026-11-28: on the iOS 26 simulator the lab's slop-small button (24 pt, hitSlop 4) takes taps 8 and 10 pt past its edge (iOS's 44 pt minimum) and not 12 pt past. No committed iOS UI test.
- **Problem:** `ZnTouch.kt` ~59-71 (`WithHitSlop`) sets `minimumTouchTargetSize` to the size plus twice the slop,
  replacing the 48 dp minimum instead of raising it. A 24 dp icon with `hitSlop={4}` gets 32 dp, smaller than the 48 dp
  it has with no hitSlop.
- **Fix:** `max(48 dp, size + 2 × slop)` per axis (the base configuration's minimum, not a fixed 48).
- **Check:** a 24 dp Pressable with `hitSlop={4}`: tap 10 dp outside its edge; it should still fire (it does without
  the prop).

## A104. A rounded Pressable clips all its children, which React Native doesn't (iOS now matches Android) (from iOS work, polish round)
- **Status:** documented 2026-11-29 (e08ba99, 9210d6d): styling-and-layout.md and platform-differences.md say a rounded Pressable clips its children (a zn rule, not RN), how to turn it off, and that the inner-Box way shows square press corners. *(Earlier: open, Pavan to decide (keep as a zn rule, or drop it on both). Found on the Mac 2026-11-24.)*
- **Why:** `ZnTemplate.kt` ~869-876 (`clipsByDefault`) clips a rounded Pressable's children to its corners. React
  Native doesn't. iOS now does the same as Android (polish round), so the two platforms agree; it is an RN difference.
- **Check:** `/dev/paint` §1: the first card's picture has round corners. Also `/dev/paint` §3 on a phone: the stripe
  shows through the translucent and the empty bordered cards, the shadow only outside them; and `/dev/layout` case 49
  (look for "c49" FAIL lines, especially c49h, ZnWrap.kt).

## A105. numberOfLines={0} probably throws (BasicText maxLines must be at least 1) (from iOS work, polish round)
- **Status:** fixed on Android 2026-11-28 (780d8d6). Checked on the API 33 emulator: numberOfLines 0 no longer crashes; all lines show. *(Earlier: open (likely a crash). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnTemplate.kt` ~233 keeps 0, and `ZnRenderer.kt` ~410/416/421/427 pass `maxLines = 0` to BasicText,
  which throws IllegalArgumentException below 1. React Native's 0 means no limit; iOS now does that.
- **Fix:** treat `<= 0` as `Int.MAX_VALUE`.
- **Check:** open `zn://sample/dev/text-polish/lines`.

## A106. returnKeyType: Done keeps focus; Next may land on a read-only field or wrap (from iOS work, polish round)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: Done takes the field out of focus, as RN and Flutter, with RN's submitBehavior opt-out. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). part 2 fixed on Android 2026-11-29 (781f191): Next passes over read-only fields, as iOS; a tap still focuses them. Checked on the API 33 emulator with the keyboard's Next key in the text-polish lab. Open: should Done blur the field (it changes ZeroBill's five Done fields; Pavan to decide). *(Earlier: checked on Android 2026-11-28 (API 33 emulator): Done keeps focus (no blur) and Next stops on the read-only field. §8 works. *(Earlier: check. Found on the Mac 2026-11-24.)*)*
- **Why:** `ZnTextField.kt` ~165 and ~172-176: Done only hides the keyboard (the field keeps focus, no onBlur); Next uses
  ImeAction.Next, and a readOnly BasicTextField can take focus, so Next may stop on it. iOS: Done blurs, Next skips
  read-only fields and fields under pointerEvents "none", reads in reading order with a List's own rows first, and
  closes the keyboard on the last field.
- **Check:** `/dev/text-polish` §2 (Done on D: onBlur?; Next on B: "focus RO"?), §8 (Next goes r1 → r8, then to a §10
  note), and Next on the last field.

## A107. colorScheme() reports the phone's night mode while the Light theme keeps windows and dialogs light (from iOS work, polish round)
- **Status:** fixed 2026-11-29 in the templates (3c06998 Android theme, b340b6a screens and iOS Info.plist, b37005a
  Android host background); Android checked on the API 33 and API 28 emulators, dark and light, also switched while the
  app runs. *(Earlier:* Pavan 2026-11-29, follow React Native: go, option (a): the new-app templates follow the phone's light/dark setting on both platforms (a values-night theme on Android, no UIUserInterfaceStyle Light on iOS), as a new RN app; templates only. open, Pavan to decide (rec: keep and document; iOS's Light template says "light", as React Native iOS).*
  Found on the Mac 2026-11-24.
- **Problem:** `ZnActivity.kt` ~83-84 reports the phone's night mode, while the template's
  Theme.Material.Light.NoActionBar keeps the window and AlertDialogs light, so an app that themes by colorScheme() draws
  dark screens with light dialogs. New iOS apps now set UIUserInterfaceStyle Light.
- **Check:** phone in dark mode: the CoreLab "scheme:" line, then Alert.alert in the RN basics lab.

## A108. Check: the iOS polish round's labs (nav race, edge swipe over a rail, touch) (from iOS work, polish round)
- **Status:** fixed on Android 2026-11-29 (0aba437, e30f6fe): a Scroll, List or Carousel inside pointerEvents "none" or "box-only" no longer scrolls by touch, as iOS. Checked on the API 33 emulator in the touch lab (part 6). The nav race part is not changed (API 33 has no in-app back start). *(Earlier: checked on Android 2026-11-28 (API 33 emulator): a push during a held back loses a step (the release's back popped the new step 9) and once the back was lost; the box-only and pointerEvents none rails still scroll (taps on them reach the card). API 33 has no in-app predictive back, so part needs API 34+. *(Earlier: check. Found on the Mac 2026-11-24.)*)*
- **Check (navigation):** `zn://sample/dev/nav/race`, "Run race": expect "result: 44/44"; with `{"stepwise":true}` each
  case's wait text is on the screen shown. "Push wants Back", then a system back gesture from the edge over the rail:
  "back asked 1", the rail doesn't move. "Push in 2 s", hold a predictive-back gesture past 2 s and release: Back from
  "Race target 9" shows the lab.
- **Check (touch):** `/dev/touch`, and with `--params '{"mode":"more"}'`: the box-only and "none" rails don't scroll and
  their cards press; the WebView card doesn't press; the long-press card held on its rail long-presses at about 0.5 s.

## A109. A reorderable inverted (or RTL horizontal) List likely picks and moves the wrong row (from iOS work, round 6)
- **Status:** fixed on Android 2026-11-28 (5bb6eb6). Checked on the API 33 emulator: an inverted reorder list moves the row under the finger (rows 0 -> 2), chips too, and an RTL app locale works. *(Earlier: check (likely). Found on the Mac 2026-11-24.)*
- **Problem:** `ZnReorder.kt` ~102-115 (pick) and ~136-138 (swap) compare the finger's position from the top / left
  with `LazyListItemInfo.offset`, which counts from the bottom under `reverseLayout = s.inverted` (`ZnRenderer.kt` ~914);
  `ZnRenderer.kt` ~841-842 passes only `horizontal`. A horizontal list in RTL has the same risk.
- **Check:** `/dev/checks` d): long press Row 1 (at the bottom) and drag it up two rows: onReorder 0 → 2.

## A110. Check: returnKeyType next in an inverted List (iOS goes down the screen; Android likely by row order) (from iOS work, round 6)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): Next goes by row order (n1, n2, n3, n4, then s1-s4). Side finding: Next on s4, the last field, moves focus to 'turned-field' at the top of the lab instead of closing the keyboard (A118). *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Why:** iOS's ZnFieldFocus.focusNext goes in screen order, so in an inverted List n3 → n2 and from n1 it leaves the
  List. Compose's focus search likely goes by row order. Pavan to pick one (rec: row order, as Android).
- **Check:** `/dev/checks` g): focus n1 and press Next: Android should go to n2 (above).

## A111. Check: round 6's lab cases (layout 50a-j and 51, text spacing, touch fixes, fade list) (from iOS work, round 6)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): §1/§2: after the A53 fix each control logs only itself. WebSocket: the 80-sockets burst to 127.0.0.1 never opens, and after it every WebSocket stays stuck until the app restarts (A117). *(Earlier: check. Found on the Mac 2026-11-24.)*
- **Check:** `/dev/layout` should give 118/118 and "layout-overflow 3/3 pass" (50i: a Stack with justifyContent
  flex-end, child at y 50 in a 60 tall share). `zn://sample/dev/text-polish/spacing` with `adb logcat | grep
  text-polish`: "width pill" = "width pill-plain" + 30, "lineHeight tight ok", "lineHeight loose ok" (assumes Compose's
  LineHeightStyle Trim.Both). `/dev/paint/fade-list` scrolls smoothly. `--route touchFixLab` §1/§2: fx-log reads only
  "switch on" / "rail switch on" (A53). `/ws`: the "80 sockets" case now opens to 127.0.0.1, plus a timed "20 sockets
  to localhost". Dev hub → More labs → "Push at start", then Back: lands on "Start screen" with no doubled or missing
  screen (a push during a slide-in).

## A112. <NativeView> allows testID and pointerEvents in its type, but the compiler rejects them (from iOS work, round 6)
- **Status:** checked on Android 2026-11-28 (API 33 emulator): the testID sits on a View that wraps the plugin view, as A113 says. *(Earlier: open, Pavan to decide (rec: pass them through). Found on the Mac 2026-11-24.)*
- **Problem:** `compiler/src/compile.ts` ~2278 with `packages/ui/src/index.ts` ~468: the type allows them, the build
  fails. The iOS runtime already handles both. Both platforms.
- **Check:** add `testID="x"` to a NativeView and run `bun run sample:js`.

## A113. <NativeView pointerEvents="none"> probably still takes touches on Android (from iOS work, round 7)
- **Status:** fixed on Android 2026-11-28 (769092a, 62435ce). Checked on the API 33 emulator: a tap on a pointerEvents none NativeView, with or without its own testID, reaches the view under it ('under direct'). Not checked: toggling pointerEvents keeps the plugin view (no lab). *(Earlier: check (likely). Found on the Mac 2026-11-25.)*
- **Problem:** `ZnNativeViews.kt` ~49-62 with `ZnRenderer.kt` ~155-176: pointerEvents "none" only sets LocalTouchOff and
  skips znBlockTouches; the plugin's AndroidView is a real View that never reads LocalTouchOff. iOS turns
  isUserInteractionEnabled off. The compiler now passes testID and pointerEvents on NativeView (A112, fixed in the
  compiler 2026-11-25); testID on Android sits on the Box around the plugin view (`ZnTemplate.kt` ~774).
- **Check:** `zn://sample/dev/checks` c), last row: tap the middle of the NativeView over the green "under-direct"
  Pressable: "under direct 1", not "direct view none got an event". With uiautomator, "native-direct-id" is found.

## A114. Check: round 7's cases (layout 52, modal drag-down is iOS only, checks lab f/g, 3D turned field) (from iOS work, round 7)
- **Status:** fixed on Android 2026-11-29 (d0bb165, 1f4423d, 5474692): a node turned in 3D takes taps only where it is drawn (a clip layer of its drawn shape). Checked on the API 33 emulator: taps outside the turned card, field and Switch no longer count. New gap: A132. *(Earlier: checked on Android 2026-11-28 (API 33 emulator): the 3D-turned card takes taps up to about 90-100 px outside its drawn shape on both sides, and the turned field about 20-30 px past its edge: Android hit-tests the untransformed box. Round 7's other cases pass. Measured again 2026-11-28 on checks lab h)'s Switch turned 40° about Y: drawn (uiautomator bounds) 96 px wide, unturned 48 dp = 126 px, and taps turn it over about 162 px (x 262-424 at 420 dpi), i.e. the unturned width divided by cos 40°, not times it. So Compose's hit test for a `graphicsLayer(rotationY)` maps the finger with the wrong inverse (it seems to drop the depth), and the area is wider than even the untransformed box; top and bottom are right. A Checkbox scaled 1.5 and the plain Switch and Checkbox in h) pass (0 turns from taps 4-24 dp outside each side, 1 turn for each tap 4 dp inside each edge). *(Earlier: check. Found on the Mac 2026-11-25.)*)*
- **Check:** `/dev/layout`: 124/124 (case 52: a wrap Row of fixed height 20 gives center at -10 and flex-end at -20 in a
  60 share). `/dev/checks` g): Next from n1 goes n2, n3, n4, then s1 to s4. f): type 0 into a maxLength 4 field: it shows
  123456 while focused; type 1234567 fast into the multiline field: 12,34,567. In checksLab, a tap just right of the
  turned card's drawn edge presses nothing and doesn't focus "turned-field" (iOS's ChecksLabTests.testTapsOn3DTurnedViews
  is flaky there). The modal drag-down is iOS only by design (Android has system back).

## A115. SampleJourney's backToHome() takes the text "Dev screens" to mean Home, but the Dev screen's own header says it too (from iOS work, iPhone round 2)
- **Status:** fixed on Android 2026-11-28 (efdffd8): backToHome() looks for Home's title "Pay a merchant", which only Home has. The module compiles; the baseline profile journey was not run (needs a phone). *(Earlier: open (not hit today: the journey doesn't open /dev). Found on the Mac 2026-11-28 in a review.)*
- **Problem:** `android/baselineprofile/src/main/java/dev/zeronative/baselineprofile/SampleJourney.kt` ~50-52:
  backToHome() stops when it finds `By.text("Dev screens")` (Home's button), and the Dev screen's header has the same
  text, so on the Dev screen it returns early without pressing Back.
- **Fix:** wait for something only Home has (its testID, or a second text), not "Dev screens".
- **Check:** from /dev, call backToHome(): it should press Back and land on Home.

## A116. Check: iPhone round 2's sample changes (from iOS work, iPhone round 2)
- **Status:** checked on Android 2026-11-28 (API 33 emulator, built-in bundle). `/dev` search: pass on every point (drag, "MODAL drag" in any case and order, r23, "No screens match", Clear, a list drag closes the keyboard, a result opens on the first tap). Push lab: not run (needs FCM). Fetch lab: 41 / 41 with all five FormData file cases run (lab files under the app's cache/zn-lab). WebSocket lab: first run 16 / 29, everything after the 80-socket burst hung (A117); after the A117 fix 27 / 29: both iPhone failures pass on Android. The two failures: (1) "server close 4001" passes alone but failed once in the full run (the server log saw a "close 1000" from an earlier case's socket after the log reset: a lab ordering flake, not the app); (2) "our close never answered" ends after about 10 s, not 60 s, most likely the shared client's 10 s ping (PAY-5) failing once our close is sent; that is a real Android bug, A124; the lab keeps its 60 s check so it shows. *(Earlier: check. Found on the Mac 2026-11-28.)*
- **Check:**
  - `/dev` (Dev screens) has a search field at the top (shared TSX, `examples/sample/src/DevScreen.tsx`): type "drag"
    (the modal and motion labs stay), "MODAL drag" (any case, any order), a step like "r23" (WebSocket checks); "No
    screens match" for nonsense; Clear shows all; a drag on the list puts the keyboard away; tapping a result opens it.
  - The push lab no longer shows its own copy of a push when `onMessage` has `shown: true` (iOS only sends that; on
    Android nothing should change): a `lab=show` data push still shows "Push lab".
  - The fetch lab's five FormData file cases need `{ dir }` (a folder with the lab files); with none they now say
    "skipped". On Android, with `adb reverse tcp:8788 tcp:8788` and 8789, run the fetch lab and the WebSocket lab
    (`/dev/websocket`, never run on Android yet): the iPhone got 36/41 (+5 skipped) and 27/29 (the two are an iOS
    known issue, docs/fetch.md §8: a server close right at connect is lost on iOS; Android should pass both).

## A117. After the WebSocket burst, every WebSocket stays stuck until a restart (found on Android)
- **Status:** fixed on Android 2026-11-28 (84183d2, test hardened in 09e7ab4). Cause: every WebSocket used fetch's OkHttp dispatcher (ZnFetch.kt, maxRequests 64 by default). OkHttp keeps an open WebSocket on a dispatcher thread for its whole life, and the per-host limit doesn't apply to sockets, so 64 open sockets took every slot: socket 65 onward and **every fetch** waited in the queue, with no timeout (a fetch stayed "running" over 90 s), until the app restarted. The lab's burst case also left its 64 open sockets behind when it failed. Fix: WebSockets use `ZnFetch.webSocketClient` (the shared client with a dispatcher of its own, no limit); the lab's burst cases close their sockets in `finally`. Checked: unit test ZnWebSocketQueueTest (70 sockets open and a plain call sent with enqueue, as fetch sends it, still goes through; a control shows the old dispatcher: 64 open, 6 queued, and the call waits). The test can't check that ZnWebSocket uses the new client (ZnFetch.client needs an Android context): the lab's burst does that on a device; on the API 33 emulator the 80-socket burst passes (80 opened at once) and fetch works right after it in the same process; WebSocket lab 27 / 29 (see A116). Note: any app that keeps 64+ sockets open, or leaks them, hit this before the fix. *(Earlier: open. Found on the API 33 emulator 2026-11-28 (A111 check, old APK; not re-run on the merged one).)*
- **Problem:** in the WebSocket lab, the 80-sockets burst to 127.0.0.1 never opens, and after it no WebSocket in the app
  opens (the other cases hang) until the app is restarted. Looks like a pool, thread or connection limit that is never
  given back (OkHttp dispatcher per-host limit, or sockets that never close).
- **Check:** `adb reverse tcp:8788 tcp:8788` and 8789, `bun run tools/fetch-test-server.ts`, open `/dev/websocket`, run
  the burst case, then any other case: it should open. Compare with iOS (the iPhone got 27/29 on this lab).

## A118. Next on the last field wraps to the first field (found on Android)
- **Status:** fixed on Android 2026-11-29 (e55f13a, 471826a): Next on the last field of a screen, Modal or Sheet closes the keyboard and clears focus, as on iOS. Checked on the API 33 emulator with the keyboard's own Next key; Tab never stops on the hidden end stop. A hardware Enter still wraps: see A129. *(Earlier: open, Pavan to decide (rec: close the keyboard on the last field, as iOS does). Found on the API 33
  emulator 2026-11-28 (A110 check).)*
- **Problem:** in the checks lab, Next on s4 (the last field of the screen) moves focus to "turned-field" at the top of
  the lab, so the keyboard never closes. Android's default focus search wraps; a form that ends must say so.
- **Check:** checks lab, focus s4, press Next: the keyboard should close (or onSubmitEditing runs) with no focus jump.

## A119. useTilt: stops after a rotation, keeps the sensor after leaving, holds the old Activity (found on Android)
- **Status:** fixed on Android 2026-11-29 (4d2fb67): useTilt keeps going after a rotation, stops when its screen closes, and no longer keeps the old Activity. Checked on the API 33 emulator (sensorservice shows no ZnTilt after Back). See A131 for an old Activity kept while any screen is open. *(Earlier: open. Found on the API 33 emulator 2026-11-28 while checking A78. Older than the A78 fix.)*
- **Problem:**
  - After an Activity relaunch (rotation), tilt stays 0 for good: `ZnTilt.add()` is the only place that moves the
    lifecycle observer to the new Activity, and nobody calls it again.
  - Leaving the useTilt screen (Back) keeps ZnTilt as an active sensor connection 20 s later: useTilt's cleanup does
    not seem to reach `ZnMotion.dispose` / `ZnTilt.remove`. Battery drain.
  - After leaving and a rotation, 2 Activities stay in memory after GC (ZnTilt.observing holds the first one).
- **Check:** `/dev/motion/core?only=plugin`, `adb emu sensor set acceleration 6:0:7.5` gives tilt x about -0.6; rotate
  (`settings put system user_rotation 1`), tilt must still follow; Back out, `dumpsys sensorservice` must not list
  ZnTilt; `dumpsys meminfo` Activities 1.

## A120. pan.snapTo() sends no settle event, so onSettle never runs (found on Android)
- **Status:** fixed 2026-11-29 (55ff215, Android and iOS; Pavan chose (a): settle whenever a card lands, whatever moved it): every way a gesture comes to rest on an anchor sends settle: snapTo when it finished (not when cut short), the TalkBack / VoiceOver anchor action, and an after-edge release. Checked on the API 33 emulator in the cards lab: the like and skip buttons count (before: stayed 0), a fast flick counts once, a short drag goes back with no count, and two quick likes count once. · iOS 2026-11-29: checked on the simulator ("zn g2 b", iOS 26.3) with the Swift side of 55ff215, built and run on the Mac: the gestures unit suite (now also: a snapTo cut short by a finger sends no settle, the finger's release sends the one settle) and all 25 unit suites pass; new UI tests MotionCardsTests (♥ and ✕ count and bring the next card with the card back in the middle, two quick likes count once, a flick right and left count once each, a short drag counts nothing, the VoiceOver "…: right" action counts) and MotionDrawerTests (the menu button opens, the backdrop closes, the VoiceOver "Main menu: open" action sets "Drawer: Open") pass; with the three Swift files of 2eb9372 the buttons, two-likes, cards VoiceOver and drawer VoiceOver tests fail (count stays 0, drawer stays Closed). XCUITest can't run a custom accessibility action, so those two run it in the app (ZN_A11Y_DO). A snapTo cut short by a finger is checked in the unit suite only (a UI test can't touch the card in time). The gesture / motion UI classes 3 times (9 classes, 147 runs): 145 passed; the two failures were the test's 220 pt flick going back to the middle once (now 330 pt: 3 / 3) and ImageViewerTests.testZoomKeepsThePage once (3 / 3 alone after; not a snapTo path). The whole suite once: 107 passed, 1 skipped (DumpTests). After review: the two-likes tests do test the cut short snapTo: with snapTo's "not when cut short" check taken out, both count 2 (a double tap, and a new test that presses ♥ twice in one main-thread turn by ZN_A11Y_DO); a new unit case: snapTo with nothing to move settles once; then the cards and drawer classes 3 times (8 tests): 24 / 24, and the whole suite again: 108 passed, 1 skipped, 0 failed. The after-edge release (ZnGestureHub.swift `release`): code read only, not run (no lab shows its onSettle: MotionFeedLab and MotionScreensLab have none, and ModalDragTests is the nav host's dismiss drag, not after-edge). A release whose spring is cut short (by snapTo or a finger) still sends settle with the anchor it never got to, on both platforms: A136. *(Earlier: iOS 2026-11-28: the same on iOS (snapTo sends no `end` and no `settle`); Pavan to choose (a) or (b) below. open. Found on the API 33 emulator 2026-11-28; the 77314e5 code is the same (not from the fixes))*
- **Problem:** MotionCardsLab's like and skip buttons call `snapTo('right' / 'left')`. The card flies off, but no
  `settle` event comes, so onSettle (which counts and brings the next card) never runs: Liked / Skipped stay 0 and more
  taps do nothing until a restart. A flick that ends on the same anchor does send settle.
- **Check:** cards lab, tap the heart: "Liked 1" and the next card. Compare with iOS (does iOS send settle for snapTo?).
- **iOS 2026-11-28:** the same on iOS (simulator "zn g3 b", UI test probe with logs added to the lab for the run only).
  Tap the heart: the card flies off to the right, "Liked 0 · Skipped 0" stays, no next card; the skip button then flies
  it to the left, still 0. JS gets only snapTo's answer `{"finished":true}`: no `end`, no `settle`. A finger flick right
  on a fresh open gets `end` (anchor "right") and `settle` (anchor "right"), so onSettle runs, and "Butter Chicken
  Thali" goes (the probe did not read "Liked 1" or the next card after the flick). The code matches Android:
  ZnGesture.swift `snapTo` resolves the promise only, as ZnGesture.kt `snapTo`. Two more paths end on an anchor with no
  `settle` on both platforms: the accessibility "swipe" action (ZnAccessibility.swift `go`, ZnGesture.kt ~1648: it sends
  `end` with the anchor), so the cards stall under VoiceOver / TalkBack too; and a pan with `withParent: "after-edge"`
  released after its list (ZnGestureHub.swift `release`, ZnGesture.kt ~1713). The docs say only "onSettle: after the
  spring to an anchor ends" (motion.ts, docs/motion.md), which reads as covering snapTo. Options: (a) native sends
  `settle` whenever the pan comes to rest on an anchor (snapTo, accessibility action, after-edge release), both
  platforms; (b) keep snapTo silent, document "a snapTo answers by its promise, not onSettle", and fix the lab to count
  in `.then`; still give the accessibility action a `settle`. Recommendation: (a). iOS not changed, waiting for the
  choice.

## A121. ImpressionsLab: clip-40 counts, but the lab says it never should
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: keep a set size and let it overflow, as RN / Yoga. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). answered 2026-11-29 on the API 33 emulator: Android draws the 100 dp clip-40 card at 40 dp, squeezed into the pink box, so it is fully seen and counts. iOS and RN keep 100 dp and clip it. A layout difference (a set size bigger than its parent is cut to the parent's room in dynamicSize), not an impressions bug. A fix changes layouts wherever a child is bigger than its parent, so Pavan decides. · iOS 2026-11-28: clip-40 never counts on iOS, as the lab says; Android likely lays the 100 tall
  card out 40 tall (a layout difference, not impressions), see the iOS note below. *(Earlier: open, check (the lab or the code is wrong). Seen on every run on the API 33 emulator 2026-11-28, before
  and after the fixes)*
- **Problem:** on a cold open the first batch has clip-40 ('imp-lab +tab-a,clip-40,...'). The lab says clip-40 (40% of
  the row visible, threshold 0.5) must never count.
- **Check:** compare with iOS. If iOS does not count it, Android's visible fraction for a clipped row is wrong.
- **iOS 2026-11-28:** iOS never counts clip-40 (simulator "zn g3 b", two cold opens: 'imp-lab +row-2,row-1,rail-2,
  rail-1,tab-a' and "seen:" the same). The screenshot shows a 40 pt pink box with no "clip-40" label in it: the card
  keeps its 100 pt (as React Native: a set height doesn't shrink to the parent), its centred label is cut off, so 40%
  shows and it stays under 0.5. So iOS follows the lab. Likely Android cause (code read, not run): ZnRenderer.kt's size
  modifier clamps a set height to the parent's room (`clampedH ... coerceIn(minH, maxH)`), so the card is laid out 40
  tall, fully visible, and counts; then the measuring is right and the layout differs. Check on Android: is the
  "clip-40" label visible inside the pink box? If yes, it is a layout difference (a child with a set size bigger than
  its parent), wider than impressions.

## A122. A debug reinstall with the same versionCode keeps running a newer downloaded bundle (found on Android)
- **Status:** fixed on Android 2026-11-29 (3a92995, 95e0ebd): opt-in Config.dropDownloadedOnDebugReinstall (on in the sample, off by default, never in a non-debuggable build). Checked on the API 33 emulator with a real downloaded bundle: deleted after a debug reinstall, kept with debug.zn.ota_keep_on_reinstall=1. The matrix case apk-newer sets that property, so it still checks the Play-update clean-up. *(Earlier: open, Pavan to decide. Found on the API 33 emulator 2026-11-28: it hid the new lab cases from the first
  after-fix check run.)*
- **Problem:** the sample had downloaded bundle sample_2 (serial 2) from the local updates server. A reinstall of a new
  debug APK with the same versionCode kept it ('apk_changed ... versionCode 1 installed again'), and serial 2 beats the
  built-in sample_0, so the app ran the old downloaded JS, not the APK's. Native fixes ran; JS changes silently did not.
  In production the versionCode changes, so this is a dev and test trap, not a user bug.
- **Options:** (a) treat a new APK install (lastUpdateTime or the APK's own bundle hash changed) as a reason to drop
  downloaded bundles; (b) log a loud warning at start when a downloaded bundle wins over a different built-in one in a
  debug build; (c) document it and clear the OTA store in test scripts. Rec: (a) for debug builds at least.

## A123. Back on a screen's dev error overlay pops the screen under it (found on Android, debug only)
- **Status:** fixed on Android 2026-11-29 (bb25ec3): Back closes the debug error screen, even over a useBack screen. Checked on the API 33 emulator (a handler throw, a build throw, and a useBack screen pushed under the error screen). *(Earlier: open, minor (the overlay is debug only). Found on the API 33 emulator 2026-11-28 (crash sweep).)*
- **Problem:** on `/dev/crash/screen`, Android Back leaves the 'screen "crashScreen" threw' overlay up and pops the
  screen under it; only Dismiss closes the overlay. Expected: Back closes the overlay first. Not compared with the old
  build or iOS.

## A124. After our close(), OkHttp's ping fails the socket, so a late close answer becomes an error (found on Android)
- **Status:** won't fix (Pavan, 2026-11-29): the 10 s pings stay, since they are how a dead socket is found. Documented in docs/fetch.md §8: after close(), Android waits for the server's answer only until the next ping, so a late answer gives error, then close 1006. The lab's "our close never answered" case now expects that and passes on the API 33 emulator (error, close 1006 after 10 s). · iOS 2026-11-29: nothing to change on iOS. The WebSocket lab against tools/fetch-test-server.ts on the simulator ("zn g2 b", iOS 26.3): 30 / 30 in two full runs; "our close never answered" ends at once with our code (open → close 1000, clean, after 22–25 ms), as are the two other our-close cases. The iPhone's 27 / 29 (2026-11-27) was the known iOS issue in docs/fetch.md §8 (a server that closes right at connect), not this; not run on an iPhone this round. *(Earlier: open, Pavan to decide (2026-11-29): turning off the 10 s ping fixes this, but the ping is how an idle socket on a dead mobile connection is found (docs/fetch.md, 3 lab cases). Choose: no pings and a 30 s close wait, or keep the pings and document the late close. *(Earlier: open, Pavan to decide. Found on the API 33 emulator 2026-11-28 (the WebSocket lab's "our close never
  answered" case ends after about 10 s, not 60 s); the cause was read in the OkHttp 5.5.1 sources by a reviewer.)*)*
- **Problem:** the shared OkHttp client pings every 10 s (PAY-5), and WebSockets use it. Once our close frame is sent,
  OkHttp's writer is closed (WebSocketWriter.writeClose sets writerClosed), so the next ping throws and the socket
  fails: JS gets error, then close 1006 (not clean). A server that answers our close a few seconds late (after a ping
  tick) loses its clean close. Older than the 2026-11-28 fixes (since PAY-5).
- **Options:** (a) the WebSocket client with pingInterval(0) and an explicit webSocketCloseTimeout (browsers: 20-60 s);
  the cost: an idle socket on a dead mobile connection is noticed later; (b) keep the pings and accept it (iOS ends at
  once anyway); OkHttp has no per-socket ping switch. Rec: (a) with a 30 s close timeout, if WebSockets don't rely on
  the 10 s ping to find dead connections; check that first.
- **Check:** WebSocket lab, "our close never answered" (expects error + 1006 after 60 s), and "our close, server
  answers 3 s late" started about 8 s after the open.

## A125. A system cancel ends a pan as a normal release, with speed (found in review, Android)
- **Status:** fixed on Android 2026-11-29 (21c4242): a system cancel ends a pan as cancelled, with no speed and no anchor, where the finger left it (as iOS; it does not go back). Checked on the API 33 emulator with input motionevent CANCEL on the gesture lab's Mail row; a real lift still snaps. *(Earlier: open. Found by a code review 2026-11-28 (Compose 1.12 sources); not run.)*
- **Problem:** when the system cancels a touch (a parent View takes it, a system gesture, a dialog steals focus),
  Compose sends a made-up event with every finger up, at the last event's time. ZnGesture's loop treats it as all
  fingers lifting: PanRec.finish runs with cancelled = false, the pan flies to an anchor or decays with the last speed,
  and JS's onEnd says cancelled: false.
- **Fix idea:** spot the made-up cancel (every change up, already consumed, position and time unchanged) and finish
  with cancelled = true.
- **Check:** drag a swipe row and, mid-drag, let a dialog open (or a parent take the touch): the row should go back,
  and onEnd should say cancelled: true.

## A126. No limit on open WebSockets since A117 (Pavan to decide)
- **Status:** fixed on Android 2026-11-29 (4a023f7): at most 200 open WebSockets; one more gets error, then close 1006, as a browser does, and logcat says so once. Checked on the API 33 emulator: the lab's "201st socket is refused (Android)" case passes, and a new socket opens after the 200 close. iOS has no cap. *(Earlier: open, Pavan to decide (rec: a cap of 200, like Firefox). From the review of 84183d2 on 2026-11-28.)*
- **Problem:** WebSockets now have a dispatcher with no limit (A117), and OkHttp keeps one thread per open socket. A JS
  bug that opens a socket on every render and never closes it uses threads and file descriptors with no cap. Before
  A117 the same bug froze all networking at 64 sockets, so this is not worse, but a clear refusal is better than both.
- **Fix idea:** in ZnWebSocket.connect, at the cap don't open: send error, then close 1006 for that id (what a
  browser does), and log it once.

## A127. An app on the Maven runtime never had BuildConfig.DEBUG in its debug build (found on Android)
- **Status:** fixed on Android 2026-11-29 (06e9e76). Checked with an app outside the repo on mavenLocal.
- **Problem:** the runtime and plugins were published as the release variant only, so `BuildConfig.DEBUG` was false in
  every app build on the Maven runtime: zn dev could never connect, and the error screen had no details.
- **Fix:** android/build.gradle.kts publishes the debug and the release variant (vanniktech AndroidMultiVariantLibrary).
  Gradle gives an app's debug build the debug AAR and its release build the release AAR, where R8 still drops the dev
  code. In a publish run the debug AAR has all four CPU types. An app with its own build type (staging) must set
  `matchingFallbacks += listOf("debug")` (or "release"), or Gradle finds no matching variant.
- **Check:** done: the debug APK's dex has the dev client, the release APK's doesn't; all 20 artifacts have both AARs.

## A128. The release dry run doesn't check that every artifact has both AARs
- **Status:** fixed on the Mac 2026-11-29 (release.yml's mavenLocal step; Windows's check, tried on made-up Maven
  folders: passes with both AARs, fails naming the artifact with one missing or a .module without the debug variant).
  First real run: passed in the release dry run of 2026-11-29 (run 46267087972: "every artifact has its debug and
  release AAR").
- **Problem:** release.yml's dry run counts the 20 artifact folders but not their variants. A module that went back to
  release only would pass the dry run, and the dry run is the only check before a tag that can't be moved.
- **Fix:** after the count, check each folder has `-debug.aar`, `-release.aar` and a `.module` with the debug variant.

## A129. A hardware Enter on the last field still wraps to the first field (found on Android)
- **Status:** fixed on Android 2026-11-29 (052f983, Pavan's go): a hardware Enter (a keyboard, a D-pad) takes Android out of touch mode, and there it gives focus straight back to the first focusable view when none has it, so A118's cleared focus jumped to another field with the keyboard up. Out of touch mode the focus now stays on the end stop. Checked on the API 33 emulator: Enter on the checks lab's s4 leaves no field focused and the keyboard closed; Tab then moves into a field as normal. *(Earlier: Pavan 2026-11-29, follow React Native: go: a hardware Enter on a single-line field does what its keyboard action does (RN, Flutter and Compose do). open (2026-11-29, found while checking A118 on the API 33 emulator).)*
- **Problem:** A118 makes the soft keyboard's Next on the last field close the keyboard. A hardware Enter (a Bluetooth
  keyboard, a Chromebook, `adb input keyevent 66`) takes another path: on the checks lab's last field (s4) it moved
  focus to the max4 field at the top, with the keyboard still up (2 of 2 tries).
- **Check:** checks lab g): focus s4, send keyevent 66: the keyboard should close and no field keep focus.

## A130. format() with a prefix puts the minus sign before the prefix (shared JS)
- **Status:** open (2026-11-29, seen on the API 33 emulator while checking A77).
- **Problem:** a motion value's `format()` with a prefix shows "-tilt x 0.61" and "-y 0.61" for a negative value; it
  should be "tilt x -0.61".
- **Check:** motion core lab section 6 (useTilt) with a lean to the left.

## A131. After a rotation one old Activity stays in memory while a screen stays open (found on Android)
- **Status:** open, check (2026-11-29, seen on the API 33 emulator while checking A119; also on the layout screen, so not tilt's).
- **Problem:** after a rotation, a heap count after GC shows 2 Activities while the screen stays open; it goes back to
  1 when the screen is left. Something holds the old Activity for the screen's life.
- **Check:** rotate on any screen, force a GC, count Activities (dumpsys meminfo or a heap dump); expect 1.

## A132. A turned TextField takes no taps near its drawn near edge after A114 (found on Android)
- **Status:** fixed in part on Android 2026-11-29 (bee743e): the field takes taps anywhere inside its own box. The
  strip drawn past its box still takes none; Pavan agreed to document that as a known limit (3478626,
  docs/guides/platform-differences.md). *(Earlier: Pavan 2026-11-29, follow React Native: go: a turned field takes taps where it is drawn (RN, Flutter and Android Views do). open (2026-11-29, found while checking A114 on the API 33 emulator).)*
- **Problem:** with A114's clip, taps outside the turned field no longer focus it (right). But taps on a strip about
  52 px wide inside its drawn near edge (checks lab b, rotateY 20) don't focus it either. Before A114 they did. The
  turned card in the same lab takes taps right up to its drawn edge, so the gap is in the TextField's own hit test,
  which still uses the unturned box.
- **Check:** checks lab b): tap 10-50 px inside the turned field's drawn left edge: it should focus.

## A133. A Stack's child that is not absolute gets no height from flex: 1 on Android (layout)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: a flex child in a bounded Stack fills its height, as RN. held until after the ZeroBill release (Pavan, 2026-11-29: anything that may touch ZeroBill waits unless there is a very solid reason). open, Pavan to decide (2026-11-29; the cause of A86).
- **Problem:** in a `<Stack>`, a child without position absolute gets only the full width; its `flex: 1` is ignored, so
  it is as tall as its content. A86's store page ended 366 px above the screen's bottom for this reason. A Column gives
  the same child its weight.
- **Fix idea:** give such a child the Stack's full height when the Stack has a bounded height (as RN), on both
  platforms, with a layout conformance case. It is a layout rule change. ZeroBill has the pattern once
  (app/src/system/WebViewScreen.tsx, a flex: 1 Column in a Stack), where the WebView fills anyway.

## A134. After "Newest" in an inverted List with a header, the header is left partly cut (found on Android)
- **Status:** Pavan 2026-11-29, follow React Native after the ZeroBill release: Newest lands exactly, as RN scrollToIndex: no half-cut header. open (2026-11-29, seen in the chat lab while checking A40 on the API 33 emulator).
- **Problem:** after scrollToIndex(0) with animation, the header ("Ravi is typing…", 37 px) shows only 16 px.
- **Check:** chat lab: scroll up, tap Newest: the header should show in full.

## A135. An app made by `bunx @zeronative/cli new`: its Android template still names a checkout (found building `zn new` from npm)
- **Status:** fixed on Android 2026-11-29 (e32e773). The template's Android files have `// <!-- zn:checkout -->` / `// <!-- zn:npm -->` blocks (`#` in gradle.properties): a published app asks for `io.github.zero-native:runtime:<version>` from Maven Central, with no includeBuild, no zeroNativeDir and no ndkVersion (it compiles no C++; Gradle then says it can't strip the libraries, which is fine: the release AAR's are stripped already). zn new no longer lets the Android host keep a checkout path (notReady is gone). `bun run tools/test-published-new.ts --android --no-ios --version 0.1.0` passes on the API 33 emulator: the app builds from a local Maven folder, installs, zn dev reaches it, and a change shows on its screen. Seen on the way: `plugins/firebase-messaging/.../Opens.kt:17` gets a Kotlin warning that a later Kotlin makes an error (a parenthesised assignment target). *(Earlier: open, Windows (the Android side of `bunx @zeronative/cli new`, before 0.1.0). Found 2026-11-29 by a code
  read while making `zn new` work from npm; nothing run on Android. Its first half, no `zn dev` on the published AAR
  (`BuildConfig.DEBUG`), is A127, fixed by publishing the debug variant.)*
- **Problem:** `zn new --from npm` (the default from npm) leaves `android/gradle.properties`'s
  `zeroNativeDir=__ZN_DIR_SUB__` and `settings.gradle.kts`'s `includeBuild` in, and `app/build.gradle.kts` asks for
  the runtime with no version. `zn new` prints that the Android host can't build from the published packages yet.
  firebase.gradle.kts line 3 also needs the node_modules path for a published app.
- **Fix:** `<!-- zn:checkout -->` / `<!-- zn:npm -->` blocks in templates/app/android (tools/zn-new.ts, keepFromBlocks):
  no `includeBuild` or `zeroNativeDir` in npm mode, and `io.github.zero-native:runtime:__ZN_VERSION__`.
- **Check:** `bun test tools/test/zn-new.test.ts` (its Android npm test turns on by itself), then
  `bun run tools/test-published-new.ts --android --no-ios`, then `bun run dev` reaches the app's debug build.

## A136. A release whose spring is cut short still sends settle, with the anchor it never got to (found in review, iOS; Android the same by the code)
- **Status:** fixed on both 2026-11-29 (00344a5; Android checked, iOS gesture tests 1250 and 1260 updated). *(Earlier:*
  Pavan 2026-11-29, follow React Native: go, option (a): settle only when the spring arrives; what cut it short sends its own settle (as RN Animated finished:false, RNGH Swipeable, Flutter Dismissible, Compose AnchoredDraggable). open, Pavan to decide (2026-11-29, from the review of A120's iOS check; iOS not changed).*
- **Problem:** after a finger's release (also the TalkBack / VoiceOver anchor action and an after-edge release) the
  pan springs to an anchor, and when the spring ends, "settle" goes to JS with that anchor. It goes also when something
  cut the spring short: snapTo (it interrupts the values), a finger that grabs the node, a JS command that interrupts.
  So onSettle hears of an anchor the node never got to. A120 made snapTo skip its settle when cut short, but the release
  path has no such rule. iOS: ZnGesture.swift `settle` (`finished` calls `done` whatever `allOk` is, and
  ZnMotionEngine's `interrupt()` ends the run with false, which still calls back). Android: ZnGesture.kt `settle`
  (`done?.invoke(t?.id)` after the jobs, cancelled or not).
- **Why it matters:** seen on the iOS simulator ("zn g2 b", a probe UI test run 3 times, not committed): in the cards
  lab, flick the card left and tap ♥ about 0.4 s later, while it still flies: the counts end "Liked 0 · Skipped 1".
  The cut-short release's settle "left" counts a skip, and the lab's `pan.x.set(0)` in onSettle then cuts the ♥'s
  snapTo short, so it sends no settle: the like is lost. With a 2 s wait before ♥: "Liked 1 · Skipped 1". A finger that
  grabs a card flying out also gets a skip counted while it holds the card. motion.ts's onSettle doc says "not one cut
  short" for snapTo only.
- **Options:** (a) on both platforms, settle only when the spring got there (no value cut short), for the release, the
  accessibility action and the after-edge release, the same rule as A120's snapTo: what cut it short sends its own
  settle (snapTo once there, the finger at its next release). In the case above that would give "Liked 1 · Skipped 0" (the
  card went right). (b) keep it, and document that a release cut short still settles with the anchor it was going to.
  Recommendation: (a).
- **Check:** the iOS gestures unit suite has the two cases as they are now (ids 1250 and 1260, "A136 now"): a flick
  then snapTo gives end, settle "end", settle "start"; a flick then a grab gives settle "end" at the grab. With (a) the
  first becomes end, settle "start", and the grab sends no settle until its own release. On Android: the same cases in
  the motion tests, and the cards lab on the emulator: flick left, tap ♥ at once, read the counts.

## A137. A link span that wraps takes taps on the row's words around it (found on Android)
- **Status:** open; touches ZeroBill code, waits for Pavan (found 2026-11-29 on the API 33 emulator, checking the Mac's links-wip lab: TouchFixLab case 9).
- **Problem:** in a tappable row (a Pressable) holding a Text with a link span (nested `<Text onPress>`), when the link
  wraps onto a second line, taps on the row's other words also fire the link. In `fx-wrap-row`: the link's words on
  both lines give "link wrap" (right), but "Returns" (line 1, before the link), "the rest." and the empty space after
  it on line 2 give "link wrap" too, not "wrap row". Only line 1 past the link's end gives "wrap row". A link on one
  line works: `fx-agree-row` ("terms", "privacy" fire the links; "I agree", "and" fire the row) and `fx-legal-text`
  (ZeroBill's WelcomeScreen text) pass.
- **Where:** the span links are Compose `LinkAnnotation.Clickable` (ZnRenderer.kt, the span builder near
  `withLink`). ZeroBill's legal links don't wrap today, so it isn't hit.
- **Check:** links-wip's TouchFixLab case 9, `fx-wrap-row`: "Returns" and "the rest." should give "wrap row".

## A138. A growing composer low in a Scroll or List: its bottom edge and Send end up under the keyboard (found on Android)
- **Status:** fixed on Android 2026-11-29 (868c1f1, Pavan's go; new ZnFieldInView.kt): while a field is focused, the keyboard is fully open and the cursor is at the end of the text, the box's bottom part (up to 120 dp) and 8 dp under it are brought into view, when the keyboard has opened and each time it grows (as iOS). Checked on the API 33 emulator: ComposerLab scroll, tall, end and list now give field bottom 1467 and Send 1375-1501 with the keyboard top at 1517, the same as pinned, modal and inverted; the cursor mid-text is left as Compose leaves it. ZnTextField's baseline-profile rules still match. *(Earlier: open; touches ZeroBill code, waits for Pavan (found 2026-11-29 on the API 33 emulator, checking the Mac's chat box fix with ComposerLab).)*
- **Problem:** ComposerLab (`/dev/composer`), 7 lines typed (24 in `tall`): in modes `scroll`, `tall`, `end` and
  `list` the line being typed stays in view (Compose brings the cursor into view), but the field's bottom edge and the
  lower 34 px of Send (`cl-send`) are under the keyboard. Modes `pinned` (ZeroBill's chat screen), `modal` (ZeroBill's
  review box) and `inverted` pass: field and Send above the keyboard. `end` behaves as `scroll` on Android (no iOS 17
  loss).
- **Fix idea:** bring the whole composer row (or at least the field's own bounds) into view, not only the cursor.
- **Check:** ComposerLab `?mode=scroll`, tap the field, type 7 lines: the field's bottom and Send above the keyboard.

## A139. A Sheet doesn't rise with the keyboard: a field in it is covered (found on Android)
- **Status:** fixed on Android 2026-11-29 (b33318f, Pavan's go): the sheet is drawn higher by the keyboard's height above the navigation bar (read where it is placed, so it follows the keyboard frame by frame), never above the status bar; its room, rests and scrim don't change. Checked on the API 33 emulator: ComposerLab sheet field and Send above the keyboard after the tap and after 7 lines, no scrim flash, back down when the keyboard closes; an autoFocus field (ZeroBill's referral sheet case) too. Not checked: a full sheet with a field (it can't go higher), ZeroBill itself. *(Earlier: open; touches ZeroBill code, waits for Pavan (found 2026-11-29 on the API 33 emulator, ComposerLab `?mode=sheet`).)*
- **Problem:** with the composer in a Sheet (content detent), a tap on the field opens the keyboard over the whole
  sheet: right after the tap the field is at y 2175-2301 behind the keyboard (top 1517) and only the scrim shows.
  ZnSheet.kt has no keyboard (IME) handling. ZeroBill's ReferralApplySheet has an editable, autoFocus TextField in a
  Sheet, so it may be partly covered there too (not checked; it depends on where the field sits in that sheet).
- **Fix idea:** the sheet moves up by the keyboard's height (imePadding on the sheet's content, or the dialog
  window's adjustResize).
- **Check:** ComposerLab `?mode=sheet`: open the sheet, tap the field: the field and Send above the keyboard. Then
  ZeroBill's referral code sheet on a phone.

## A140. A List row component that returns another component gets row type 0: every row not mounted yet draws the whole screen (shared; found on iOS in the chat port)
- **Status:** fixed in the compiler on branch `fix/chat-port-ios` (2026-12-03), waits for Pavan's go to merge.
- **Problem:** the chat port's rows are `TextRow`, `PhotoRow` and `VoiceRow`, each returning `<Line>...</Line>`. They
  get no template of their own, so `TextRow.__zt` was undefined and the row type fell back to `0`
  (`compiler/src/compile.ts`, the List `row` branches: `(${tag}.__zt ?? 0)`). Template 0 is the file's first one,
  `ChatScreen`. Native draws a row's placeholder until JS mounts it, so in fast flings the rows showed copies of the
  header and composer (Pavan saw it on Android and iOS). On iOS each such placeholder also built a nested List
  (UICollectionView) and a text field that were never freed: ~2 MB per incoming message at the bottom of the chat
  (66 → 172 MB in 50 s, 6.8 % CPU at rest; with the fix 66 → 89 MB, 4.5 %).
- **Fix:** a component whose every root is the same other component takes its `__zt` (`TextRow.__zt = Line.__zt`);
  when no id is known the type is 65535 (no template), also for a non-number type in `core/src/hermes_engine.cpp`.
  Both natives already draw nothing for an unknown template (`ZnList.swift` ZnListRowView, `ZnRenderer.kt`
  `f.getOrNull`). Android's `contentType` for those rows is now Line's id (one reuse pool for the three kinds).
- **Still open (iOS):** a placeholder that contains a List or a text field is not freed when its UIKit cell gets new
  content; only reached through a wrong type like this one.
- **Check:** compiler test "a row component that returns another component takes its template id"; the chat app at
  rest at the bottom: memory no longer climbs ~2 MB a second; fast flings show blank rows, never the header.

## A141. An absolute child of a padded Stack is placed from inside the padding, not from the padding box as in RN (shared; G3 from the chat port)
- **Status:** fixed on iOS and Android 2026-12-03 (Pavan's call: "like RN"); Android: ZnRenderer.kt absoluteChild / absoluteInsets add the Stack's padding (ZnStackPadding.kt) on an axis with an inset. LayoutLab on the API 33 emulator: case 53 passes (127/129; c48b and c48c failed before this change too, 123/129 without it).
- **Problem:** RN (Yoga) measures an absolute child's insets from its parent's padding box (inside the border). zn
  measured them from the content box on both platforms, so `end: -6` in a Stack with `paddingHorizontal: 11` sat 5 dp
  inside it (the chat port's bubble tails), and `start: 0, end: 0` was as wide as the content, not the padding box.
- **Fix (iOS):** `ZnStackLayout` gets the Stack's padding; on an axis with an inset, the child is placed and sized in
  the padding box; on an axis with none it stays where a normal child would be (Yoga's static position).
- **Android:** the same in ZnRenderer.kt's STACK (absoluteChild / absoluteInsets).
- **Check:** LayoutLab case 53 (`c53a`–`c53e`, RN's frames): iOS `layout-conformance 129/129 pass`. ZeroBill has no
  padded Stack (0 of 810 templates), so nothing there moves.

## A142. insets().bottom stays at the home indicator / navigation bar while the keyboard is up: a bottom bar floats 34 dp above it (shared; chat port)
- **Status:** fixed on iOS and Android 2026-12-03 (Pavan's call: every app gets it); Android: ZnNavHost.kt ReportInsets sends bottom 0 while the IME's animation target is above 0 (a docked keyboard), flipping as it starts to move. PortGapsLab on the API 33 emulator: the composer sits on the keyboard with its own 8 dp.
- **Problem:** on a `keyboard: "resize"` screen the layout ends at the keyboard, but `insets().bottom` still gave the
  home indicator's 34 dp, so the chat port's composer (`paddingBottom: Math.max(insets().bottom, 8)`) sat 34 dp above
  the keyboard. RN's version drops that offset while the keyboard is open (KeyboardStickyView).
- **Fix (iOS):** `ZnApp.keyboardCovers`: the keyboard probe (ZnMotionEnv.swift) says where the keyboard ends as it
  starts to move; while a docked keyboard is up, JS gets bottom 0 (top, start, end unchanged), and the window's value
  again when it goes down. A floating or undocked iPad keyboard (height 0 there) changes nothing.
- **Android:** send bottom 0 while the IME is visible (WindowInsets ime), the navigation bar's otherwise.
- **ZeroBill:** its one field is the review sheet's, which already pads 16 while `Keyboard.isVisible()`: unchanged.
  TxnInfoScreen behind that sheet loses its 34 dp bottom padding while the keyboard is up (under the sheet).
- **Check:** the chat port: tap the field, the composer sits 8 dp above the keyboard (its own minimum), not 34.
