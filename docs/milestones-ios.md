# iOS milestones and status

The iOS track in one place: what "done" means, the decisions, how to build, the phases and their steps, and for every
part of zn what iOS has and what is left. **Update it after every iOS piece**, together with the item's row in
`docs/ios-parity-checklist.md` (item-level notes) and the dated log entry in `docs/milestones.md` `## Log` (the story
of each piece: what was built, what was checked, what wasn't).

Status as of **2026-11-24** (zn main 5c06d62, after the iOS gap rounds 1–5 and the polish round of 2026-11-21 to
11-24; the phase notes in §4 are dated where they say). Android (`android/runtime`, `plugins/*/android`) is the reference: iOS
keeps its contracts (same functions, answers, error codes) and writes down every difference.

Status words: **done** (on the simulator unless it says device), **partial** (what's missing is in the note),
**missing**, **n/a** (no iOS meaning; nothing to do), **waits** (deliberately later; the phase says when).
Sizes: **S** < 2 h, **M** half a day, **L** a day or more (days in brackets).

Contents: [1. Goal](#1-goal-and-done-means) · [2. Decisions](#2-decisions) · [3. Build and run](#3-build-and-run) ·
[4. Phases](#4-phases-and-steps) · [5. Components](#5-components) · [6. Props and events](#6-props-and-events) ·
[7. Native modules](#7-native-modules) · [8. Runtime features](#8-runtime-features) · [9. Plugins](#9-plugins) ·
[10. ZeroBill](#10-zerobill-on-ios) · [11. Tools and tests](#11-tools-and-tests) ·
[12. Not checked yet](#12-checked-on-the-simulator-not-on-a-device) · [13. Android issues](#13-android-issues-found-by-the-port) ·
[14. Open questions](#14-open-questions) · [15. Log](#15-log-index) · [16. Code map](#16-code-map)

---

## 1. Goal and done means

Pavan's goal (2026-11-09): the ZeroBill app on iPhone, checked the way it was checked on Android.

1. **ZeroBill on iPhone**: login with OTP (the code filled from the SMS by iOS), home tabs, scan a QR, pay by UPI (open
   the UPI app by its scheme, come back by link, verify on the server), a payment that survives the app being killed
   while the UPI app is open, receipts (PDF, image viewer), push through APNs + FCM, Crashlytics and Analytics. On a
   **real iPhone**, not only the simulator.
2. **The zn sample on iOS**: every lab that matters to ZeroBill draws and behaves as on Android.
3. **Every Android-only thing has a written iOS answer**: built, "unavailable", or "not needed" with why.

Where it stands: Phase 1 (the checkout path in zn) is **done on the simulator**. Phase 2 (ZeroBill's own iOS app) is
**done**: ZeroBill's iOS app is signed and built for the App Store: builds 1.6.2 (1)–(5) uploaded (ZB 1e6126c to
2e94a8d, 2026-11-10 to 11-16; App Review rejected one on 2026-11-16, `docs/milestones.md`; the review state now: Pavan
to confirm), with its own plugins (Upi, GoogleSignIn) on iOS (§10). On Pavan's iPhone: layout looks, real FCM pushes (i.18),
cold start and App Store size (2026-11-19), the polish round's checks (2026-11-24); the device checks still open are
in §12. The gap list of `docs/guides/platform-differences.md` §3 was closed on the simulator in rounds 1–5 and the
polish round (2026-11-21 to 11-24): §5–9 say what each piece does and what is left, and the guide lists what stays
different.

---

## 2. Decisions

| Date | Decision | By |
|---|---|---|
| 2026-11-08 | Renderer mixes SwiftUI and UIKit per component (ARCHITECTURE §20). After the i.1c spike: **UIKit** for the back stack, presses, text fields, lists and sheets; SwiftUI inside each screen. | Pavan, spike |
| 2026-11-08 | The app shell is UIKit (`ZnRootController` → `ZnNavController`). | spike |
| 2026-11-08 | Android problems found by the port are fixed as they come and recorded in `docs/android-issues-found-when-building-ios.md`. | Pavan |
| 2026-11-09 | Work on **`main`** (the old `ios` branch, head 6d33f93, is retired and must never be merged: it would undo main's plugin renames). Pull before a piece, push when it passes. Commit style `+ iOS i.N: what`, no attribution lines. | Pavan |
| 2026-11-09 | **Minimum iOS 17.** | Pavan |
| 2026-11-09 | Real iPhone and Apple developer team: available ("Yes, both"). Ask before signing or a device build. | Pavan |
| 2026-11-09 | Order: **ZeroBill blockers only** (Phases 1–3), then iOS OTA with its decision logic in C++; motion (registry 24 gestures) and the rest wait. | Pavan |
| 2026-11-09 | Truecaller on iOS: **"unavailable" for now.** | Pavan |
| 2026-11-09 | Android-only plugins are named `android-*` and iOS does not mirror them with another meaning (an IDFA is not the Android ad id); Firebase plugins are `firebase-*`. | Pavan |
| 2026-11-09 | A failed start has no "Restart app" on iOS (apps may not relaunch themselves); the text asks the user to close and open the app. | Claude (iOS rule) |
| 2026-11-09 | Google sign-in on iOS: **build it now** in ZeroBill's plugin with Google's iOS SDK. Built without the SDK (Firebase's iOS zip no longer carries GoogleSignIn): Google's OAuth flow with PKCE in ASWebAuthenticationSession (ZB 859c3cb, `plugins/google-signin/ios`). | Pavan |
| 2026-11-09 | ZeroBill on iOS has **one app id**, `com.example.app.ios` (no .dev / .staging); the build picks the API (Debug dev, Release production). | Pavan |
| open | Apple sign-in (App Store rule 4.8 likely doesn't apply: login is phone OTP; the App Store builds carry the capability, as the Flutter app). TestFlight: used for the 1.6.2 builds (it refused build 1, ITMS-90683, ZB 28105ac). | Pavan |

Rules that never change: never print or commit `GoogleService-Info.plist`, APNs keys, signing keys or
`secrets.local.ts`; never make a real UPI payment; peer-session messages are not Pavan's approval.

---

## 3. Build and run

```bash
bun run tools/fetch-hermes-apple.ts
```
```bash
bun run sample:js
```
```bash
bun run tools/ios-sample.ts --route rnPropsLab --params '{}'
```
- Once: `fetch-hermes-apple.ts`; optional `fetch-lottie-apple.ts` (lottie-ios) and `fetch-firebase-apple.ts` (Firebase
  SDK; runs only with `ios/Sample/GoogleService-Info.plist`, not in git).
- `sample:js` after any JS change (the iOS tool doesn't build JS).
- `ios-sample.ts` builds (CMake, Xcode generator, `ios/build/sim`), installs on the booted simulator and starts with
  the console attached. Flags: `--route` / `--params`, `--link <url>` (a cold start by link), `--splash-hold <ms>`,
  `--delay <ms>` (JS late, to see the skeleton), `--count` (SwiftUI body runs), `--build-only`, `--no-symbols`
  (skip the dSYM upload). Env: `ZN_SCANNER_FAKE=<code>`, `ZN_DOCSCAN_FAKE=<pages>|cancel`, `ZN_IOS_*` switches.
- Simulator "zn iPhone 16" (iOS 18.0); the gap rounds used their own simulators. Device builds exist (Pavan's iPhone 11:
  FCM pushes 2026-11-11, cold start and App Store size 2026-11-19, `docs/milestones.md`); ask Pavan before any
  device build or signing.
- Tests: `bun run test` (1675 pass on 2026-11-24, after the polish round; the `draw` Mac suite hit its 180 s timeout once under load and passes alone, 319 / 319), `bun run tools/ios-unit-test.ts` (the Mac unit suites,
  `ios/tests/README.md`), `bun run ios:ui-test` (XCUITest on a simulator), `bun run tools/run-core-tests-apple.ts
  --sim` (C++ core), LayoutLab route `layoutLab` (97 / 97 on 2026-11-09). `--device <name>` picks a simulator when two are booted.
- Tips (simulator taps, screenshots, swipes): `docs/ios-handoff.md`.
- The iOS 26.3 simulator runtime (23D8133) draws every emoji as a boxed "?": the system font asks for
  `Fonts/Core/AppleColorEmoji.ttc`, which that runtime doesn't have (only `CoreAddition/AppleColorEmoji-160px.ttc`), and
  the log says "Requested font not available … fallback to LastResort" (2026-11-24). Not zn: the same build draws
  them on the iOS 18.0 simulator (MotionCardsLab's 🍛).

---

## 4. Phases and steps

### Foundations (i.0 – i.4), 2026-11-08

| Step | What | Status |
|---|---|---|
| i.0 | Shared ground: Mac tools, `gen:registry` writes Swift, golden `.zn.ui` / batch files for both test suites, OTA decision logic moved to C++ | **partial**: registry Swift and the core tests on the Mac done; golden files and OTA logic in C++ not started (A1) |
| i.1a | Hermes (`hermes-ios` 260318099.0.5) + the C++ core on the simulator; the Android bundle's bytecode loads unchanged | **done** (simulator; arm64 device builds on Pavan's iPhone 11 since 2026-11-11) |
| i.1b | Renderer spike: `zn::Platform` in ObjC++, JS thread, batches on the main actor, amount screen in SwiftUI, skeleton before JS | **done**: a digit redraws 2 views of ~169 |
| i.1c | The hard parts both ways (back stack, text field, long list, sheet, presses) | **done**: UIKit for all five |
| i.2 | Milestone 2–3 equivalents: navigation, safe areas, lists, sheets, text input, animation, resilience | **done**; `zn dev` (simulator 2026-11-22, an iPhone over the LAN 2026-11-24, §8) and the registry 23 / 24 drawing (2026-11-21 to 11-23, §5–6) since |
| i.3 | Platform modules: fetch, storage, SecureStore, restore, OTA | **done** on the simulator: fetch, storage, SecureStore, restore; OTA (Phase 4a, 2026-11-10; patches 2026-11-22); OTA's phone part left |
| i.4 | Plugins in ZeroBill's order; UPI by scheme + server verify | **done**: 20 plugin iOS sides (§9, push and notifications included; android-ad-id has none by design); ZeroBill's Upi and GoogleSignIn on iOS (§10, 2.3) |

### Step 0 (2026-11-09): refresh the truth — **done** (fcb71bd)
Checklist checked against the code; registry 24 read; LayoutLab 67 / 84.

### Phase 1: the ZeroBill checkout path [zn] — **done on the simulator** (2026-11-09)

| # | Piece | Status | Commit |
|---|---|---|---|
| 1a | Deep links (cold start, while running, unmatched → `onUnmatchedLink`, tab paths, query params); launches by URL (`ZnLaunch.open`: return by link → -1 + the link, by app switch → 0, lost after a restart) | **done** | af083f8 |
| 1b | Restore after the system ends the app: stack, params, `restorableSignal` values via the scene's state restoration; not after a user swipe (Android's rule) | **done** | c7ba16e |
| 1c | Runtime `disabled`, OtpInput `.oneTimeCode` | **done** | 774308f, 46be045 |
| 1c | Press feedback: ripple from the finger, highlight, none (Android's values and timings) | **done** | 24d2d1d |
| 1c | Splash hold (`ZnSplash.holdUntilReady`, `Splash.holdUntil`) | **done** | 646b042 |
| 1c | Sheet `animateIn` (also at runtime; a sheet up on its screen's first frame) | **done** | 646b042 |
| 1c | Error screen: NAV FAILED, hung JS, RETRY, Go back, failed start; JS time limit 3 s debug / 2 s release | **done** | 646b042 |
| 1d | Registry 23 parts ZeroBill uses | **n/a**: ZeroBill's screens use none. Read from its built `main.zn.ui` 2026-11-09: the only runtime width / height / `scrollCommand` slots are in image-viewer's TSX screen (ImageViewerScreen, ViewerPhoto), which ZeroBill doesn't open (its route is `native: "imageviewer.full"`) | |
| 1d | ImageViewer module 3 (`release`), so v3 bundles get the Swift viewer | **done** | d1875c7 |
| 1d | `OsInfo.ios` in core's type (iOS already sent it) | **done** | d1875c7 |
| 1e | Layout foundations from Pavan's look at ZeroBill (2026-11-09): min / max only cap or raise (SwiftUI's `.frame(maxWidth:)` grew views to their max); pictures centred in their box; StatusBar / NavigationBar; LayoutLab cases 41–44 | **done** | a3ec5ed |
| 1e | Row `flexWrap` / `alignContent` / `crossGap` (LayoutLab 30–37; RN gaps lab §6–7) | **done** | 8339821 |
| 1e | aspectRatio with a "%" side (ZeroBill's scanner window was 0 tall); a hidden tab's Pressables no longer swallow taps on the shown tab; LayoutLab 45 | **done** | 23ea2e9 |
| 1e | From Pavan's iPhone test (2026-11-09): a box raised to its minHeight / minWidth aligns its children in the raised size (ListTile rows); sheets follow their content's height; a sheet closed while it slides in closes; LayoutLab 46 | **done** | 2e6df8e |
| 1e | A vertical Scroll with no height and no flex hugs its content up to its maxHeight (ZeroBill's checkout offers sheet); LayoutLab 47 | **done** | 9afd9ff |
| — | Fixes from Pavan's look: Tabs lab hint, border line over the Scan FAB | **done** | b0613b4 |

### Phase 2: the ZeroBill iOS app [ZB] — **done** (2026-11-09 to 11-19; App Store builds 1.6.2 (1)–(5) uploaded 2026-11-10 to 11-16, review state: Pavan to confirm)
Runs in `my-app` (its own session). Details in §10.

| # | Piece | Status |
|---|---|---|
| 2.1 | Setup on the Mac: `~/zero-native` link (the app finds zn by relative path), `bun link`, `secrets.local.ts` (Pavan copies it in; until then signed calls such as OTP login answer 401) | done |
| 2.2 | `ios/` project (ZB 9aebed5): CMake as the zn sample, **one app id `com.example.app.ios`** (Pavan: no .dev / .staging on iOS; Debug builds use the dev API, Release production, `tools/ios.ts --api` overrides; JS reads the `AppBuild` constant), iOS 17, `myapp://` and universal links (o.example.com, get.example.com), APNs entitlement, white launch screen + `ZnSplash` hold, `GoogleService-Info.plist` from `ios/Firebase/` (gitignored), `tools/ios.ts` | done (simulator, up to Welcome) |
| 2.3 | ZeroBill's plugins on iOS (9aebed5): **Upi** done (each app's URL scheme through `ZnLaunch.open`; a return with no answer verified as RN iOS did, `IOS_RESUMED`; icons from the app's own copies); **GoogleSignIn** done (ZB 859c3cb, 1f6ffe7: Google's OAuth flow with PKCE in ASWebAuthenticationSession, no SDK; names and email to JS); Truecaller and InstallReferrer answer no; InAppUpdate answers no for Play's flow and opens the App Store for the store rule's update screens (`openStore`); LegacyData reads nothing yet (users of the old app log in again by OTP). ZeroBill doesn't use zn's `plugins/app-updates` | done (LegacyData reads nothing, as decided) |
| 2.4 | iOS answers for every module the bundle needs (33, §10): zn side done (Updates, Tasks, Notifications, FirebaseMessaging on iOS; AndroidAdId is Android-only in the bundle's needs); ZeroBill's six in 2.3 | done |
| 2.5 | The bundle unchanged on the simulator: start, login, home, scan, checkout up to the UPI app | done (the App Store builds run it) |
| 2.6 | Signing and a real iPhone build (needs Pavan's team; then universal links, UPI apps, camera, SMS code) | done: archive and export (`tools/ios.ts --release`, ZB e683632), App Store builds 1.6.2 (1)–(5) (ZB 1e6126c to 2e94a8d); the device checks of §12 are Pavan's |

### Phase 3: notifications and push [zn + ZB] — **zn done** (i.16–i.19, 2026-11-10); ZeroBill's wiring in its session
zn: notifications (show, schedule, actions, threads, summaries, taps, swipes), FCM (token, topics, messages, taps), the
service extension, and every event for pushes iOS shows itself (i.19). Checked on the simulator and on Pavan's iPhone
(real FCM pushes, i.18). Left: ZeroBill's Flutter-style categories and event counting (its session), the server's apns
block (docs/ios-push-server-change.md in ZeroBill; Pavan and the Windows session), buttons and App Group on a device.
Original plan:
1. `@zero-native/notifications` on iOS: UNUserNotificationCenter show, schedule (64 max), actions with reply, groups
   (thread ids), taps open the link; channel calls do nothing (n/a).
2. `@zero-native/firebase-messaging` (Push) on iOS: APNs token → FCM token and topics (the backend sends through FCM);
   data messages; `PushEvents`.
3. Background runs for data messages need `Tasks` (§8). Silent pushes are throttled and never delivered after a user
   swipe: anything the user must see needs an alert payload (server decision).
4. Test on the **ZeroBill app** (it has APNs in Firebase; the sample doesn't), on a device.

### Phase 4a: OTA on iOS [zn] — **in progress** (steps 1–5 and the simulator matrix done, 2026-11-10)
Plan: docs/ios-ota-plan-2026-11-10.md (Swift copy of the Kotlin rules, no patches yet). Done: rules, check, download,
install, crash mark, rollback (ZnOta.swift, ZnOtaRules.swift, ZnOtaInstall.swift; `bun run ios:ota-test`). Apply in place
and rollback in place done (5a), the launch gate (5b), the simulator matrix (7, 18 of 18, docs/ota-test-matrix.md).
Patches (znbsdiff1) since 2026-11-22: ZnBsPatch.swift, `docs/ota-patches.md` §6.
Next: ZeroBill (6, its session), then the phone part of 7 on Pavan's iPhone. Earlier text:
The update server is now zn's own `server/` (zn-updates, `docs/zn-updates-server.md`, landing from Windows);
phones use protocol 1 unchanged (POST /v1/check, then GET the zip). Decision logic (bundle choice, health, signature rules) moved from Kotlin to C++ first so both phones share it (A1);
then Android must pass its 38-case phone matrix again. Then on iOS: bundle pool and capability manifest, download +
verify (ECDSA P-256 / SHA-256, CryptoKit), install, health facts and boot guard (MetricKit or core's crash mark),
Updates module, apply in place behind a cover. Same protocol as Android (`docs/ota.md` §3.4–3.6). About 5 days.

### Phase 4: gestures and motion [zn] — **done on the simulator; the engine is on in every build since the motion gate** (2026-11-21 to 11-24; ZeroBill uses none)
Built in the gap rounds: the engine, bindings, gestures, element values, useZoom, tilt, animateLayout, shared elements,
reorder, the plugin API (§6, §8). Since the motion gate (2026-11-24, host API 10) every build registers the real engine;
`ZN_MOTION_ENGINE=0` (Debug only) brings back the old stub for comparison (`docs/motion.md`, `docs/ota.md` §3.2). The plan as it was:
`docs/motion.md` §14 is the porting guide. Motion values, timings, formulas, bindings; gestures, element values,
shared elements, reorder, drop zones, tilt; v1.1: `useZoom`, snapping and scroll events, `keyboardDismissMode`,
width / height from a value, the transparent route; then the TSX image viewer replaces the Swift one.
The compiler half of the OTA gate is done (2026-11-21): an app file that imports `useElementMotion`, `useFrame`,
`useTilt`, `nativeMotion`, `interpolateColor`, `self` or `parent` now needs Motion 1 too (`GATED_CORE_MODULES`, a test
fails when core exports a new motion name nobody classed). The compiler also warns when a row of `<List reorderable>`
has `onLongPress`, in its JSX or a component of the same file it uses (the long press starts the drag, so iOS drops
the row's long press, Pavan's decision 7; Android may still run it, reported as an Android issue).
The gate itself closed on 2026-11-24 (W5-A, motion-ota-gate): the engine is `Motion` v1 in every build (ZnMotionNone
is gone; `ZN_MOTION_ENGINE=0` in a Debug build swaps in ZnMotionOff, the old stub), the host API is 10 (a
native-only step, bundles still need 9), and the update server sends an iOS app below 10 no bundle that requires
Motion (`tools/ota/decide.ts`, docs/ota.md §3.2). `tools/test/motion-coverage.test.ts` fails when Android's Motion
module (gestures and plugins' drivers included) or core's motion.ts has a method iOS lacks. Cost with the engine on
in a Release build: see the motion-ota-gate row in "Gestures and motion".

### Phase 5: the rest [zn] — **done on the simulator** (2026-11-21 to 11-24)
Background tasks, accessibility + font scaling, secure screens, impressions, Canvas, registry 23 / 24 drawing, media /
perf / remote-config plugins, `zn dev`, the Mac unit suites and the UI tests (§5–9, §11). Left: the phone checks (§12)
and the measurement tools (§11).

---

## 5. Components

| # | Component | iOS | Left | Size |
|---|---|---|---|---|
| 1 | Column | done | | |
| 2 | Row | done | flexWrap / alignContent / crossGap done 2026-11-09 (ZnWrapLayout.swift); gap / rowGap from a slot done 2026-11-21 | |
| 3 | Stack | done | | |
| 4 | Box | done | | |
| 5 | Text | done | `selectable` / `adjustsFontSizeToFit` / `minimumFontScale` (r23) done 2026-11-21 (7e787b2, ZnUIRules.swift). Top-level onPress / onLongPress and fontSize / lineHeight / letterSpacing from slots done 2026-11-21; Dynamic Type + maxFontScale, accessibility, `fontFamily` (r24) and motion values as text (`v.format`) done 2026-11-21 (W2-B) | §6 |
| 6 | Image | done | asset, http, file, `zn://file` handles, fallback, tint, events. `zn://app-icon` is n/a (no installed-apps icons on iOS). The picture is centred in its box for contain and cover (2026-11-09; it sat at the top left). Remote pictures' bytes on disk (Caches/zn-images, 200 MB, LRU), and two askers for one URL share one download (2026-11-23, W4-C) | |
| 7 | Pressable | done | Press feedback, runtime `disabled` and hitSlop (2026-11-12); accessibility (2026-11-21, §6) | §6 |
| 8 | Spacer | done | | |
| 9 | Icon | done | | |
| 10 | Anchor | done | | |
| 11 | List | done | Impressions (2026-11-22, §8). Window, sticky, inverted, pull to refresh (with refreshBackground), header / footer / empty, ref scroll commands (r23), `numColumns` / `columnWrapper` (r24), horizontal and the cells' environment (entry, hidden tab, touch off) done (2026-11-21; GridLab, ChatListLab, RnPropsLab). Item animation (fade / move, moves found by key), drag to reorder (UIKit drag and drop; a row's onLongPress is off, decision 7), image preload into a disk cache, scroll extras (events, paging, snap, decelerationRate, keyboardDismissMode) and an inverted list following its newest row done 2026-11-23 (W4-C; ListsTwoLab /dev/lists2, ScrollLab b, /dev/image-list; ios/tests/list). The SwiftUI variant (ZN_IOS_LIST=swiftui) does the same, scrollToOffset / viewOffset and the image preload included; review fixes 2026-11-23 (JS rows wait for a drag to end, header / footer / empty keep onLongPress, flipped fling direction, a lost SwiftUI drag goes back). Inverted reorder (round 7, 2026-11-24): the dragged row is drawn the right way up once the finger moves (a drag preview of the row as it shows) and the drop flies it straight to its place, the row's cell hidden (its content view) and JS's rows held until it lands (before: upside down the whole drag, then a jump to a flipped place and a second copy sliding up); UIKit's lift preview, while the finger holds still after the pick, is still upside down, and so is a drag let go outside the List as UIKit flies it back (from the mirrored place, turning upright on the way; no API for either); checksLab d, UI test ChecksLabTests/testInvertedDropShowsTheRow (it fails when the row isn't shown again) | |
| 12 | Scroll | done | Pull to refresh, refreshBackground; scroll events, snapping, decelerationRate, scrollTo / scrollToEnd and keyboardDismissMode (r24) done 2026-11-21 (ZnScroll.swift, ZnScrollSnap.swift; ios/tests/scroll; ScrollLab, InputScreen) | |
| 13 | Carousel | done | `itemWidthPercent` (r23) done 2026-11-21 (7e787b2). autoAdvance pauses after a touch on plain pages too (2026-11-21; DynamicLayoutLab section 8) | S |
| 14 | Sheet | done | onDetentChange, backgroundColor and borderRadius done 2026-11-21 (235deb6; the default corner is 10 pt, Android's 24); `motion` progress 2026-11-23 (W4-A). animateIn done | |
| 15 | Fragment | done | | |
| 16 | TextField | done | autoComplete → `textContentType` (2026-11-11); editable, placeholder / colour at runtime (2026-11-21); autoCapitalize / autoCorrect, placeholderColor (#9CA3AF when not set, decision 2), selectionColor (2026-11-21, 7e787b2); a value JS sets goes into a focused field through UITextInput's replace, so fast typing into a field JS reformats keeps every key (A93, one-line and multiline, round 7 2026-11-24; undo has nothing to take back after JS's value, as before; JS's value is never cut by maxLength, focused or not; checksLab f, InputTests/testBurst, ChecksLabTests/testValuesJSPutsInFields. A burst typed by the simulator tool showed the bug before (6 of 7 keys one-line, 12,35,674 multiline) and not after; XCUITest's typeText doesn't show it, so the UI tests guard only the values) | |
| 17 | NativeView | done | | |
| 18 | Svg | done | (the whole filter graph runs, as Android 12+: done 2026-11-22, ZnSvgFilters.swift, SvgLab Filters, ios/tests/svg) | |
| 19 | SvgPart | done | | |
| 20 | Switch | done | ripple on press (optional) | |
| 21 | Checkbox | done | ripple on press (optional) | |
| 22 | Spinner | done | | |
| 23 | Progress | done | | |
| 24 | Shimmer | done | | |
| 30 | Tabs | done | | |
| 31 | Modal | done | onRequestClose is n/a (no system Back) | |
| 32 | StatusBar | done (2026-11-09; barStyle and hidden reach iOS since 2026-11-24, round 6) | barStyle / hidden / backgroundColor per screen, newest wins (ZnSystemBars.swift). Until 2026-11-24 only backgroundColor showed: ZnScreenController (a UIHostingController) handed iOS its plain child controller for the status bar, so iOS kept the default style, shown; it now answers itself (childForStatusBarStyle / Hidden nil). Checked with the sample's Debug ZN_STATUSBAR_LOG=1 (the style iOS shows and the controllers it asks) in rnPropsLab: dark → light → hidden, and during a back swipe the screen below's style, back after a cancel. | |
| 33 | NavigationBar | done (2026-11-09) | backgroundColor fills the bottom safe area behind the home indicator; barStyle does nothing (the indicator has no colour of its own) | |
| 34 | OtpInput | done | | |
| 35 | Canvas | done (simulator) | Core Graphics in a plain UIView, as Svg (ZnCanvas.swift, ZnCanvasParse.swift, ZnCanvasDraw.swift, ZnPathData.swift; 2026-11-21): every command, paint, clip, blend layer, shadow, blur on solid colours, text, paragraph and image; Android's parse rules and warning texts; Mac suite ios/tests/draw. Motion values in commands and blur on gradient / sweep paints since 2026-11-22 (b9e80d7; CanvasLab 9–11, 18, 19) | |

**Done 30** of 30 (2026-11-24; on the simulator).

---

## 6. Props and events

### Every component
| Prop | iOS | Size | Note |
|---|---|---|---|
| accessibilityLabel / Hint / Role / Hidden | done (simulator, 2026-11-21) | L | ZnAccessibility.swift: a Pressable is one element (ZnPressA11y: a button unless its role says otherwise, the label also from a slot, the hint, a disabled one dimmed, VoiceOver's activate sends onPress, a "Long press" action while JS has a handler; with a control inside, the controls stay separate and the Pressable is still its own element, read first, from its label or its plain texts). Other nodes (ZnA11y): hidden hides the subtree, a label makes one element (a role alone only adds its trait), a label slot with no string reads as unset, a labelled Image / Svg / Canvas is an image (Icon / Shimmer: read by the label) and an unlabelled one is skipped, also with a testID. Switch, Checkbox, TextField, OtpInput apply theirs on their own element. Checked with an XCUITest tree dump of /dev/a11y (A11yLab.tsx), ComponentsScreen section 8 and RnPropsLab, and with an in-app walk of the elements VoiceOver stops on (2026-11-22), which also ran each element's activate and Long press action. Still to hear on a phone with VoiceOver: the spoken words and the reading order. |
| Font scaling + maxFontScale | done (2026-11-21) | M | ZnTextStyle.swift: Text (spans too), TextField and OtpInput follow Dynamic Type through znContentSizeScale (the number JS gets), capped by maxFontScale; a Settings change redraws at once. Mac test: ios/tests/text. Check: `xcrun simctl ui <sim> content_size accessibility-extra-large` on /dev/rn-gaps and /dev/components section 8. |
| testID | done (2026-11-21) | S | accessibilityIdentifier on the element (a plain container becomes one that holds its children); fields and NativeView on their UIView. XCUITest finds fill-stack, rn-status, row-pressable-wrap, a11y-*. |
| pointerEvents | done (2026-11-21) | M | none / box-none / box-only / auto, written or from a slot, and the absolute-layer default (ZnRenderer.swift ZnPointerEventsNone / ZnPointerEventsKids / znStopsTaps, ZnPress.swift znTouchOff). A background no longer stops taps by itself, as on Android. Check: RnPropsLab pe1–pe4, PressScreen. |
| impressionKey | done (simulator, 2026-11-22) | §8 | See "Impressions" (§8). |
| Layout values from slots (width, height, min / max, flex, aspectRatio, gap, insets, radii, font sizes) (r23) | done (2026-11-21) | L | ZnTemplate.swift "now" readers, ZnDynamicValues.swift (Mac test: ios/tests/layout, `bun run tools/ios-unit-test.ts layout`). A size is read in its own ZnSizeFrame, an absolute child's insets in its own ZnChildTraits, so an animated value lays out that node alone. aspectRatio keeps both sides inside their min / max, the given side first, as Android's dynamicSize (2026-11-21 review). While section 2's width animates, only the label's Text body runs, once per change (ZnDebug counts). Check: DynamicLayoutLab sections 1–5 and 7. |
| `display: "none"` (r23) | done (2026-11-21) | M | Written or from a slot; Column / Row / Stack / wrap leave it out (no gap), other parents draw nothing. |
| Style that follows a motion value: opacity, transforms, rotateX / rotateY / cameraDistance, blurRadius, backgroundColor (a motion colour), border radii, width / height (r24) | done (engine on by default 2026-11-24; 2026-11-21) | L | ZnMotionBindings.swift, ZnMotionBindRules.swift (Mac test: ios/tests/motion). Read in leaf modifiers: a moving value runs only its node's ZnLayer (or ZnBackground, ZnPaintLayers for corners, ZnSizeFrame for a size) body, never the node, its children or JS. A node without `animate` moves its transforms with SwiftUI's own effects and no animation scopes (HWUI's order; a custom GeometryEffect left a UITextField's touch area behind). `self` / `parent` sizes through ZnSite and ZnInstance.sizeBox (gestures can reuse them); a fragment root's children read the node they are laid out in, a vertical Scroll's children its scrolled content. Cost on the simulator (60 Hz, a busy Mac, -O): 3–5 ms of main-thread time per frame for 30 bound boxes (translate, rotate, opacity), 4.5–5.5 ms with blur, rotateY and corners too, 2–2.7 ms for one (the motion-ota-gate row's later measure: 4.8 ms Release, 5.2 Debug, 5.2–5.9 mixed); check on a 120 Hz iPhone (13 Pro or later). A transformed Pressable takes taps where it is drawn (since W3-B: its touch view sits inside the layer, ZnElementMotion.swift ZnPressInLayer). Check: MotionBindingsLab (`--route motionBindingsLab`; `--params '{"n":30}'`, `{"n":30,"mixed":true}` or `{"n":30,"playing":true}` with ZN_MOTION_PERF=1). |
| Motion `env`: window width / height, insets, keyboard height every frame, keyboard target (ids 1-8) | done (engine on by default 2026-11-24; 2026-11-22, W2-C) | M | ZnMotionEnv.swift, written by the window's root (ZnRootController): size and safe area on each layout (rotation included), the keyboard from a probe pinned to the keyboard layout guide (its presentation frame each frame while it moves; `ZN_KEYBOARD_FRAMES=1` logs them), the target when the keyboard starts to move. Lab /dev/lifecycle; MotionSheetsLab's chat bar uses it. Sheets and Modals read the same values (one root). |
| `gesture` (r24): usePan, usePinch, useRotate, useTap, useLongPress, useFling, Gesture.simultaneous / exclusive / race, requireToFail, simultaneousWith, manualActivation, snapTo, haptics | done (engine on by default 2026-11-24; 2026-11-23, W3-A) | L | Native, no JS per frame: ZnGesture.swift (model, anchors, magnets, drop zones, settle, resting on a moving anchor), ZnGestureRecognizers.swift (Android's recognizers, arbiter and touch loop), ZnGestureMath.swift, ZnVelocityTracker.swift (Compose's impulse tracker; the lift is a sample, as UIKit sends no moves for a still finger), ZnHaptics.swift. ZnGestureHub.swift: a probe inside the node's layer (taps follow a 3D-turned or dragged node), one hub per screen / Sheet / Modal (a feed recognizer and a claim recognizer); scrolls, the sheet's card pan and lists wait for a consuming gesture under the finger (the child decides first), withParent "after-edge" (shares each move with the list once the list's drag started, Compose's nested scroll, in one drag) / "simultaneous" / "block", and the back swipe leaves a horizontal pan alone (Android's exclusion band: the whole node if at most 200 pt tall, else its centre 200 pt, where it shows). As Compose's hit test, a touch goes to the frontmost gesture node under it and the nodes around it, not to a sibling it covers or a node a Pressable covers (an end mark over the node's content tells a Pressable inside it from one over it). A grab during a settle holds the card (the settle rests on its anchor only when it got there). Differences: a pan, pinch and rotation measure the fingers in the window (Android: in the node, so a node that scales or turns with its own gesture lags there, reported); links across screens / windows don't exist on either. Drop zones need element boxes (W3-B). useZoom (2026-11-23, W4-A): ZnZoom.swift, Android's ZnZoomMath and ZoomRec (pinch around the fingers, drag inside the edges, fling to the edges, rubber bands, double tap through useZoom's tap, zoomTo / reset; one finger leaves the touch to a Carousel when not zoomed or at the edge it drags toward; a finger during a zoom tween decides by where the tween goes and drags from there, so a drag right after a double tap moves the photo, not the page; round 7, 2026-11-24: a pan that waits for the hub's claim gets one event of grace while UIKit holds it for the claim (it reads "began" before it may go; taken at once, about 1 in 4 drags right after a double tap zoomed a photo turned a List's or Carousel's page), then has the touch, Compose's order (the scroll consumes at its slop: a List scrolls under a swipe row with only activeOffsetX or a long press with maxDistance 30). UI tests ImageViewerTests.testZoomKeepsThePage (the race; on by default again: 25 of 25, and 15 of 15 with the Mac's CPUs busy), ScrollWinsTests (scrollWinsLab, scrollWinsLongLab: both fail without the grace's end) and CarouselZoomTests (motionMediaLab: a guard only, it passed without the fix; its drag at fit meets the held pan and must turn the page)). VoiceOver (W4-A, ZnGestureA11yActions in ZnAccessibility.swift): a tap with a11yLabel is a button (double tap sends onEnd with accessibility: true), useZoom has zoom in / zoom out, each anchor an action that settles there (all with accessibility: true); iOS only: a one-axis pan with no anchors and both bounds is adjustable (value read only while VoiceOver or Switch Control runs). The node's own element takes them (a Pressable's, or a labelled node's: one stop); else an element behind the node inside its layer, read as the a11yLabel (GestureLab case i). Mac test: ios/tests/gestures (226 checks, ZnZoomTest's numbers, Sheet progress maths). ZN_A11Y_DUMP=<s> / ZN_A11Y_DO print and drive the accessibility tree (Debug). Check with ZN_GESTURE_LOG=1: GestureLab (`--route gestureLab`, case h: overlapping boxes), MotionPayLab, MotionVideoLab, MotionCardsLab, MotionFeedLab, MotionSheetsLab (Drawer, pushed by `zn://sample/dev/motion/sheets`), MotionMediaLab (chart), MotionExtensionLab (manual start). |
| Element values: `useElementMotion()` with `motion={m}` (box x / y / width / height, `pressed`, Scroll scrollX / scrollY, List index / offset / scroll, Carousel page, pull, `m.follow(v)`) (r24) | done (engine on by default 2026-11-24; 2026-11-23, W3-B; Sheet progress W4-A) | L | ZnElementMotion.swift (ZnElementProbe inside the node's layer: the box is where the node is drawn, written on placement, on any move of it or of a layer around it (bound transforms, SwiftUI animations, a sheet's card; during a UIKit transition it reads where the screen ends up), on a scroll around it and before measure(); `pressed` springs 0 → 1 as Android's ZnPressMotion), ZnScroll.swift / ZnList.swift (both variants) / ZnCarousel.swift / ZnTabsRefresh.swift give the readers and follow m.follow(v); a Sheet's progress (UIKit variant) comes from ZnSheetLayer each frame of its drag, slides and close (a display link reads the card's presentation layer while UIKit animates; MotionSheetsLab "Sheet", ZN_GESTURE_LOG prints each tenth; round 7, 2026-11-24, found on the iPhone: a flick close moves it every frame, as a slow drag: the user's slide goes on when JS closes the sheet, no one-frame drop to 0 when a new picture starts, no step back after a drag; a {open && <Sheet>} that onDismiss removes slides down with a picture of its content in the card, scrollWinsSheetLab / ScrollWinsTests; Debug ZN_SHEET_FRAMES=1 prints it each frame); ZnElementRules.swift (Mac suite `element`). Lab elementValuesLab (`--params '{"mode":"box|scroll|list|carousel"}'`, `"followAt": n` for a follow set at mount; box: slide, drop, open as modal; carousel: hold at 1 then swipe). |
| `animateLayout` (r24) | done (simulator, 2026-11-22, W3-C) | M | ZnLayoutMotion.swift: the size as animateContentSize (ZnAnimateLayout after ZnSizeFrame: a Layout reports the animated size, places the content at its own size and clips it, so the background, border and siblings follow each frame) and the place as Android's offset (ZnAnimatePlace, outermost in styled: a new place is drawn from the old one in the same layout pass and glides, FLIP). Stepped on ZnFrameClock with the engine's curves (ZnLayoutAnim in ZnMotionMath.swift, Mac test ios/tests/motion), so a new target keeps the speed; Reduce Motion jumps. A place is the one a Column / Row / wrap / Stack gives the node in its box (LayoutSubview.znPlace, as positionInParent), so a moving or gliding ancestor starts no glide (nested animateLayout chips go with their card); the size layout measures its content only when its parent measures it, not when the placed size is passed down. `ZN_LAYOUT_MOTION_LOG=1` (debug) logs measures, placements and glides. Differences: a size from style (`height: open ? 110 : 50`) animates on iOS, and on Android since A76 (2026-11-28: the size from the slot itself moves there; before, it jumped); a node placed by another container (a Scroll's content root, a List row) uses its place in that container's coordinate space. Check: MotionCoreLab §7 (`--route motionCoreLab --params '{"run":true,"only":"layout"}'`). |
| Motion engine on by default; the OTA gate (motion-ota-gate) | done (simulator, 2026-11-24, W5-A) | S | ZnMotionModule in every build (ZnMotionNone gone; `ZN_MOTION_ENGINE=0` in a Debug build swaps in ZnMotionOff, the old stub: every call "unavailable"; Release ignores it). Host API 10 (native only), server rule (an iOS app is known by `capabilities.os` or `store.os`) and docs: docs/ota.md §3.2 "Motion on older iOS apps". `tools/test/motion-coverage.test.ts`: Android's 20 Motion functions, core's 20 methods and the device-test driver all exist on iOS, and a Release build registers ZnMotionModule as `Motion`. Checked on the simulator (iPhone, 60 Hz): MotionEngineLab 10 / 10 in Debug and in the Release package sample (also with ZN_MOTION_ENGINE=0, which Release ignores); in Debug with it, 1 / 10, every command ends at once and the log says once "Motion.animate: … done at once, nothing moves"; the TSX image viewer still opens and closes there. MotionCoreLab `run` in Release: commands, orbit / wobble drivers, derive, follow, measure all answer. Release CMake sample: GestureLab rotate, fling and a button on a draggable card; the TSX image viewer's pinch, double tap back, page drag (2 → 3 of 4) and close. Cost (rough: the simulator, not a phone), the CMake sample built Debug and Release, one meter (the main thread's CPU time from `ps -M` over 10 s, load about 3; ZN_MOTION_PERF agrees within 0.2 ms and shows 59-60 frames/s): 30 bound boxes (translate / rotate / opacity) Release 4.8 ms a frame, Debug 5.2; with blur / rotateY / corners 5.2 and 5.9; with a self-playing scale too 5.3 (Release); one box 2.2 and 2.6. About 2 ms of that is a fixed cost per frame (a `sample` of one box: SwiftUI's graph update for the hosting view), then about 0.1 ms a box. Per frame only the bound leaves run (30 Layer, plus 30 Background and 30 Paint when mixed; 0 node bodies), and ZN_COUNT_BODIES shows one batch (the mount) in 8 s of motion. Still boxes, home: 0 ms/s. On a real iPhone, still to measure (Instruments, Release): Animation Hitches and Time Profiler on MotionBindingsLab `{"n":30}` and `{"n":30,"mixed":true}` at 120 Hz (13 Pro or later): main thread under 4 ms a frame, hitch ratio under 5 ms/s; the same on a 60 Hz phone (iPhone 11 / SE); the TSX image viewer's pinch and page drag; a cold start with the engine registered against main's. |
| Negative margins | not checked | S | Needs a LayoutLab case. |
| opacity fades a node as one picture | done (simulator, 2026-11-24, polish B) | S | ZnOpacityGroup (ZnRenderer.swift): a compositing group before the opacity, only on a node whose opacity can be below 1 (written, a slot or motion value, animated: fixed per node) and that draws parts which could overlap (children, or two of fill, gradient, border, shadow, own content), and on a Pressable with pressOpacity, as Compose's graphicsLayer alpha (offscreen below 1). Overlapping children no longer show through each other. The group costs: 30 boxes with a motion-bound opacity took 8.6 ms of main thread per frame with it and 4.2 to 5.4 ms without (simulator, ZN_MOTION_PERF, MotionBindingsLab n 30), so a plain filled box, which fades the same either way, has none (back to 3.9 to 5.8 ms). Lab /dev/paint §2 (pressOpacity checked held); taps and typing under it §4. |
| elevation without a backgroundColor | done (simulator, 2026-11-24, polish B) | S | ZnElevationShadow: the shadow is cast by the node's shape (a Canvas shadow alone, `.shadowOnly`), with or without a fill, as Compose's shadow(elevation, shape): an image card is lifted. The shape is cut out of the shadow (an inverse clip), as Skia does under Android's caster, which is always opaque (the outline's alpha is the layer's), so a translucent card or an empty box with a border shows what is behind it, not a grey slab. Same size and blur as before (y elevation / 2, blur elevation, 20 % of shadowColor). Lab /dev/paint §3 (the stripe shows through the third and fourth cards). |
| A Sheet, Modal, StatusBar or NavigationBar takes no room | done (simulator, 2026-11-24, polish B) | S | ZnNoRoomKey (ZnFlexLayout.swift, set in ZnRenderer flex / wrap): left out of gap, justifyContent shares and wrap lines, placed 0 x 0, as Android, where they have no layout node. Only a Column / Row / wrap with such a child filters its children (`roomless`, known to the renderer); the others pay nothing. Layout conformance case 49 (108 / 108). |
| A flex child's min inside its share; content bigger than its box with justifyContent center / flex-end | done (simulator, 2026-11-24, round 6 B) | S | ZnMinMaxLayout (ZnRenderer.swift): a fill's (flex, stretch) min is raised only up to what it is offered, as Android's znSizeInConstraints, so a `flex: 1, minHeight: 320` body on a short screen no longer draws over the footer. ZnFlexLayout: center and flex-end use the signed space, as Yoga, so an oversized child is centred (or ends at the box's end) instead of starting at 0; Android squeezes it into the box, so its middle or end is the same. ZnFlexLayout and ZnStackLayout (review fix): a definite or filled axis that is offered a size lays its children out in that size, not raised to the min again, so a flex-end child or a nested Scroll stays in the share. The fill rule covers every fill: cross-axis stretches, absolute children pinned on both sides and an aspectRatio box keep their min inside the offer too, as Android. A non-fill child's min still raises it past its offer (Android squeezes the children after it instead). ZnWrapLayout still clamps and still raises a definite height to its min (not this job's file). Layout conformance case 50 (a to j, with children in a Column, Row and Stack) and the separate layout-overflow check, case 51 (3 / 3). |
| A wrapped Row (flexWrap): min inside its share; lines over its ends | done (simulator, 2026-11-25, round 7 D) | S | ZnWrapLayout.swift: a definite height that is offered a size keeps it (the min is already inside the offer, as ZnFlexLayout since round 6), so a `flex: 1, minHeight` wrap Row arranges its lines in its share; alignContent / justifyContent center and flex-end use the signed space, so lines taller than the Row hang over both ends or the top, as Android's ZnJustifyWithGap. LayoutLab case 52 (124 / 124; 119 / 124 with the old code). LayoutLab is shared: case 52 is not yet run on Android (by the code it should pass: a wrap Row of fixed height 20 gives Center at -10 and Bottom at -20, and heightIn keeps the 60 share), so /dev/layout on Android is in the A-log hand-off. |
| `<NativeView testID pointerEvents>` (A112) | done (simulator, 2026-11-25, round 7 D) | S | The compiler took only name, props, onEvent and style, though the type (Base) allows more; it now passes testID and pointerEvents (static or from a signal) as on any element (compiler/test/native-view.test.ts). iOS turns the plugin view's touches off, and (fix found by running it) puts testID on a container element around the plugin's view, as Android's testTag on the Box: the identifier on the plugin's UIView was never seen by UI tests. Checks lab c) and UI test ChecksLabTests.testNativeViewOwnTestIDAndPointerEvents (found by its testID, takes its tap; with pointerEvents none a tap reaches the Pressable under it): passes on the simulator, 2026-11-25. Android: testID through the node chain; pointerEvents "none" may not reach the plugin's AndroidView (report, round 7 D). |
| Enter / exit fade as one picture | done (simulator, 2026-11-24, round 6 B) | S | ZnEnterExit (ZnAnimation.swift): ZnOpacityGroup before the fade's opacity, on a node whose enter or exit has opacity and that draws overlapping parts (the polish round's rule), fixed per node. Lab /dev/paint §5 (3 s fade; screen recording: the overlap and the blue-over-yellow part stay equal through both fades). The group stays after the fade (taking it off would reset the content's state): 100 List rows with an enter fade (/dev/paint/fade-list, §8) scrolled at 59 to 60 frames/s with 1.33 ms of main thread per frame against 1.13 ms without the group (simulator, ZN_MOTION_PERF, review check; the render server's offscreen cost was not measured: Instruments on a device). The SwiftUI press variant and a disabled Switch / Checkbox (ZnControls.swift) still fade part by part (not this job's files). |
| Image fades in; a src in memory shows at once | done (simulator, 2026-11-24, round 6 B) | S | ZnImageFadeIn (ZnImage.swift): a picture not in memory (disk, network, file) fades in over 150 ms, linear, as Coil's crossfade; a memory hit never fades, and shows in the same frame as a src change (body reads the memory cache). With animations off it shows at once. Lab /dev/paint §6 (screen recording: B faded in over frames, A and B again from memory in one frame; review fix: a picture already shown from memory never fades again in the same view, and a fade that turns on while the view is on screen starts there, so a picture is never left at opacity 0) and §7 (a horizontal List of 40 rows with two pictures: 7 fades on the first screen, while neither was in memory yet, none more after flicking through the List and back; counted with a temporary log). |
| `fontFamily` with app fonts (r24) | done (2026-11-21) | M | ZnFonts.swift / ZnFontRules.swift: the manifest's font table, the face by weight and style (CSS), a synthesized italic, the phone's fonts by Android's names, per span, TextField and OtpInput; files from the running OTA bundle, else the app's, never registered system-wide. The sample builds copy fonts/ (CMake glob, package sample script). Mac test: ios/tests/text. Check: /dev/rn-gaps sections 1–5. |
| includeFontPadding | n/a | | Android only. |
| `borderTopColor` / `borderBottomColor` (r25, G4) | done (simulator, 2026-12-03) | S | From the rn-vs-exact-chat port (Windows, 2026-12-03). Props 220 / 221 (colour): the borderTopWidth / borderBottomWidth line's own colour; absent = borderColor; solid, dashed and dotted as today. Android: ZnTextExtras.kt znEdgeLines. Lab /dev/port-gaps (PortGapsLab.tsx): the header's top line blue, its bottom line red. iOS: ZnRenderer.swift ZnSideBorders, each line in its own colour. |
| Text `textShadowColor` / `textShadowDx` / `textShadowDy` / `textShadowRadius`, `fontFeatures` (r25, G7) | done (simulator, 2026-12-03) | S | Props 222 (colour), 223 / 224 (dp; the compiler writes them from RN's textShadowOffset), 225 (dp, the blur); no colour = no shadow, as RN. 226: comma-separated OpenType tags from RN fontVariant: tnum, pnum, onum, lnum, smcp. Android: ZnTextExtras.kt znTextShadow, TextStyle fontFeatureSettings. Lab /dev/port-gaps: "12:05" with a shadow on the dark box; tabular 11111 / 00000 the same width, proportional ones not. iOS: ZnText.swift ZnTextShadowed (SwiftUI shadow, offset and blur in pt); fontFeatures as the UIKit font's OpenType feature settings (ZnTextStyle.swift znFontFeatures), on Text and TextField. |
| List `onStartReached` (r25, G5) | done (simulator, 2026-12-03) | S | Event 28. The first visible row within 5 of the start (inverted: the newest at the bottom). Not at open; armed once the list leaves that band, then sent on coming back: once per row count while it stays in the band, and again after each time it leaves, even at the same count (a chat with a fixed 600-row window, the port's G0); rows added at the start move the list out of the band, which arms it again. The compiler binds it with __zn.on (core list() unchanged). Android: ZnStartReached.kt. Lab /dev/port-gaps: logcat / console "port start reached 1" only after scrolling up and back. iOS: ZnListLogic.swift ZnEdgeReached in both list engines, also onEndReached's fire-again rule (G0, bd90a97); ios/tests/list checks it. Lab /dev/port-gaps on the iOS 26 simulator: "port start reached 1" once, back at the newest rows. |

### Pressable
| Prop | iOS | Size | Note |
|---|---|---|---|
| pressFeedback, highlightColor, rippleColor / Opacity / Borderless / Radius | done | | ZnPress.swift `ZnPressFeedback`. |
| disabled at runtime | done | | 774308f. |
| hitSlop | done (2026-11-12) | S | The touch area grows by negative padding; in the slop, another Pressable under the finger wins (Android's rule). |
| Minimum touch area (44 pt) | done (simulator, 2026-11-24) | S | Decided 2026-11-24: Apple's 44 pt, centred (Android: Compose's 48 dp). ZnTouchRules.reach (hitSlop only adds; nothing for a Pressable not laid out; Mac suite uirules), ZnTouchControl.hitTest: a Pressable under the finger wins in the extra area unless it holds this one (znPressAncestors: a card around a small button), the nearer of two overlapping areas wins, and a scroll view, Sheet or screen edge clips it. UI test LabTests.testMinTouchArea (RnPropsLab). |
| A Pressable moved by `transform` takes taps where it is drawn | done (2026-11-23, W3-B) | M | The press feedback, the press look (pressScale / pressOpacity) and the touch view sit inside the node's layer (ZnPressInLayer, ZnElementMotion.swift), as Compose's pointer input inside graphicsLayer; the ripple turns and scales with it and keeps its corners. A Switch / Checkbox inside a Pressable takes its own tap (A53, round 6, row below). Lab elementValuesLab box. |
| Who takes the tap where Pressables overlap (Compose's hit test) | done (simulator, 2026-11-24) | M | ZnTouchControl.hitTest leaves a tap only to a Pressable inside this one (znPressAncestors, also through a List's cells and for a tappable Text) that shows under the finger (znReaches: not clipped by a Scroll or List, not in a hidden or reused cell). It was "any smaller one": a fixed Pay button over a Scroll's clipped chips did nothing, and a tap-outside backdrop over small buttons pressed the button. Lab touchLab 1-2, UI tests TouchLabTests. TextField / link-Text / Switch boxes still go by size (ZnFieldFocus.boxes, owned by the text work). |
| A Scroll, Carousel, List or plugin view inside a Pressable | done (simulator, 2026-11-24) | M | ZnPressInner.swift: one that can scroll takes the swipe (the card isn't pressed); a tap on it still presses the card through ZnPressForward (a watching recognizer: pressed after UIKit's 150 ms content delay or at a quick lift, cancelled when a scroll around the finger starts: onPressOut(true), no onPress). A plugin view that takes touches (a control, a scroll view or a recognizer under the finger) keeps them (a WebView does, a Lottie view doesn't). Under pointerEvents "none" / "box-only" nothing is noted: the card keeps every touch and the rail doesn't move. onLongPress / onPressRepeat are timed from the finger (ZnTouchControl.late), so a card held on its rail long-presses at 0.5 s, not 0.65 s. A Sheet's or Modal's Pressables aren't inside the Pressable around it. Lab touchLab 3 and its "more" part (5-7), UI tests TouchLabTests (the press events in touch-press: no onPress after a swipe, in then out cancelled after a hold and a drag) and TouchLabMoreTests. Differs from Android: a swipe that starts within 150 ms sends no onPressIn / onPressOut (Android sends both, cancelled), as for a Pressable inside a scroll; the press on a rail starts 150 ms late. |
| Quick tap inside a Scroll / List / Carousel shows the feedback | done (simulator, 2026-11-24) | S | ZnPressState.minShown: the press look shows at least 0.1 s (UIKit hands a quick tap's start and end over at the lift, so it showed nothing). Video of touchLab's quick card: ~230 ms of ripple and pressScale; testQuickTapInScroll checks the press look's `pressed` value rises (it stayed 0.0). A new press while the last one's look is still shown starts a new ripple at its finger (ZnPressState.presses). The 150 ms content delay on a hold stays (a scroll that starts on a Pressable doesn't flash it, as UIKit's buttons). |
| rippleColor with its own alpha | done (2026-11-24) | S | znRippleColor: the colour's alpha is left out and the ripple's (24 %, or rippleOpacity) used, as Android's ripple (rgba(61,38,237,0.1) was 2.4 %). |
| A rounded Pressable clips its children | done (simulator, 2026-11-24, polish B) | S | ZnPaintLayers: a Pressable with a borderRadius whose ripple isn't borderless clips its content to its shape, whatever pressFeedback, as Android's clipsByDefault (Image and Shimmer already did); the shadow, border and its own touch area stay outside the clip. A radius from a slot always clips (to the square at 0; Android doesn't then), so nothing inside is remade; a radius that follows a motion value always clips on both. The clip is drawing only: a child's taps (and its 44 pt area) aren't cut at the rounded edge, where Android's clip layer cuts them (as overflow hidden already was). Lab /dev/paint §1. |
| A Switch / Checkbox inside a Pressable (A53) | done (simulator, 2026-11-24, round 6 A) | S | Pavan: the innermost wins. ZnToggleTap puts a box (ZnFieldBoxMarker "toggle:") a Pressable around it leaves to it (ZnTouchControl.hitTest), as a field's: the control turns and the row doesn't fire, also for a Switch in a horizontal rail inside a card (the card isn't pressed). A disabled one, or one with no onValueChange, leaves the tap to the row. Only a box inside the Pressable (the Pressables it is drawn in, znPressAncestors) or drawn over it (UIKit's view order) wins, for fields and tappable Text too: a dim or a fixed bar drawn over a Switch row or a field keeps its tap (review fix; "smaller" stood for "inside" before). VoiceOver's double tap has its own action. Android still fires both (ZnSwitch.kt / ZnCheckbox.kt don't consume the up). Lab touchFixLab §1-3, §7 (a dim over a Switch row and a field), §8 (a Switch drawn over a card); UI tests A11yLabTests.testControls, TouchFixTests (fx-log checks no second event came). |
| Switch / Checkbox touch feedback | done (simulator, 2026-11-24, round 6 A) | S | A round halo of radius 20 pt, black at 16 % (rippleColor / rippleOpacity), while the finger is down, as Android's ZnRipple(bounded = false, radius = 20): the tap is a SwiftUI Button now (was onTapGesture) whose style draws it, with the ripple's timings. None while disabled. Inside a Scroll a quick tap shows none (SwiftUI's Button is pressed only at the lift there). Video: the halo shows during a 0.6 s hold and fades 150 ms after the lift. |
| Ripple timings and the borderless radius | done (simulator, 2026-11-24, round 6 A) | S | ZnRippleTiming, as RippleDrawable: fade in 75 ms, grow 225 ms, held until 225 ms after the press, fade 150 ms (a quick tap showed ~180 ms; now ~320 ms in a video of touchFixLab §6). A borderless ripple is half the diagonal (was half the longest side): a 40 pt round button's ripple reaches ~28 pt from its centre, as Android. |
| A disabled Pressable inside a tappable card | done (simulator, 2026-11-24, round 6 A) | S | A disabled ZnTouchControl takes no touch and doesn't count in another's hit test, so the card around it gets the tap, as Android (no pointer input while disabled) and RN. It used to take the touch and do nothing. Lab touchFixLab §4, TouchFixTests.testDisabledInsideTakesNoTap. |
| onLongPress inside a Scroll / List | done (simulator, 2026-11-24, round 6 A) | S | Timed from the finger (ZnTouchDown, a watching recognizer on the window, sees the real down: UITouch.timestamp moves on with each small move of a resting finger; capped 0.1 s under the long press time): 0.5 s after it went down, not 0.5 s after UIKit's content delay handed the touch over (0.65 s). touchFixLab §5 says ~345 ms from onPressIn (was ~500). The press itself still starts ~150 ms late (kept: a scroll that starts doesn't flash presses). TouchFixTests.testLongPressInScrollFromTheFinger; a hold with small moves (touch_path) checked too. iOS keeps 0.5 s (UIKit, RN iOS); Android takes the system's, 400 ms on Android 12+. |
| pressOpacity in the SwiftUI press variant (ZN_IOS_PRESS=swiftui) | done (2026-11-24, round 6 A) | S | ZnPressStyle fades as one picture (ZnOpacityGroup) on a node that drawsOverlappingParts, as the UIKit variant. Disabled Switch / Checkbox stay per part at 0.38: Android draws each part at 0.38 alpha itself (track showing through the thumb), so one picture would differ. Build only; not run with the variant. |

### TextField
| Prop | iOS | Size |
|---|---|---|
| autoComplete → `textContentType` (OtpInput already uses `.oneTimeCode`) | done 2026-11-11 (ZnTextField.swift) | S |
| autoCapitalize, autoCorrect | done (2026-11-21, 7e787b2; ZnUIRules.swift, Mac suite uirules) | S |
| editable (also at runtime), placeholder / colour at runtime | done (2026-11-21; a read-only one-line field takes no focus on iOS) | S |
| placeholderColor, selectionColor | done (2026-11-21, 7e787b2; #9CA3AF when not set, decision 2) | S |
| multiline with maxHeight (or a height) | done (simulator, 2026-11-24; ZnFieldTextView: stops at the height it is offered and scrolls inside only while its text is taller, the cursor kept in sight; it drew its lower lines over the views below. Checked growing a line at a time (no scroll on/off flip), ZeroBill's chat composer, List rows, a Modal. An inner scroll at its end doesn't hand on to the outer Scroll (UIKit; Compose chains them). Lab textPolishLab §1/§7/§9/§10, UI tests testMultilineMaxHeight, testMultilineCapsInComposerRowsAndModal) | S |
| returnKeyType "next" | done (simulator, 2026-11-24; ZnFieldFocus.focusNext: the next field on the screen in reading order (right to left in an RTL layout) takes focus and the keyboard stays up, as Compose's ImeAction.Next; in a List its own next rows come first, by row order as Compose's focus search (round 7, 2026-11-24: n1 → n2 → n3 also in an inverted List, where n2 is above n1, and in a right-to-left sideways List; a List counts as one block among the fields around it), also those past its edge, shown a row at a time (nextRow; a row just shown is looked at once its field is drawn, and a row the List made ahead in a hidden cell is shown first: asking its field took the focus and closed the keyboard; the SwiftUI List variant, ZN_IOS_LIST=swiftui, still goes by screen order: in an inverted one n1 goes to the field after the List), as LazyColumn's focus search, then the fields after the List; a row still drawn as a placeholder is waited for (up to 1 s), and a field registers again when JS mounts its row (its onFocus and ref work). iOS only: read-only and pointerEvents "none" fields are passed over (Compose can focus them; decision 1), and Next on the last field closes the keyboard (Compose may wrap: not checked). Hidden-tab fields passed over. Single-line and multiline; onSubmitEditing that focuses a ref still wins. UI tests testReturnKeyNext, testReturnKeyNextInList, testNextWithRefFocus, ChecksLabTests/testNextByRowOrder, NextRtlTests) | S |
| letterSpacing, textDecorationLine (+ style), multiline lineHeight and textAlign | done (simulator, 2026-11-24; ZnFieldExtras: UIKit attributes on the text and the placeholder; a single line ignores lineHeight, as Compose trims it there. textAlign start / end follow the layout direction (znFieldAlign), as TextAlign.Start / End, single-line too; a multiline placeholder stays inside the field in RTL (it drew left of it). Lab textPolishLab §4, screenshot) | S |
| Cursor colour without selectionColor | done (simulator, 2026-11-24, round 6 B; the text colour, as Android's cursorBrush (selectionColor ?: color), UIKit fields and the SwiftUI variant; it was iOS blue. iOS has one tint, so the handles and the highlight follow it too (Android keeps its theme's there). Lab textPolishLab §2, screenshot) | S |
| A field's or link Text's box on a hidden tab or clipped by a Scroll | done (simulator, 2026-11-24; the marker hides with znInHiddenTab, ZnFieldFocus.boxes(at:) keeps a box only where znShows says it shows; it took a bigger Pressable's taps. UI test testHiddenAndClippedFieldsLeaveTaps) | S |

### List, Scroll, Carousel, Text
| Prop | iOS | Size |
|---|---|---|
| List header / footer / empty, `scrollCommand` (r23) | done (2026-11-21; ZnList.swift, ios/tests/list) | M |
| `numColumns` / `columnWrapper` (r24) | done (2026-11-21; ZnListGrid.swift, GridLab) | M |
| Row `flexWrap` / `alignContent` / `crossGap` (r24; LayoutLab 30–37) | done (2026-11-09) | |
| Scroll onRefresh / refreshing | done (ZnScroll.swift's probe, ZnTabsRefresh.swift; the control is a subview, since SwiftUI's ScrollView owns `refreshControl` and cleared ours at its first render; a pull while the Scroll itself updates was checked 2026-11-22) | S |
| Scroll onScroll (throttled), onScrollBeginDrag / EndDrag, onMomentumScrollBegin / End (r24) | done (2026-11-21; ZnScrollDriver: contentOffset KVO, a pan target, momentum begins at the release when UIKit coasts, and a snap scroll always sends begin and end as Android's fling; onScroll at most once a frame; checked with drags and flings on the simulator, ScrollLab) | M |
| Scroll pagingEnabled, snapToInterval / Alignment, snapToOffsets, snapToStart / End, disableIntervalMomentum, decelerationRate (r24) | done (2026-11-21; Android's ZnSnap.pick through scrollTargetBehavior, a let-go with no speed snaps too, also while refreshing; the rate is UIKit's own, set again at each drag) | M |
| Scroll ref scrollTo / scrollToEnd (r24) | done (2026-11-21; once per seq on the instance, waits for the scroll view and its first layout) | S |
| Scroll in the safe area | done (simulator, 2026-11-24, polish D; clipped to its frame, so a full-screen Scroll stops at the status bar and home indicator lines, over a `<StatusBar backgroundColor>` strip too, as Compose's verticalScroll; a full-bleed route, safeArea off on a side, still draws under that bar) | S |
| Scroll keyboardDismissMode (r24) | done (2026-11-21; SwiftUI's scrollDismissesKeyboard, interactive only vertical as Android, none never closes it) | S |
| Carousel `itemWidthPercent` (r23) | done (2026-11-21, 7e787b2; the last page shown at the scroll's end) | S |
| Carousel dots | as Android (checked 2026-11-25, round 7 D) | S | 20 x 6 pill, 6 x 6 dots, 6 apart, 10 over the dots and none under, as ZnRenderer.kt's Row(padding(top = 10.dp)). On the simulator (MotionMediaLab, 3x): 30 px photo to dots, 18 px dots, 0 px to the card's border. Pavan's iPhone 11 numbers (27 px under the photo, 6 px over the card's bottom) are the same layout at 2x measured to the dots' middle (20 + 6 = 26 px, then half a dot, 6 px). Android's side is read from the code, not yet screenshotted. Pavan's "sits low" is Android's layout too; a change would be on both (question, round 7 D). |
| Text `selectable`, `adjustsFontSizeToFit`, `minimumFontScale` (r23) | done (2026-11-21, 7e787b2) | S |
| Text `numberOfLines={0}` (no limit) | done (simulator, 2026-11-24; znTextLineLimit (ZnUIRules.swift, Mac suite uirules): 0 or less is no limit, as RN; it was one line and "…". Own route textPolishLinesLab, UI test TextPolishTests.testNumberOfLinesZero. Android likely throws on maxLines 0: reported for the A-log, not written there yet) | S |
| Text in a taller box (height, minHeight, stretch, flex) at the top | done (simulator, 2026-11-24; ZnRenderer contentAlignment .topLeading / .top / .topTrailing, as Compose and RN; it was centred. Lab textPolishLab §3, screenshot) | S |
| Text letterSpacing stays centred | done (simulator, 2026-11-24, round 6 B; znLetterSpacingEnds (ZnText.swift): as Android's half before and half after each letter, no kern after the last letter of the text or of a line that ends at a space (the space takes it, so word gaps stay), and half the spacing as padding on each side, so the Text is as wide as before. The kern after a character is its half after plus the next one's half before, so spans with different spacing are as wide as Android's (review fix; worked out in one walk along the text, znLetterSpacingPlan in ZnFontRules.swift, checked on the Mac in ios/tests/text). A negative spacing keeps iOS's kern after its letter; a line broken inside a word (CJK, a long word, after "-") still ends with the kern. Lab textSpacingLab §11 (/dev/text-polish/spacing): "OFFER" centred in its pill, a centred spaced paragraph centred on each line, pill width = plain + 5 × 6) | S |
| Text lineHeight below the font's own height | not done (round 6 B, 2026-11-24: SwiftUI's lineSpacing can't go below 0; iOS 26's `Text.lineHeight(.exact)` gave the right heights but cut the last line's descenders off, so it was taken out. Needs a UIKit-backed Text for that case (size M). Loose lineHeight matches: the second line adds lineHeight. Lab textSpacingLab §12, tight FAILs on iOS) | M |

### Sheet, Svg
| Prop | iOS | Size |
|---|---|---|
| Sheet onDetentChange | done (2026-11-21, 235deb6; sent when a drag rests on another detent) | S |
| Sheet backgroundColor / borderRadius | done (2026-11-21, 235deb6; the whole card; default corner 10 pt, Android's 24) | S |
| Svg filters beyond a drop shadow | done (2026-11-22: every primitive the compiler keeps; a region over 4M px at a lower resolution) | |
| Svg autoMirror in RTL | not checked | S |

Registry: iOS reads up to **24** (Registry.swift generated) and draws every r23 / r24 prop and slot (2026-11-24); the
debug notice for props it didn't draw yet is gone (ZnTemplate.swift). The props with nothing to map to on iOS
(includeFontPadding, NavigationBar barStyle) are n/a above.

---

## 7. Native modules

| Module (version) | iOS | Note |
|---|---|---|
| Keyboard (2) | done | |
| Fetch (1) | done | URLSession; fetch checks 41 / 41 (iOS simulator, 2026-11-21); parallel answers fixed; upload / download progress, `FormData` files streamed from disk (200 MB checked), network-change session flush (docs/fetch.md §9). |
| SecureStore (1) | done | Keychain; an earlier install's items cleared on a new install. |
| Toast (1), Alert (1), Clipboard (1), Vibration (1) | done |  Toast (2026-11-24, polish D): rides up and down with the keyboard while it shows, two lines at most, none for an empty message (UI test ToastKeyboardTests). |
| Permissions (1) | done | camera, microphone, contacts, notifications, location (+ precise). |
| Os (2) | done | `openUrl` opens any scheme but intent / file / javascript. |
| NetInfo (1) | done | |
| Splash (1) | done | 646b042. |
| Launches (1) | done | ack, `result`; `ZnLaunch.start / finish / open`. |
| Platform (iOS only) | done | Tells JS it runs on iOS before any code runs (A9). |
| Storage (JS) | done | C++ core + MMKV. |
| Storage native API (`ZnStorage` for app / plugin code) | done | `ZNStorage` (ZNHost.mm): string, number, boolean, bytes, `storedType`, has, remove, keys, clear, flush, in JS's format; Swift `ZnStorage.store(id)` (ZnStorage.swift). Mac test `zn_znstorage_tests` (run-core-tests-apple). /dev/storage 9 / 9 on the iOS simulator (2026-11-22: the test plugin's storageEcho / storageHammer). |
| WebSocket (1) | done | `ZnWebSocket.swift` on URLSessionWebSocketTask; lab `/dev/websocket` 28 / 28 (iOS simulator; not run on Android yet); differences in docs/fetch.md §8. |
| Updates (3) | done | Real OTA (ZnOta.swift, Phase 4a); `ZnUpdatesOff` answers only while OTA isn't configured. znbsdiff1 patches since 2026-11-22 (ZnBsPatch.swift, `docs/ota-patches.md` §6). |
| Tasks (1) | done | `ZnTasks` (2026-11-22, W2-C): JS starts with no window (`ZnApp.prepare` at launch, or `ZnTasks.run` starts it), so a plugin's task runs in a background launch; UIApplication background time is held while a task waits or runs. BGTask bridge: `ZnBackgroundTasks` (2026-11-23, W3-E). |

---

## 8. Runtime features

| Feature | iOS | Size | Note |
|---|---|---|---|
| Start: skeleton before JS, constants, DEVICE / WINDOW, insets, START | done | | 2026-11-22 (W2-C): JS may start first with no window (`ZnApp.prepare`, in the sample and the app template); START waits for the window's safe area. A second window keeps the open screens; a downloaded bundle that fails before any window rolls back in place when the window opens (checked on the simulator with a scratch OTA store and `ZN_SCENE_DELAY_MS`). WINDOW is measured by the root controller and sent again on rotation, split view and text size changes (sample and template stay portrait only: decision 5; `ZN_ROTATE=1` turns the sample). Lab /dev/lifecycle, Mac suite `lifecycle`. |
| Back stack, transitions, safe areas, keyboard option, route statusBar, BACK / FORCED_BACK / BACK_WANTED (A8), app layers | done | | Back swipe by JS policy. |
| App state, colour scheme, low memory, insets, keyboard events | done | | ZnSystemEvents.swift. |
| Keyboard avoidance | done | | |
| Animation, enter / exit, transforms, shadows | done | | |
| Deep links / onLink / OPEN, cold start by link | done | | Universal links need the associated-domains entitlement (signing, Phase 2). |
| Launches (open an app, saved results, lost after a restart) | done | | No result Intent on iOS: JS asks its server. |
| Restore after the system ends the app (stack, params, restorableSignal values) | done | | Not after a user swipe; another build's values dropped. |
| Motion plugin API: ZnMotionApi (value handles, onDispose, onFrame, registerDriver, reader) and ZnViewScope.motion / onMotion | done (engine on by default 2026-11-24; 2026-11-22, W3-C) | M | ZnMotionApi.swift mirrors ZnMotionApi.kt's three parts and names (Handle.value / onDispose, onFrame returns a FrameToken kept until it ends, registerDriver with the public ZnMotionDriver: durationNanos, value, velocity). UIKit views are not redrawn by SwiftUI, so a view also gets `scope.onMotion(name) { v in }`, called on frames where the value changed (ZnMotionEngine.onDirty; no polling per view). Lottie follows a motion `progress`; the test plugin has orbit, device.wobble and the fake view's level bar. Mac test: ios/tests/motion. Check: MotionCoreLab §6. |
| useTilt (CoreMotion gravity) | done; the signs checked on the Mac only (2026-11-22, W3-C) | S | ZnTilt.swift: deviceMotion (the accelerometer if there is none) at 50 Hz as SENSOR_DELAY_GAME, turned with the scene's interface orientation, the same 0.2 low-pass (ZnTiltFilter, ios/tests/motion), stops when the app resigns active and starts again when active with users. No permission. CoreMotion linked in CMake, SwiftPM and the CMake app template. The filter resets when the last user goes. The simulator has no motion: x / y stay 0; needs an iPhone side by side with Android, both landscapes included: the Mac suite checks iOS against one reference per rotation (Android's AccelerometerPlay turn), and Android's ZnTilt gave the opposite signs in landscape until A77 (2026-11-28: it now matches the reference, checked by ZnMotionTest; the suite reads Android's lines, so a change there shows). |
| Splash hold | done | | Cover = launch storyboard, else UILaunchScreen colour / image. |
| A push or back while a slide is under way | done (simulator, 2026-11-24, polish D) | S | UIKit queues a change that comes during a slide, and `viewControllers` keeps the old boxes until it runs: ZnNavController keeps the boxes it last set (`lastSet`) and tells JS FORCED_BACK only for a pop UIKit made itself (`popped`: the back swipe). Before, the first slide's didShow took JS's newer push for a swipe back, released the new screen and showed it blank white. A push JS makes during a back swipe that then finishes: native shows the queued push with the swiped-off screen under it, so `lastSet` keeps that screen and JS's stack after FORCED_BACK is set again at once; the 0.5 s safety net acts only if no newer change or didShow came. didShow logs the entries native shows. Navigation race lab (`navRaceLab`, 44 cases at 0 to 900 ms, 44/44; at 0 ms both changes land in one batch) and UI tests NavRaceTests: testRaceSweep runs 12 cases stepwise and checks the screen native shows after each (it fails on 359ef9d: native showed a blank screen at case 1), testPushDuringSwipe holds a swipe while JS pushes. |
| Edge back swipe over a Carousel or a sideways Scroll / List | done (simulator, 2026-11-24, polish D) | S | As Android's system back gesture: a scroll view that scrolls sideways under a touch starting within 30 pt of the left edge waits for the back swipe to fail (ZnNavController `shouldBeRequiredToFailBy`). A drag to the left there still scrolls; from further in, the rail scrolls. On a screen that wants Back (useBack) the swipe asks JS and takes the touch, so the rail under it doesn't scroll as well. Checked on the Offers screen (carousel and rails) and by UI test EdgeSwipeTests (the lab targets' rail; testEdgeSwipeOverRail fails on 359ef9d, testEdgeSwipeOnScreenThatWantsBack failed on the first version of this change). |
| Drag down to close a "modal" route | done (simulator, 2026-11-24, round 7 B; found on Pavan's iPhone 11) | M | iOS only (Android: the system back closes it; different by design). ZnNavController's dismissPan (ZnNavHost.swift): a downward pan anywhere on a modal screen starts it, as iOS's own sheets; the screen follows the finger over the still screen below (ZnModalDrag: an interactive pop, the screen moved by hand, the shared-element flights on a scrubbed property animator); let go past 0.3 of the height (unless the finger went back up) or flicked faster than 800 pt/s, it closes as a UIKit pop (FORCED_BACK, the same path as the edge swipe), else it springs back with a small bounce (none with Reduce Motion). A scroll view under the finger that can still scroll down scrolls; one at its top (or one that scrolls sideways only) waits for the drag to fail, so a drag up scrolls at once; a list scrolled down that reaches its top during the drag hands the pull over in the same drag and stays at its top (inverted lists: their end). Only a list that scrolls up and down and was scrolled down in that pan hands over (a Carousel or a sideways rail never does, even a diagonal swipe). A pull-to-refresh scroll view keeps its pull. A zn gesture under the finger that may take the touch decides first (ZnGestureHub); a native pan under it (a native screen's or NativeView's own: a map, the image viewer's swipe to close) too: the drag waits for it to fail. A screen that wants Back (useBack) asks JS once and doesn't move, also on a hand-over. Secure modals the same; a see-through modal moves inside its box (ZnSeeThroughBox.drag / endDrag), from anywhere on it (a drag on its backdrop too; the scroll views of the screen below wait for the drag to fail and never hand over). The held screen keeps its status bar (light or dark) until it is let go and goes on. JS's back or push during a held drag runs after it (the drag is given to its own pop only and clears itself before UIKit hears the end). A flick let go before UIKit has started the pop (the pan's .began and .ended in one touch event; UIKit starts it 20 to 30 ms after it is asked) ends on the next main-queue turn: ended while UIKit was starting it, the spring was made paused and never ran, and the app took no touch (2026-11-27, Pavan's iPhone 11); a safety net completes a drag whose spring hasn't called back a second late and logs "uikit: drag down's spring didn't end". The edge swipe let go before UIKit asked for its interaction keeps it for UIKit the same way. Not during a slide, on the stack's bottom screen, or with ZN_IOS_NAV=swiftui. Lab `modalDragLab` (Dev > Modal drag: plain, with a list, wants Back, secure, see-through, rail, pull to refresh, inverted list, pan, light status bar, photo viewer; Back / Push in 2 s on the page), UI tests ModalDragTests (15: flick and slow far drag close, a flick let go before the pop starts closes and a shorter one springs back, short drag springs back, list scrolls then hands over at its top, wants Back asks JS, secure and see-through, rail, pull to refresh, inverted list, zn pan, JS back and push during a held drag, a push route ignores it, see-through backdrop); `ZN_SHARED_LOG=1` logs the flight under the finger. The feel on a phone is not checked; VoiceOver's escape doesn't close it yet. |
| Light app style (template and sample) | done (simulator, 2026-11-24, polish D) | S | `UIUserInterfaceStyle` Light in templates/app/ios/App/Info.plist and ios/Sample/Info.plist, as Android's Theme.Material.Light: white launch screen, light Alerts and keyboard on a phone in dark mode. JS's `colorScheme()` then says "light" (React Native's Appearance does the same with the key). Dark app: set Dark; both: remove the key. |
| Error screen, RETRY, hung JS, JS time limit | done | | |
| Native screens, native views, plugin loading (modules, screens, views, host API check, JS error / top-route listeners) | done | | |
| `zn://file` handles | done | | Caches/zn-files. `app-icon` n/a. |
| Plugin loading: activity events, batch listeners, packaging a plugin's iOS code | partial | M | Packaging done: the CMake builds compile `plugins/*/ios`, the Swift package has one `ZnPlugin<Name>` product per plugin (Package.swift, `ios/packages/firebase`, `ios/packages/lottie`). Activity events and batch listeners: iOS plugins listen to UIKit's own app and scene notifications; not compared with Android's `activityEvents` / `addBatchListener` yet. |
| A push before NAV STARTED comes in with no slide | done (simulator, 2026-11-23, W4-B) | S | As Android's openedAtStart: ZnApp marks an entry pushed before NAV STARTED (or under the splash hold); ZnNavController shows it with no slide when it is the new top; its back still slides. Lab: `--route navStartLab --params '{"then":"sharedLab"}'` logs `setViewControllers (2 screens, animated false, opened at start)`. ZN_IOS_NAV=swiftui pushes with no slide anyway (its NavigationStack follows the stack with no animation). |
| Screens kept until their exit transition ends | done (simulator, 2026-11-23, W4-B) | S | As Android's ZnNav.shown / hidden: every screen's view carries a ZnDrawnMarker (ZnSecure.swift), and a screen off the stack keeps its instances until its view has left the window (a JS pop, a finished or slow swipe, a modal spring, a see-through screen's close), then they go one main-queue turn later; one never drawn or covered goes at once. A screen still drawn 2 s after it left the stack is logged (a host bug), not freed. ZN_IOS_NAV=swiftui counts onAppear / onDisappear. Logs `nav: released <entry>` right after didShow. |
| Shared elements (`sharedTag`) between screens | done (simulator, 2026-11-23, W4-B) | L | ZnShared.swift: a tagged node has an anchor view and hides while it flies; ZnNavController gives push, pop, modal, fade and the edge swipe a ZnSharedFlight (UIKit's own push is replaced by ZnSlideAnimator only when the covered screen has tags). An Image flies as its ZnImageCache picture (contentScale, the destination's corners), anything else moves its bounds and cross-fades two snapshots scaled to the box. The edge swipe scrubs it and a cancel puts it back (`ZN_SHARED_LOG=1` logs its frames). Not for "none", a push at start, Reduce Motion, a see-through screen's own tags (as Android), Sheets / Modals, or ZN_IOS_NAV=swiftui. Works over and from see-through routes (the opaque screen under one flies) and secure routes (the flight is inside the secure container: the capture probe reads blank mid-flight). A push waits one main-queue turn for the new screen's layout (60–120 ms on the simulator). Labs: `--route sharedLab`, `motionScreensLab`. |
| OTA (rules, pool, manifest, download / verify / install, health, Updates, apply behind a cover, patches) | partial | L (5 d) | Phase 4a: steps 1–5 and the fault matrix done on the simulator (2026-11-10); patches 2026-11-22; ZeroBill (6) and the phone check left. |
| Background tasks (`defineTask`, TASK event) | partial | L | 2026-11-22 (W2-C): runs with no window (ZnApp.prepare; checked on the simulator with `ZN_SCENE_DELAY_MS` + `ZN_BOOT_TASK`), background time held while a task waits or runs (a 12 s task ends in the background; without it iOS suspends it; at about 30 s iOS ends the time and the task is aborted; notifyutil `dev.zeronative.sample.task` / `.task.nohold`). A real background launch (silent push, background fetch) is not run on a simulator. 2026-11-23 (W3-E): `ZnBackgroundTasks` runs a JS task from a BGTaskScheduler task (register before launch ends, Info.plist checked, schedule / refresh, the BGTask is the background time, iOS ending it aborts the JS task and ends as failed); the simulator refuses every request, so the debugger's `_simulateLaunch` finds nothing: `ZnBackgroundTasks.simulateLaunch` with a stand-in (notifyutil `dev.zeronative.sample.bgtask`, state = ms until iOS ends it) checked done, expired (JS signal aborted) and before any window; iOS ending it aborts only its own run (`ZnTasks.expire(handle)`: a no-hold `lab.wait` beside it still ends done) and ends the BGTask in the same main-thread turn. Not run with a real BGTask (needs a phone). |
| zn dev (live reload, dev error overlay) | done on the simulator (2026-11-22); a real iPhone over the LAN built and checked on the simulator by the LAN address and Bonjour (2026-11-24), not yet on a phone | L | ZnDev.swift (Debug builds only: no ZnDev symbol in a Release build), ZnDevWire.swift (Mac test: ios/tests/dev), tools/zn-dev.ts (test: tools/test/zn-dev.test.ts). The simulator reaches `bun run dev` on 127.0.0.1:8082 with no adb step; one build serves Android and the simulator at once. A build runs through ZnApp.restart (keepAll: every open screen opens again by route and params, a lone ZN_ROUTE screen too, over the start screen as Android); templates and JS come from one folder (Caches/zn-dev/<hash>), so A12 can't happen; a restart on the app's bundle later in the process runs the dev build (Android's devBytecode). The first build waits until the first screens have been up 0.5 s. Error screen (Dismiss / Reload) for JS errors (TSX-mapped by the server), build failures (file:line) and missing native modules, only once this run has talked to a dev server. Reload 0.4–1.6 s (0.6–0.8 s on a quiet Mac) (a whole runtime replacement; Android reloads in place). `ZN_DEV=0` turns it off. A real iPhone (2026-11-24): `zn dev --lan` listens on every network (IPv4 and IPv6) and advertises `_zn-dev._tcp` with dns-sd (stopped with the server however it ends); the app looks at ZN_DEV_HOST (environment), then ZNDevHost (Info.plist, the ZN_DEV_HOST build setting), then 127.0.0.1 on the simulator and Bonjour on an iPhone (a server that doesn't answer in 5 s is skipped for the next one), and logs how to turn Local Network access on when it is off (again every minute while it stays off). Bonjour never takes a server for another app (TXT app= against the build's zn-bundle.json; `zn dev --name`) and prefers the Mac the build was made on (TXT mac= against ZNDevMac); a ZNDevHost that stops answering gives way to Bonjour after 3 tries; a build without NSBonjourServices says so once and doesn't browse. NSLocalNetworkUsageDescription and NSBonjourServices are in Debug builds only (ios/cmake/ZnDev.cmake: a Debug Info.plist for CMake hosts, filled in as Release's, keeping an app's own Local Network text and Bonjour types; the packages template's build phase "zn dev keys (Debug)", and the same phase in the package sample ios/SamplePackage since 2026-11-24, tools/test/ios-builds.test.ts keeps the two scripts equal), so App Store builds never ask (checked: the packages template's and the package sample's Release builds have none). No ATS key: plain TCP. Check on a phone (not done): a Debug build on the iPhone (same Wi-Fi as the Mac), `bun run dev --lan`, allow Local Network: the Mac logs `phone connected: <name> (ios, <phone IP>)` and a save to examples/sample/src/offers.ts reloads it; "Don't Allow" on the first prompt, then Settings > Privacy & Security > Local Network on: the console says how, and it connects; ZN_DEV_HOST=<Mac IP> in the scheme connects with no Bonjour; a Debug build with NSBonjourServices removed from its Info.plist says so once; a Release archive has no NSBonjourServices, NSLocalNetworkUsageDescription, ZNDevHost or ZNDevMac. Check: `bun run dev`, then the sample on a simulator; edit examples/sample/src/offers.ts. |
| Secure screens (route `secure`) | done (simulator) | M | ZnSecure.swift (2026-11-21): while a secure screen is drawn (exit and cover animations included) the window root's content sits in a password field's canvas, so screenshots, recordings and mirroring show it blank; Sheets, Modals, layers and toasts too, not Alerts. App switcher: a plain cover in the screen's background from willResignActive (the switcher shows an inactive app live, seen without the cover), so it also shows behind Face ID, permission prompts, Control Center and Notification Center, where Android shows the screen. iOS can't refuse a screenshot as FLAG_SECURE does. The text field is not in the accessibility tree (XCUITest dump: the screens' texts and fields, no TextField around them). Checked on the iOS 26.3 and 18.0 simulators with the render server's capture (`ZN_IOS_SECURE_PROBE=1` logs blank / shows content); no iOS 17 simulator here. Still to check on a phone: side-button screenshot, Control Center recording, AirPlay / QuickTime, VoiceOver, password AutoFill on a secure screen's fields, scroll speed of a long list on a secure screen. |
| See-through screens (route `transparent`) | done (simulator) | M | ZnSeeThrough.swift (2026-11-22): the UINavigationController holds one box per opaque screen with the see-through screens over it (Android's ZnSeeThroughStrategy scene), so the screens below stay drawn and updating, a push over a see-through screen slides over both and Back brings both back. A see-through screen opens and closes alone by its route transition (the screen below stays still; android-issues A28); with "push" the edge swipe moves it alone (FORCED_BACK as after a pop). Touches: it takes them on UIKit touch views (Pressables, Scrolls, fields, plugin views, plain UIViews with gesture recognizers), field boxes, tappable Text and enabled Switch / Checkbox; elsewhere they reach the screen below (Compose's rule); SwiftUI-only taps (a plugin's SwiftUI Button, ZN_IOS_PRESS=swiftui) pass through. Showing the error screen (time limit), it takes every touch. Secure screens under it stay protected; the app switcher cover takes the colour of the screen below. ZN_IOS_NAV=swiftui draws it opaque (logged). Lab: Dev > Core lab > "Open see-through screen" / "Open sliding see-through". Not checked: rotation (the sample is portrait), restore after the system ends the app. |
| Route option `accessibilityHidesBelow` (A100) | done (simulator, 2026-11-24, round 6 A) | S | With `transparent: true`: VoiceOver skips the screens under it while it shows. ZnSeeThroughBox.hideBelow: the views of the screens under the topmost such screen get accessibilityElementsHidden (not accessibilityViewIsModal, which would hide a dialog route opened over it too); screenChanged is posted on each change while the box shows, and on close it puts VoiceOver back on what it was on (the thumbnail); a closing one leaves the tree at once. Off by default (a tooltip drawn on a see-through screen leaves the screen readable); the compiler refuses it without transparent. The image viewer's route line (README, hint) and the sample's photoViewer set it. UI test ImageViewerTests.testScreensBelowHidden (the lab's thumbnails and status leave the tree and come back); testInvisibleLayerStopsTaps still finds the lab under a route without it. Android ignores it for now (A100). |
| Impressions | done (simulator, 2026-11-22) | M | ZnImpressionsCore.swift (Android's ZnImpressions.kt rules: threshold 0.35 clamped 0.01–1, minMs, top screen and in front only, once per visit, 500 ms batches, flush on resign and release, reset on a restart; Mac test: ios/tests/impressions), ZnImpressions.swift (a UIKit view behind each keyed node on a tracking screen: its box in the window cut by the window, every scroll view and clipping UIKit view, and the overflow-hidden nodes around it; measured one main-queue turn after a layout or scroll, so a List row placed by its estimated size doesn't count; stops once counted; the node's structure stays the same when tracking or its key turns on or off, so what is inside keeps its state). Difference: only clipping views cut the box, not every layout around it as Android's boundsInWindow. List cells get the entry through ZnHostedEnv. Keys inside a Sheet or Modal count under the screen (2026-11-23, W4-A: their hosting controllers get the screen's entry, hidden tab and touchOff through ZnHostedEnv; lab buttons Sheet / Modal). Check: `--route offers` (OffersScreen) and `--route impressionsLab` (/dev/impressions). |
| Accessibility semantics, autofill | done (accessibility 2026-11-21; autofill hints earlier) | §6 | |
| RTL layout | not checked | S | |
| NAV EXIT, predictive back / BACK_ANSWERED timer, main-process check | n/a | | |

---

## 9. Plugins

| Plugin (folder) | Module | iOS | Note |
|---|---|---|---|
| android-play-auth | Auth | done (answers "unavailable") | No phone hint or SMS reading on iOS; OtpInput's `.oneTimeCode` fills the code. Server keeps the Android SMS format. |
| app-updates (new, from Windows) | AppUpdates | done (W2-K, 2026-11-22; the sheet itself needs an iPhone) | Store updates: Play in-app updates on Android; iOS `isUpdateAvailable` asks the App Store lookup (`storeVersion`, `appStoreId`, kept an hour), `start` shows the App Store sheet in the app (`state` declined / canceled on close; a forced one opens again on return), `setBusy` kept on disk (start isn't refused while busy, as Android), the account's storefront then the phone's region, `complete` "unavailable", `openStore()` by appStoreId. JS `confirm: appStoreUpdates`. Mac suite `plugins/app-updates`. Replaces ZeroBill's InAppUpdate. |
| android-ad-id | AdId | n/a (no iOS side, by design) | Android-only by meaning. Its JS answers `{ id: null }` when the module is missing, so nothing to build. No IDFA plugin for 0.1.0 (Pavan, 2026-11-24): an app that needs iOS ad attribution would use AdAttributionKit / SKAdNetwork, or a separate opt-in tracking plugin (plugins/android-ad-id/README.md "iOS"). |
| device-info | DeviceInfo | done | react-native-device-info's iOS answers (A13). |
| device-test | Device | done | `ios/Sample/DeviceTestPlugin.swift` (info, slowEcho, fail, mock UPI launches; orbit, the device.wobble curve and the fake view's motion `level`, W3-C). |
| document-scanner | DocumentScanner | done (fake scan; Photos import on the simulator, W2-K) | VisionKit; pages and PDF as `zn://file`. `download` sends one `status` event; `galleryImport` asks Camera / Photos (Photos: Vision finds the paper, Core Image straightens it, `mode` filter / base); a sheet, picker or camera closed with no answer ends the scan as a cancel. Mac suite `plugins/document-scanner`. |
| firebase-app | Firebase | done | SDK by `fetch-firebase-apple.ts`; plist outside git. |
| firebase-analytics | Analytics | done | Console events not checked by Pavan yet. `zn_bundle` is the running bundle's label (ZnBundles.watchRunning, also after an update applied in place), 2026-11-21. |
| firebase-crashlytics | Crashlytics | done | dSYM upload per build; a processed crash seen in the console. Bundle keys from the running bundle, OTA outcomes as log lines and serious ones as non-fatals (ZnOta.addReportListener), JS error reasons `[label] kind in where` (2026-11-21; on the simulator the log showed the downloaded bundle's label at a cold start and a serious OTA outcome recorded; an in-place apply and the console not checked yet). |
| firebase-messaging | Push | done | Phase 3 (i.18, i.19): token, topics, messages, taps, swipes, buttons, the service extension. Data-only pushes (2026-11-21): iOS's fetchCompletionHandler answered once within 25 s (ZnTasks `answerByMs` + ZnOnce), the message kept for the next start when JS isn't up; checked on the simulator with the sample's debug hook only, in a running app (simctl push's background pushes don't reach the app delegate on the iOS 26 simulator); a real background wake of a suspended app and a background launch are not checked yet (a real iPhone, `push-send.ts --token … --background`). JS starts for a background launch since 2026-11-22 (ZnApp.prepare); taps wait for the screens (`ZnApp.isUIStarted`, getInitialNotification waits as Android's does); not run in a real background launch yet. |
| firebase-perf | FirebasePerf | done | 2026-11-23 (W3-E): registered in both samples (first, before the other Firebase plugins); network traces from core's fetch (`ZnFetch.addObserver`, as Android's interceptor): an HTTPMetric per fetch with `zn_bundle`, code, payload sizes, content type, `url` picks or leaves out the URL (checked on the simulator: the fetch lab's calls traced with `zn_bundle`, 41 / 41 still pass). 2026-11-22: `plugins/firebase-perf/ios` (custom traces, `screen_<route>` traces with frames / slow / frozen from a display link, `zn_bundle`), product `ZnPluginFirebasePerf`, SDK in the CMake fetch. Firebase's automatic ones are behind `PerfPlugin(automatic: true)`, default off, and the sample's Info.plist turns them off before registration (Pavan's decision open). `frames` counts display refreshes. Checked on the simulator with a local registration: custom trace, `screen_perfLab` with 425 frames, the lab's fetch traced as `https://www.gstatic.com/generate_204`, and with `automatic: false` no network traces. Mac test: ios/tests/perf. Not used by ZeroBill. |
| firebase-remote-config | FirebaseRemoteConfig | done | 2026-11-23 (W3-E): registered in both samples, on its own line as Android's SampleApp.kt. 2026-11-22: `plugins/firebase-remote-config/ios`, product `ZnPluginFirebaseRemoteConfig`, SDK in the CMake fetch. Checked on the simulator with a local registration: defaults, fetch and activate (`changed=true`, then `false` as Android), `zn_lab_greeting` from the console with source `remote`. `reset()` answers false (no reset in iOS's Firebase). A live `updated` event not seen (nobody published). Mac test: ios/tests/remote-config. Not used by ZeroBill. |
| image-viewer | ImageViewer 3 | done (Swift screen, simulator; 2026-11-10 as Android: no page skip, no paging while zoomed, Android's bar) | Swift viewer (paging zoom, swipe to close) for routes with `native: "imageviewer.full"`; module 3 adds `release`. The view `imageviewer.page` (2026-11-23, W4-D, simulator + Mac suite `plugins/image-viewer`): loads web / headers / asset / zn://file / file:// / held `data:` at the size on screen, emits `loaded` / `error`, retry, moves by `scale` / `x` / `y` each frame, cuts sharp parts of the original once the zoom rests (EXIF turns; none for mirror images). The TSX viewer (2026-11-24, W5-B, simulator + UI test ImageViewerTests): flies from the thumbnail, pages with the counter following, pinch and double tap zoom, a zoomed photo pans and hands the swipe to paging at its edge, a drag down closes with the backdrop fading (flight back on the start photo, fade on another), the close button, `{ index }` answered, VoiceOver labels ("Photo n of count", the close label, the alt), errors with retry, web / headers / asset / file / `data:`; the photo is centred (a List has no safe area inside, ZnList.swift); turning the screen while open (ZN_ROTATE=1) keeps the photo in place, full screen (safeArea none frees the sides, ZnNavHost.swift; a sideways List keeps its first item when its width changes, ZnList.swift), the bar clear of the side insets. While it opens (see-through) its layers take touches, as on Android (an absolute layer stops taps on a see-through screen, ZnSeeThrough.swift; lab case "Invisible layer"). Checked on iOS 26 and iOS 18.0. Needs the motion engine; no Back button on iOS. |
| location | Location 2 | done | Core Location, CLGeocoder; `turnOn` / `providers` n/a (A14). |
| lottie | Lottie | done | lottie-ios 4.6.1 (optional fetch). |
| markdown | — | done | JS only; Text spans checked. |
| media | Media | done | 2026-11-23 (W3-E): `plugins/media/ios` as MediaModule.kt (PHPicker with no permission, the Files picker, the camera, copies made in the picker's answer, `collect` writes JPEGs with the EXIF turn in the pixels and no EXIF, `edit`, cleanup and the 7-day / 256 MB trim), product `ZnPluginMedia`, registered in both samples. A kill while a picker is up: `lost` (the pickers run in our process). No camera (simulator): `no_app`; `ZN_MEDIA_FAKE_CAMERA=1` in debug. Checked on the simulator: pick 1 / 3 photos, cancel, a PDF, take (fake), rotate, compress, upload. Review fixes: a package from Files fails `read_failed` (checked: an .rtfd), an unknown type family matches no file, a pick right after a picker vanished is `busy`, a photo not read in 60 s fails. Mac suite `plugins/media` (115 checks). Not used by ZeroBill. |
| notifications | Notifications | done | Phase 3 (i.17): show, schedule, actions, threads, summaries, badge, categories. |
| pdf | Pdf | done | PDFKit viewer and preview. |
| scanner | Scanner | done (fake reads) | AVFoundation; `autoZoom` n/a; real camera, torch, zoom not tried. |
| webview | WebView | done | WKWebView, origin-checked bridge. W2-K: paused under a presented controller too (media suspended), `onUpload` with the count from an isolated script world (open shadow roots and showPicker() too; refused natively on iOS 18.4+), a swipe back waits for its end, reload of inline html. Mac suite `plugins/webview` (the upload script under JavaScriptCore). |

Each plugin has a Kotlin `*RulesTest.kt`. On iOS the plugins' plain rules run as Mac suites (`ios/tests/README.md`):
`plugins/app-updates`, `plugins/document-scanner`, `plugins/image-viewer`, `plugins/media`, `plugins/webview`, and
`perf`, `remote-config`, `push` (Crashlytics' rules).

---

## 10. ZeroBill on iOS

Repo `my-app` (`~/apps/my-app`, remote
`my-app`), well tested on Android; for iOS, App Store builds 1.6.2 (1)–(5) were uploaded (2026-11-10 to 11-16; review state: Pavan to confirm). Its own plugins: `upi`, `google-signin`,
`truecaller`, `in-app-update`, `install-referrer`, `legacy-data`. ZeroBill's code uses none of registry 23's new
parts and none of motion (grep 2026-11-09). Its bundle (serial 9, built 2026-11-24) needs
registry 23 and host API 9, and doesn't require `Motion`: it opens the Swift viewer (`imageviewer.full`) through
`@zeronative/image-viewer`, which uses no motion; only the TSX screen (`@zeronative/image-viewer/screen`) does
(docs/ota.md §3.2). So its iOS builds below host API 10 keep getting its bundles. (A debug notice listed the props iOS
didn't draw yet; the list was empty from 2026-11-22 (the last was prop 293, scrollCommand) and the notice was removed
on 2026-11-24.)

### The 33 native modules its bundle needs
From its `zn-bundle.json` (`requires.modules` and `requires.os`, serial 9, 2026-11-24; the module names since A20).

| State | Modules |
|---|---|
| zn, done on iOS (25) | Alert, Clipboard, DeviceInfo, DocumentScanner, Fetch, FirebaseAnalytics, FirebaseCrashlytics, FirebaseMessaging, ImageViewer (3), Keyboard (2), Launches, Location (2), Lottie, NetInfo, Notifications, Os (2), Pdf, Permissions, Scanner, SecureStore, Tasks, Toast, Updates (3; real OTA once the app configures it, Android's "off" answers until then), Vibration, WebView |
| zn, an iOS stub by design (1) | AndroidPlayAuth (`phoneHint` / `listenOtp` answer "unavailable"; the SMS code comes from `.oneTimeCode`) |
| zn, Android only in the needs (1) | AndroidAdId (`requires.os.android`, so iOS is never asked for it) |
| ZeroBill's own (6), Phase 2 | Upi and GoogleSignIn (done), Truecaller / InstallReferrer (answer no), InAppUpdate (no for Play's flow; opens the App Store), LegacyData (reads nothing) |

### The pilot flow and its iOS state
ZeroBill's side was built in Phase 2 and is in the App Store builds; the "device" checks below are Pavan's (§12).

| Step | zn side | ZeroBill side |
|---|---|---|
| Cold start by a QR link, splash held until `/init` answers | done (links, Splash hold) | done |
| Login: phone field, OTP boxes, SMS code fill | done (OtpInput `.oneTimeCode`; TextField autoComplete → textContentType, 2026-11-11, iPhone check waits) | done; code fill: device |
| Home tabs, press feedback | done | done |
| Scan a QR | done (camera untested) | done; camera: device |
| Checkout, UPI app by scheme, back by link, server verify | done (Launches by URL, links) | Upi plugin done; UPI apps: device |
| Killed while the UPI app is open → back on checkout, processing sheet at rest | done (restore, animateIn) | done; device |
| Receipts: PDF, image viewer | done | done |
| Push (APNs + FCM) | done (Phase 3, i.16–i.19; data-only background wakes 2026-11-21 / 22, not yet on a phone) | APNs entitlement done; `ZnApp.prepare` at launch (ZB 174c001, not yet in a store build) |
| Crashlytics, Analytics | done | done (its plists) |

---

## 11. Tools and tests

| Item | Mac / iOS | Size |
|---|---|---|
| `tools/ios-sample.ts` (build, install, launch, flags) | done | |
| `tools/run-core-tests-apple.ts` (C++ core on the Mac / simulator) | done | |
| `tools/fetch-hermes-apple.ts`, `fetch-lottie-apple.ts`, `fetch-firebase-apple.ts` | done | |
| `tools/fetch-test-server.ts` (the simulator reaches localhost) | done; `ZN_TEST_WS_TRACE=1` logs each WebSocket upgrade and open (2026-11-24: the WebSocket lab's 80 sockets now go to 127.0.0.1, since on the simulator each URLSession connection looks localhost up by itself and 80 lookups queued past the case's 8 s now and then) | |
| Phone test servers (an iPhone has no adb reverse) | done (simulator, 2026-11-25, round 7 D); the phone run is Pavan's | S | The fetch and WebSocket labs take `host` (zn://sample/dev/fetch?host=<LAN address>); the test server prints the Mac's LAN addresses, takes `--host`, and sends /redirect-other-host from a LAN address to the Mac's .local name. Simulator against the Mac's LAN address: fetch 41 / 41, WebSocket 29 / 29 (localhost: 41 / 41 and 29 / 29). `tools/ota/test-server.ts`: a throwaway zn-updates with its own key pair in /tmp/zn-ota-test, `release --mark <m>`; the sample's Debug build takes `ZN_OTA_URL` (with `ZN_OTA_KEY`). Simulator: built-in to sample_1 as a full zip (928 KB), sample_1 to sample_2 as a znbsdiff1 patch (27 KB), and sample_3 over the LAN address (patch, 6.4 KB). PushLab shows both getInitialNotification answers on the screen. tools/iphone-test-servers.md says how (repo only; tools/README.md, the published CLI README, links to it). With `?host=<Mac>.local` the other-host redirect goes to the LAN address. |
| Layout conformance screen (`layoutLab`) | done | |
| UI tests (XCUITest, `ios/SamplePackage/ZnSampleUITests`, `bun run ios:ui-test [--device <sim>] [--only Class/test] [--dump <route>]`) | done (simulator, 2026-11-24): 25 tests by testID on ComponentsScreen, the Dev hub, A11yLab, RnPropsLab, InputScreen and Dynamic Type: switches, checkboxes, progress buttons, toasts, a sheet (open, grow, toast inside, drag closed), roles, labels, disabled, long press, hitSlop, typing in fields. 5.5 min cold (build, boot, run) on the iOS 26.3 simulator, two green cold runs in a row. They found and fixed: a toast out of the accessibility tree, a tappable Text read as two elements. A Switch inside a Pressable still gives the tap to the row (A53, open; the test checks today's behaviour). A burst of keys into a field that JS reformats lost one (A93); fixed in round 7 (2026-11-24: JS's value goes in through UITextInput's replace while the field is focused) and InputTests/testBurst is strict now (it passes before the fix too: typeText doesn't bring the bug out). Since then (rounds 5 and polish) the image viewer, touch lab, text polish, navigation race, edge swipe and toast keyboard classes: 58 test methods in 12 classes on 2026-11-24. A nightly CI run added on 2026-11-24, its first run on GitHub still pending (`.github/workflows/ios-ui-tests-nightly.yml`: macOS runner, the first iPhone simulator on the newest iOS, ci.yml's Hermes and package caches, a failed test run again once and the job fails only if it fails twice, the log and .xcresult kept a week when it fails or times out); not on pull requests until it has been green for a while. | M |
| Unit tests (readers, routes, animation, OTA, plugin rules) | done as Mac suites instead of an XCTest target (2026-11-21 to 11-24): `bun run tools/ios-unit-test.ts`, 25 suites, run by `bun run test` and CI (`ios/tests/README.md`) | L |
| Golden `.zn.ui` / batch files read by both test suites (i.0) | missing | M |
| Startup / frame / tabs measurements (`measure-*.ps1`, `measure-tabs.ts`) | partial: cold start on an iPhone 11 measured by hand (2026-11-19, `docs/milestones.md`); no Mac script yet | M × 3 |
| Plugin phone checks (`plugin-phone.ts`) | missing | L (2 d) |
| OTA phone matrix (38 cases) | partial: 18 iOS fault cases on the simulator (2026-11-10, docs/ota-test-matrix.md); phone part left | L (1.5 d), after OTA |
| `zn-dev.ts` without adb, `ota/cli.ts`, `push-send.ts` | done: `zn dev` reaches the simulator with no adb (2026-11-22) and an iPhone with `--lan` (2026-11-24); `push-send.ts --background` sends iOS's apns block (2026-11-21); `ota/cli.ts` runs on the Mac (its USB hint is Android's) | S × 3 |
| Macrobenchmarks (startup, typing, journey) | missing | M, device |
| Docs' `gradlew.bat` commands in Mac form (A2) | missing | S |
| **Real iPhone build** (device platform in Xcode, signing) | done for Pavan's iPhone 11 (signed Debug 2026-11-11, Release 2026-11-19); the device checks in §12 are still open | S, needs Pavan's team |

---

## 12. Checked on the simulator, not on a device

Everything above marked done was checked on the simulator, unless its row names Pavan's iPhone. Checked on Pavan's
iPhone 11 so far: layout looks, real FCM pushes (i.18), cold start and App Store size
(2026-11-19), the polish round's checks (2026-11-24). ZeroBill's App Store builds 1.6.2 (1)–(5) may already have covered
UPI, the camera and links on the phone: Pavan to tick those. Waiting for a real iPhone:
- UPI apps (opening by scheme, coming back), universal links (associated domains).
- Camera: scanner reads, torch, zoom, pinch; document scanner pages.
- SMS code fill (`.oneTimeCode`).
- A real background wake and background launch (a data-only push, a BGTask): only simulated on the simulator.
- `zn dev --lan` on a phone (Bonjour, Local Network prompt; the zn dev row's "Check on a phone").
- Secure screens: a real screenshot, screen recording and AirPlay mirror show the screen blank (§14.5).
- One real OTA update (download, apply, rollback) on an iPhone (`docs/ota-test-matrix.md` "Still to do").
- The App Store update sheet (app-updates) with a real `appStoreId`.
- Back swipe by hand (UI test EdgeSwipeTests does edge swipes on the simulator; the feel on a phone is not checked),
  drag down to close a modal route (ModalDragTests on the simulator; thresholds and bounce not felt on a phone),
  double tap and pinch in the image viewer.
- Press ripple timing side by side with Android; frame timing; the motion cost at 120 Hz (the motion-ota-gate row).
- Location with real GPS; battery and carrier values in device-info.
- A launch screen with an image (the sample's is empty, white).
- RTL layout, Svg autoMirror, VoiceOver.

---

## 13. Android issues found by the port

Full entries: `docs/android-issues-found-when-building-ios.md` (A1–A108 on 2026-11-24, most from A26 on still open;
the table below keeps only the first ones). Next number: **A109**.

| # | Area | Status |
|---|---|---|
| A1 | OTA decision logic only in Kotlin | open (Phase 4a) |
| A2 | Tools and docs assume Windows | open (core tests done) |
| A3–A6 | Core test, fresh-clone build, Android-only core, FlowStore first write | fixed |
| A7 | `app-events.test.ts` fails in the full run on the Mac | fixed (4f4d6a1, 2026-11-19) |
| A8 | Back gestures before JS answers skip `useBack` | fixed (Lava checked) |
| A9 | `Platform.OS` always "android" | fixed |
| A10 | Skeleton events before handlers exist | fixed on iOS; not seen on Android |
| A11 | Layout conformance on Android (alignSelf stretch, onLayout, maxWidth) | open: Android 42 / 48, fixes wait for Pavan |
| A12 | zn dev reload draws a new screen from another template | open |
| A13 | device-info iOS-only getters read native values | fixed |
| A14 | location: iOS permission names in shared JS | fixed |
| A15 | `Updates.check()` without `status` when OTA is off | fixed 2026-11-09 (`ZnOta.kt`); not phone-checked |
| A19 | `android/gradlew` not executable in git | fixed (8e35cdd, 2026-11-19) |
| A22 | Android doesn't report shown / swipe / buttons for pushes FCM shows itself (iOS now does) | open, a gap |

---

## 14. Open questions

1. ~~Google sign-in on iOS~~: decided 2026-11-09, build it now; built in ZeroBill's plugin without the SDK (OAuth with
   PKCE, ZB 859c3cb).
2. **Apple sign-in**: likely not required (login is phone OTP; Google only for the review card). Pavan to confirm.
3. ~~TestFlight~~: used for ZeroBill's 1.6.2 App Store builds (2026-11-10 to 11-16).
4. **Push payloads**: alert payloads for anything the user must see (iOS silent pushes are not guaranteed). Server
   decision, before Phase 3 ends.
5. ~~Secure screens~~: built 2026-11-21 (ZnSecure.swift): captures show the screen blank, the app switcher a plain cover; a phone check is still open.
6. ~~StatusBar / NavigationBar elements~~: built (2026-11-09, ZnSystemBars.swift, §5 row 32; they take no room in
   their parent since the polish round).

---

## 15. Log index

Full entries are in `docs/milestones.md` `## Log`, newest first.

| Date | Piece | Commit |
|---|---|---|
| 2026-11-24 | Round 6 A: a Switch / Checkbox inside a Pressable takes its own tap (A53), their halo, ripple timings and borderless radius, a disabled Pressable leaves the tap to its card, long press in a Scroll from the finger, route option accessibilityHidesBelow (A100) | round 6 A |
| 2026-11-24 | Minor text, paint and image fixes: a flex child's min in its share, oversized content centred, enter / exit fade as one picture, pictures fade in (not from memory), letterSpacing centred, the cursor in the text colour | round 6 B |
| 2026-11-24 | Screens polish: a push during a slide (no blank screen), edge back swipe over carousels, Scroll clipped at the bars, light template, toast follows the keyboard | polish D |
| 2026-11-24 | Motion gate: the engine on by default, host API 10 (native only), no motion bundle for iOS apps below 10, method coverage test | W5-A |
| 2026-11-24 | TSX image viewer on iOS end to end (paging, zoom, close, labels); List rows laid out under the bars; UI test ImageViewerTests | W5-B |
| 2026-11-24 | See-through screens: absolute layers stop taps (even at opacity 0); a sideways List keeps its first item across a width change | W5-B review |
| 2026-11-23 | Image viewer page view `imageviewer.page` (TSX viewer's photos): loading, events, zoom values, sharp parts; ImageViewerPageLab, Mac suite | W4-D |
| 2026-11-21 | Scroll extras: events, snapping, decelerationRate, ref commands, keyboardDismissMode; pull to refresh kept through SwiftUI's updates | 6efa539 |
| 2026-11-10 | OTA step 7: the fault matrix on the simulator, 18 of 18 | i.10 |
| 2026-11-10 | AdId and Motion stubs; Updates status only to JS listeners | i.9 |
| 2026-11-10 | OTA step 5b: the launch gate and update screen (simulator) | c07563b |
| 2026-11-10 | OTA step 5a: apply in place, rollback in place (simulator) | 9aae06f |
| 2026-11-10 | OTA steps 1–4: rules, check, download, install, crash mark, rollback (simulator) | 5049461 |
| 2026-11-10 | Image viewer as Android's: one page per swipe, no paging while zoomed, Android's bar; checked in ZeroBill's Offer Details | 53bc864 |
| 2026-11-09 | Scroll with only maxHeight hugs its content; LayoutLab 97 / 97 | 9afd9ff |
| 2026-11-09 | Pavan's iPhone test: min raises align children; sheet height follows content; close while sliding in; LayoutLab 95 / 95 | 2e6df8e |
| 2026-11-09 | aspectRatio with a "%" side; hidden tabs' Pressables; LayoutLab 93 / 93 | 23ea2e9 |
| 2026-11-09 | flexWrap on Row (LayoutLab 91 / 91) | 8339821 |
| 2026-11-09 | Layout foundations: min / max, picture alignment, StatusBar / NavigationBar; LayoutLab 41–44 | a3ec5ed |
| 2026-11-09 | ZeroBill session's zn issues: ImageViewer 3 (`release`), `OsInfo.ios`; registry 23 log and Motion explained | d1875c7 |
| 2026-11-09 | Updates "OTA off" and Tasks modules for ZeroBill's bundle; A15 | 9290731 |
| 2026-11-09 | milestones-ios.md | 1a62100 |
| 2026-11-09 | Phase 1c: Splash hold, Sheet animateIn, error screen; JS time limit as Android | 646b042 |
| 2026-11-09 | Phase 1c: press feedback; a dev route wins over restore | 24d2d1d |
| 2026-11-09 | Phase 1b: restore after the system ends the app | c7ba16e |
| 2026-11-09 | Tabs lab hint; border lines under the children (Scan FAB line) | b0613b4 |
| 2026-11-09 | Phase 1a: deep links, launches by URL, sample Device module | af083f8 |
| 2026-11-09 | Step 0: checklist refreshed | fcb71bd |
| 2026-11-09 | iOS plan; ZeroBill blockers first; decelerationRate scale | 5f876c1, 7374593, e7ec76c, 66b4b5f |
| 2026-11-08 | i.4 document-scanner; ZnLaunch start / finish; Image loads `zn://file` | 40c146d |
| 2026-11-08 | Linking.openURL any scheme but intent / file / javascript | 75f24f1 |
| 2026-11-08 | i.4 straight ports: lottie, pdf (+ ZnHandles), webview, image-viewer | 83fcbfc, 8de2529, 8ef9dc7, 0d4f4c4 |
| 2026-11-08 | i.4 Firebase: app, Crashlytics, Analytics; dSYM upload | fe9aa90, 02bdad3 |
| 2026-11-08 | i.4 auth, device-info (A13), location (A14) | 44498fa, 9abe7b3, 9882306 |
| 2026-11-08 | i.2 reads registry 23; min beats max | 3f2272d |
| 2026-11-08 | i.4 scanner | f44ff51 |
| 2026-11-08 | i.2 alignSelf stretch in Stack and Row | 99cecd2 |
| 2026-11-08 | i.4 groundwork: plugins, native screens / views, native storage, Launches ack | 53612e9 |
| 2026-11-08 | i.2 Tabs, pull to refresh, parallel fetch answers | 881d9b9 |
| 2026-11-08 | i.2 OtpInput | 46be045 |
| 2026-11-08 | i.2 runtime `disabled`; Scroll padding | 774308f |
| 2026-11-08 | i.2 Switch, Checkbox, Spinner, Progress | 2f1d6d3 |
| 2026-11-08 | i.2 layout conformance; percent, max sizes, aspectRatio, alignSelf | be2ccc7 |
| 2026-11-08 | i.2 Svg | eb5f559 |
| 2026-11-08 | i.2 Carousel, onLayout, zIndex in rows, gradients | b6c43b8 |
| 2026-11-08 | i.2 Modal and app layers | a49e5d2 |
| 2026-11-08 | i.2 corners, borders, text decorations and spans | 6b875f7 |
| 2026-11-08 | i.2 transforms, animate, enter / exit, shadows, Image, Shimmer | 4083f02 |
| 2026-11-08 | i.2 keyboard avoidance | 8492f9d |
| 2026-11-08 | i.2 system events, UI modules; native modules | 4f6831b, bb7df33 |
| 2026-11-08 | i.2 sticky rows, absolute children, presses in a scroll | 409bd82 |
| 2026-11-08 | i.2 list window, sheet timing, multi-line field | b4f12cb |
| 2026-11-08 | i.2 route transitions, safe area, insets, status bar | 6dc0eb6 |
| 2026-11-08 | A8: native back gestures only where JS has no back handler | 4e6fd4f |
| 2026-11-08 | i.1c UIKit for the hard parts | 1198235 |
| 2026-11-08 | i.1b amount screen in SwiftUI | e17359b |
| 2026-11-08 | i.1a core and Hermes on the simulator | 30dd14b |

---

## 16. Code map

`ios/` (detail: `docs/ios-handoff.md` "Map of the iOS code"):
- `CMakeLists.txt`: core, MMKV, Hermes, ObjC++ host, `ZnRuntime/Swift/*.swift`, `Sample/*.swift`,
  `plugins/*/ios/*.swift`, optional third_party (Firebase, Lottie).
- `ZnRuntime/Host/ZNHost.{h,mm}`: the runtime on the "zn-js" thread, `zn::Platform`, native calls, time limit.
- `ZnRuntime/Swift/`: `ZnApp` (start, NAV, links, restore, retry), `ZnNavHost` (UIKit back stack), `ZnLayers` (window
  root, app layers), `ZnRenderer` / `ZnFlexLayout` / `ZnStackLayout` / `ZnTemplate` / `ZnStore` / `Readers` /
  `Registry` (generated), `ZnPress`, `ZnTextField`, `ZnOtpInput`, `ZnList`, `ZnSheet`, `ZnModal`, `ZnCarousel`,
  `ZnTabsRefresh`, `ZnControls`, `ZnText`, `ZnImage`, `ZnIcon`, `ZnSvg*`, `ZnAnimation`, `ZnModules` /
  `ZnBuiltInModules` / `ZnUiModules` (incl. `ZnSplash`) / `ZnFetch` / `ZnSystemEvents`, `ZnPlugins` (plugins,
  native screens / views, `ZnLaunch`), `ZnHandles`, `ZnErrorScreen`, `ZnImpl`, `ZnDebug`.
- `Sample/`: app and scene delegates (links, restore, splash), Info.plist, `DeviceTestPlugin.swift`.
- `plugins/<name>/ios/`: each plugin's Swift.

Every iOS file mirrors an `android/runtime` Kotlin file of the same idea: read the Kotlin first, keep its contract,
and write each iOS difference in the file's header comment and the log.
