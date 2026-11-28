# Second opinions: judgment calls to review

Choices where we picked a sensible default, but a subject expert (or a bigger model) might choose differently. Each
entry says what we chose, why, what could go wrong, and how to change it. Add an entry whenever a step makes such a
call; mark it **reviewed** with the date and the outcome once someone has looked at it.

How to ask for a review: give the reviewer this file, the design doc section named in the entry, and the code it
points to. Ask: "Is the choice right for a payments app with many Android users on low-end phones? What would you
change, and what evidence would make you change it?"

**Numbers:** entries 110–119 are free. The numbers jump from 107 to 120 because parallel sessions reserved ranges
(107 was the last one used before the jump). Do not take a number above 120 that is already used.

---

## 1. Watchdog: one crash blocks a new bundle, but the last good bundle needs two (step 4.8)
- **Where:** `android/runtime/.../ZnOtaHealth.kt`, `Rules.atStart` (`val limit = ...`); docs/ota.md §3.6.
- **Chosen:** a launch that Android's exit record says **crashed** (crash, native crash) blocks a bundle that was
  never healthy on this phone at once. The phone's **last good** bundle (it ran well here before) still needs 2
  crashed launches in a row.
- **Why:** a crash before the healthy mark usually repeats on every start, so waiting for a second one only costs the
  user one more crash. But the healthy mark is per process (see entry 3), so a bundle that worked for weeks is still
  watched for 4 s on every launch. One crash there may be bad luck (a native SDK, low memory) and blocking it takes
  away the update until the next APK.
- **Risk if wrong:** too strict → good updates lost on some phones; too loose → a user sees a crash twice.
- **Other options:** (a) 1 crash for every bundle (Pavan's D4 as first said; revert: `val limit = if (e.sure) 1 else
  WATCHDOG_LIMIT`); (b) 2 for every bundle (the 4.7 rule).
- **Evidence that would settle it:** from telemetry, how often `launch_crashed` on a last good bundle is followed by a
  second one (repeats → be stricter; one-offs → keep).
- **Seen in 4.9 (a gap, not changed):** some phones (the Lava) show "<app> has stopped" after a crash and keep the
  crashed process until the user closes it. "Close app" → Android records a crash (counted). But if the user picks
  "App info" → "Force stop", or the app is force-stopped while the dialog is up, Android records a **force stop**, and
  the watchdog doesn't count force stops (on purpose: users force-stop healthy apps too). That crash is missed; the
  next one counts. Possible fix: an uncaught-exception handler (not there today) writes a small "crashed" mark before
  Android's handler runs; a force stop with that mark counts as a crash. Low priority unless telemetry shows crash loops without `launch_crashed`.
- **Reviewed 2026-11-02 (Fable, Argon):** 1 vs 2 kept for the launch. Two changes, planned in `docs/hardening-plan.md`
  H.3, not built yet:
  - The crash mark is in: it also makes Java crashes "sure" on Android below 11.
  - **The count changes (decided by Fable + Claude; Pavan left it to us).** Today a crash after the healthy mark is
    never counted, and going to the background resets the count, so a crash on return from a UPI app is always "1 of
    N". New rule: every foreground period is watched; the last 3 counted deaths are kept with their times; deaths
    older than 24 h drop out; neither the background nor the healthy mark clears them. Limits in 24 h: 1 sure crash
    (never healthy), 2 unsure (never healthy), 3 (last good). A plain "3 in a row" was rejected, as was "only report and
    use the kill switch", which needs a person to notice while the user can't pay.
  - **Evidence that would change it:** if `launch_crashed` on healthy bundles is mostly one event per phone with no
    cluster per bundle, raise the limit to 4 or stop blocking after healthy. If it clusters per bundle, tighten it.

## 2. Watchdog: an ANR counts, but as "not sure" (2 needed) (step 4.8)
- **Where:** `ZnOtaHealth.kt`, `exitOf` (`REASON_ANR -> Exit.Counts(..., sure = false)`).
- **Chosen:** a launch killed for "not responding" counts toward the watchdog, but needs 2 in a row, like Android < 11.
- **Why:** an ANR may be the phone (a slow phone on its first start after an update, a busy disk), not the bundle.
  JS hangs are caught earlier by our own JS time limit (that path rolls back at once), so an ANR is more often native
  or system trouble.
- **Risk if wrong:** a bundle that freezes the main thread stays for one more launch.
- **Other options:** `sure = true` (block after 1); or don't count ANRs at all.
- **Evidence:** ANR rate per bundle vs the APK's own bundle in telemetry / Play Console.
- **Reviewed 2026-11-02 (Fable, Argon):** keep. JS doesn't run on the main thread, so an ANR is native or the phone.

## 3. Errors of the phone's last good bundle are only reported (step 4.7, changed in 4.8)
- **Where:** `ZnOtaHealth.Rules.errorsRollBack`, used by `ZnOta.errorScreen` and the first-screen timer;
  `ZnOtaHealth.healthyBundle` (in memory); docs/ota.md §3.6.
- **Background:** the healthy mark lasts one process only, so every launch of a downloaded bundle is "on trial" for
  its first ~4 s, even if it was healthy before on this phone. In 4.7, an error screen, a hang or no first screen in
  10 s during that window **blocked the bundle forever** ("error", not cleared by a new APK) and rolled back.
- **Chosen (Pavan, 2026-10-31: option a):** for the phone's **last good** bundle these are only reported
  (`error_screen`, detail "last good bundle: reported only"); no block, no rollback, the error screen shows. Any other
  bundle not healthy yet in this process is still blocked and rolled back. Its crashes still count (entry 1: 2 in a
  row).
- **Why:** one bad moment (a screen that throws only on odd server data, a slow phone missing the 10 s first-screen
  limit) shouldn't take away an update that worked on this phone for weeks.
- **Risk if wrong:** a bundle that turns bad only later on a phone (for example after a server change) keeps showing
  the error screen at start on every launch until a fixed bundle is published; the safety net no longer moves the user
  to an older bundle by itself. Only the last good bundle is exempt, so a phone with an older healthy bundle that then
  takes a newer one judges the newer one fully.
- **Other options:** (b) block / roll back after N error launches in a row of the last good bundle (a counter like the
  watchdog's); (c) the 4.7 rule (block at once); (d) keep the healthy mark across processes for a time (e.g. 24 h).
- **Evidence:** `error_screen` with "last good bundle: reported only" in telemetry: how many installs repeat it on
  every launch (→ consider (b)) vs once (→ keep).
- **Checked:** on the Lava (debug): bundle healthy on launch 1, home throws on launch 2 → reported only, launch 3 runs
  it normally. Unit test: `ZnOtaHealthTest.errorsOfTheLastGoodBundleAreOnlyReported`.
- **Reviewed 2026-11-02 (Fable, Argon):** keep option (a) for screen errors. A **start** failure repeats on every launch,
  so it will count: 2 in 24 h blocks the bundle (`docs/hardening-plan.md` H.3, not built yet). The check still runs on
  an error screen, so a fixed bundle or a kill switch reaches the phone. Hangs and a late first screen on a slow phone
  block a new bundle for good (Fable's F5): to fix before real users.

## 4. What error text goes to our server (step 4.7 / 4.8)
- **Where:** `ZnOta.errorScreen` (`detail`: the first line of the error message), `jsTopFrames` (`stack`); the
  reference server keeps them in `.zn-ota-data`.
- **Chosen:** outcomes carry the first line of the JS error message (≤300 chars) and the top stack frames (function
  names and main.js positions only, ≤1 KB). No user id is sent; the install id is random.
- **Risk if wrong:** an error message can contain data the app put in it (`amount 500 for 98xxxxxx21 failed`): that
  would reach our telemetry. For a payments app this may matter for privacy rules.
- **Other options:** send only the error type (`TypeError`) and frames; or let the app filter messages
  (`ZnOta.Config.redact`).
- **Evidence:** a look at real `detail` values from a staging rollout; ask whoever owns privacy / compliance.
- **Reviewed 2026-11-02 (Fable, Argon):** change the default. Mask digit runs, VPAs and emails, URL query strings and
  bearer tokens on the phone, and add `ZnOta.Config.redact` (`docs/hardening-plan.md` H.4, built 2026-11-02). Whether
  messages may leave the phone at all is still for whoever owns compliance.

## 5. How much free space a download needs (step 4.9)
- **Where:** `ZnOta.checkSpace` (`UNZIP_FACTOR = 4`, `MIN_FREE_BYTES = 50 MB`); guide-notes "When the phone is full".
- **Chosen:** download only if free space ≥ the rest of the zip + 4× the zip (unzipped files; measured ~2.9× for the
  sample) + 50 MB left for the user. Else `no_space`, nothing written, try again at the next check. Running out of
  space mid-write (ENOSPC) removes the half-written files at once.
- **Why:** the signed manifest has no unzipped size (adding one changes the signed format: not done without a
  decision), so the zip size is the base. 50 MB keeps OTPs, photos and the payment app working.
- **Risk if wrong:** too strict → phones with 50–100 MB free never update (common on 32 GB low-end phones); too loose
  → an update pushes the phone into Android's "storage full" state.
- **Other options:** a lower floor (20 MB) or a % of the disk; add the unzipped size to the manifest (exact numbers);
  delete kept older bundles first to make room before giving up.
- **Evidence:** count of `no_space` outcomes per install in telemetry, and the free space phones report (not sent
  today).
- **Reviewed 2026-11-02 (Fable, Argon):** keep the formula. Later, cheap additions: send free space with the check, and
  prune old bundles before giving up.

## 6. A downloaded bundle that can't run falls back to the APK's bundle, not the last good one (found in 4.9)
- **Where:** `ZnBundles.downloaded` ("not running X: …; running the built-in bundle"); the server's `ALREADY_DONE` in
  `tools/ota/decide.ts`.
- **Today:** if the bundle named by `current` is missing files, fails its hash check or needs a module the app lacks,
  the phone runs the APK's bundle. `current` stays as it is. The phone already saved that pointer's seq, so the
  server answers `ALREADY_DONE` and the phone stays on the APK's bundle until the channel moves to a newer pointer.
  (A *blocked* bundle is different: there the last good bundle runs and becomes `current`.)
- **Why it is like this:** this case needs a broken disk or a kill at a moment the install order should rule out
  (`current` is written last), so 4.5 kept the simplest safe answer. The phone matrix makes it on purpose
  (`killed-install`) and sees it.
- **Risk if wrong:** users on such a phone silently lose fixes that were in the last good bundle (they run the APK's
  older code) until the next release on the channel; nothing tells us, since no outcome is sent for it.
- **Other options:** (a) fall back to the last good bundle like a blocked one, and point `current` at it; (b) also
  send an outcome (`bundle_unusable`, with the reason) so it shows in telemetry; (c) drop the saved seq so the next
  check downloads the bundle again. (a) + (b) look cheap and safe; (c) risks a download loop if the cause repeats.
- **Evidence:** how often (b) would fire in a staging rollout. If it never fires, keep it as is.
- **Reviewed 2026-11-02 (Fable, Argon):** do (a) + (b) (`docs/hardening-plan.md` H.4, built 2026-11-02). A new APK that
  registers a module late would make every bundle unusable on every phone, and today only a log line shows it.

## 7. restorableSignal values come back only into the bundle that saved them (after milestone 4)
- **Where:** `ZnNav.start` (`SAVED_BUNDLE`, the running bundle's `id@sha12`); guide-notes §26.1.
- **Chosen:** when Android restores the app, screen values come back only if the same bundle runs now. If another
  bundle runs (an OTA update was installed while the app was in the background, or the watchdog rolled back), the
  screens still open again but start fresh. A dev reload and an update applied in place also start screens fresh.
- **Why:** a newer bundle may read a value differently (a renamed key, an amount in paise instead of rupees). A
  wrong value on a payment screen is worse than an empty one; this case is rare (an install, then a background kill).
- **Risk if wrong:** a user loses a typed value once in that rare case. No safety risk.
- **Other options:** (a) always hand values back and let the app check them (like `storage`, guide notes "saved
  data across updates"); (b) a version number per value (`restorableSignal("amount", "0", { version: 2 })`), kept
  only if equal.
- **Evidence:** none needed unless users report lost values after updates; (b) is a small, safe addition later.
- **Reviewed 2026-11-02 (Fable, Argon):** keep.

## 8. A phone restart never counts as a death (H.3)
- **Where:** `ZnOtaHealth.exitOf` (`docs/hardening-plan.md` H.3). Not in the plan; added while building it.
- **Chosen:** if the phone started after the pending mark, the death is ignored, whatever Android's record says.
- **Why:** every visit is now watched, not only the first seconds. With the app on screen, a flat battery leaves a
  pending mark and no exit record, which would count as an unsure death of a good bundle.
- **Risk if wrong:** a bundle that makes the whole phone restart isn't counted. That needs a phone-level failure, which
  a JS bundle can't normally cause.
- **Other options:** count it; or use `Settings.Global.BOOT_COUNT` in place of the clock sum.
- **Evidence:** `launch_crashed` with "no exit record" from the field would show what this misses.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Two small hardening steps, not urgent: save `Settings.Global.BOOT_COUNT`
  with the pending mark (the clock sum is wrong when the phone's clock jumps, and cheap phones start with a wrong date
  after a flat battery), and ask Android for the exit record by pid (`getHistoricalProcessExitReasons(pkg, pid, 1)`)
  instead of reading the last 8 records.

## 9. App state follows resume and pause, not start and stop (H.7)
- **Where:** `ZnAppState.kt`, `packages/core/src/app-state.ts`; guide-notes §29.
- **Chosen:** `"background"` means the user can't touch the app: the Activity paused. Not "the app is out of sight".
- **Why:** a see-through payment window pauses us without stopping us. With start and stop, JS would never hear that
  the user came back. React Native does the same on Android.
- **Risk if wrong:** a permission dialog, or losing focus in split screen, also reads as `background`. An app that does
  heavy work on `active` runs it after each one.
- **Other options:** a third state like iOS's `inactive` for "visible but not in front".
- **Evidence:** what the pilot's verify-on-return code needs. A third state can be added with a new host API.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Same as RN on Android.

## 10. A plugin that fails is skipped in release, not a crash (P.1)
- **Where:** `ZnPlugins.register` (`android/runtime/.../ZnPlugins.kt`); guide-notes §30.
- **Chosen:** a debug build throws at once. A release build logs the error, skips that plugin and starts. A plugin is added
  whole or not at all, so a failure after its first `r.module` leaves nothing behind.
- **Why:** a crash here happens in `Application.onCreate`, so the app can't open at all, and an OTA update can't fix it. A
  skipped plugin costs one feature. Its calls reject with `unavailable`, which JS already handles, and the OTA check
  refuses bundles that need it.
- **Risk if wrong:** an app whose core flow needs the plugin opens and then fails later, in a worse place. A payment app with
  a missing UPI plugin would show its home screen and fail at checkout. Only the log says why, until the app reports it.
- **Other options:** crash in release too (fails loud, and a crash reporter sees it); or let each plugin say it is required.
- **Evidence:** this shouldn't fire at all in a tested APK: `register` only declares things. If it ever shows up in the
  field, look at why first. A `required` flag is a small addition later.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Concern: a skipped plugin is only a logcat line. Send it to `onReport`
  (Crashlytics) too, so a failure on one phone model is seen before users fail at checkout.

## 11. A new launch is refused while a result isn't acked (P.2)
- **Where:** `ZnLaunch.Rules.refusal`; guide-notes §31.
- **Chosen:** `launched: false, reason: "unacked"`. The app must `ack` the old record before the same key launches again.
- **Why:** replacing it would lose a result in silence. That's the one thing this code exists to prevent.
- **Risk if wrong:** an app that forgets `ack` can't start a payment. It shows at once in testing, but a rare path could reach
  users.
- **Other options:** replace the record and log it; or keep a short history per key.
- **Evidence:** how often the pilot logs `unacked`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Refusing is right: a lost paid result is worse than a Pay button that
  says no. Count `unacked` in the field.

## 12. START waits for Android's answer, so `pending()` can be sync (P.2)
- **Where:** `ZnLaunch.whenSettled`, `ZnNav.startWith`.
- **Chosen:** if a launch from an earlier process may be waiting, START is held until the Activity's first resume. A marker
  file decides this with one stat, so a normal start doesn't touch storage on the main thread.
- **Why:** after a kill, Android delivers the result just before `onResume`, while JS may be building the first screen. A read
  then says `waiting`, and the restore code picks the wrong path.
- **Risk if wrong:** the first screen comes a little later on that one path. If the Activity never resumes, JS never builds
  screens, but nothing is on show then either.
- **Other options:** an async `pending()`: every restore path would have to wait, and the first screen would need a loading state.
- **Evidence:** `result-after-kill` in the phone matrix. Timing on other ROMs.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 13. Only Kotlin can open another app (P.2)
- **Changed 2026-11-08 (entry 185):** `Os.openUrl` / `Linking.openURL` now open any scheme, as in RN. Launches for a
  result stay Kotlin-only.
- **Where:** `ZnLaunch.start` has no JS form. `Os.openUrl` takes only http, https, mailto and tel.
- **Chosen:** JS calls a plugin, and the plugin builds the Intent.
- **Why:** bundles change over OTA. A stolen signing key, or a bad update, must not be able to open any app with any data.
- **Risk if wrong:** each new kind of app needs a plugin and an APK release.
- **Other options:** a generic `launch(intent)` with an allow-list in the manifest.
- **Evidence:** how many plugins end up doing nothing but one `startActivity`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (the `openUrl` part is history: see 185).

## 14. The other app's answer sits in a plain store until ack (P.2)
- **Where:** the store `zn.launch`, in `noBackupFilesDir`, excluded from backups. It holds the result's simple extras, at most 16 KB.
- **Chosen:** not encrypted, like a saved flow.
- **Why:** a UPI answer has refs and a status, no secrets, and it must be readable at once on the first screen. SecureStore is
  async and slower.
- **Risk if wrong:** some other app's result might hold something private, on a rooted phone. A plugin controls what it opens.
- **Other options:** encrypt with a Keystore key, read async; or drop the extras a plugin doesn't list.
- **Evidence:** a review of what P.3's real UPI apps and the auth plugin put in their results.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. A UPI answer has no secret in it.

## 15. Under a see-through window, a killed app can't get its result (P.2)
- **Where:** Android, not our code. Found with the mock's first window; `result-under-see-through` in the matrix.
- **What happens:** a see-through window only pauses us, so our state isn't saved yet. If the process dies then, Android drops
  the Activity. The other app's result reaches nobody, and the user lands on the launcher. The next open reads `lost`.
- **Chosen:** accept it. It's rare: Android counts the process as visible, and `am kill` refused it; the test needed `kill -9`.
  The safe path holds: the app asks its server.
- **Risk if wrong:** on a phone with hard memory pressure, a user who just paid sees the launcher. The money part is still right.
- **Other options:** save state on pause (Android gives no such hook for this); a foreground service during a payment,
  which keeps the process alive, at the cost of a notification.
- **Evidence:** how often the pilot logs `lost` right after a launch. A real UPI app does open such a window for 1 to 4 seconds
  (noted in the private app's older reference code), so the case is real, not only the mock's.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The app can't fix this; the server check is the truth.

## 16. UPI is the app's plugin, not an official one (P.3)
- **Where:** `docs/plugins.md` D7, reversed in part. The plugin lives in the app's private repo.
- **Chosen:** only one app needs it today, and building it outside this repo tests what no sample could: a real app, with its
  own host, build and plugin. It uses only public plugin APIs, so it can move here later with no change.
- **Risk if wrong:** the framework ships with no UPI plugin, and other Indian apps each write their own. The same mistakes (a
  chooser, a retry with the same id) would then repeat. The rules are in `docs/guide-notes.md` §31 for that reason.
- **Other options:** keep `@zero-native/upi` here, and the pilot only uses it.
- **Evidence:** a second app that wants UPI is the moment to move it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 17. An outside app uses a composite build and `bun link` until packages exist (P.3)
- **Where:** `docs/guide-notes.md` §34.
- **Chosen:** Gradle's `includeBuild`, and `bun link`. Framework edits show at once, the app already asks for
  `dev.zeronative:runtime`, and moving to Maven later removes one block. `:runtime` can't simply be included by path: it needs
  `:baselineprofile`, which points at `:sample`.
- **Risk if wrong:** the app's plugin versions must match the framework's by hand, and `bun link` is per computer, so a CI needs
  its own setup. Two apps on one computer share the one link.
- **Other options:** publish to a local Maven folder; npm `file:` paths, which copy, so a framework edit needs a new install.
- **Evidence:** the first CI build of the pilot.
- **Reviewed 2026-11-10 (Fable 5.2):** keep for now. `bun link` per computer is the weak part: change it when CI or a
  second developer starts.

## 18. A native screen's answer goes in the launch store (P.3b)
- **Where:** `ZnLaunch.saveScreenResult`, `ZnNav.answer`, `packages/core/src/nav.ts` `onNavResultEvent`.
- **Chosen:** the same record as another app's result, under the key `nav.<route>`, on disk before JS hears it, kept until ack. One record format, and the
  rules for a kill are already tested.
- **Risk if wrong:** `launches.pending("nav.scan")` can see these records, and a new launch under that key is refused until ack. Only a misnamed key can
  meet them.
- **Other options:** a small store of its own: more code for the same rules.
- **Evidence:** the kill case on the phone passed. A second writer of records would show the limit.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 19. `pushForResult` works only on native routes (P.3b)
- **Where:** `packages/core/src/nav.ts`. The type limits it to native routes too.
- **Chosen:** refuse a normal screen. A zn screen has no way to answer, and adding one is a new feature nobody asked for yet.
- **Risk if wrong:** a screen picker written in TSX can't use it; it must pass a callback or use a store. RN apps do that today.
- **Other options:** `nav.finish(value)` from a zn screen, later, on the same path.
- **Evidence:** a real picker screen that wants it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 20. `<NativeView>` props are one JSON string (P.4b)
- **Where:** `compiler/src/compile.ts` `nativeViewElement`.
- **Chosen:** `JSON.stringify` in a slot. A frame with no change sends nothing, as a slot compares values, and one registry prop serves all views.
- **Risk if wrong:** each change pays for the whole JSON, and the view parses it. Fine for a torch flag; poor for a prop that changes each frame.
- **Other options:** typed props per view: a registry change per plugin, which is what D3 avoids.
- **Evidence:** a view with a prop that changes per frame. It should use its module instead.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 21. Dark mode comes after the template (P.6)
- **Where:** `docs/guide-notes.md` §37, `ZnRuntime.afterMainScript`, `packages/core/src/appearance.ts`.
- **Chosen:** JS chooses colours, as in RN's `useColorScheme`. Native sends the scheme after the main script and before START, so the first screen reads it right.
- **Risk if wrong:** templates are drawn before JS fills slots, so a slot colour can show its default for a frame at cold start. On the Lava the first screen
  looked right, but a slow phone may flash. Only colours that can change at runtime can use it.
- **Other options:** light and dark values in the template, chosen natively with no JS: no flash, but a template format change and a colour token system.
- **Evidence:** the first app that ships a dark mode, on a slow phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Check a dark-mode cold start on a slow phone before any app ships dark
  mode.

## 22. Background JS has no user yet (P.5)
- **Where:** `ZnBackground.kt`, `packages/core/src/tasks.ts`.
- **Chosen:** built now, since `push` will need it. It doesn't change the start path; it adds one event, one module, a queue and a timer. The limit is enforced in
  Kotlin, so JS that hangs can't hold a task open.
- **Risk if wrong:** push may want something else: a foreground service, or a task that outlives 30 s. Only the debug provider calls it today. It adds the
  `Tasks` module to every bundle's needs, so bundles built from here need a new APK; host API 6 needs that anyway.
- **Other options:** wait for push.
- **Evidence:** the first push plugin.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (push uses it now).

## 23. `secure` ends as the closing animation starts (P.6)
- **Where:** `ZnNavHost.kt` `SecureWindow`.
- **Chosen:** the flag follows the top of the stack. On Back it clears at once, while the secure screen still slides out for about 300 ms.
- **Risk if wrong:** a screenshot in that moment can catch the sliding screen. Also, Android may apply the flag a frame after a push.
- **Other options:** keep the flag until the entry has left: more state in the host, for a small window. RN's `FLAG_SECURE` libraries set it per Activity or by hand.
- **Evidence:** a security review that asks for it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The 300 ms window is small; hold the flag until the screen has left only
  if a security review asks.

## 24. `ZnLaunch.readResult`: a plugin reads its own answer (P.3b)
- **Where:** `ZnLaunch.kt`.
- **Chosen:** a function set in `register`, keyed by launch key. **Why:** the phone hint's number is read with Play services from the Intent, not from plain extras, and after
  a kill only code run at start can be there. It runs on the main thread, so it must be quick.
- **Risk if wrong:** the 16 KB limit on extras doesn't apply to it, as the plugin is trusted code. A slow reader would stall the return from the other app.
- **Other options:** keep raw extras and parse in JS: Play services' format isn't ours to read.
- **Evidence:** the `auth` plugin on the phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 25. `zn://file` is one flat folder in the cache (P.3b)
- **Where:** `ZnHandles.kt`.
- **Chosen:** `cacheDir/zn-files`, plain names only. A bundle can't name any other path. Cache, as a picked photo is temporary.
- **Risk if wrong:** Android can clear it while a handle is still saved in JS: the image falls back to `<Image fallback>`, and an upload fails. An app that keeps a
  handle over days must copy the file.
- **Other options:** `filesDir`, with a cleanup rule. Survives, but it grows.
- **Evidence:** the first app that keeps a handle for long.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 26. `onLowMemory` doesn't clear images (P.6)
- **Where:** `ZnActivity.kt`.
- **Chosen:** dropped the plan's line. Coil's own `AndroidSystemCallbacks` clears its memory cache at trim level 40 and above (checked in the 3.6.3 bytecode). A second clear adds nothing.
- **Risk if wrong:** below level 40 the cache stays; on Android 14 those levels aren't sent anyway. A new Coil version could change it.
- **Evidence:** a memory test on a low-end phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 27. The scanner's stale window counts from the first real frame (P.4)
- **Where:** `plugins/scanner/.../ScannerRules.kt` `ScanGate`.
- **Chosen:** 500 ms from the first frame, not from mount as RN does. RN has no frame event; a camera can take a second to open, which uses up RN's whole window. After "scan again" it is 500 ms, not RN's 300.
- **Risk if wrong:** assumes the first frame we see is the stale one. A slower scan open by up to 500 ms.
- **Other options:** RN's way, from mount.
- **Evidence:** the `scanner stale frames` phone steps.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 28. CameraX 1.4.2, not the newest (P.4)
- **Where:** `plugins/scanner/android/build.gradle.kts`.
- **Chosen:** the version RN runs today. The newest, 1.6, has a new camera backend, which nobody here has tried in the field.
- **Risk if wrong:** we stay on an older line with fewer fixes for new phones.
- **Evidence:** a camera bug that a newer version fixes.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Move only for a real camera bug.

## 29. ML Kit's start provider is removed (P.4)
- **Where:** `plugins/scanner/android/src/main/AndroidManifest.xml`, `CameraSession.kt`.
- **Chosen:** `tools:node="remove"` and `MlKit.initialize` on the camera's thread. It would otherwise run in every app start, also for users who never scan.
- **Risk if wrong:** another ML Kit user in the same app must start it itself. A second `initialize` throws, so the scanner starts it once per process, and a start by another user counts.
- **Evidence:** the sample's cold start with the plugin on.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 30. The picked number stays in a plain store until read (P.3b)
- **Where:** `plugins/android-play-auth/src/index.ts`, the launch record.
- **Chosen:** a hint goes through `ZnLaunch`, so it survives a kill, and it is acked as soon as JS reads it, unlike a payment. If no screen asks after a kill, it stays until the next `phoneHint` or `clearPhoneHint`.
- **Risk if wrong:** a phone number sits unencrypted in app storage for a time. It is not a credential, and the app's private folder holds it.
- **Other options:** SecureStore for this record: a special case in `ZnLaunch`.
- **Evidence:** a security review.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 31. An OTP is never on disk (P.3b)
- **Where:** `plugins/android-play-auth`. RN writes it to its login draft.
- **Chosen:** memory only. A rebuilt screen joins by `key`; after a kill the code is gone, and the user types it. RN's receiver dies with a kill too, so only a code that came just before the kill is affected.
- **Risk if wrong:** a user who gets a kill right after the SMS retypes. The SMS is in their inbox.
- **Evidence:** a login drop report.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Right call: an OTP must never be on disk.

## 32. WebView refuses `intent:` outright (P.6)
- **Where:** `plugins/webview/.../WebViewRules.kt`.
- **Chosen:** `intent:` and `android-app:` are never opened, even if the app lists them. They can name any Activity in any app, and filtering them is a known source of bugs.
- **Risk if wrong:** a payment page that uses `intent:` for its UPI button won't work. Plain `upi:` does, but with no answer back.
- **Other options:** parse the Intent, allow only `ACTION_VIEW` to a listed package, and strip everything else.
- **Evidence:** the first payment page an app must host.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 33. WebView upload doesn't use `ZnLaunch` (P.6)
- **Where:** `plugins/webview/.../WebViewPage.kt`.
- **Chosen:** a new `activityResultRegistry` key per launch. WebView's callback is in memory, so after a kill there is no one to give the file to, and a saved record would only block the next launch: one upload would make a UPI launch answer `busy`.
- **Risk if wrong:** a kill while the picker is open loses the pick. The user picks again.
- **Evidence:** the `webview kill while the picker is open` phone step.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 34. A pushed screen destroys the WebView (P.6)
- **Where:** core's `NavDisplay`, `plugins/webview`.
- **Chosen:** accepted. Keeping it needs a change to how screens are drawn, or `WebView.saveState`, which keeps little.
- **Risk if wrong:** a page state, such as a half-filled form, is lost when the app pushes a screen on top. Use a sheet, which stays on the same screen.
- **Evidence:** an app that needs a screen over a web page.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 35. Media re-encodes every photo (P.4)
- **Where:** `plugins/media`.
- **Chosen:** decode, turn, write a new JPEG. The only way to be sure no location leaves the phone, and rotation can't be lost by a server. The limits are ours: 7 days and 256 MB in the folder, 100 MB per copy, 24 MP per decode.
- **Risk if wrong:** a PNG with see-through parts turns white, and a small photo gets a second round of JPEG loss.
- **Other options:** copy as is when the photo is small and has no EXIF.
- **Evidence:** a complaint about quality, or a PNG need.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 36. WebView pages don't load on the Lava: DuraSpeed, not our code (P.6)
- **Where:** the Lava's MediaTek ROM; `plugins/webview/`.
- **Found:** every page fails in debug and release. Android refuses to start the page's renderer: "Unable to launch app
  dev.zeronative.sample/... for service SandboxedProcessService0: process is bad". `dumpsys duraspeed suppress_list` has
  `dev.zeronative.sample` and the mock UPI app on it, even while the app is in front. Google's app, which is on DuraSpeed's
  whitelist, starts renderers fine. Turning DuraSpeed off in settings does not empty the list, and a shell launch does not either.
  The same block stopped a manifest receiver earlier (why `DebugWakeProvider` exists). `com.example.app.rc` is on the list too.
- **Wrong first guess, corrected:** I blamed `setWebContentsDebuggingEnabled` and made it opt-in. That check was false: the
  pages it "loaded" were refused before any renderer was needed. Debugging stays opt-in anyway, as in react-native-webview.
- **What puts it on, and takes it off (checked one by one, 2026-11-03):** `am force-stop` puts it on. One tap on the app's icon in
  the launcher takes it off. A start from adb doesn't take it off, even with the launcher's intent. `am kill` and a kill -9 don't put it on.
- **Fix in our tools:** the phone scripts end the app with a kill -9 (`stopApp()` in `tools/plugin-phone/helpers.ts`), not
  `am force-stop`. With that, all 13 WebView steps pass on the Lava.
- **Real users:** "Force stop" in Android's app settings, or a cleaner app, may do the same. The next open from the icon clears it,
  so a user would hit it only on a start that doesn't come from the icon (a link, a notification). Not seen yet; not tested.
  DuraSpeed's own cleaning (`ScreenOffClean: true`) is not checked either.
- **For tests:** if WebView pages stay blank on a MediaTek phone, tap the app's icon once, and don't use `am force-stop`.
- **Not the whole story:** later the same day, with the sample on the list again (after an OTA matrix run), the WebView steps passed.
  So being on the list doesn't always block the renderer; something else (time on the list, DuraSpeed's own state) matters too. The
  rule "force-stop on, icon tap off" held in every one-by-one check; the "always blank while listed" part is not proven.
- **Risk:** if real users hit it, any WebView in a ZeroBill app shows a blank page on these phones, RN or zero-native.
  The plugin already reports a renderer that is gone; a renderer that never starts gives no event yet.
- **Evidence wanted:** the same app on a non-MediaTek phone; the list after a reboot or an icon tap.
- **Reviewed 2026-11-10 (Fable 5.2):** concern: this is worked around in our test tools, not solved for users. A user
  (or a cleaner app) who force-stops the app and then opens it from a notification or a link may get blank WebViews
  and no FCM. Check on the Lava: Force stop in Settings, open by a notification tap, then load a WebView and send a
  push. RN has the same risk, so it does not block the release.

## 37. A JS hang while a background task runs: whose is it? (review fix 1, P.5)
- **Where:** `android/runtime/.../ZnRuntime.kt` `jsError`.
- **Found by the independent review:** every hang went to the OTA safety net and the top screen, also one inside a task. A task with
  over 2 s of sync work could roll back a new bundle that isn't healthy yet. That broke "a task can't block an update".
- **Chosen:** a hang counts as the task's when a task is queued or running **and** no Activity is in front: it is logged, it doesn't
  judge the bundle, and no screen is marked failed. The task ends by its own time limit. With a screen in front, it stays a screen hang.
- **Why not always the task's while one runs:** the runtime can't tell whose JS froze. A screen's hang while a task happens to run
  would then hide a real freeze the user saw, and weaken the OTA safety net. This way the rollback trigger only gets narrower.
- **Risk if wrong:** a task that freezes the UI for 2 s with the app open still fails the top screen and can roll back a new bundle.
  That is a real freeze, so it is arguably right; the guide says not to do long sync work in a task (§36).
- **Evidence wanted:** whether Hermes' time limit fires inside a task's event at all (not tested; the reviewer couldn't confirm it).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Still wanted: a test that the JS time limit fires inside a task.

## 38. RN names live in `@zero-native/core`, next to the zn names (RN basics pack)
- **Where:** `packages/core/src/index.ts` (`Alert`, `Clipboard`, `Share`, `Linking`, `Platform`, `Dimensions`, `PixelRatio`,
  `Keyboard`, `AppState`, `Vibration`, `ToastAndroid`, `NetInfo`, `useNetInfo`, `useWindowDimensions`, `createRef`).
- **Chosen (Pavan agreed):** export them from core, not from a `@zero-native/core/rn` entry point. Where a zn name already
  existed (`Os.share`, `Os.openUrl`, `toast`, `appState`, `onAppState`) it stays; the RN object sits on top of it.
- **Why:** one import line for authors; the build loads every core file anyway (compiler/src/plugin.ts), so a second
  entry point would save nothing. Nothing that existed breaks. `AppState` is now both a value and the old type name,
  which TypeScript allows; `AppStateStatus` is the RN type name.
- **Risk if wrong:** two names for one thing (`Os.share` and `Share.share`). The docs point ported code to the RN name.
- **Also:** `docs/rn-compatibility.md` §11 names ZeroBill, as asked. The leak audit wants neutral names in public docs:
  the public-repo pass must reword it ("the reference RN app").
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 39. `TextField` focus: `ref={createRef()}`, a new event kind (RN basics pack)
- **Where:** `packages/template/src/registry.ts` (`EventKind.ref = 16`, registry 10), `compiler/src/compile.ts`,
  `packages/core/src/text-field.ts`, `android/runtime/.../ZnTextField.kt`, `ZnKeyboard.kt` (v2).
- **Chosen:** `ref` is not a handler. The compiler gives it an event id; native keeps the field's FocusRequester under
  (instance, id) while it is composed; JS's `focus()` / `blur()` / `clear()` are `Keyboard` module calls with that pair,
  and native sends true / false on the same id when focus changes (for `isFocused()`). `createRef()`, not `useRef()`.
- **Why not a `focused={signal}` prop:** if the user blurs the field and the code doesn't set the signal back,
  setting it true again does nothing. A ref has no state to drift. **Why not `useRef`:** there are no hooks; a body runs
  once, so `createRef()` does the job without suggesting hooks exist.
- **Risk if wrong:** `focus()` on a field that is not composed (a lazy list row off screen) rejects `not_shown` (logged).
  `blur()` clears the window's focus, so it only acts when this field has focus.
- **Evidence wanted:** the phone check of the OTP demo (`examples/sample/src/RnBasicsLab.tsx`) on a few keyboards
  (Gboard, SwiftKey): focus from a tap on a box, auto-blur after 4 digits. Passed on the emulator's Gboard.
- **Also changed:** `onFocus` / `onBlur` (and the ref's focus events) are sent only for a real change. Compose calls
  `onFocusChanged` when a field appears and when the Activity is made again, and every untouched field sent `onBlur`.
  **Known edge:** if a field has focus and the phone turns, Compose doesn't give focus back, and no `onBlur` is sent for
  the lost focus (`isFocused()` stays true until the next change). Sending one when the field leaves composition would
  log "no handler" warnings each time a screen closes with a focused field, so it isn't done.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 40. Alert: Android's own dialog, one at a time, shown again after rotation (RN basics pack)
- **Where:** `android/runtime/.../ZnAlert.kt`, `packages/core/src/alert.ts`.
- **Chosen (Pavan agreed):** `android.app.AlertDialog` with the app's theme, as RN. Alerts queue and show one at a time.
  `ZnAlert.Host()` in `ZnNavHost` shows the first one in the live Activity; a new Activity (rotation) shows it again.
  Only a button or a cancel answers. No buttons → "OK". No Activity (push, background task) → `no_activity`, logged.
  Alerts of a replaced JS runtime are dropped through the call's cancel, not `ZnNav.generation` (the generation moves
  only after the new main script ran, so an alert from its top level would be dropped by mistake).
- **Why:** RN parity, no drawing code. **Risk if wrong:** the dialog follows the app theme, not `colorScheme()`: an app
  with a light-only theme shows a light alert in dark mode (RN does the same). An app that never shows `ZnNavHost` keeps
  alerts queued for ever.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 41. Platform, Dimensions and the keyboard come as app events, not sync constants (RN basics pack)
- **Where:** `android/runtime/.../ZnWindow.kt`, `ZnNavHost.kt` (`ReportWindow`, `ReportKeyboard`), app events 16–18
  (host API 7), `packages/core/src/platform.ts`, `dimensions.ts`, `keyboard.ts`.
- **Chosen:** DEVICE (sdk, release, model, brand, manufacturer) and a first WINDOW go right after the main script, like
  COLOR_SCHEME. Compose then sends the measured window (`LocalWindowInfo.containerSize`) and the keyboard's target height
  (`WindowInsets.imeAnimationTarget`, one event per show or hide). JS keeps them in signals.
- **Why not sync constants:** that needs a new JNI argument and a C++ global for 3 numbers. Every ZeroBill use of
  `Platform.Version` is inside a function. **Risk if wrong:** a read at a file's top level gives 0 (a warning is logged).
- **Keyboard height:** dp from the bottom of the window, so it includes the navigation bar under the keyboard. RN's
  Android number has differed between versions; ours is written in the guide. **Window:** includes the system bars
  (we draw edge to edge).
- **Evidence wanted:** split screen and font-size changes on a phone; a keyboard that changes height (emoji panel).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 42. NetInfo: Android's "validated" for `isInternetReachable`, 250 ms settle (RN basics pack)
- **Where:** `android/runtime/.../ZnNetInfo.kt`.
- **Chosen:** `isInternetReachable` = `NET_CAPABILITY_VALIDATED` (Android's own check), no HTTP probe like the library.
  Type order as the library: bluetooth > cellular > ethernet > wifi > vpn, so a VPN over Wi-Fi reads "wifi". A burst of
  callbacks sends one event 250 ms after the last one. The network is watched only while JS listens.
- **Risk if wrong:** a network Android validated may still block our API host (a firewall), and the 250 ms delay makes
  a change arrive late. For payments, still handle `FetchError` `offline` on each call; don't gate a payment on NetInfo.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Right that a payment is never gated on NetInfo.

## 43. Smaller calls in the RN basics pack
- **`Vibration` needs `VIBRATE` in the app's manifest** (Pavan agreed: same as RN). The runtime doesn't add it, so apps
  that never vibrate don't list it. Without it: `not_declared`, logged once.
- **`Linking.canOpenURL`:** the runtime's manifest gains `<queries>` for VIEW with https, http, mailto, tel (merged into
  every app). It shows no list of apps; it only lets Android answer for those 4 link kinds.
- **`Linking.getInitialURL` / `addEventListener("url")`:** read-only copies of links that already opened their route.
  RN apps route from them; here routing is built in and `onLink` refuses. Kept small on purpose.
- **`URL`:** no IDNA, so a non-ASCII host throws instead of guessing. Where Bun 1.4.4 and the standard differ (4 setter
  and backslash cases, listed in `packages/core/test/url.test.ts`), we follow the standard. 791 lines, about 5 KB gzipped.
- **`requestAnimationFrame`** is a 16 ms timer: JS doesn't draw here, and a real frame callback would cross to native
  each frame for nothing.
- **`flowStore` warning at 128 KB** in every build (JS has no "debug build" flag), once per key per run.
- **`Share.share({ url })`:** RN shares `url` only on iOS; here it is shared as the text when there is no `message`, so
  iOS-style code doesn't share nothing.
- **Not built, on purpose:** `StatusBar` (route option; `setBarStyle` later if a screen needs it), toast gravity,
  `Alert.prompt` (iOS only in RN), RN's Android-only `AppState` `focus` / `blur`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 44. Tabs live inside one screen, not as stack entries (tabs)
- **Where:** `packages/core/src/tabs.ts`, `nav.ts`, registry 11 `Tabs` (`ZnRenderer.kt` `ZnTabs`), route option `tabs`.
- **Chosen (Pavan agreed, "make sure it is ok for other app devs"):** a tabs screen is one route. `useTabs(route)` gives the
  selected tab; a native `<Tabs selected>` container draws one child; the bar is the app's JSX. Tab names are in routes.ts,
  so they are typed, links can reach them, and the selected tab survives a kill (a `restorableSignal`, key `zn.tab`).
- **Why not each tab as its own stack entry (closer to React Navigation):** it changes the core of nav: the stack's shape,
  the saved-stack format, the "top screen" rule of impressions, the error screen per entry, and iOS later. A bundle has
  one `main.hbc`, so separate tab routes would not load less JS either.
- **Cost of the choice:** tabs share their screen's `restorableSignal` keys and its one `useImpressions`. A tab can't be
  pushed as a screen of its own. Both are written in guide notes §40.
- **Risk if wrong:** an app that needs a stack inside each tab (Instagram-style) can't have it. Today screens pushed from
  a tab cover the whole screen, bar too, which is what ZeroBill does.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 45. A hidden tab is not drawn; its state is kept (tabs)
- **Where:** `ZnRenderer.kt` `ZnTabs`.
- **Chosen:** only the selected child is composed. The others keep their instances (JS state, slot values) and their
  Compose saved state (scroll positions) through a `SaveableStateHolder`. React Navigation's `freezeOnBlur`.
- **Why not keep every visited tab composed and just hide it:** a switch back would be a little faster, but every hidden
  tab would recompose when its data arrives (four HTTP answers at start) and keep its memory. Measured cost of a switch
  back: see docs/startup-and-performance.md (tabs rows).
- **Risk if wrong:** a `NativeView` in a hidden tab is made again on return (a WebView reloads). Documented as a "don't".
- **Default lazy** (Pavan agreed): a tab is built on first show; `preload: true` builds all at start.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 46. Back on the only screen goes to JS only when asked (NAV BACK_WANTED, host API 8; widened by entry 161)
- **Where:** `nav.ts` `setBackWanted`, `ZnNav.backWanted`, `ZnNavHost` (a `BackHandler` when the stack has one screen).
- **Chosen:** tabs tell native "send me Back" only while a tab other than the first is shown. Otherwise the system takes
  Back on the last screen at once, as before.
- **Why not ask JS on every last-screen Back:** Android 14's predictive "back to home" animation needs to know ahead that
  the app won't handle Back. A handler that is always on would turn that animation off for every app.
- **Also changed:** `useBack` can now be called in any part of a screen (it finds its screen through the owner, like
  `restorableSignal`), and a screen can have several handlers: the newest is asked first. Before, a second `useBack` in a
  screen replaced the first. No sample or test relied on that.
- **Risk if wrong:** a `useBack` on a root screen's first tab is still not asked (the system takes Back). Same as before.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 47. A link to a tabs screen in the stack goes back to it (tabs)
- **Where:** `nav.ts` `onOpenLink` / `tabHostFor`.
- **Chosen (Pavan agreed):** if a screen of the link's route is in the stack and its own params match the link's, the
  screens above it close and the link's tab is selected. Otherwise the route is pushed as before. `onLink` decides first.
- **Why:** React Navigation's `navigate` does the same, and a second home screen on the stack would be a bug.
- **Risk if wrong:** a link during a payment would close the payment screen. Apps must refuse links in `onLink` while a
  payment is open (guide notes §40 says so).
- **Also changed (host API 8):** a cold link that matches the start route itself now gives its params to the start screen
  (before, they were dropped and `onLink` was never asked). Refused, the start screen opens without them.
- **Reviewed 2026-11-10 (Fable 5.2):** concern: closing the screens above on a link is risky when one of them is a
  payment. Today only the app's `onLink` stops it. Safer default: core refuses the stack change by itself while a
  launch waits for its result (`ZnLaunch.waitingHere`) or updates are held. Check that ZeroBill's `onLink` refuses
  during a payment.

## 48. `useFocus` and `tabs.onFocus` (tabs)
- **Where:** `nav.ts` `useFocus`, `watchFocus`; `tabs.ts` `onFocus`.
- **Chosen (Pavan agreed):** focus = the screen is on top of the stack (and, in a tab, the tab is selected). It is
  computed in JS from the stack; nothing new from native. The returned function runs on blur, like `useFocusEffect`.
- **Why:** ZeroBill reloads a tab's data on focus, so the cashback balance is fresh after a payment.
- **Not done:** focus does not follow the app going to the background (React Navigation doesn't either). Use `onAppState`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 49. Pull to refresh: drawn on the list itself, Android's look, a 1 second wait for JS (registry 12)
- **Where:** `android/runtime/.../ZnPullRefresh.kt`, `ZnRenderer.kt` (vertical `Scroll`, `ZnLazyList`),
  `compiler/src/compile.ts` `refreshControl()`.
- **Chosen:**
  - Compose foundation only. The pull is the scroll left over at the top (a `NestedScrollConnection`). The disc is
    drawn with `drawWithContent` on the Scroll's / LazyColumn's own modifier chain, not in a wrapper `Box`, so the
    layout rules (flex, stretch) stay exactly as before. The disc's position is read only while drawing (no
    recomposition during a pull); `refreshing` is read in a `snapshotFlow`, so a change doesn't recompose the list.
  - Android's look: the content doesn't move, a disc slides over it. Line 80 dp, the disc moves at half the finger's
    speed, past the line at half again, up to 120 dp. Like material3's numbers, drawn by hand (no material shadow:
    two faint rings).
  - Controlled (ARCHITECTURE §9.7): a release past the line sends `onRefresh` and shows the spinner at once; then
    `refreshing` decides. If JS doesn't set `refreshing` to true within **1 second**, the spinner goes away.
  - A pull only starts while the spinner is hidden; a fling that ends a pull is eaten (the content doesn't jump).
  - React Native's `refreshControl={<RefreshControl .../>}` is turned into the flat props by the compiler (Pavan: do it if
    easy). It must be written inside the prop: RN code that keeps it in a variable needs a small edit.
- **Why:** a wrapper box would change how a `flex: 1` list is measured, and material3 would add ~1 MB and a second
  design system. The wait lets a refresh that never sets `refreshing` still end cleanly.
- **Risk if wrong:** a JS thread blocked for over 1 second (a long GC pause) after a pull makes the spinner go away and
  come back when `refreshing` arrives. A sync `onRefresh` that sets true and false in the same turn shows the spinner
  for 1 second. iOS: SwiftUI's `.refreshable` moves the content; it maps as "send onRefresh, then await `refreshing`
  false" [check when iOS starts].
- **Not done:** `progressViewOffset` (where the disc rests, for a header drawn over the list), `size`, `enabled`. Add
  when a screen needs them.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 50. SVG is compiled at build time and drawn by our own small interpreter (SVG design, not built)
- **Where:** `docs/svg.md` §3, §5, §6, §8.
- **Chosen:** the compiler reads `.svg` files and inline `<Svg>` at bundle build time, checks them against a fixed subset, and writes
  compact draw data. The phone draws it with Compose `DrawScope` calls (paths, strokes, gradient shaders, clips, layers). No XML on the
  phone, no SVG library. Text, images, patterns, filters, non-trivial masks and SMIL fail the build with a hint.
- **Why:** OTA needs data, not APK resources (rules out VectorDrawable); parsing XML on the phone costs cold start and a library
  (AndroidSVG); Compose's `ImageVector` has no group opacity, dashes or gradient matrix, and keeps a bitmap per instance. ZeroBill's 27 SVG
  files and 13 inline SVGs use nothing outside the subset except one pattern and one Figma mask (which the compiler turns into a clip).
- **Risk if wrong:** our drawing differs from browsers in a corner case (stroke joins under skew, gradient spread, clip smoothness on old
  Android), or authors hit build errors for exports we refuse. A library would cover more features for free.
- **Other options:** AndroidSVG at runtime (more features, ~100+ KB, parse per start); a WebView (no); bitmaps exported at build time
  (lose runtime colours and animation).
- **Evidence wanted:** a side-by-side check of real SVGs (S.4, S.5 in `docs/svg.md`), and how many real files fail the build.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 51. SVG part overrides are one `parts` prop, grouped by part (SVG design, not built)
- **Where:** `docs/svg.md` §4.3.
- **Chosen:** `<Logo parts={{ ring: { fill: brand() }, dot: { opacity: 0.4 } }} />`. Each value is a slot when it changes at runtime; the
  compiler writes one `SvgPart` template node per part. A part's `fill` / `stroke` replaces the paint of every shape inside it.
- **Why:** phase 2 adds per-part `animate`, which belongs next to the part's values; one prop can later be typed per file; no new child
  rules in JSX.
- **Risk if wrong:** a nested object prop is new in zn (only `<NativeView props>` is close). The lead session's first idea,
  `fill={{ ring: brand }}`, is shorter for one colour.
- **Other options:** per-attribute maps (`fill={{ ring }}`, `opacity={{ dot }}`); `<Part id="ring" fill={...} animate={...} />` children
  (reuses the existing `style` / `animate` props exactly, but part names can't be typed and children get special rules).
- **Evidence wanted:** how screens look after porting the RN app's 13 inline SVG files.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 52. SVG draw data lives in the template file, not in its own file (SVG design, not built)
- **Where:** `docs/svg.md` §6.1, §7.
- **Chosen:** the draw data is an ASCII string prop of the `Svg` node in `main.zn.ui`. The template writer stores each distinct string
  once, and the phone parses an SVG only when it is first drawn (cached per string, shared by all instances).
- **Why:** no change to the template format, bundle files, bundle loading, OTA checks or signing; an older app never meets a new file.
  Pavan's wish that the `.svg` "exists in the output and is attached where it's used" holds: one copy per bundle, used by every node.
- **Risk if wrong:** template reading decodes all SVG strings at cold start (estimated a fraction of a ms per 100 KB, not measured);
  choosing an SVG by a runtime value would have to send the whole string through the bridge, so phase 1 offers only ternaries.
- **Other options:** a `main.zn.svg` pack file, read with the templates and indexed by number (cheap runtime choice, but a new bundle
  file that `ZnBundles`, OTA bundles and the start path must handle); binary data in the template (~30 % smaller, needs a new value kind).
- **Evidence wanted:** `main.zn.ui` size and template read time with the lab screen (S.6), and whether real apps need runtime choice.
- **Update (built, 2026-11-03):** the "~30 % smaller binary" number was a guess for the first format (absolute cubics). The built format
  writes paths as SVG path text (entry 53), which is already compact; a binary form would now save much less.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 53. SVG paths are written as minified SVG path text, arcs kept (SVG phase 1, built)
- **Where:** `docs/svg.md` §6.1, §14; `compiler/src/svg-data.ts` (`writePath`); `ZnSvg.kt` reads paths with Compose's `PathParser`.
- **Chosen:** each path is SVG path data (`M9.55 15.15l8.47-8.47q.3-.3.7-.3`), relative or absolute per command (whichever is shorter),
  with `Q`, `T`, `S`, `H`, `V` and `A` kept. Arcs become cubics only when a transform changes their shape. Numbers are rounded to
  1/2,000 of the viewBox's larger side, and relative steps are taken between rounded points, so rounding never adds up.
- **Why:** the first version (absolute `M L C Z` only, as the design said) made draw data bigger than the source: 162 KB of RN assets
  became 190 KB, icons ~1.2 KB each. Path text: 180 KB → 112 KB, icons ~450 B. Compose's `PathParser` (already used by `Icon`) reads it,
  so the phone code stayed small.
- **Risk if wrong:** the phone depends on `PathParser`'s reading of minified paths (it is lenient: a bad path may draw wrong rather than
  fail); the iOS renderer later needs its own path reader with arcs. A rounding error near a sharp corner at 1/2,000 (0.012 dp on a
  24 dp icon) is far below a pixel.
- **Other options:** absolute cubics (simplest reader, biggest data); a binary path form (smaller, new value kind in the template format).
- **Evidence wanted:** the lab screen on the Lava next to the source SVGs. The browser side-by-side check of 39 files (draw data turned back
  into SVG) showed no strong pixel differences. **Update:** the lab looks right on the Lava (debug and release).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 54. A big SVG is still parsed on the main thread at its first draw (SVG phase 1, measured on the Lava)
- **Where:** `docs/svg.md` §13, §14; `ZnSvgCache.get` in `ZnSvg.kt`.
- **Chosen:** no change. Each distinct SVG is parsed when it is first drawn, on the main thread, and cached.
- **Measured:** a 23 KB SVG (~400 shapes) parses in 6.3–7.3 ms right after an adb install (no AOT code), 1.4–1.5 ms after
  `compile -m speed`. Icons: 0.13–0.5 ms, then 0.03–0.1 ms. The design said: move parsing off the main thread above ~4 ms.
- **Why not now:** the slow case is uncompiled code, which hits every zn screen the same way, not only SVG; real apps have few SVGs that
  big (the largest RN asset is 30 KB of XML, about 20 KB of draw data); and a background parse needs a "not ready yet" frame, which can
  flash. The bigger win for all screens would be a baseline profile for the runtime (none exists today).
- **Risk if wrong:** one dropped frame (90 Hz: 11 ms budget) the first time a big illustration shows after an install or update.
- **Other options:** parse every SVG of the bundle on the I/O thread after the first frame; a baseline profile with the SVG reader and
  Compose's `PathParser` in it.
- **Evidence wanted:** first-draw time of a real big illustration on a Play-installed build (cloud profiles), and on a slower phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (71 added the background read).

## 55. `repeat` counts all plays, not extra ones (motion, registry 11)
- **Where:** `docs/svg.md` §9; `timing()` in `compiler/src/compile.ts`; `motionAt` in `ZnAnimation.kt`.
- **Chosen:** `repeat: 2` plays twice in all; `"forever"` loops. Same as CSS `animation-iteration-count`, Compose `repeatable(iterations)`,
  RN `Animated.loop({ iterations })` and Reanimated `withRepeat(x, n)`.
- **Why:** authors coming from any of these get what they expect. The word "repeat" alone could mean "play again n times" (n + 1 in all).
- **Risk if wrong:** an author who reads it as extra plays sees one play fewer. `repeat: 0` and `1` would mean the same, so `0` is a build
  error that names the rule.
- **Other options:** `iterations` as the name (clearer, longer); `repeat` as extra plays (like GSAP).
- **Evidence wanted:** what authors write first in the lab and in ZeroBill screens; any confusion in review.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 56. `paused` and `replay` are element props, not timing options (motion, registry 11)
- **Where:** `docs/svg.md` §9; `Base` in `packages/ui/src/index.ts`; `znMotionInputs` in `ZnAnimation.kt`.
- **Chosen:** `<Box paused={p()} replay={n()} animate={...} />`. They change at runtime (slots). The timing inside `animate` stays build-time.
  The approved plan listed `paused` with the timing options; it moved while building.
- **Why:** `animate` is folded at build time into one string. A runtime `paused` inside it would need a runtime timing, a new value kind.
  As element props they are plain slots, and one `paused` covers every looping prop of the element (CSS `animation-play-state` works the same).
- **Risk if wrong:** no way to pause one prop of an element while another loops. Rare; split the element in two.
- **Other options:** a runtime `animate`; a `paused` per prop (`animate={{ rotate: { ..., paused } }}`) compiled to a slot per prop.
- **Evidence wanted:** a real screen that needs per-prop pause.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 57. A new registry entry kind, `format`, for new forms inside a string value (motion, registry 11)
- **Where:** `Formats` in `packages/template/src/registry.ts`; the check in `writer.ts`; `registry.lock.json` (`format:timing.motion`).
- **Chosen:** the `~` options in a timing string (`95=t1000e3~f0~r-1`) are a "format" added in registry 11. The writer raises the
  bundle's registry to 11 only when a value uses them; an old-style `animate` still asks for the old registry.
- **Why:** an older app reads `t1000e3~f0~r-1` as a plain 1 s tween with the default easing (checked in its parser: `"3~f0~r-1"` is not a
  number, so the easing falls back to 0) that plays only on a value change. A spinner would never turn.
  Raising the registry makes the older app refuse the bundle, as for any new prop, instead of drawing it wrong. Bundles without loops
  still run on old apps.
- **Risk if wrong:** a future string form that forgets to add a `Formats` entry would slip past the check. The lock file lists the kind, so
  `gen:registry` shows it in review.
- **Other options:** a new prop (`animateMotion`) for the new form; always raising the registry for any `animate`.
- **Evidence wanted:** none; review the idea once.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 58. SVG moved from registry 10 to 11 (motion, 2026-11-03)
- **Where:** `packages/template/src/registry.ts` (history comment), `registry.lock.json`, `Registry.kt`; `docs/svg.md` §7.
- **Chosen:** main took registry 10 for the RN basics `TextField` `ref` (event id 16). The SVG branch's entries are now in 11. The ids did
  not change and do not clash with main's.
- **Why:** the version must only grow, and main already shipped 10 in its history.
- **Risk if wrong:** none for users (nothing shipped with SVG yet). When this branch merges main, `registry.ts`, `registry.lock.json` and
  `Registry.kt` conflict; keep both sides' entries, then run `bun run gen:registry`.
- **Other options:** none useful.
- **Evidence wanted:** a clean `gen:registry` and registry test after the merge.
- **Merged main (2026-11-03):** done as written: event `ref` (16, since 10) and the SVG entries (since 11) are both in the lock; no id is
  used twice. The RN basics pack had also taken second-opinions 38–43 and guide §39, so the SVG entries moved to 44–56 and the SVG guide
  section to §40, with every link fixed.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 59. Animated .svg files: geometry becomes a scale and a move (S.14, built)
- **Where:** `docs/svg.md` §15; `motionParts` in `compiler/src/svg-anim.ts`.
- **Chosen:** SMIL / CSS changes to `cx`, `cy`, `r`, `rx`, `ry`, `x`, `y`, `width`, `height` on a circle, ellipse or rect with no stroke become
  the part's scale and translate around the shape's centre. A size that starts at 0 is baked at its largest and scaled down. The same
  change on a stroked shape fails the build (the stroke would grow with it).
- **Why:** for a filled shape it is exact, and it needs no new runtime feature: the phone already moves parts. 44 of the 104 corpus files
  animate geometry this way (bars, dots, pulses).
- **Risk if wrong:** a shape with rounded corners (`rx` on a rect) whose width animates gets its corners stretched too; the corpus
  has none. A size baked at its largest is drawn at that precision, so a tiny-to-huge pulse may look slightly soft at its smallest.
- **Other options:** real geometry animation (the phone rebuilds the circle / rect path each frame): exact for strokes and corners,
  but a new draw-data form and runtime code.
- **Evidence wanted:** files that people actually bring with stroked growing shapes (`puff`, `ball-triangle` in the corpus).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 60. SMIL begin chains are solved at build time into one cycle (S.14, built)
- **Where:** `solveBegins`, `smilTiming`, `mergeSame` in `compiler/src/svg-anim.ts`.
- **Chosen:** every SMIL start time over the first 120 s is worked out (offsets, `x.begin`, `x.end`, restarts). A series that repeats
  evenly becomes one loop: period P, its first start as `delay`, and the wait as a hold inside the cycle. Several animations of one
  attribute merge by SMIL's rule (the one that started last sets the value).
- **Why:** 24 of the 104 corpus files use chains; the phone has no SMIL clock and needs none.
- **Risk if wrong:** a chain whose first round differs from the rest shows the steady cycle from the start; before an animation's
  first start, the phone shows its first keyframe, where SMIL shows the attribute's base value (the same in every corpus file).
  A chain that never settles fails the build.
- **Other options:** a small SMIL timeline engine on the phone (exact, more runtime code, per-frame work).
- **Evidence wanted:** a loader that looks wrong in the lab next to the browser.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 61. Third-party SVG files live in the repo as test fixtures (S.14)
- **Where:** `compiler/test/fixtures/animated-svg/` (104 files, with each set's MIT licence), `examples/sample/src/svg/loaders/` (6).
- **Chosen:** keep unchanged copies with their licence files and a README naming source and commit, so the corpus test runs offline
  and lists each refused file by name. The sample's six copies only add `fill="currentColor"`.
- **Why:** Pavan asked for the corpus "as tests"; MIT allows copies with the notice kept.
- **Risk if wrong:** the public repo later carries third-party files; they must keep the licence files (they do).
- **Other options:** fetch the corpus in CI (network in tests), or our own handmade SVGs only (misses what real files do).
- **Evidence wanted:** a licence check before the public repo.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Do the licence check before the public repo.

## 62. One easing per keyframe segment, and a step easing, in the timing format (S.14, registry 11)
- **Where:** the `z` option in `ZnTiming` (`android/runtime/.../ZnAnimation.kt`), `encode` in `compiler/src/svg-anim.ts`.
- **Chosen:** `~z<seg:seg>`, one easing per segment between keyframes (`3` linear, `5` step, `4,x1,y1,x2,y2` a curve).
  Easing id 5 is a new step (holds the start value, jumps at the end). `fill-opacity` / `stroke-opacity` go into the colour's
  alpha, not the part's opacity.
- **Why:** SMIL `keySplines` and CSS per-keyframe timing need it (16 corpus files), and `calcMode="discrete"` / `step-end`
  need a step. Registry 11 is not shipped yet, so it is a free change to the format (entry 57). A fill-only fade must not fade the stroke.
- **Risk if wrong:** a phone on an older runtime reading a newer template ignores `z` (unknown options are skipped) and plays
  every segment with one easing: a wrong curve, not a crash.
- **Other options:** split each segment into its own sub-animation (many more parts), or bake the curve into many keyframes (big strings).
- **Evidence wanted:** none before shipping; the lab's Ring and Bars loaders use it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 63. SVG phase 3 is registry 12, though 11 has not shipped (2026-11-03)
- **Where:** `packages/template/src/registry.ts` (ids 192–196), `registry.lock.json`, `Registry.kt`; `docs/svg.md` §7.
- **Chosen:** raise to 12, as `docs/adding-components.md` §1 says (once per step). `gen:registry` refuses new entries at a
  version the lock already has.
- **Why:** the rule keeps every entry's version right without anyone remembering which versions shipped.
- **Risk if wrong:** none for users. Bundles that use the new props ask for 12; the rest still ask for 11 or less.
- **Other options:** hand-edit the lock to add them to 11 (fewer numbers, but breaks the rule the tests check).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 64. One animated dash becomes trims, cut at the line's ends (phase 3, built)
- **Where:** `bakeStroke` and `clampSplit` in `compiler/src/svg-anim.ts`; `docs/svg.md` §16.
- **Chosen:** when every keyframe has one dash and a gap at least as long as the line (and the offset keeps other dashes
  away), the visible piece is `[-offset, dash - offset]` along the line, clamped to it. That becomes `trimStart` /
  `trimEnd` with no `trimOffset` (trims wrap round; SVG dashes don't). Segments are split where a clamped end reaches the
  line's end, with the easing split too, so it stays exact. The shape is then drawn solid.
- **Why:** it is the trick nearly every "ring" and "draw the line" file uses, and trims already exist on the phone.
- **Risk if wrong:** a line of several pieces (two `M`s) dashes differently in SVG: it falls to the other mode or fails.
  The length is measured in small steps (64 per curve), so the fractions can differ from the phone's own measure by
  about 0.01 %.
- **Other options:** real dash animation on the phone for every pattern (more runtime work per frame).
- **Evidence wanted:** a file with a moving multi-dash pattern that people want; then `dashOffset` plus animated dash
  lengths.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 65. Morphs are mixed number by number in one cubic form (phase 3, built)
- **Where:** `cubicForm` in `compiler/src/svg-anim.ts`; `ZnSvgMorph` in `ZnSvg.kt`.
- **Chosen:** every keyframe is written as M / C / Z (lines and arcs become cubics, exactly), and keyframes must have the
  same commands. The part's `morphAt` (an ordinary animated number) says where it is; -1 is the shape's own `d`.
- **Why:** SMIL itself only morphs paths with the same structure, and this needs no path matching on the phone. Reusing
  the timing system gives easing, repeat, pause and replay for free.
- **Risk if wrong:** files whose keyframes only match after a smarter conversion (a line in one, an arc in another, with
  different cubic counts) fail at build. Flubber-style matching would cover them, at a cost.
- **Other options:** resample both paths to the same number of points at build time (works on any pair, not exact).
- **Evidence wanted:** real files that fail with "the paths of this morph don't match".
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 66. Part name types are generated files next to each .svg, not committed (phase 3, built)
- **Where:** `writeSvgTypes` in `compiler/src/compile.ts`; `.gitignore`; the sample's tsconfig.
- **Chosen:** `logo.d.svg.ts` beside `logo.svg`, written when a TSX file imports it (only when it changes), and ignored by
  git. TypeScript's `allowArbitraryExtensions` picks it up before the `*.svg` wildcard.
- **Why:** autocomplete and typo errors in the editor with no build step of their own. Without the file the old loose
  type still works, so a fresh clone type-checks.
- **Risk if wrong:** files in source folders surprise people; an app that forgets the tsconfig flag gets no types (no harm).
  A stale file after a part is renamed fixes itself on the next build.
- **Other options:** one generated `svg-types.d.ts` per app (needs a module name per file); commit the files.
- **Evidence wanted:** Pavan's view on files in source folders.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 67. A non-scaling stroke is a negative width in the draw data (phase 3, built)
- **Where:** `svg.ts` shape(), `svg-data.ts` writer, `ZnSvgReader.strokeSpec` and `strokeFor` in `ZnSvg.kt`.
- **Chosen:** no new token in format v1: a negative width means "that many dp". The phone divides by the scale in force
  (viewBox to screen, the shape's matrix, the parts' scales) each draw.
- **Why:** smallest change, and the format had not shipped. Dashes on such a stroke fail at build, because their lengths
  would need the same rule.
- **Risk if wrong:** a part that scales a group non-uniformly uses its average scale. An older reader refuses the
  negative width, so the draw data is a new form: the registry `format` "svg.nonScaling" (since 12) makes a bundle that
  has one ask for registry 12, also for a static file (found while writing this entry; test in `registry.test.ts`).
- **Other options:** a flag token after the stroke, or a new format version Z2.
- **Evidence wanted:** none more.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 68. `begin="click"` starts on a tap anywhere on the Svg (phase 4, built)
- **Where:** `solveBegins` in `compiler/src/svg-anim.ts` (the `~w` timing option); `ZnSvg` composable (`pointerInput`)
  and `znMotion` in `ZnAnimation.kt`; `docs/svg.md` §17.
- **Chosen:** a browser starts a `click` animation when the named element is clicked. We start it on a tap anywhere on the
  `<Svg>` node, and each tap starts it again. The tap is counted, not consumed, so a `Pressable` around it still works.
  A tap mixed with a time (`begin="click;2s"`) fails at build.
- **Why:** Pavan: "follow the industry standard". Lottie and Rive start on a tap of the whole view; small icons are too
  small to hit one shape inside them. Hit-testing shapes on the phone would need a path-contains check per tap.
- **Risk if wrong:** a file with two click targets (two buttons in one SVG) plays both on any tap. Rare in icon and
  loader files; the build could refuse files with two different click sources.
- **Other options:** hit-test the clicked element's shape; refuse `click` and ask for `replay`.
- **Evidence wanted:** a real file with more than one click target.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 69. Filters below Android 12 draw a plain shadow, not a blur (phase 4, built)
- **Where:** `ZnSvgEffects.drawFiltered`; the shadow list at the end of each "FL" in `svg-data.ts`; `docs/svg.md` §17.
- **Chosen:** Android 12+ runs the filter as a `RenderEffect`. Older phones draw the group without the filter, under the
  plain drop shadows the compiler found in it (`BlurMaskFilter`, Android 9+). A blur alone draws sharp.
- **Why:** Pavan: "your call". There is no filter engine before 12. A software blur of a bitmap per frame is too slow on
  the low-end phones we target; a missing shadow looks fine, a slow list doesn't.
- **Risk if wrong:** a design that needs the blur to read (frosted glass with text on it) looks different on Android
  9–11 (how many ZeroBill users have those is not known yet).
- **Other options:** blur once into a cached bitmap (fine for still pictures, not for moving ones); refuse filters below 12.
- **Evidence wanted:** the lab on an Android 9–11 phone or emulator; share of such phones among ZeroBill users.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. A missing blur is better than a slow list.

## 70. Small calls in the animated import (phase 4, built)
- **Where:** `compiler/src/svg-anim.ts` (`motionTrack`, `cssMotion`, `mediaApplies`, `resolveVars`, the begin hold).
- **Chosen:**
  - `calcMode="linear"` on a motion path moves at an even speed, like `paced`. Browsers do the same for a path.
  - CSS `offset-path` coordinates are read in the parent's space (the element's own transform is not applied first).
  - `@media (prefers-reduced-motion: reduce)` rules are skipped: "Remove animations" already shows the rest values.
  - A loop with a delay shows its first keyframe during the delay; only a single play gets the base value first.
  - Custom property names are read in lower case.
- **Why:** each one matches what loader files on the web need, and keeps the phone side simple.
- **Risk if wrong:** a file drawn slightly differently from Chrome (a wrong pose for the delay, a `--Name` and `--name`
  that clash). None of the 182 corpus files hit them.
- **Other options:** a base hold in every loop (one more keyframe per loop); case-kept names.
- **Evidence wanted:** a real file where Chrome and the phone differ.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 71. Big SVGs are read in the background after the first frame, from 8 KB (phase 4, built)
- **Where:** `ZnSvgCache.prefetch` / `bigOf` in `ZnSvg.kt`, set in `ZnTemplates.templatesOf`; `docs/svg.md` §13, §17.
- **Chosen:** at load, the file's draw data strings of 8 KB or more are listed. After the first frame a background
  thread reads them one at a time and hands each to the main thread. A draw before that still reads on the main thread.
- **Why:** Pavan: "your call". The measured cost was 6–7 ms for a 23 KB SVG on a fresh install (§13). Reading before the
  first frame would slow every cold start; small SVGs cost less than the thread hop.
- **Risk if wrong:** a bundle with many big SVGs keeps one background core busy for a few frames after start. Memory:
  every big SVG in the file is kept parsed, also ones the user never opens.
- **Other options:** read on first composition (not first draw) in the background and draw nothing until ready; a lower
  or higher limit.
- **Evidence wanted:** a startup trace on the Lava with a real bundle that has big SVGs.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 72. A non-scaling stroke is drawn in screen space only when the scale is uneven (phase 4, built)
- **Where:** `screenStroke` / `strokePath` in `ZnSvg.kt`; `docs/svg.md` §17 (known limit 4).
- **Chosen:** when the matrix from the shape to the screen is a plain scale plus a turn, the old way stays (width divided
  by the scale). Otherwise the path is moved into screen space and stroked there at its dp width. Not inside a filter's
  own drawing, a mask's content or a pattern tile (they keep the average scale).
- **Why:** it is what the browser does, and the common case pays nothing extra.
- **Risk if wrong:** a stretched chart line inside a filtered or masked group is a little thicker or thinner on one axis.
- **Other options:** always draw non-scaling strokes in screen space (one more path transform per stroke per frame).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 73. All SVG at registry 13 after main took 11 and 12 (merge, 2026-11-03)
- **Where:** `packages/template/src/registry.ts` (`Added`, the version comment), `registry.lock.json`, `Registry.kt`;
  `docs/svg.md` §7; this file's entries 50–72 (were 44–66).
- **Chosen:** SVG phases 1–4 were built as registry 11, 12 and 13 on their branch. Main took 11 (Tabs) and 12 (pull to
  refresh) first. Every SVG entry now says 13: components, props, dynamic props and the formats "timing.motion",
  "svg.nonScaling", "svg.effects", "timing.tap". Pavan's call, the parent session agreed.
- **Why:** none of 11–13 had shipped outside the sample, so one number is simplest. A bundle with any SVG or any
  "~" timing asks for 13.
- **Risk if wrong:** none for users. "timing.motion" (loops, keyframes on every element, not only SVG) now needs 13,
  so a non-SVG bundle that uses a loop also asks for 13. That is the same app, as nothing between 11 and 13 shipped.
- **Other options:** 13, 14 and 15, one per phase (keeps the phase history in the numbers).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 74. An element with no handlers lets taps through, except an absolute layer (RN props pack 2, built)
- **Where:** `android/runtime/src/main/java/dev/zeronative/runtime/ZnTouch.kt` (`znBlockTouches`), `ZnRenderer.kt`
  (`ZnNode`), `ZnTemplate.kt` (`absoluteLayer`); guide-notes §43.
- **Pavan decided (2026-11-04): option B, scoped.** An absolute `Box` / `Column` / `Row` / `Stack` with a background or
  children stops taps without `pointerEvents`, as an RN view does: that is the "busy layer" case. Everything else keeps
  Compose's rule (a tap goes past an element that has no handler). Runtime only, no registry change; parents (a
  `Pressable` around a badge) still get the tap. The rest of this entry is the first build, kept for the record.
- **Chosen at first:** zn keeps Compose's rule: a tap goes past an element that has no handler to the one under it. Written
  `pointerEvents="auto"` or `"box-only"`, an element stops taps, as every RN view does. `"none"` / `"box-none"` as in RN.
- **Why:** making every element stop taps (RN's rule) changes how every zn screen built so far behaves, a big change
  for one pack. Ported RN code mostly writes `pointerEvents="none"` on overlays, which works either way.
- **Risk if wrong:** a ported RN "busy layer" (a see-through `View` over the screen during a payment, with no
  `pointerEvents`) stops taps in RN but not in zn: a second tap on Pay can get through. The guide says to write
  `pointerEvents="auto"` there. **This is the one I'd most like Pavan to decide.**
- **Other options:** RN's rule for all `Stack` children (overlapping is only possible there), behind a registry
  version; or a compile warning for an absolute full-size child with no `pointerEvents`.
- **Evidence wanted:** how many ZeroBill overlays rely on RN's blocking (a grep for absolute `View`s over pressables).
- **Reviewed 2026-11-10 (Fable 5.2):** keep (Pavan's option B).

## 75. hitSlop is Compose's minimum touch size, not touchBoundsExpansion (RN props pack 2, built)
- **Where:** `ZnTouch.kt` (`WithHitSlop`).
- **Chosen:** the Pressable's minimum touch size becomes its size plus the slop on each side, through a
  `ViewConfiguration` for that element. Each axis takes its larger side's slop on both sides.
- **Why:** Compose 1.12's `touchBoundsExpansion` only works for a stylus (its hit test checks the pointer type; tested
  on the emulator: a finger tap outside got nothing). The minimum touch size is the only way a finger may hit outside.
- **Risk if wrong:** a tap in the slop loses to another tappable element right under the finger, where RN would give it
  to the one on top. Uneven slops (`{ left: 4, right: 20 }`) reach 20 on both sides.
- **Other options:** a bigger invisible touch box drawn over the element (changes layout); our own hit test.
- **Evidence wanted:** a phone check of small icon buttons near other buttons in a ported screen.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 76. The iOS shadow keys are dropped, not drawn (RN props pack 2, built)
- **Where:** `compiler/src/compile.ts` (`IGNORED_STYLE_KEYS`).
- **Chosen:** `shadowOffset`, `shadowOpacity`, `shadowRadius` are accepted and dropped, as RN on Android does.
- **Why:** "same as RN" (Pavan): ZeroBill's Android app shows only the `elevation` shadow today, so a port looks the
  same. Compose 1.12 has `dropShadow` (offset, radius, opacity) if we ever want iOS-like shadows.
- **Risk if wrong:** a designer who tuned shadows on iOS sees none of that on Android (as in the RN app).
- **Other options:** draw them with `dropShadow` when they are set (a visible change from the RN app).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 77. StatusBar backgroundColor is drawn by zn, per screen (RN props pack 2, built)
- **Where:** `ZnSystemBars.kt`, `ZnNavHost.kt` (`barStrips`, `BarIcons`).
- **Chosen:** `<StatusBar>` / `<NavigationBar>` belong to their screen (the screen entry they are drawn in, also from a
  Modal or Sheet window). The top screen's merged values set the icons and `hidden`; each screen draws its own colour
  strips behind the bars, under its content. With a navigation bar colour, Android's own scrim is turned off.
- **Why:** Android 15+ (we target 36) ignores `window.statusBarColor` / `navigationBarColor`. Drawing it ourselves works
  on every version, and per screen it moves with the screen during a push.
- **Risk if wrong:** 3-button navigation not checked on a phone (only gesture navigation on the emulator). `hidden` uses
  "swipe shows it for a moment"; a full-screen app may want a different behaviour.
- **Other options:** RN's imperative `StatusBar.setBarStyle` (global, not per screen); not built.
- **Evidence wanted:** a 3-button-navigation phone with `<NavigationBar backgroundColor>`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Check `<NavigationBar backgroundColor>` on a 3-button phone.

## 78. RN's Modal is its own window with no look of its own (RN props pack 2, built)
- **Where:** `ZnModal.kt`.
- **Chosen:** a Compose `Dialog` window over the whole screen (no system dim), the content laid out like a Column that
  fills it, fade / slide of 250 ms, the keyboard always pushes the content up, the bar icons copied from the app window.
  Back sends `onRequestClose`; only JS closes it.
- **Why:** as RN on Android: ZeroBill's dialogs draw their own dim and card inside a `transparent` Modal. A separate
  "centred dialog" component would need a rewrite of each.
- **Risk if wrong:** a Modal and a Sheet open at once, or a Modal over a native screen: not checked. RN's slide is
  about 300 ms with its own curve; ours is a plain 250 ms tween.
- **Other options:** draw it inside the screen's window (cheaper, but it can't cover the status bar or come above a
  Sheet).
- **Evidence wanted:** ZeroBill's `TxnV1ProcessingModalSheet` ported and compared side by side.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 79. Registry 14 is only the long press change; the rest of the pack is 15 (RN props pack 2)
- **Where:** `packages/template/src/registry.ts`, `registry.lock.json`.
- **Chosen:** as the parent session planned: 14 = `hasLongPress` (the long press fix the SVG session left), 15 =
  everything else. The lock steps 13 → 14 → 15, as its rules want.
- **Why:** 14 was reserved for the long press fix before this pack was planned; bundles without `hasLongPress` behave
  as before on any app. Nothing between 13 and 15 has shipped.
- **Risk if wrong:** none for users. A bundle that uses only the long press change runs on a 14 app.
- **Other options:** all at 14.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 80. PDF downloads use the app's OkHttp, so the plugin compiles against it (PDF plugin, built)
- **Where:** `plugins/pdf/android/build.gradle.kts` (`implementation("com.squareup.okhttp3:okhttp:5.5.1")`),
  `PdfModule.kt` (`client`).
- **Chosen:** downloads go through `ZnFetch.client.newBuilder()`, with our own redirects, a 30 s read limit and a 5 min
  call limit. To compile, the plugin names OkHttp 5.5.1, the same version the runtime ships. The brief said "no new Maven
  dependency"; the plan recommended this (decision A) and Pavan said go, 2026-11-03.
- **Why:** pinning or interceptors an app sets with `ZnFetch.configure` then cover PDFs too, and connections are shared.
  The APK gains 0 bytes: Gradle resolves one OkHttp.
- **Risk if wrong:** if the runtime moves to another OkHttp, this line must move with it, or Gradle takes the higher one.
- **Other options:** (a) `HttpURLConnection`: no Gradle line, but it skips the app's pinning; (b) make the runtime expose
  OkHttp as `api`: a runtime change for one plugin.
- **Evidence wanted:** none, unless a second plugin needs the client; then (b).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 81. A redirect to another host drops the app's headers (PDF plugin, built)
- **Where:** `PdfModule.kt` (`fetch`), `PdfRules.sameOrigin`.
- **Chosen:** redirects are followed by hand, up to 5. Each target must pass the https rule. The app's headers go only
  to the same scheme, host and port as the first URL; elsewhere the request goes with no headers.
- **Why:** ZeroBill sends its login token as a custom header (`_zcc`). OkHttp drops only `Authorization` across hosts,
  so a redirect to a CDN would carry the token there. Browsers' `fetch` keeps custom headers too.
- **Risk if wrong:** a server that redirects to another host which also needs the token fails with `http` 401/403.
- **Other options:** keep headers on every redirect (like OkHttp); an option `headersOnRedirect: true`.
- **Evidence wanted:** what ZeroBill's receipt endpoint does: serve the PDF itself, or redirect to a signed GCS link.
  Both work now.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Dropping the token on another host is the safe default.

## 82. PdfRenderer runs in the app's own process, on one thread for the whole app (PDF plugin, built)
- **Where:** `PdfDoc.kt` (`PdfThread`).
- **Chosen:** every PdfRenderer of the app (all views, and the module's check after a download) runs on one thread,
  `zn-pdf`, in the app's process.
- **Why:** PdfRenderer is not thread-safe, and pdfium keeps state for the whole process. One thread is the simplest way
  to be sure. A card and the receipt screen take turns, which costs a few tens of ms.
- **Risk if wrong:** a PDF that crashes pdfium in native code kills the app; Kotlin can't catch it. Receipts come from
  our own server, so we take that risk. One thread also means a 50-page document drawing pages can delay a card on the
  next screen a little.
- **Other options:** run the renderer in a separate process (`android:process`) behind a Binder: a bad PDF then kills
  only that process; costs ~30 MB of memory while open, and every bitmap crosses processes. Worth it only for PDFs from
  outside (user uploads, third-party links).
- **Evidence wanted:** crash reports with a pdfium frame in them.
- **Reviewed 2026-11-10 (Fable 5.2):** keep, as long as PDFs come only from our own server.

## 83. The viewer is a Canvas with two layers, not a list of page images (PDF plugin, built)
- **Where:** `PdfViewer.kt`, `PdfRules.budget`, `baseWidth`, `areaScale`.
- **Chosen:** one Canvas draws the pages from our own camera (zoom and scroll); gestures are our own. Page bitmaps,
  as wide as the view, for the pages on screen and one on each side, use 2/3 of a budget: 1/8 of the heap limit, 16 to
  48 MB, 16 MB on low-RAM phones. One view-sized "sharp layer" at the real zoom, drawn 150 ms after the fingers rest, uses
  the other 1/3.
- **Why:** a `LazyColumn` of images scaled with `graphicsLayer` fights the pinch for the fingers, and sharp text at 5×
  would need page bitmaps 5 times wider (an A4 page at 5400 px is ~120 MB). The sharp layer keeps memory flat at any zoom,
  and also makes a long receipt sharp when its page bitmap had to be narrow. RN's library caps at 2048 px and stays soft
  above ~2×.
- **Risk if wrong:** our own gesture code can feel different from Android's (fling speed, edge stop). Pinch was not
  tried by a finger in this session: adb can't pinch. The numbers (2/3, 1/3, 1/8, 16 MB) are first guesses for low-end
  phones.
- **Other options:** tiles (pdf.js, Android's own PDF viewer): sharper while moving, more code; `androidx.pdf`: an alpha
  library that needs Android 11+ (we support 7+).
- **Evidence wanted:** on the Lava and a 2 GB phone, `dumpsys meminfo` while flinging the 50-page lab file and zooming,
  and how pinch feels next to the RN app.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The memory numbers are guesses: check on a 2 GB phone.

## 84. The cache name leaves out the headers, and release builds take https only (PDF plugin, built)
- **Where:** `PdfRules.fileName`, `PdfRules.urlAllowed`; README "Downloads"; guide notes §44.
- **Chosen:** the file is `pdf-<sha256(url + key)>.pdf`, the same for any headers. A cached file is checked (it must
  open), not downloaded again. Release builds refuse http; debug builds take http to localhost and 127.0.0.1 only.
- **Why:** headers carry tokens that change at every login. With them in the name, every new login would download every
  receipt again. ZeroBill's receipt URLs are per receipt, so two users never share a name. http in release would let a
  network on the way change the receipt.
- **Risk if wrong:** an app whose URL is the same for every user ("/me/statement.pdf") shows the last user's file to the
  next one unless it calls `Pdf.cleanup({ olderThanMs: 0 })` at logout (README and guide notes say so). Also, a file
  that changed on the server is not fetched again while the old one is on disk: use a new `key` for a new version.
- **Other options:** put a hash of the headers in the name; send `If-None-Match` and check the server each time.
- **Evidence wanted:** whether a ZeroBill receipt can change after it is first served (a corrected bill under the same
  file key).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The app must call `Pdf.cleanup` at logout.

## 85. Location from Android's LocationManager, not Play's fused provider (location plugin, built)
- **Where:** `plugins/location/android/.../LocationModule.kt`; `plugins/location/README.md`.
- **Chosen:** fixes from `LocationManager` (through `LocationManagerCompat`) and `Geocoder`. GPS and network start
  together. **Changed 2026-11-04 (Pavan):** Google's "Turn on location" dialog is in, from Play's `SettingsClient`
  (`play-services-location` 21.4.0, in the plugin itself, not a second plugin), as `Location.turnOn()` (module v2). It
  opens through core's `ZnLaunch` with the dialog's `IntentSender`, so its answer survives a kill. Only status 6
  (RESOLUTION_REQUIRED) opens it; any other answer is "unavailable" and the app opens the Location screen.
- **Why:** first, no new library and no Play services version to break (Pavan's first ask). Then, after testing on the
  Lava, Pavan wanted the usual one-tap dialog: the Location screen is one more step for the user, and ZeroBill ships Play
  services anyway. ZeroBill's RN app uses the fused provider today (`ZLocationModule.kt`), but only for one fix within
  8 s, which the network provider gives indoors in 1–3 s.
- **Risk if wrong:** on a phone where "Google Location Accuracy" is off, the network provider is missing, so only the GPS
  is left: slow, and indoors nothing. The fused provider uses Wi-Fi and cell data more cleverly. Every app with this
  plugin now carries `play-services-location` (about 8 KB compressed code in the sample's release, after R8).
- **Swap later (not built):** fixes from Play's `FusedLocationProviderClient`, behind the same JS API and module version,
  chosen at `LocationPlugin(fused = true)`. The library is already in. Android 12+ also has
  `LocationManager.FUSED_PROVIDER`, the platform's own mix of GPS and network: a middle option, but each phone maker
  fills it in differently.
- **Other options for the dialog:** a separate `@zero-native/location-play` plugin, so a non-Play build (Huawei) carries
  no Play code. Not chosen: no such build is planned, and the fallback to the Location screen already covers it.
- **Evidence wanted:** time to the first fix and its accuracy on the Lava, indoors and outdoors, with and without Google
  Location Accuracy, against the RN app's fused fix at the same spot.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The fused provider is the fallback if field fixes are slow indoors.

## 86. Location calls answer a reason and never reject (location plugin, built)
- **Where:** `plugins/location/src/index.ts`.
- **Chosen:** `{ position, reason, lastKnown }`, like `@zero-native/android-play-auth`. The last known fix is handed back on its own,
  with its age, never used as the answer by itself. An RN-style `Geolocation` object gives RN's callbacks and error codes.
- **Why:** a rejected promise that no one catches leaves a "Detecting location..." spinner forever. ZeroBill's RN code
  wraps every call in try/catch for this. Its native module also falls back to a cached fix of any age, while its screen
  says "never reuse stale coordinates": the two disagree, so the plugin makes the app choose.
- **Risk if wrong:** an author who wants errors as exceptions writes an `if` instead. Small.
- **Other options:** reject with `NativeError` codes, as most zn modules do.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 87. A hidden app: one-shots answer at once, watches pause (location plugin, built)
- **Where:** `LocationModule.onBack` / `onFront`.
- **Chosen:** on the Activity's stop, a running one-shot answers `background` (or the best fix so far), and every watch
  removes its requests. On start, watches ask again. JS keeps its watch and sees no gap but time.
- **Why:** Android gives a hidden app no fix without the background permission, which we never ask, so a running request
  only costs battery and ends in a timeout. Pausing in native means an author can't forget it.
- **Risk if wrong:** a see-through window from another app pauses the Activity without stopping it, so a watch keeps
  running then. That is right: the user can still see our app.
- **Other options:** keep one-shots running to their timeout; stop watches for good and make JS start them again.
- **Evidence wanted:** none (checked with `dumpsys location` on the Lava, see milestones).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 88. The plugin asks for both location permissions; core's "location" stays the precise one alone (location plugin) (core changed 2026-11-04, see "Changed" below)
- **Where:** `plugins/location/src/index.ts` (`requestPermission`), `ZnPermissions.kt:24`.
- **Chosen:** the plugin asks for `ACCESS_FINE_LOCATION` and `ACCESS_COARSE_LOCATION` by full name. Granted if either one
  is; blocked only when neither is and Android won't ask again (ZeroBill's rule). Core's short name was not changed.
- **Why:** Android's docs say 12+ may ignore a request for the precise permission alone from an app that targets 31 or
  higher, and they want both asked together so the user can pick "Approximate". Changing core is outside this plugin's
  work, so it is a question for Pavan.
- **Seen on the Lava (Android 14, target 36):** core's `Permissions.request(["location"])` still showed a dialog. So the
  feared "no dialog" did not happen there. Not checked: which choices that dialog offered.
- **Risk if wrong:** other phones may follow the docs and show nothing for core's "location".
- **Other options:** make core's "location" ask for both (one line in `ZnPermissions.kt`, no host API change), or remove
  the short name and point to the plugin.
- **Evidence wanted:** the same button on an Android 12 or 13 phone.
- **Also seen:** after `pm revoke` + `clear-permission-flags` (a test reset, not a user action), core still says
  `blocked` until the next dialog, because it remembers "the user refused" in its own store (`ZnPermissions` `asked`).
  Real users can't reset a permission that way, so it only matters for test scripts.
- **Changed 2026-11-04 (Pavan):** core's `Permissions.request(["location"])` now asks for precise and approximate
  together (the first "other option" above), in commit 8f76d29. The text above is the old state. What is true now:
  "location" is `granted` if the user gave either one, and `"location.precise"` in the answer says if precise was given.
  The call asks only for the location lines that are in the manifest, and fails with `not_declared` only when none is
  there. A manifest with the precise line alone also fails with `not_declared` (it names `ACCESS_COARSE_LOCATION`),
  because Android 12+ would show no dialog for it. **Why:** the Android docs say 12+ may ignore a request for precise
  alone, and the user may want to pick "Approximate". No host API change. **What an app must do:** declare both lines
  (the location plugin's manifest already does). The plugin's own call still answers `{ permission, precise }` and
  stays the better choice for fixes (guide notes §32, §45).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 89. Accuracy levels, limits, and the geocoder in the same plugin (location plugin, built)
- **Where:** `LocationRules.kt`; `plugins/location/README.md`.
- **Chosen:** `"high"` waits for 25 m, `"balanced"` (default) for 100 m, `"low"` takes any fix and never starts the GPS when
  the network can answer. Timeout default 10 s, cap 60 s. Watch interval at least 1 s. A fix more than 2 s older than the
  request counts as cached and is skipped. With the rough permission only, a fix up to 11 minutes old counts and the first
  one wins, because Android sends such an app a new fix at most every 10 minutes (on the Lava, before this rule, every
  approximate one-shot ran to its timeout). 0,0 and out-of-range fixes are dropped. The Geocoder (reverse and forward) is
  part of the plugin, with a 10 s wait on Android 13+.
- **Why:** "near me" lists need 100 m, not 5 m; the cap stops a forgotten call from keeping the GPS on; ZeroBill had to
  filter 0,0 itself. ZeroBill shows "Area, pincode" from the geocoder, and it is the same `android.location` package.
- **Risk if wrong:** `"high"` indoors often runs to the timeout, then gives the network fix. RN code that maps
  `enableHighAccuracy: true` to it waits longer than on RN's fused provider.
- **Other options:** RN's limits (no timeout cap); a separate geocoder plugin.
- **Evidence wanted:** accuracy numbers from the Lava at a few spots.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 90. JS errors reach Crashlytics by themselves, through add-only listener lists in core (Crashlytics plugin, built)
- **Where:** `ZnRuntime.addJsErrorListener`, `ZnOta.addReportListener` (core, Kotlin only); `CrashlyticsPlugin.register`.
- **Chosen:** core keeps its one `onJsError` / `onReport` hook for the app and adds listener lists next to them. The
  plugin adds a listener at register time, so every JS error (also hangs, start failures, renderer errors) becomes a
  non-fatal with no app code. `CrashlyticsPlugin(jsErrors = false)` turns that off.
- **Why:** Pavan asked for what is nearest to RN and Flutter Firebase. RN Firebase hooks the global JS handler by
  itself and chains the old one; Flutter asks the app for one line. A single hook would let the app (the sample sets
  both) silently replace the plugin's, or the other way round. Add-only lists change nothing for existing apps.
- **Risk if wrong:** an app that also sends JS errors to Crashlytics in its own `onJsError` sends each one twice.
- **Other options:** the app forwards to the plugin by hand (Flutter style); the plugin chains the old hook (breaks if
  the app sets it later).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 91. Nothing is masked before Crashlytics; the app can pass `redact` (Crashlytics plugin, built)
- **Where:** `CrashlyticsPlugin(redact = ...)`, `CrashlyticsModule.clean`.
- **Chosen:** JS error text, logs and string keys go to Crashlytics as they are. An app that wants masking passes
  `redact`; if it throws, the text is left out (never the raw text). The README says: your own id in `setUserId`,
  never a phone number, email or VPA.
- **Why:** Pavan: "it's the app developer's call". OTA telemetry masks because it goes to our update server; Crashlytics
  is the app's own project. Built-in masks (digit runs of 6+) would also hide useful ids in error messages.
- **Risk if wrong:** an app puts a phone number in an error message and it lands in the console for 90 days. ZeroBill's
  RN app sends the raw phone today as an attribute (ZeroBill item, not the framework's).
- **Other options:** core's OTA masks on by default with an opt-out (my first proposal).
- **Evidence wanted:** none; a privacy review of ZeroBill's keys before the pilot.
- **Reviewed 2026-11-10 (Fable 5.2):** keep as the framework default (Pavan's call). ZeroBill should pass `redact`.

## 92. Native crash reporting (firebase-crashlytics-ndk) is opt-in (Crashlytics plugin, built)
- **Where:** `plugins/firebase-crashlytics/README.md` "Native crashes"; the sample adds it only with `-PznCrashlyticsNdk`.
- **Chosen:** the plugin doesn't bring it. The app adds one Gradle line.
- **Why:** measured on the sample's R8 release: +1.30 MB in the APK (4 `.so` files, stored uncompressed), about 460 KB
  to download, against about 232 KB for the rest of Crashlytics. Pavan chose opt-in. Without it a native crash still
  counts in core's OTA health check (Android's exit record), so a bad bundle is still rolled back.
- **Risk if wrong:** Hermes or C++ crashes are invisible in the console for apps that skip it.
- **Other options:** always on (RN Firebase's default); a separate `plugin-crashlytics-ndk` Gradle project.
- **Evidence wanted:** how often native crashes happen in the pilot (Android vitals shows them without the NDK).
- **Reviewed 2026-11-10 (Fable 5.2):** concern: opt-in is fine for the framework, but ZeroBill should turn it on for
  the first releases. zn's own C++ and Hermes run in every start, and 32-bit ARM is new and not tested yet (218).
  Without the NDK part a native crash is only a count in Play vitals, with a poor stack.

## 93. One JS task for every push message, in front, behind or closed (push plugin, built)
- **Where:** `ZnMessagingService.onMessageReceived` → `ZnBackground.run("push.message")`; `Push.onMessage`.
- **Chosen:** no separate "front only" event. Every data message runs the same task, with `inFront`. The service thread
  waits for the task, at most 15 s (FCM gives about 20).
- **Why:** RN's split (`onMessage` in front, `setBackgroundMessageHandler` behind) is where "works only when open" bugs
  come from. One path is tested once. A screen that wants a live refresh reads a store the task writes.
- **Risk if wrong:** a message that only matters on screen still costs a task when the app is closed (a cold JS start).
- **Other options:** RN's two handlers.
- **Evidence wanted:** cold-start time of a task started by FCM on the Lava.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 94. Group summaries are kept by the plugin, from 2 notifications on; FCM's own notifications open the app only (push plugin, built)
- **Where:** `Groups.refresh` (after show, cancel and swipe; summary options saved per group in a small prefs file).
- **Chosen:** a group with 2 or more shows one inbox summary (newest 5 lines), silent; at 1 it is removed. A message with
  a `notification` block, shown by Android while the app is behind, opens the app on a tap (no route in v1).
- **Why:** ZeroBill's RN app does exactly this summary by hand on Notifee; Android's own grouping starts at 4 and shows
  no text. ZeroBill's RN app doesn't route FCM-shown taps either (taps go through Notifee for its custom ones), so
  v1 loses nothing. Routing them needs core to read the launch intent's extras.
- **Risk if wrong:** `activeNotifications` right after `notify` can miss the new one (Android posts it later); the plugin
  adds it by hand. A launcher that hides groups shows the summary only.
- **Other options:** leave grouping to Android; route FCM-shown taps with a `link` data key (core change).
- **Evidence wanted:** the group on the Lava and one Android 8–10 phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 95. Firebase Gradle plugins only when google-services.json is there; R8 mapping upload only on request (Firebase plugins)
- **Where:** `plugins/firebase-app/firebase.gradle.kts` (applied at the end of `android/sample/build.gradle.kts` since
  2026-11-04, first written in that file), `.gitignore`.
- **Chosen:** the sample applies `com.google.gms.google-services` and `com.google.firebase.crashlytics` only when
  `android/sample/google-services.json` exists (never committed), and logs one line when not. Release builds upload the
  R8 mapping only with `-PznUploadMapping`.
- **Why:** other sessions and CI have no json and must still build and run (Firebase then doesn't start; both plugins
  answer "not available"). An everyday release build (size numbers) must not send anything to Firebase.
- **Risk if wrong:** a release build sent to testers without `-PznUploadMapping` has obfuscated Kotlin stacks in the
  console (JS stacks are not affected).
- **Other options:** commit a dummy json (Crashlytics then reports to nowhere); always upload (ZeroBill's production
  flavour does). The shared file sets Crashlytics' `mappingFileUploadEnabled` by name (a script file can't see
  Firebase's Gradle classes): if Firebase renames it, the build fails at once, which is the safe side.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 96. Analytics is on from the first start; the app gives the opt-out (Analytics plugin, built; changed 2026-11-04)
- **Where:** `plugins/firebase-analytics/android/src/main/AndroidManifest.xml` (no collection flag: Firebase's default).
- **Chosen:** on by default, as in RN Firebase and like Crashlytics and Perf. Off switches: JS
  `setAnalyticsCollectionEnabled(false)` (Firebase keeps it), consent mode (`setConsent`), and for consent-first apps
  `firebase_analytics_collection_enabled=false` in the app's manifest.
- **Why:** Pavan's call (2026-11-04, changed from "off until consent" the same day): adding the plugin is the app's
  choice, and the app declares it in the store's data forms; the industry's usual opt-out switches stay.
- **Risk if wrong:** a market or a team that needs consent before any data must set the manifest flag; JS can't stop
  the first start's events (first_open, session_start), since Firebase starts before JS. The README says so.
- **Other options:** off until consent (the first version, same day); a plugin option (but the manifest is read
  before any Kotlin code runs).
- **Privacy, said plainly:** collection now starts **before any consent**: the first start sends `first_open`,
  `session_start`, screen views and the app instance id before the app can ask anything.
- **Evidence wanted:** a check against India's DPDP Act and rules before real users: is analytics data from the first
  start allowed with only a privacy notice, or must consent come first (then ZeroBill sets the manifest flag)?
- **Reviewed 2026-11-10 (Fable 5.2):** keep as the framework default. The DPDP check is ZeroBill's to do before real
  users.

## 97. One screen_view per top route, Firebase's own screen views off (Analytics plugin, built)
- **Where:** `AnalyticsPlugin.watchRoute`, the plugin's manifest (`google_analytics_automatic_screen_reporting_enabled=false`).
- **Chosen:** each change of the top route (`ZnNav.stack`) sends `screen_view` with `screen_name` and `screen_class`
  set to the route's name. `screenName` renames or leaves out routes; `screenViews = false` turns it off.
- **Why:** the app is one Activity, so Firebase's own screen views would all be "MainActivity". RN apps get the same
  thing by hand from React Navigation's `onStateChange`; here routes are known natively.
- **Risk if wrong:** tabs inside a screen are not separate screens (one route); a sheet over a screen is one if it is a
  route. Apps call `logScreenView` for parts of a screen.
- **Other options:** screen_class = "zero-native" for all; no automatic views at all (RN Firebase's default).
- **Evidence wanted:** what ZeroBill's reports need (route names vs friendlier names) once Pavan uses it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 98. Names checked in the plugin; booleans sent as 1 or 0 (Analytics plugin, built)
- **Where:** `AnalyticsRules.kt`.
- **Chosen:** bad event, parameter or property names (Analytics' published rules) answer `false` with the reason as a
  JS console warning, and nothing is sent. Strings are cut to 100 characters, property values to 36. Booleans become
  1 / 0; only `items` can be a list.
- **Why:** Firebase drops a bad event with only a logcat line, so authors never see it. Analytics has no booleans: a
  Bundle boolean would be dropped.
- **Risk if wrong:** if Google relaxes a rule, the plugin refuses names Firebase would take, until the rule is updated.
- **Other options:** pass everything to Firebase and let it drop; booleans as "true" / "false" strings.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 99. The app removes the ad id permissions, not the plugin (Analytics plugin, built)
- **Where:** `android/sample/src/main/AndroidManifest.xml`, the plugin README step 5.
- **Chosen:** the plugin turns ad id collection off (`google_analytics_adid_collection_enabled=false`), but leaves
  Play services' `AD_ID`, `ACCESS_ADSERVICES_AD_ID` and `ACCESS_ADSERVICES_ATTRIBUTION` permissions in. The app removes
  them with `tools:node="remove"` (the sample does).
- **Why:** a library's remove marker is not a sure thing against other libraries in the manifest merge, and an app
  with ads needs them. The app's own manifest wins every time.
- **Risk if wrong:** an app that forgets step 5 ships the permissions, and Play's data safety form asks about the ad id.
- **Other options:** remove them in the plugin's manifest; exclude `play-services-ads-identifier` in Gradle.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 100. No per-call-site sizes for atoms ("G3"); named sizes instead (compiler pack, decided, not built)
- **Where:** guide-notes §47 "Sized atoms"; rn-compatibility §10 item 1.
- **Chosen:** `style={{ height: props.height }}` stays a build error. Atoms list named sizes (`size="md" | "lg"`) and
  pick one with a ternary; `.svg` icons take a literal size where they are used. The planned pass that would compile
  one template per value set seen at the call sites (a two-pass build) is not built.
- **Why:** it needed a second build pass, hidden props, a cap on variants and new errors, for something a design system
  already does with named sizes. Pavan, 2026-11-04: "our framework itself has different ideology", so suggest the
  zero-native way instead (principle 7, ARCHITECTURE §3).
- **Risk if wrong:** a port with many free-number sizes (`size={13}`, `size={17}`...) needs one entry per size, or
  rounding to the nearest named size, which may change a design by a dp or two.
- **Other options:** build G3 as planned; or make `width` / `height` runtime values in native (like `borderWidth` and
  per-edge padding in RN props pack 2), which fits "values are live" (principle 2) but needs a registry bump and Kotlin
  work for every layout key.
- **Evidence wanted:** the pilot port's count of atoms whose sizes don't fit 2–3 named sizes. If many, prefer runtime
  `width` / `height` over G3.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (171 later made sizes runtime values, so this is mostly history).

## 101. A JSX variable is copied into each place that uses it (compiler pack, built)
- **Where:** `compiler/src/compile.ts` `seeThrough`, `bindingOf`, `freeNames` (the "JSX variables" part).
- **Chosen:** `const x = <A/>` is compiled where it is used, once per use (each use gets its own nodes in the template
  it lands in), and the declaration is removed from the JS. Names inside the JSX are read where the JSX lands, so the build
  stops if a name there means something else (a `.map` parameter with the same name). A JSX const used as a value
  (function argument, array, export, handler) is a build error. An unused JSX const is dropped without a warning.
- **Why:** it is what React does from the author's view (an element shown twice is two instances), it keeps "structure
  is compiled", and it costs nothing at runtime.
- **Risk if wrong:** a JSX const used in many places makes that many copies of its template (bundle size). Authors may
  expect the JSX to be built where the const is written (React evaluates props there); here it is evaluated where it is
  shown. Values are signals and read at the place of use, so the difference only shows for a plain `let` changed in
  between, which zn screens don't rely on.
- **Other options:** compile each JSX const once into a function and call it per use (one template, a runtime call);
  or keep the old error and ask authors to make components.
- **Evidence wanted:** template bytes in a real port with many JSX consts.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 102. Build-time values: body consts, simple operators, JavaScript scope (compiler pack, built)
- **Where:** `compiler/src/fold.ts` `fold`, `binary`, `localBinding`, `declaredIn`.
- **Chosen:** a `const` in a component body (or any block) with a build-time initialiser is a build-time value. Folded
  operators: `? :`, `??`, `||`, `&&` (only the side that is used must be known), `!`, unary `+ -`, `=== !== == !=`,
  `< > <= >=` (numbers or strings), `+` (numbers, or text with text or numbers), `- * / %` (numbers; a result that is
  not finite is not folded), and template strings of primitives. A name is looked up by JavaScript's scope rules; a
  parameter, `let`, `var`, function or class with the same name hides a const. A key missing from a const object is
  still not a build-time value (as before), so a typo stays an error.
- **Why:** design-system code puts sizes in body consts and does small math on them; folding them keeps those values
  in the template (the only place layout values can live). Scope lookup fixes an old gap: a `.map((size) => ...)`
  parameter used to be folded to a module `const size`.
- **Risk if wrong:** a value that was a runtime slot can become a template constant, which changes the bundle bytes
  (not the behaviour). Checked: the sample and the ZeroBill prototype compile to the same bytes as before.
- **Other options:** fold only module consts (as before); evaluate the initialisers with a JS engine at build time.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 103. No NativeWind `className`, and no port tool for it ("G5", dropped)
- **Where:** ARCHITECTURE §3 principle 7, §25; rn-compatibility §10.
- **Chosen:** zero-native has one styling system (`style` with RN names). No `className` support and no codemod that
  turns classes into style objects.
- **Why:** Pavan, 2026-11-04: "no way we're going to force classnames on our framework". A second styling system means
  two ways to write every screen, a Tailwind config reader and runtime class strings that don't fit build-time
  templates.
- **Risk if wrong:** a NativeWind app (ZeroBill's RN app has about 900 `className` uses) is ported by hand, class by
  class.
- **Other options:** a one-time codemod outside the framework (`tools/port/`), which writes `style` objects and a
  report; it adds nothing to the framework.
- **Evidence wanted:** hours spent on `className` in the pilot port. If it dominates, reconsider only the one-time
  codemod.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 104. A handler written as a call is made once; everything else is read at tap time (audit fix, built)
- **Where:** `compiler/src/compile.ts` `handlerCode`, `isHandlerCall`, `propsObject`; guide-notes §5.
- **Chosen:** `onPress={once(pay)}` (any call) is made once when the element appears and kept; a user component's
  `on...` prop written as a call is passed as that one value, not a getter. A name, `props.onPress`, a member access or
  a ternary is still read when the tap comes (RN-style, d4f97f1), and null / undefined does nothing.
- **Why:** since d4f97f1 every non-inline handler was read at tap time, so a call ran again on each tap and a once /
  debounce / double-tap guard lost its memory: a double `/pay` risk. Reading a plain name at tap time is still right
  for wrappers that pass a handler through or switch it off.
- **Risk if wrong:** a call whose result should follow a signal (`onPress={handlerFor(mode())}`) now keeps the first
  result. A call inside a ternary is still made on each tap (documented: make it in the body).
- **Other options:** make every expression once (the old way; breaks `props.onPress` that changes); make calls once
  per value of the signals they read (a memo); a lint rule that asks for `const payOnce = once(pay)` in the body.
- **Evidence wanted:** none, unless a port shows handlers built from signals.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Good rule: it removes a double `/pay` risk.

## 105. Plugins add only an interceptor to core's fetch client, and a throwing one fails only its fetch (core, built 2026-11-04)
- **Where:** `ZnFetch.addInterceptor` and `ZnFetch.PluginInterceptor` (`android/runtime/.../ZnFetch.kt`); tests in
  `ZnFetchTest.kt`. Replaces `ZnFetch.addClientSetup { builder -> }` from eae7b49 (entry 126).
- **Chosen:** a plugin hands core one OkHttp `Interceptor`. Core adds it after the app's `configure`, wrapped so that a
  runtime error in it becomes an `IOException` (JS sees `connection_lost` with "a plugin's interceptor failed" in the
  message). The request is never sent again after such an error.
- **Why:** `addClientSetup` gave each plugin the whole builder after the app's setup. OkHttp's last setter wins, so a
  plugin could undo the app's certificate pins, allow HTTPS → HTTP redirects, or turn POST retries back on. Every
  login and payment call uses this client. "Add only interceptors" was a rule in the docs, not in the code. Also, a
  runtime error in an interceptor is thrown again by OkHttp on its dispatcher thread, which crashes the app (the
  audit's C11 named the builder path; the interceptor path was the bigger one).
- **Risk if wrong:** a future plugin that truly needs a client setting (a DNS resolver, an event listener) has no way in.
  Then add one narrow method for that need, not the builder.
- **Other options:** keep the builder and trust plugins (they are opt-in and read by the app team); run the builder
  block and then put the app's settings back on top (fragile: OkHttp has many settings).
- **Cronet later (Pavan's question, 2026-11-04):** Cronet's OkHttp bridge is an application interceptor (`CronetInterceptor`), so
  it fits this hook. It must run last, so its plugin is registered last (from Cronet's docs, not tried here).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 106. FlowStore reserves disk space up front; a failed save still means "don't open the UPI app" (core, built 2026-11-04)
- **Where:** `reserve()` in `core/src/flowstore.cpp` (used by `open`, `grow` and the first `write` of an older file);
  test `testFlowStoreReserve` in `core/tests/core_tests.cpp`. Guide §16, ARCHITECTURE §13.2 item 4.
- **Asked:** Pavan, ZeroBill framework ask 8 (2026-11-04): a FlowStore write must be reliable; the size limit should be
  the only way it can fail.
- **Found:** files were sized with `ftruncate`, which leaves holes. A store into a hole needs a new disk block; on a full
  disk the kernel can't give one and sends SIGBUS, a crash in the middle of a save. A write also failed (cleanly) when
  the file was first made or grown.
- **Chosen:** reserve every block when a file is made or grown (`posix_fallocate`, or reading and writing back each
  block where the file system can't reserve). A file from an older version is filled on its first write. Now a full
  disk fails only the **first** write of a key, or a write that grows the file, and it returns `false` with the old
  value kept. A write that fits the reserved file only overwrites reserved blocks, so it can't fail.
- **Not chosen: "open the UPI app even when the save fails"** (ask 8's note, as the RN reference app does; I first
  recommended writing that into the guide, which was wrong). The restore rules read a "paying" record as "the UPI app
  never opened, no money moved". If the "in-upi" save failed and the app opened the UPI app anyway, a kill would lead to
  that wrong reading, and the user could pay twice. With this fix, the "in-upi" save of a small record can't fail for
  disk reasons, so the rule costs nothing. A failure at the first save (before `/pay`) shows a low-storage screen
  instead (Pavan, 2026-11-04).
- **Risk if wrong:** a file system that drops reserved blocks under pressure (f2fs's copy-on-write overwrites are
  covered by its reserved space, reasoned, not tested); `posix_fallocate` slow on a phone (it runs once per file, about
  64 KB).
- **Other options:** keep sparse files and catch SIGBUS (unsafe in a JS runtime); `msync` checks after each write (too
  slow for a write that must be a memory copy); a new `flowStore.prepare()` API (not needed: the first save already
  comes before `/pay`).
- **Evidence wanted:** a phone with a nearly full disk: the first save returns `false`, and a second save of an existing
  key still works. Tested on the Android 13 emulator (ext4) with a file size limit standing in for a full disk.
- **Reviewed 2026-11-10 (Fable 5.2):** keep the design. Concern: it was tested only on the emulator (ext4) with a file
  size limit. Most low-end phones use f2fs for app data, and the f2fs part is reasoned, not tested. Run it once on the
  Lava with a really full disk: the first save answers false, a second save of an existing key works, and there is no
  SIGBUS.

## 107. SQL on Android's own SQLite, with live queries from day 1; Drizzle later and optional (sqlite plugin, study only, not built)
- **Where:** `docs/sqlite-plugin-proposal.md` (the whole study; decisions in §1, §2.6, §3.3, §4, §6). Nothing is built.
- **Asked:** Pavan (2026-11-04). ZeroBill's Flutter app dropped drift because the bundled SQLite `.so` made the app
  bigger; zn's `storage` saves a whole value, which is bad for long lists. Does not block the pilot.
- **Chosen:** an official opt-in plugin `@zero-native/sqlite` on `android.database.sqlite`, called from Kotlin
  (0 native bytes). Async calls on one serial thread per database, through `callNative`. Bound values only, a `sql`
  tag, `batch` first, an exclusive `transaction`, a 1,000-row cap. `watch(tables, query)` from day 1: Room-style
  temp triggers mark changed tables, one event per commit, the query runs again into a signal. Migrations in the JS
  bundle, run at open in one transaction, add-only (checked natively, plus a lock file test). A Drizzle adapter on
  `drizzle-orm/sqlite-proxy` later, as an option.
- **Why:** 0 bytes keeps the reason ZeroBill left drift. Room's queries are compile-time Kotlin, so OTA could not add
  one. Android's `SQLiteDatabase` has no update hook (checked on developer.android.com), so triggers are the only way
  to catch every write, cascades included; Room uses the same method. Add-only migrations keep an OTA rollback safe:
  older code meets a newer database and doesn't see the additions (WatermelonDB has the same limit). Drizzle is
  optional because it costs bundle size (estimate 60–120 KB minified against a 346 KB sample bundle) and its proxy
  `transaction()` can't be made safe over an async callback.
- **Risk if wrong:** (1) old phones: Android 7 has SQLite 3.9, so no UPSERT, window functions, RETURNING, generated
  columns or safe JSON until API 30–34, and makers can ship other versions; SQL that works on the test phone fails in
  the field. (2) If Android ever runs a write on a connection without our temp triggers, a watch misses it. (3) The
  JSON answer and the JS thread limit (2 s) make big results costly; the cap may be too low or too high. (4) If teams
  bypass add-only (`unsafe`), an OTA rollback breaks older code against the newer database.
- **Other options:** a bundled SQLite (same new version everywhere, update hook, but ~1.2–1.7 MB per ABI, requery's
  README); Room (no OTA queries); write-side table lists given by the app (fragile); SQL parsing for table names
  (fragile); `setCustomScalarFunction` as a hook (API 30+ only); SQLCipher (own SQLite again, ~1.25 MB per ARM ABI,
  dated forum number); keep everything in `storage` (simple, but every change rewrites the list).
- **Evidence wanted:** DB.7's benchmark (emulator, then the Lava, release): 1,000 and 10,000 receipt-like rows,
  SQLite vs one big `storage` JSON value vs one key per row, with JS thread time per action, and the trigger cost on a
  10,000-row load. DB.8: the test suite passing on an API 24 image. DB.10: Drizzle's real bundle size and whether it
  runs on Hermes V1.
- **Pavan's decisions (2026-11-04):** minSdk 24 stays (SQL for 3.9); expo-style names; 100,000-row tables are a v1
  goal (the 1,000-row cap is per answer; counts and sums run in SQL; lists page; DB.6 and DB.7 test 100,000 rows);
  unsafe migrations are an opt-in, not refused (the OTA release tool warns). Added for that: `unsafe` / `reset`
  migrations with a schema epoch, so an older bundle after a rollback resets to its own shape and the app syncs again
  (`onReset`), proposal §3.5. Risk 4 above is handled by the epoch instead of a refusal.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (not built).

## 108. A screen with two different JSX returns fails the build (compiler, built 2026-11-05)
- **Where:** `compiler/src/plugin.ts` `checkScreenRoots`; `compiler/src/compile.ts` `CompileOutput.roots`;
  `packages/core/src/view.ts` `renderRoot`; tests in `compiler/test/screen-roots.test.ts`.
- **Asked:** found by the ZeroBill port on the Lava (app-home-tabs): `if (cond) return <A />; return <B />` in a
  screen drew a blank screen with no error. Pavan chose "the build fails" (2026-11-05). Blocked the pilot (the app has
  a workaround).
- **Chosen:** the app build fails when a route's screen has a second JSX return whose template differs from the
  first, or a return that isn't JSX (`return null`, a bare `return`, `return helper()`), or returns another
  component in one branch. Returns that compile to the same template (same JSX shape, other values) pass. Child
  components are not checked. `renderRoot` also throws a clear error if a screen returns something that isn't a View.
- **Why:** native mounts a screen's root from the manifest's one template before JS runs; JS fills that root by
  instance and slot. A different return was filled into a root that wasn't there ("patch for unknown instance"). A
  build error is cheaper than a runtime fallback, and the fix in app code is small.
- **Trap (outside review, 2026-11-05):** a second review (Gemini) of the ZeroBill port saw that the easy way past the
  error, moving the whole screen into a child component or one `{draft ? <Content /> : null}`, swaps the error screen
  (with Try again) for a blank screen in release: a part that throws is left empty (`view.ts` `mountChild`). The
  build error and guide §4 / §26 now say: keep the screen's main content in the screen, branch only the piece that
  changes. No inline red box was built (Pavan, 2026-11-05): debug builds already show a failed part on the
  full-screen red dev screen, also without `zn dev` (checked on the emulator); after Dismiss the part stays empty with
  no marker. Release builds leave it empty and report it (kind "part", Crashlytics); a release placeholder is a
  product choice for later.
- **Risk if wrong:** RN code with early returns (`if (loading) return <Spinner />`) needs a rewrite before it builds.
  Shape equality uses the template spec's JSON, so two returns that differ only in a constant (`<Text>a</Text>` vs
  `<Text>b</Text>`) count as different.
- **Other options:** let native mount the template JS returns (a host change: the root would be built after JS runs,
  slower first frame); make the compiler wrap all returns into one template with an anchor per return (hidden cost,
  and different from what the author wrote); a runtime error screen only (found late, on a phone).
- **Evidence wanted:** how often the ZeroBill port hits it; if often, the anchor wrap may be worth it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (172 now rewrites early returns).

## 109. A single-line TextField centres its content vertically; multiline starts at the top (runtime, built 2026-11-05)
- **Where:** `android/runtime/.../ZnTextField.kt` (the decorator's `Box` alignment).
- **Asked:** found by the ZeroBill port (an OTP box with `height: 64` showed its digits at the top).
- **Chosen:** single line → `Alignment.CenterStart`; multiline → `Alignment.TopStart`. The placeholder sits in the same
  Box, so it lines up with the text. `textAlignVertical` stays missing.
- **Why:** React Native on Android centres a single-line TextInput. It centres multiline too, and apps add
  `textAlignVertical="top"` for a comment box; with no `textAlignVertical` here, top is the useful default for multiline.
- **Risk if wrong:** a ported multiline field that relied on RN's centring now starts at the top.
- **Other options:** centre both (RN's exact default) and add `textAlignVertical` now.
- **Evidence wanted:** none. Checked on the Android 13 emulator (sample Inputs screen, tall OTP field).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 111. List padding scrolls with the rows; `contentContainerStyle` is the same padding; Stack stretches its children (runtime + compiler, built 2026-11-05)
- **Where:** `ZnTemplate.kt` `paddingIsContent` (now also LIST), `ZnRenderer.kt` `contentPaddingOf` (List, Scroll,
  Carousel) and the STACK branch; `compiler/src/compile.ts` `contentContainerStyle()`.
- **Asked:** found by the ZeroBill port on the Lava. `paddingBottom: 100` on a `<List>` left a fixed blank strip and cut
  the last card. A styled `Column` row inside a `<Stack>` was only as wide as its text. Pavan: these must match RN, so
  migrators and LLMs get it right first time.
- **Chosen:**
  1. A List's padding is LazyColumn `contentPadding`, as on Scroll. Padding from a slot is now read too (before, a
     slot's padding on a Scroll was silently dropped).
  2. `contentContainerStyle` on `<Scroll>` / `<List>` is a compile-time alias: padding keys only. Padding in both
     `style` and `contentContainerStyle` fails the build. Pavan chose this (option a) over making `style.padding`
     outer padding as in RN (option b), which would silently change every existing Scroll.
  3. A Stack's normal children follow zn flex rule 4: with a definite Stack width and `alignItems` unset or `stretch`,
     a child with no width and no `alignSelf` gets `fillMaxWidth`, and counts as definite for its own children.
- **Why:** RN's FlatList `contentContainerStyle` padding is the usual way to keep the last row above a floating button.
  RN's default `alignItems: 'stretch'` applies to every View, and Stack was the one container that skipped it.
- **Risk if wrong:** (1) and (3) change old bundles too once the new APK is on the phone. A List that wanted fixed
  padding around it now needs margin. A default Stack holding a styled child now draws it full width. All 29 `<Stack>`
  uses in the sample and the ZeroBill prototype were read: two change on purpose (prototype TransactionsSection,
  BannerCarousel offer card); three get wider but look the same, as they have no background (sample RnPropsLab
  fill-stack Text, RnBasicsLab OTP Row, SvgLab wallet card Column); the rest are centred, sized or absolute.
- **Other options:** keep List padding outside and only accept `contentContainerStyle` (two meanings for padding on
  List vs Scroll); stretch only when the Stack has an explicit width.
- **Evidence wanted:** the 4 ZeroBill home tabs on the Lava. Checked on the Android 13 emulator (RN props lab,
  "contentContainerStyle, Stack stretch": the last row scrolls 72 dp above the button, rows are full width).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 112. `gap` is kept with every `justifyContent`, with Yoga's numbers (runtime, built 2026-11-05)
- **Where:** `android/runtime/.../ZnArrangement.kt` (new), used by `verticalArrangement` / `horizontalArrangement` in
  `ZnRenderer.kt`; tests in `ZnArrangementTest.kt`.
- **Asked:** RN-compat sweep P0.1 (`docs/rn-compat-sweep.md`). The ZeroBill prototype has 11 rows with `gap` and
  `justifyContent: center` or `space-between`; all were drawn with no gap. Pavan said yes, carefully: no new bugs, no
  slowdown.
- **Chosen:** no gap → the same Compose arrangements as before (the same objects). With a gap: flex-start is
  `spacedBy(gap)` as before; center / flex-end / space-* use one small arrangement that follows Yoga: free = size -
  items - gap × (n - 1); center starts at free / 2, flex-end at free; for space-* free is never below 0 and is shared
  out **on top of** the gap (between: gap + free / (n - 1); around: gap + free / n, half of that at the ends; evenly:
  gap + free / (n + 1) everywhere). Its `spacing` is the gap, so a Row that wraps its content makes room for the gaps.
  The gap is rounded to whole pixels, as Row rounds `spacing` when it reserves the room. Right to left mirrors.
- **Why:** this is what RN (Yoga) and CSS do: `gap` is the smallest space between items. Compose's own
  `spacedBy(gap, alignment)` was not used: it makes a new, unequal object each call, so Row / Column would rebuild their
  measure policy on every recomposition (the test caught it). The new class is a data class, equal across calls.
- **Risk if wrong:** a visible change on old bundles once the new APK is on the phone (no registry bump, like 111):
  14 rows today, listed below. Rows with room to spare (space-* with no `flex` child) look the same. Overflow (items
  wider than the row) follows Yoga's fallback to flex-start for space-*; Compose's Row rarely lets it happen.
- **Rows that change** (found by compiling every TSX file and listing nodes with gap > 0 and justifyContent other than
  flex-start): sample [AmountScreen.tsx:228](../examples/sample/src/AmountScreen.tsx#L228) (the amount and the hint:
  10 dp further apart), [AmountScreen.tsx:230](../examples/sample/src/AmountScreen.tsx#L230) (₹, the amount and the
  cursor: 8 dp apart), [OffersScreen.tsx:31](../examples/sample/src/OffersScreen.tsx#L31) (banner name and title: 2 dp).
  Prototype (`C:\work\projects\my-app-prototype\app\src`, now `my-app`): `home/components/LocationPrompt.tsx` :52, :67, :82
  (three button rows, center, 8); `home/components/rewards/UseSheet.tsx:73` ("Scan to Pay", center, 8);
  `home/components/stores/StoresMessages.tsx:38` ("Expand Radius", center, 8);
  `home/components/transactions/FooterFollowUs.tsx:22` (4 social icons, center, 14);
  `home/components/transactions/HomeEmptyTransactionTabs.tsx` :139, :151 ("Scan QR", "Find Stores", center, 8);
  `screens/LoginScreen.tsx:134` (login button, center, 10); `home/components/offers/MessageOffersList.tsx:61` and
  `home/components/stores/StoresListParts.tsx:47` (space-between, 12: the gap shows only where the row is full).
- **Other options:** keep dropping the gap and document it (RN code looks wrong); make it a build error (RN code fails
  for no good reason).
- **Evidence wanted:** the 11 prototype rows on the Lava (app-home-tabs). Checked on the Android 13 emulator (sample
  Amount and Offers screens, before and after).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 113. A negative margin, padding or border width fails the build; the runtime clamps at 0 (compiler + runtime, built 2026-11-05)
- **Where:** `compiler/src/compile.ts` `setStatic` (`MARGIN_KEYS`, `NOT_NEGATIVE_KEYS`); `ZnTemplate.kt`
  `Edges.toPadding()`; tests in `compiler/test/rn-compat.test.ts` and `ZnEdgesTest.kt`.
- **Asked:** RN-compat sweep P0.2: does `marginTop: -8` crash?
- **Audit:** yes. Margin, padding and border widths all become Compose `PaddingValues`, which throws on a negative
  value (`ZnEdgesTest` shows it). Most nodes build their modifier chain when the template file loads
  (`staticChain`), so one negative margin anywhere would crash the app as the bundle loads, not just one screen.
  A negative border width did the same when the node also had padding (the width is added to the padding).
  Margin can't come from a slot (it is build-time only). Per-edge padding can: `paddingTop: offset()`. On a normal
  node that path (`layoutPadding`) already clamped at 0; on a Scroll / List / Carousel the slot padding
  (`contentPaddingOf`, new in 111) went to `PaddingValues` unclamped and could crash. Nothing in the sample or the
  prototype uses a negative value.
- **Chosen:** (1) build error for a negative margin, with the hint "use transform: [{ translateY: -8 }]" (translateX
  for start / end / horizontal), or take the space from the neighbour's padding or the parent's gap; (2) build error
  for a negative padding or border width ("can't be negative, RN treats it as 0"); (3) `Edges.toPadding()` clamps
  every edge at 0, which covers slot padding and old bundles.
- **Why:** a crash on load is the worst outcome, and a negative padding means nothing in RN either (Yoga uses 0).
- **Risk if wrong:** RN code with a negative margin (an overlapping avatar, a pulled-up card) needs a translate,
  which keeps the layout space (RN's negative margin also pulls the next items up).
- **Later (not built):** a real negative margin needs a custom layout modifier (measure the child, report a smaller
  size, place it shifted). About half a day, plus checks with fill / weight children. Worth it only if ported apps hit
  it often; the build error will tell us.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (175 later built real negative margins).

## 114. An effect that returns a function gets it as its cleanup (JS core, built 2026-11-05)
- **Where:** `packages/core/src/signals.ts` `Computation.run` and `effect`; tests in `packages/core/test/signals.test.ts`.
- **Asked:** RN-compat sweep P0.3. `effect(() => { ...; return () => stop() })` (React's `useEffect` habit) kept the
  function as the effect's value and never called it, so intervals and listeners leaked silently.
- **Chosen:** after a run that returns normally, an effect whose result is a function pushes it to its own cleanups,
  after any `onCleanup` from the same run (so it runs first: cleanups run latest first). It runs before the next run
  and on dispose. Not after a run that throws (the old value would run twice). Computeds are unchanged.
- **Before building:** every `effect(` call in zn, the sample and the prototype was checked by a script (30 calls). None
  returns a function; 14 return a value by accident (`effect(() => seen.push(a()))`, the prototype's
  `effect(() => once(...))`), which stays ignored.
- **Risk if wrong:** code that returns a function from an effect for another reason now has it called. None exists.
- **Other options:** a build error on a returned function (RN code would need a rewrite for no reason).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 115. RN code that built and did nothing (or the wrong thing) now fails the build (compiler, built 2026-11-05)
- **Where:** `compiler/src/compile.ts`: `stackChildCheck` (P0.4), the `PRESS_EVENTS` check (P0.5), `listElement`
  (P0.6, P0.7, and P1.5 `renderItem` / `keyExtractor`), `transformOrder` (P0.9), `notInUiCheck`; tests in
  `compiler/test/rn-compat.test.ts`.
- **Asked:** RN-compat sweep P0.4–P0.7, P0.9 (Pavan, 2026-11-05).
- **Chosen:**
  - `position: "absolute"` or `zIndex` on a child of anything but `Stack` fails. The compiler knows an element's JSX
    parent from a stack of open tags. At a component's root it can't see the parent, so it isn't checked there (no
    false errors; a real miss is possible).
  - A press event on anything but `Pressable` (and the Touchables, which are Pressables) fails: "wrap it".
  - `<List horizontal>` fails (it drew a vertical list); `horizontal={false}` is allowed.
  - `row={({ item }) => ...}` fails with the `renderItem` hint. `renderItem` itself works: the compiler wraps the
    function so it gets RN's `{ item, index }`; with no `keyExtractor` the key is `item.key ?? item.id ?? index`.
  - `transform`: zn always draws move, then rotate, then scale, with one value per key. A list whose RN order draws
    differently fails: a key twice, a move after a scale or rotate that isn't 1 / 0, `scaleX` / `scaleY` before
    `rotate`. Orders that draw the same (move first, or scale and rotate only) build as before.
  - Found while writing the docs: a tag imported from `@zero-native/ui` that zn doesn't have (`<SafeAreaView>`) was a
    call of a missing function (the import is removed), a crash when the screen opened. Now a build error with what
    to use. Pavan's call that SafeAreaView / KeyboardAvoidingView stay build errors was only true in TypeScript.
- **Before building:** every TSX file in the sample and in the ZeroBill prototype was compiled with the new checks
  (a script): no new errors. One sample test fixture used `<Column onPress>` and was changed to `<Pressable>`.
- **Risk if wrong:** the root-of-component gap for absolute children. A new error on a pattern that worked: none found.
- **Other options:** real taps on Text and real absolute layout in Column (registry work; later, if asked).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 116. Props are checked per element, from a table generated from the UI types (compiler, built 2026-11-05)
- **Where:** `tools/gen-tag-props.ts` writes `compiler/src/tag-props.ts` (`bun run gen:tag-props`);
  `compiler/test/tag-props.test.ts` fails if it is out of date; `tagPropCheck` and `styleKeyCheck` in `compile.ts`.
- **Asked:** RN-compat sweep P0.8. Any registry prop was accepted on any tag (`<Image horizontal>`).
- **Chosen:** the TypeScript checker reads each element's props from `packages/ui/src/index.ts`, the list authors
  already see. So there is one list. A prop not there fails the build with the element's own props as the hint. Style
  keys are checked against `StyleProps` / `TextStyleProps`, with the RN names the compiler renames.
- **Why generated, not read at build time:** the TS checker over the UI types takes about 0.8 s; a build shouldn't pay it.
  The test catches a forgotten `gen:tag-props` the same way `gen:registry` is caught.
- **Before building:** the sample and the prototype build with no edits (Pavan's condition for P0.8).
- **Risk if wrong:** a prop that works at run time but is missing from the types now fails. Fix: add it to the type.
  `hitSlop` and the refresh props are handled by the compiler itself and skipped.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 117. RN names in the compiler, and the calls made for them (compiler, built 2026-11-05)
- **Where:** `compile.ts` `RN_TAGS`, `rnStyleKey`, `rnAttribute`, `rnFinish`; `fold.ts` (`hairlineWidth`, `flatten`);
  `packages/ui/src/index.ts` (the types).
- **Asked:** RN-compat sweep P1.1–P1.13; Pavan took the recommended answers for left / right and flexGrow.
- **Chosen, with the judgment calls:**
  - The RN tags (`View`, `FlatList`, `TouchableOpacity`, `TouchableHighlight`, `TouchableWithoutFeedback`,
    `ActivityIndicator`) work only when imported from `@zero-native/ui` and not shadowed by the app's own component.
  - `marginLeft`, `left`, ... = `Start` / `End`: the same in left-to-right, flipped in right-to-left (RN's are fixed).
    A `Start` / `End` key written too wins, as in RN.
  - `flexGrow: n` = `flex: n`. zn's `flex` sizes from 0, RN's `flexGrow` from the content: two growing children with
    different content split the space a little differently.
  - `StyleSheet.hairlineWidth` = 0.4 dp. RN gives one real pixel of the phone; a build can't know the phone. 0.4 dp is
    1 px at 2.5x density and close on others.
  - `TouchableHighlight`: zn's `highlight` feedback draws `underlayColor` at `1 - activeOpacity` over the content. RN
    shows the underlay under a faded child. Close, not the same pixels.
  - `TouchableOpacity`: no ripple, `pressOpacity` = `activeOpacity` (default 0.2, as RN).
  - `ActivityIndicator animating={false}`: opacity 0, so it keeps its space (Android RN does the same).
  - `keyboardType="numeric"` = `decimal-pad` (RN's Android numeric keyboard has a dot).
  - `keyboardShouldPersistTaps="handled"` / `"always"` are accepted with no change: zn's taps already reach a
    Pressable while the keyboard is open. `"never"` fails with a `Keyboard.dismiss()` hint.
  - Scroll / List speed and iOS props are dropped; `showsVerticalScrollIndicator={false}` only (zn draws no scroll bar).
- **Risk if wrong:** the four approximations above (left/right, flexGrow, hairline, Highlight). All documented in
  rn-compatibility.md and guide §56.
- **Left out:** `borderLeftWidth` (zn has no per-side border width), `SafeAreaView` / `KeyboardAvoidingView` (Pavan).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 118. RN and React Navigation names in JS core (JS core, built 2026-11-05)
- **Where:** `packages/core/src/rn.ts` (new); `nav.ts` `addBackHandler`, `exitApp`; `appearance.ts`
  `onColorSchemeChange`; `timers.ts` `setImmediate`; tests in `packages/core/test/rn.test.ts`.
- **Asked:** RN-compat sweep P1.14–P1.17.
- **Chosen:**
  - `useFocusEffect` over `useFocus`; `useCallback` returns the function; `useRef` is a plain `{ current }`.
  - `useNavigation()`: `goBack`, `canGoBack`, `push`, `replace`, `pop(n)`, `popToTop`, `isFocused`. No `navigate`
    (React Navigation's jumps back to a screen already open; `push` never does). `useRoute()`: `{ key, name, params }`.
  - `AsyncStorage`: Promise API over its own store `rn.async-storage`, apart from `storage`, so RN code that reads
    strings and `null` never meets zn's typed values. `mergeItem` merges JSON deeply, as RN's.
  - `BackHandler.addEventListener` adds to the screen being built, else to the top screen, and stops when that screen
    closes. RN's is global; zn's Back handling is per screen, and a handler left on a closed screen would be a leak.
  - `useColorScheme()` gives the scheme now (a body runs once). Documented; `scheme(light, dark)` follows changes.
  - `setImmediate` / `clearImmediate` are globals (a 0 ms timer), as RN code expects them without an import.
- **Not given on purpose:** `useMemo` (it would never compute again; `computed` does), `useState` / `useEffect` /
  `useContext` (zn's signals differ; a look-alike would mislead).
- **Risk if wrong:** the global `setImmediate` could clash with a library that sets its own; none in zn's bundles.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 119. CSS colour names and `hsl()` in the shared colour parser (JS core + compiler, built 2026-11-05)
- **Where:** `packages/core/src/color.ts` (used by the compiler and at run time); tests in
  `packages/template/test/writer.test.ts`.
- **Asked:** RN-compat sweep P1.3.
- **Chosen:** the 148 CSS names (RN's list) and `hsl()` / `hsla()` with CSS Color 4 math. The name table is one string,
  turned into a Map the first time a name is read, so a bundle that uses no names pays nothing at start.
- **Cost:** about 4.5 KB more JS in the ZeroBill prototype bundle (the table).
- **Risk if wrong:** a colour that was a build error (`"red"`) now builds. That is the point. `"reddish"` still fails.
- **Other options:** fold names only at build time (no run-time names from data). Rejected: a colour from the server
  or a signal would then fail at run time only.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 120. The OTA "check now" push runs natively and never reaches JS (push plugin v2, built)
- **Where:** `ZnMessagingService.otaCheck`, `PushRules.OTA_KEY`.
- **Chosen:** a data message `zn_ota=check` calls `ZnOta.check()` in the FCM service and waits for it (at most 15 s),
  without starting the JS task. `PushPlugin(otaCheck = false)` turns it off.
- **Why:** Pavan's D (2026-11-04): an OTA "check now" push after v1. A broken JS bundle is exactly when a fix must
  still arrive, so the path must not need JS. The check asks only the app's configured OTA server, with the same
  signature checks as a start, so a forged push can at most cause one extra check.
- **Risk if wrong:** a topic message to every phone makes every phone hit the OTA server at once. Send it to a small
  topic, or in waves.
- **Other options:** a JS handler that calls `Updates.check()` (fails with a broken bundle); a separate FCM service in
  core (core would then depend on Firebase).
- **Evidence wanted:** the OTA server's load from one topic message, before ZeroBill uses it for all phones.
- **Reviewed 2026-11-10 (Fable 5.2):** concern: the path is right (native, no JS), but one topic message makes every
  online phone call `/v1/check` within seconds, and each check does two database writes. Before using it for all
  phones: load-test the server, and add a way to send in waves (for example one FCM topic per rollout bucket group, so
  10 sends reach 10 % each).

## 121. A tap on FCM's own notification gives the data to JS; the plugin opens no link by itself (push plugin v2, built)
- **Where:** `Opens.kt`, `Push.getInitialNotification`, `Push.onNotificationOpenedApp`.
- **Chosen:** as in RN Firebase: the message's data comes to JS once (the app was closed) or as an event (it was
  behind). The app opens `data.link` itself. The plugin's own `Notifications.show` still opens its `link` natively.
- **Why:** on a cold start the tap's Intent has no link (FCM builds it), and core's start link is read before plugins
  can add one; an automatic link would open on some starts and not others. JS deciding is the same on both paths.
- **Risk if wrong:** apps that forget the two calls land on the start screen after a tap. §51 says to call them.
- **Other options:** core API to add a start link from a plugin (host API 9); `click_action` intent filters.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 122. A button with no link runs a JS task; a button with a link opens the app (push plugin, Notifications v2, built)
- **Where:** `Actions.kt`, `ZnNotificationAction`, `Notifications.onAction`.
- **Chosen:** like notifee's background `ACTION_PRESS`: a button without `link` goes to a broadcast receiver, which runs
  the JS task `push.action` (8 s) with the notification's data and the typed reply. A button with `link` is an
  Activity PendingIntent, the same as a tap on the notification. The notification is not cancelled by itself.
- **Why:** Android 12+ blocks "trampolines" (a receiver that starts an Activity), so a button that must open a screen
  has to be an Activity intent from the start. Leaving the notification as it is lets the task decide (update after a
  reply, cancel after "Mark as read").
- **Risk if wrong:** apps that forget to cancel leave a stale notification; after a reply, a spinner stays. README and
  §52 say it.
- **Other options:** cancel on every press (notifee doesn't); open the app for every button.
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 123. Lock screen default is "private" (push plugin, Notifications v2, built)
- **Where:** `PushRules.visibility`, `NotificationsModule.show`.
- **Chosen:** every notification the app shows sets `VISIBILITY_PRIVATE` unless `visibility` says otherwise.
- **Why:** it is already Android's default for most phones, but some phones and user settings show everything; a
  payments app should hide amounts unless it chose to show them.
- **Risk if wrong:** promotional notifications show only "zn sample" on the lock screen; apps set `"public"` for those.
- **Other options:** Android's own default (no call).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 124. Scheduled notifications are shown natively by an alarm; inexact by default; the boot receiver is the app's (push plugin, Notifications v2, built)
- **Where:** `Schedule.kt`, `ZnNotificationTrigger`, `ZnNotificationBoot`.
- **Chosen:** `schedule` saves the `show` options and sets `setWindow` with a 10-minute window (exact only when asked
  and allowed). Not `setAndAllowWhileIdle`: on the emulator its window was 3/4 of the wait (+44 min for an alarm an hour
  ahead), so a reminder for tomorrow could show many hours late. `setWindow` waits in deep Doze until the phone wakes.
  The alarm's receiver runs the same `show` code with no JS. Repeats (hourly, daily, weekly) set the next alarm after
  each show. The plugin sets all alarms again at every app start; the boot receiver is in the plugin but declared only
  by an app that wants it (Pavan: opt-in, 2026-11-04). `cancel` and `cancelAll` remove scheduled ones too (notifee does).
- **Why:** an alarm must work with the app closed and JS not started, and a broken bundle must not stop a reminder.
  No exact-alarm or boot permission is added to every app that uses push.
- **Risk if wrong:** times can be up to 10 minutes late, and later in deep Doze (shown when the phone wakes); on phones with aggressive battery savers (Xiaomi, Oppo) alarms of a
  swiped-away app may not fire at all (`isBatteryOptimized`, `openSettings("battery")`).
- **Other options:** WorkManager (no exact times, minimum 15 minutes for periodic); notifee's AlarmManager with exact
  alarms by default.
- **Evidence wanted:** a check on a Xiaomi or Oppo phone with the app swiped away.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 125. Remote Config values are pushed to JS with each answer, so reads are plain calls (Remote Config plugin, built)
- **Where:** `plugins/firebase-remote-config/src/index.ts`, `RemoteConfigModule.result`.
- **Chosen:** every answer of `setDefaults`, `fetch`, `activate`, `fetchAndActivate` and `getAll` carries all values
  with their source; JS keeps them and `getValue` reads that copy. Before the first answer, JS's own defaults answer.
- **Why:** RN Firebase's `getValue` is synchronous (it reads native constants at start); zero-native calls are async,
  and a payment screen must not wait on a promise to read a switch. Remote Config templates are small (a few KB).
- **Risk if wrong:** a very large template (hundreds of keys, long JSON values) crosses the bridge on each answer.
- **Other options:** an async `getValue`; a native snapshot read at runtime start (core change).
- **Evidence wanted:** none.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 126. Performance: on by default, URLs without the query, network traces through a new add-only core hook (Perf plugin, built)
- **Where:** `plugins/firebase-perf/android/.../PerfPlugin.kt`, `ZnFetch.addClientSetup` (core; replaced by
  `ZnFetch.addInterceptor` on 2026-11-04, entry 105: "add-only" was a rule in the docs, not in the code).
- **Chosen:** collection on by default (Firebase's default; it is diagnostics, like Crashlytics). An OkHttp interceptor
  on core's client makes one HttpMetric per request, with the URL's query and fragment removed (`url` rewrites or
  drops). Screen traces per top route with frame counts from Android's FrameMetrics on the Activity's window. Core
  gets `ZnFetch.addClientSetup` (add-only, after the app's `configure`), like `addJsErrorListener` (Pavan's B).
- **Why:** the app is one Activity, so Firebase's automatic screen traces would be one screen; its Gradle plugin's
  bytecode rewrite isn't needed because all fetches go through one client. A plugin must not replace the app's pins.
- **Risk if wrong:** a team that treats performance data as needing consent must turn it off until then
  (`setPerformanceCollectionEnabled(false)` or `firebase_performance_collection_enabled=false` in the manifest).
- **Other options:** ~~off until consent like Analytics~~ (this line was made wrong by d2911e4, 2026-11-04: Analytics is
  now on by default too, so Perf and Analytics both collect from the first start; to wait for consent, either one needs
  its manifest flag, `firebase_performance_collection_enabled=false` for Perf); the Firebase Perf Gradle plugin.
- **Evidence wanted:** whether ZeroBill's consent screen covers diagnostics.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 127. An absolute Stack child takes no room; an absolute Svg sized by its insets gets no aspect ratio; a missing plugin is reported at start (runtime + compiler, built 2026-11-05)
- **Where:** `ZnRenderer.kt` STACK branch + `absoluteChild()`; `compile.ts` `svgNode()`; `ZnSvg.kt` (24 dp fallback);
  `ZnBundles.kt` `warnMissingModules()`.
- **Asked:** ZeroBill port on the Lava, asks R29, R30, R31 (prototype `docs/framework-asks.md`). Pavan: fix if it doesn't
  break the port (app-home-tabs read all 31 `<Stack>` in the port: none breaks).
- **Chosen:**
  1. R29: an absolute child without a full fill (start + end + top + bottom) goes in `matchParentSize`, so Compose's
     Box sizes itself from the normal children only and then measures the absolute one at that size. `absoluteChild`
     measures it (set dp size: unbounded, so it is kept; `%`: of the Stack; no width: at most the Stack's width; no
     height: unbounded) and places it at its inset, or by the Stack's alignment. It reports the Stack's size.
     Before, the Box grew to fit it (a 220 dp header shape made a 90 dp Stack 220 tall; a tooltip made lines jump).
  2. R30 was not the aspect code: an Svg with only `height` gets `aspectRatio` from its viewBox, and an absolute Svg
     with `start` + `end` got it too, so 360 dp wide gave 792 dp tall. Now `start` + `end` (or `top` + `bottom`) on an
     absolute Svg count as that axis's size. The 24 dp fallback in `ZnSvg` skips such an Svg.
  3. R31: after the bundle is chosen, its `requires.modules` is compared with the registered modules. A missing one is
     one `Log.e` naming the modules and the fix (`ZnPlugins.register`), and in debug the dev error screen (not a
     blocking screen). The app still starts. Downloaded bundles were already refused by the OTA check; this catches
     the APK's own bundle.
- **Why:** RN's `position: 'absolute'` is out of the flow; ported headers, badges and tooltips depend on it. A plugin
  in Gradle but not registered failed with only "failed" / an endless progress bar.
- **Risk if wrong:** (1) changes old bundles once the new APK is on the phone. A Stack whose size came only from an
  absolute child is now smaller: a Stack with only absolute children and no size is 0 x 0, and a child with no width
  in it gets 0 width. An absolute child with no height is measured with unbounded height, so a vertical `Scroll` or
  `List` inside one needs a height (Compose throws on an unbounded scroll). (3) could warn about a module an app
  leaves out on purpose: the port and the sample have none.
- **Other options:** (1) a custom Layout for Stack (more code, same result); keep growing the Stack and document it.
  (2) skip the aspect ratio only for `preserveAspectRatio="none"`. (3) refuse to start in debug.
- **Evidence wanted:** the port's receipt and TxnInfo on the Lava. Checked on the Android 13 emulator: RN props lab
  "Absolute children take no room" (Stack 41 dp from its text, shape 120 dp stretched over the next row, end/bottom
  dot, 220 dp bubble from a 120 dp Stack), Tabs lab (Scan button 25 dp up and centred, badges incl. "₹22.1k+"),
  Offers banner, the older contentContainerStyle FAB; no missing-module error in the sample.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 128. Registry 16: runtime text spans with onPress, dashed and dotted lines, includeFontPadding (compiler + JS core + runtime, built 2026-11-05)
- **Where:** `compile.ts` `needsRuntimeSpans` / `runtimeSpans`; `packages/core/src/text-spans.ts`; `ZnRenderer.kt` TEXT
  branch, `spannedText`, `drawTextDecoration`; `ZnTemplate.kt` `znDashedBorder`, `borderDashes`, `parseSpanPresses`;
  `registry.ts` (16: `includeFontPadding` 281, `borderStyle` 282, `textDecorationStyle` 283, `spans` dynamic,
  `onSpanPress` event 23).
- **Asked:** ZeroBill port asks R28, R11 / R23 / R7, R16 / R21 / R22. Pavan: R28 option A (opt-in, off by default);
  dashed lines and spans "required" before the pilot (checkout divider, Platform Fee label, Welcome Terms / Privacy).
- **Chosen:**
  1. Spans: when a `<Text>` has JSX inside an expression (`.map`, `&&`, `? :`) or a nested `<Text>` with a runtime
     value or `onPress`, the compiler turns its children into one JS expression (`span(style, onPress, children)`,
     spliced into the code as written) and `runs()` flattens it in a `computed` into the same two values as
     build-time spans: texts joined by U+001F, styles as JSON. Two slots, one event (`onSpanPress`, payload = span
     index). Native makes each `onPress` span a Compose `LinkAnnotation.Clickable`. Static spans are unchanged.
  2. `borderStyle` dashed / dotted: the shape stroked along the middle of the border, and the top / bottom lines as
     dashed lines, with RN Android's pattern (dashed 3w on 3w off, dotted 1w 1w). Works with a runtime border width
     or colour.
  3. `textDecorationStyle` dashed / dotted: Compose has only solid lines, so the renderer draws the line itself from
     the text layout (each line's left, right and baseline; about size/18 thick, size/10 under the baseline). Whole
     `Text` only, not spans.
  4. `includeFontPadding: true` = Compose `PlatformTextStyle(includeFontPadding = true)`. Default stays false.
  Registry 16 had been held for the paused compiler pack G3 / G4; it is used here (G3 / G4 take the next number).
- **Why:** RN code builds bold parts from server text, links inside sentences and dashed dividers this way; LLMs and
  migrators write it first time. Two slots keep native's one format for spans, so nothing new to parse.
- **Risk if wrong:** a runtime-spans `<Text>` is empty until JS runs (a skeleton without that text). Unknown style keys
  at runtime are dropped silently (written ones fail the build). Span handlers are the ones from the last rebuild of
  the text (a handler that reads a signal still reads it when tapped). RN Android draws textDecorationStyle solid, so
  zn now differs from RN Android there (on purpose: it matches the design and iOS). The underline place is close to
  Android's, not exact. `PlatformTextStyle(includeFontPadding)` is deprecated in Compose and may go; then R28 needs
  another way.
- **Other options:** spans: a `<Text spans={[...]}>` prop (not RN's shape; an LLM won't write it), or a Markdown
  plugin first (later, on top of this). Dashes: a per-span textDecorationStyle (needs drawing per span range).
  includeFontPadding on by default (every existing zn screen would grow 2-3 dp per line).
- **Evidence wanted:** Lava: the port's Welcome Terms / Privacy, checkout divider, TxnInfo labels; TalkBack on the
  links. Checked on the Android 13 emulator: RN props lab "Dashed lines, font padding, spans": dashed pill, dotted
  box, dashed divider, dashed underline and dotted line-through, includeFontPadding 2.3 dp taller, Terms and Privacy
  taps logged (a tap on plain text does nothing), bold spans from data change colour and an `&&` span appears.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 129. zIndex works on a child of Column / Row / Box / Pressable (runtime + compiler + writer, built 2026-11-05)
- **Where:** `ZnRenderer.kt` (Column, Row and vertical Scroll child loops apply `Modifier.zIndex`); `compile.ts`
  `stackChildCheck`; `writer.ts` + `registry.ts` `ZINDEX_ANY_SINCE = 16`.
- **Asked:** ZeroBill port R23 part 2, checked on the Lava: with R29 fixed, a tooltip bubble in the label's own Stack
  no longer makes rows jump, but the next row ("Paid amount") draws over it. Pavan: "sure" to letting zIndex work on
  any child, as in RN.
- **Chosen:** Compose's `zIndex` orders a child among its siblings in any layout, so Column, Row, Box and Pressable
  now pass it on (only Stack did). A row with `zIndex: 10` draws its absolute bubble over the rows after it. Still a
  build error under Scroll, List and Carousel. A template that uses zIndex outside a Stack (or at its root, where the
  writer can't see the parent) needs registry 16; nothing has shipped with 16, so it joins that number.
- **Why:** RN orders by zIndex among siblings in every View; a ported tooltip, dropdown or badge row relies on it.
- **Risk if wrong:** a component with zIndex at its root inside a Stack now asks for registry 16 (a false match: only
  asks for a newer app). Drawing order changes only where zIndex is written, which was a build error before.
- **Other options:** an overlay / popover layer (a portal), still possible later for menus that must cover everything.
- **Evidence wanted:** the port's TxnInfo tooltip on the Lava with RN's shape. Checked on the Android 13 emulator: RN
  props lab, a bubble from row 1 (`zIndex: 10`) drawn over row 2's yellow background.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 130. Lottie: RN's `ref` methods are state sent as view props, not native calls by view id (lottie plugin, built 2026-11-05)
- **Where:** `plugins/lottie/src/api.ts` (`lottieController`, `lottieProps`), `LottieView.tsx`, `LottieRules.start` /
  `cancelled` in `plugins/lottie/android/.../LottieRules.kt`, the play effect in `LottieView.kt`.
- **Asked:** the ZeroBill port needs RN's `ref` methods: the Welcome slides call `view.reset(); view.play()` on the
  visible slide and `pause()` on the others, and `resume()` / `pause()` on focus changes.
- **Chosen:** the controller keeps `{ mode: auto | play | pause | stop, restart, plays, from, to }` in a JS signal and
  sends it with the view's props. `reset()` and `play(start, end)` raise `restart`; native goes back to the start when
  it sees a new `restart`. Every `play()` and `resume()` raises `plays`, so a second `play()` after a play ended still
  reaches native (the rest of the state would be equal). Native remembers the (restart, plays) of a play without loop
  that reached its end and treats it as stopped until the next call, as RN does (a new `progress` then only shows that
  frame). So calls in one tick count together (`reset(); play()` = start again), and a call made before the view
  exists is not lost. `ref` is a plain prop in zn: the component hands the controller to a callback or a `useRef`
  object, and `null` on cleanup. The webview plugin's pattern (a module call with the view's id, after a "ready" event)
  was not used.
- **Why:** state is easy to make right with props that coalesce per tick; commands are not. No native view table, no
  race between "ready" and the first call, no async answers to handle, and one way for JS to reach the view.
- **Risk if wrong:** a call is a state, not an event: two `play()` calls in a row look like one (on RN the second
  `play()` while playing does nothing visible either). `onAnimationFinish(true)` needs native to remember that a play
  was running when the effect was cut (`Last.running`), which is the subtlest code here. A future method that is truly
  an event (`seekAndPlay` twice in one tick) would need a counter like `restart`.
- **Other options:** module calls by view id (webview); a command list in the props with a sequence number (native acks).
- **Evidence wanted:** the ZeroBill Welcome carousel (4 slides, loop clones) on the Lava: only the visible slide plays,
  it starts from frame 0 each time it comes into view, and slides pause under Login. Checked on the Android 13 emulator
  (debug and R8 release) in the lottie lab: play, pause, resume (also after 3 s), reset, a second play after the end,
  parts both ways, reset while playing, `progress` after an ended play. The first emulator run found two bugs in this
  design (no `plays`, no "ended" rule), both fixed and covered by `LottieRulesTest`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 131. Lottie: `LottieView` fills its parent; `style` on it is a type error, no compiler change (lottie plugin, built 2026-11-05)
- **Where:** `plugins/lottie/src/LottieView.tsx` (`style={{ width: "100%", height: "100%" }}`), `LottieViewProps.style?: never`.
- **Asked:** RN code sizes the animation with `style` on `LottieView` itself (`style={{ width: 140, height: 140 }}`,
  `style={styles.lottie}`). A zn component can't pass a style through: layout is folded at build time (§35, §47).
- **Chosen:** the view fills its parent, as `PdfView` and `WebView` do. Ported code moves the style to a `View` around
  it. `style?: never` in the props makes `tsc` say so at the call site ("not assignable to type 'undefined'"), with the
  prop's doc comment saying what to do.
- **Why:** no compiler or registry change for one plugin, and the same rule as the other native views.
- **Risk if wrong:** the zn build itself does not check a component's props against its type, so an app that skips
  `tsc` gets a `style` that is silently dropped and a view the size of its parent. Every ZeroBill call site needs the
  small edit (7 places in its RN code).
- **Other options:** a compiler rule that turns `<LottieView style={X} />` into `<View style={X}><LottieView /></View>`
  (works for every NativeView wrapper, a compiler change); runtime `width` / `height` on native views (the bigger fix
  second-opinions 100 names); an aspect-ratio box from the file's size (a jump in layout when the file loads).
- **Evidence wanted:** how often ported RN code passes a style to plugin components. If often, the compiler rule.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 132. Lottie: assets only, "Remove animations" shows the last frame, one parse thread, lottie-compose 6.7.1 with its appcompat (lottie plugin, built 2026-11-05)
- **Where:** `LottieFiles.kt`, `LottieRules.assetPath` / `motionOff` / `newPlay`, `plugins/lottie/android/build.gradle.kts`.
- **Chosen:**
  - **Sources:** only `asset:` paths, from the running bundle (an OTA copy if it has the file, else the APK), like
    `asset:` images. No `https` URLs: Lottie's `fromUrl` uses its own `HttpURLConnection` and disk cache, outside
    `ZnFetch` (pins, interceptors). Paths with `..`, `/` at the start or `\` are refused. The cache key names the
    bundle's copy, so an update never shows an old cached file.
  - **Motion:** with the animator scale at 0 (Remove animations, battery saver), a play shows its end frame at once and a
    play without `loop` sends `onAnimationFinish(false)` (what Lottie's own `LottieAnimationView` does, so what RN does).
    A "reduced motion" marker in the file wins (Lottie's drawing does that). Other scales divide the speed, as
    lottie-compose does.
  - **Threads:** one `zn-lottie` thread parses files, so 4 slides don't fight the start of the app for CPU.
  - **Library:** `com.airbnb.android:lottie-compose:6.7.1` (2025-10-31), Lottie 6.x like lottie-react-native 7.x. It
    brings appcompat 1.6.1 and okio 1.x as dependencies; Gradle picks the app's okio 3.x (OkHttp 5), whose Java API
    Lottie's calls still match, and R8 drops appcompat.
- **Why:** files ZeroBill ships are in the app; a network path would be a second HTTP stack in a payments app. Showing
  the end frame keeps the meaning (a tick, a full icon) for users who turned motion off.
- **Risk if wrong:** a file whose last frame is empty (a fade-out) shows nothing with motion off. An okio 1 → 3 API
  difference would crash only when Lottie reads a file; the lab reads JSON and `.lottie` in debug and release, so the
  calls Lottie makes today work. An app without appcompat elsewhere pays more if R8 can't drop it (measured +85 KB
  in the sample, which has no new appcompat classes).
- **Other options:** show the first frame with motion off; a `reducedMotion` prop; `https` sources through `ZnFetch`
  into a file, then `LottieCompositionSpec.File`.
- **Evidence wanted:** ZeroBill's `.lottie` files in use (9) with motion off on the Lava (is each last frame a good still?).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 133. Markdown: our own small parser, not a library (`@zero-native/markdown`, built 2026-11-05)
- **Where:** `plugins/markdown/src/parse.ts`; README; guide §58.
- **Asked:** ZeroBill port asks R16 / R21 (offer details and notifications need bold, italic and links from server
  Markdown). Pavan suggested a Markdown plugin; the parent session asked for "a small, fast parser of your own or a
  small library: measure its JS size".
- **Chosen:** our own parser, about 490 lines with comments: 5.3 KB minified for the parser, about 10 KB with the components (3.7 KB
  gzip, about 27 KB of Hermes bytecode). It reads what ZeroBill's RN `MarkDownView` read (headings, lists, quotes,
  lines, bold, italic, strike, `<u>`, code, links) plus fenced code, nested lists, escapes, `<br>` and autolinks. It
  gives plain data (blocks of runs); the component maps runs to span styles.
- **Why:** a library would either give HTML (snarkdown, marked: we'd parse it again) or a big token tree
  (markdown-it: about 100 KB minified, many features we must then turn off for safety). We need a narrow, safe subset
  and data we can map straight to spans. Every search in the parser is bounded, so broken server text stays linear
  (a test parses 20000 characters of nothing but `*`, `_`, `[`, backticks, `~`, `<` and `(` in well under 0.5 s).
- **Risk if wrong:** edge cases differ from CommonMark (emphasis rules are simpler: a closer is the next matching
  delimiter with no space before it; lazy paragraph lines don't join list items). A server author who tests in a web
  Markdown preview may see a small difference.
- **Other options:** markdown-it with a token walker (full CommonMark, ~10× the size); micromark (exact, larger and
  slower on Hermes); keep the RN view's regex split (smaller, but no nesting, and `*a **b** c*` breaks).
- **Evidence wanted:** a dump of real `offer.details` and notification bodies from the server, run through
  `parseMarkdown`, compared with what the RN app shows today.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 134. Markdown: lines inside a paragraph stay lines (`@zero-native/markdown`, built 2026-11-05)
- **Where:** `parse.ts` `joinLines`, `parseMarkdown`.
- **Chosen:** a single newline inside a paragraph is a line break, as in ZeroBill's RN `MarkDownView` (it joined lines
  with `\n` and RN `Text` showed them). CommonMark would join them with a space. A list ends at a line that is neither
  an item nor indented under one (also as the RN view did); CommonMark would join that line to the last item.
- **Why:** the server's texts were written and checked against the RN view. Matching it keeps offers looking the
  same after the port.
- **Risk if wrong:** text written for a CommonMark renderer (a CMS, an admin tool with a web preview) shows hard line
  breaks where the author wrapped lines.
- **Other options:** a `softBreaks: "space" | "newline"` option (cheap to add when an app needs it).
- **Evidence wanted:** the same server dump as entry 133: do offer texts contain wrapped lines meant as one line?
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 135. Markdown: links do nothing unless the app says so; no HTML, no images (`@zero-native/markdown`, built 2026-11-05)
- **Where:** `Markdown.tsx` `linkPress`; `parse.ts` (HTML, images); README "Limits".
- **Chosen:** a link span is tappable only when the app passes `onLinkPress`, and the package opens nothing itself.
  The URL goes to the app as written: no allow-list inside the package. HTML tags show as text (only `<u>` and `<br>`
  are read, as in the RN view); `![alt](url)` shows only its alt text, so server text can't make the app load
  anything.
- **Why:** a payments app must decide which links open (https to its own hosts, `tel:`), and RN's `MarkDownView`
  silently called `Linking.openURL` for any link (its default link ignored `onLinkPress`). Making the app write the
  check keeps that decision in one visible place.
- **Risk if wrong:** an app may write `onLinkPress={Linking.openURL}` and open whatever the server sends (`upi://`,
  `intent:`). A built-in default allow-list (https only) would be safer by default but would surprise apps that want
  `tel:` or deep links.
- **Other options:** an `allowSchemes` prop with `["https"]` as default; showing a link's host before opening (a
  confirm sheet) for hosts not on a list.
- **Evidence wanted:** a security review of how the ZeroBill port writes `onLinkPress`. Checked on the Android 13
  emulator: the lab's links reach `onLinkPress` with URL and text; `javascript:` and `zn://` were refused by the lab's
  own check; with no `onLinkPress` nothing is tappable (unit test).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. ZeroBill's `onLinkPress` needs a security read: it must never pass a link
  straight to `Linking.openURL`.

## 136. Image viewer: sharp zoom from our own region decoder on Coil's disk copy, not a library (image viewer plugin, built 2026-11-05)
- **Where:** `plugins/image-viewer/android/.../SharpSource.kt`, `ImageViewerScreen.kt` `rememberSharp`, `ViewerRules.kt`
  (`visibleArea`, `snapped`, `sampleSize`, `storedRect`).
- **Asked:** ZeroBill ask R15: an official viewer for store photos and receipts (RN zooms 0.8x–5x with
  react-native-gesture-handler).
- **Chosen:** Coil decodes each picture at the screen's size (as `<Image>` does). When the zoom rests and Coil's copy
  would be stretched, Android's `BitmapRegionDecoder` reads only the part on screen from the original (Coil's disk copy
  for https, the file for `asset:` and `zn://file`), at screen pixels, and draws it over Coil's copy. EXIF turns of
  90 / 180 / 270 degrees are mapped; mirror images get no sharp part. One part per page, at most 2.5 screens of pixels,
  dropped on low memory. The pdf viewer does the same with PdfRenderer.
- **Why:** a receipt photo is tall: at fit it is small, and reading it needs 2–3x zoom. A screen-size copy is blurry
  there; a full decode of a 12 MP photo is 48 MB (out of memory on low-end phones). No new library (0 bytes added;
  `exifinterface` already comes with Coil).
- **Risk if wrong:** a server that answers `Cache-Control: no-store` leaves no disk copy, so zoom stays soft (logged
  "no disk copy"). While moving, only Coil's copy shows; the sharp part appears ~120 ms after the fingers stop (a short
  soft-to-sharp change, as in Google Photos). One part, not tiles: a big zoomed area costs up to 2.5 screens of memory.
- **Other options:** Telephoto (`me.saket.telephoto:zoomable-image-coil3`): tiles, edge handoff to the pager, well
  tested, but a new dependency to keep in step with Compose and Coil, and its gestures differ from RN's screen. A
  second, bigger Coil decode (2x screen) when zoomed: simpler, still soft at 5x on a receipt, more memory.
- **Evidence wanted:** on the Lava, a real ZeroBill receipt photo zoomed to read the line items; a store's CDN
  photo's `Cache-Control` header (must allow a disk copy).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 137. Image viewer: Back, the close button and a swipe all answer `{ index }` (image viewer plugin, built 2026-11-05)
- **Where:** `ImageViewerScreen.kt` (`BackHandler` inside the screen), `plugins/image-viewer/src/index.ts` `open`.
- **Chosen:** every way the user closes the viewer gives `{ index }` (the picture on screen). Null only when the app
  closed it (`nav.back()`, `nav.reset()`) or the promise was lost to a kill. The screen takes Back itself with a Compose
  `BackHandler`, which comes before the host's.
- **Why:** an app that keeps a photo strip in step (react-native-image-viewing's `onImageIndexChange`) needs the last
  index whatever way the user left. With the core default (Back gives null), the answer would depend on which button
  the user pressed.
- **Risk if wrong:** unlike the scanner, Back is not null here, so "null means the user backed out" is not true for this
  screen (the README says so). If an app turns on Android's predictive back, its preview won't play for this screen
  (not checked: the sample doesn't use it).
- **Other options:** keep the core rule (Back → null) and give the index only from the close button and swipe; or no
  answer at all (`Promise<void>`).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 138. Image viewer: only https, `asset:` and `zn://file` links; no headers, no `data:` (image viewer plugin, built 2026-11-05)
- **Where:** `ViewerRules.kind`, `ImageViewerScreen.kt` `imageModel`, README "Links that load".
- **Chosen:** the viewer loads `http(s)://`, `asset:<path>` and `zn://file/<name>`. `file://`, `content://`, other `zn://`
  kinds and `data:` URLs show the error state. Request headers are not supported.
- **Why:** the params come from a bundle that can come over the air, so they must not name a file path (guide §35).
  The params are also saved with the back stack (for a restore after a kill), so a login token in headers would be
  written to disk in plain text, and a base64 `data:` picture would make that save big. The RN screen took `data:`
  URLs (from the web bridge), but no ZeroBill screen in the port sends one.
- **Risk if wrong:** a receipt image that needs a login header can't be shown. Fix then: the app downloads it to a
  `zn://file` handle first (as `Pdf.download` does), or a later version takes headers from a native store by key.
- **Other options:** pass headers and keep them out of the saved params (native memory only; lost after a kill).
- **Changed 2026-11-05 (Pavan's ask):** `content://`, `file://` inside the app's own folders, `data:` up to 5 MB and
  headers are now supported, with headers and `data:` held in native memory only. See 143; the rest of this entry is the
  first version.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (see 143).

## 139. Document scanner: ML Kit's Play services module, the one exception to "bundle, don't download from Play" (document-scanner plugin, built 2026-11-05; Pavan's call)
- **Where:** `plugins/document-scanner/android/build.gradle.kts` (`play-services-mlkit-document-scanner:16.0.0`),
  `DocScanModule.status` / `download`, `DocScanRules.status` / `playProblem` / `scanRefusal`.
- **Chosen:** Google ML Kit's document scanner. It has **no bundled version**: the models and the screens are a Google Play
  services module that Play downloads on first use and all apps share. Our rule for the QR scanner and others is "bundle"
  (downloads fail on full, low-end phones), and Pavan made this plugin the one exception (2026-11-05). To make it safe:
  - `getStatus()` from Play's `ModuleInstallClient.areModulesAvailable` (checked with `javap` on play-services-base 18.5.0),
    after `GoogleApiAvailability.isGooglePlayServicesAvailable`: `available`, `not_downloaded`, `downloading` (with Play's
    state, bytes and total), `failed` (try again), `unavailable` (not on this phone), each with a `reason`.
  - `download()` with `installModules` and a status listener; progress goes to JS as `status` events. A second call joins.
  - Every Play Task has a 15 s limit for its first answer (`timeout`): a Task that never ends must not hang a screen. Seen
    once on the emulator right after a reboot (`getStatus` answered `failed` / `timeout`; a later check said `available`).
  - A scan with the module missing doesn't fail: ML Kit shows Play's own download screen, then the scanner (emulator, ~20 s).
  - Nothing throws for a Play problem: `scanDocument` answers `unavailable` (`not_downloaded`, `play_services_old`, ...).
- **Why:** ZeroBill's receipt capture already uses this scanner in the RN app, and no bundled scanner of the same quality
  exists for Android (edge finding, crop, ML clean-up). Our own (CameraX + an edge model) is weeks of work.
- **Risk if wrong:** on a full or offline phone the scanner never arrives, so the user can't scan at all. The app must keep
  "type by hand" or "pick a photo" (README, guide §60). Play can also change or retire the module; ML Kit's client is the only
  piece in our APK.
- **Other options:** (a) bundle our own scanner: CameraX + an edge model (OpenCV or a small TFLite model) + our own crop
  screen; (b) take a photo with `@zero-native/media` and crop with `Media.edit` (no edge finding); (c) a server-side crop.
- **Evidence wanted:** on ZeroBill's users, how often `getStatus` says `not_downloaded` / `failed` at the receipt screen, and
  how long the first download takes on the Lava with low storage. If often, (a) or (b) as a fallback.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (Pavan's call). The app must keep a way without the scanner.

## 140. Document scanner results: on ZnLaunch, one handler per run, until ack; the promise path acks before it answers (document-scanner plugin, built 2026-11-05)
- **Where:** `plugins/document-scanner/src/index.ts` (`waiting`, `handed`, `scanDocument`, `onResult`), `DocScanModule.onResult`
  / `collect` / `forget`, `DocScanRules.withResult` / `collect`.
- **Chosen:** the same flow as `Media` (§31, §35, guide §38): the job (id, tag) is on disk before ML Kit opens; ML Kit's answer
  goes in the job on disk before JS hears it (ZnLaunch's `readResult`); the result comes at every start until `ack`. On top,
  for "once, never twice":
  - **One handler per run:** a result goes to the waiting promise, else to the first `onResult` handler. A second handler in
    the same run never gets it (the RN app uploaded every scan twice when it listened two ways). If the first handler's
    screen goes away without `ack`, a later handler in the run may take it.
  - **First answer wins** in native: a second answer for the same job is dropped (`withResult` returns null).
  - **The promise path acks, then answers** (as `Media`). A kill in the moment between the ack and the app's own save loses
    that answer; the files stay on disk (7 days) but nothing points to them.
  - A `tag` per scan (the app's order id), given back in every result: the RN app needed this ("cached result for another
    target", its `DOC_SCAN_TARGET`).
- **Why:** "never lost" is ZnLaunch's ack rule; "never twice" in one run is what a screen expects; across runs only the app can
  make an upload safe to repeat (key it on `r.id`).
- **Risk if wrong:** a handler that never acks keeps the answer coming at each start and makes the next scan fail with
  `unacked`. A second listener (main.ts and the screen) doesn't get the answer, which may surprise someone who expects every
  listener to hear it.
- **Other options:** give the promise result an `ack` too (no loss in that moment, but an API RN users don't expect);
  deliver to every listener (RN `DeviceEventEmitter` style); native read-and-clear (refused: guide §31, a rollback could lose it).
- **Evidence wanted:** a kill test right after the promise answers (hard to time); ZeroBill's ReceiptCapture code using
  `onResult` with `tag`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 141. Document scanner files: ML Kit's files are moved, not copied; own names; its own launch key; ML Kit started early only after a kill (document-scanner plugin, built 2026-11-05)
- **Where:** `DocScanModule.take` / `ours` / `trim`, `DocScanRules.pageName` / `pdfName` / `toDelete`, `DocScanModule.KEY`,
  `DocScanModule.startIfScanOpen` / `startMlKit`.
- **Chosen (ML Kit start):** the scanner plugin removes ML Kit's start-up provider, so this plugin starts ML Kit itself:
  off the main thread before the first status check or scan, and, after a kill while the scanner was open, synchronously in
  `register` (Application.onCreate), because Android rebuilds ML Kit's helper Activity in the new process before anything else
  runs and its constructor needs ML Kit (without this: a crash and a `lost` scan, found on the emulator). A marker file in
  `noBackupFilesDir` says "the scanner is open"; every app start pays one file check, and ML Kit's start (12 ms debug, 21 ms
  release on the emulator) only in that case.
- **Other options (ML Kit start):** keep ML Kit's provider (every app start pays for ML Kit, the scanner plugin's reason to
  remove it); start ML Kit in every `register` (same cost); an `androidx.startup` initializer (same cost, more code).
- **Chosen:** ML Kit's invisible delegate Activity runs in our process, and ML Kit's files land in our own cache folder
  (`file://` links). `collect` **moves** each file into `ZnHandles.fileDir` with our names (`docscanner-<id>-<n>.jpg`,
  `docscanner-<id>.pdf`), so a full phone never needs room for two copies. A link outside our folders (a `content://` one)
  is copied to a dot name first and renamed when whole. Only `file` and `content` links are opened. The launch key is
  `docscanner` and the file prefix `docscanner-`, not `docscan`, because the ZeroBill prototype's own plugin uses `docscan`
  for both; an app with both would otherwise mix their results and our cleanup would delete its PDFs.
- **Why:** low-storage phones are ZeroBill's normal case; a move is instant and atomic on the same disk.
- **Risk if wrong:** if a later ML Kit version writes somewhere else (another app's provider), the copy path runs; if its link
  then needs a grant that ends with our Activity, a kill gives `access_lost` (scan again), as `Media` documents.
- **Other options:** copy and leave ML Kit's file (ML Kit cleans its own folder at some point); give JS ML Kit's own link.
- **Evidence wanted:** ML Kit's link scheme and folder on more phones and Play services versions. Checked only on the Android 13
  emulator (Play services 26.40): files in `cache/mlkit_docscan_ui_client`, moved out, that folder left empty. The ML Kit start
  time on the Lava after a kill.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 142. Markdown: spacing chosen for reading, not copied from the RN app (`@zero-native/markdown`, built 2026-11-05)
- **Where:** `plugins/markdown/src/Markdown.tsx` (line heights, marker columns, quote and code boxes),
  `render.ts` `spaceAbove`, `DEFAULTS`, `DEFAULT_COLORS`; README "Limits".
- **Asked:** the ZeroBill prototype's offer screen on the Lava (prototype 347386f): colours exact, but the list was
  dense: 21 dp lines, 4 dp between items, a 20 dp bullet column, so the text started far from the bullet and lines
  wrapped early. Pavan: the RN app is "not the gold standard", pick what looks right. The parent session gave the
  numbers below.
- **Chosen:**
  - Line height 22 dp for paragraphs, list items and quotes (14 sp body); `MarkdownText` stays 20; code 20.
  - 14 dp between blocks, 10 dp between items of one list (14 where a bullet list meets a numbered one), 12 dp above and
    below a rule line (1 dp, #E5E7EB), nothing under the last block.
  - Why 10 and 14 (changed from 6 and 10 on 2026-11-05, after a Lava check): one line of text draws about 16.5 dp
    tall, because the line height is trimmed at the top and bottom. So a gap of g between two text boxes looks like
    g + 5.5 dp of line spacing. With 6, an item began only 0.5 dp further down than a wrapped line, so a wrapped line
    looked like a new item. Now: lines 22 dp apart, items 26.5, blocks 30.5. The first version also had a fixed 22 dp
    marker box, which made one-line items taller than their text, so the gaps were uneven. The box has no height now.
  - Marker column 16 dp for bullets (the dot and about 10 dp of gap), 24 dp for numbers (fits "10."), so the text lines
    up inside one list; 16 dp indent per level. Markers • ◦ ▪, colour #9CA3AF.
  - Headings, size / line height: h1 22/28, h2 19/26, h3 17/24, h4 15/22, h5 and h6 14/20, all 700. 16 dp above a
    heading (none when first), 6 dp under it, so it sits with the text it introduces. A rule keeps its 12 dp under a
    heading.
  - Quote: #F3F4F6 box, radius 8, a 3 dp #D1D5DB bar on the start side, 12 dp from the bar to the text, 8 dp top and
    bottom, text #4B5563, not italic. Code block: #F3F4F6, radius 8, padding 12.
  - The quote box and bar, the code box and the rule colours can change at runtime (`colors` prop): backgroundColor is a
    runtime prop, so this costs nothing. Sizes stay fixed.
- **Why:** offer terms are 5-10 short bullet lines read on a small phone; a tighter bullet column and a little more air
  between items and lines make each term read as its own line. Headings close to their text group the content.
- **Risk if wrong:** a heading font made bigger through `styles` keeps its level's line height (fixed at build time),
  so it could look tight. Body text above about 16 sp outgrows the 22 dp line. Numbers past 99 overflow the 24 dp column.
  The quote bar is an absolute child that stretches by `top` + `bottom` (R29 rules); on an older APK without them it
  could take no height.
- **Editable spacing (added the same day, Pavan asked whether apps can change it):** a `spacing` prop with these
  numbers as `DEFAULT_SPACING`, all runtime. Each gap is the padding on the start or top edge of one node: a block's
  `paddingTop` (block, item, heading and rule gaps), a list row's `paddingStart` (indent), the quote and code boxes'
  four paddings. The marker column is an empty box whose width is its `paddingStart`, with the marker drawn over it as
  an absolute child (40 dp wide, so "10." doesn't wrap). **Why padding:** per-edge padding is in the registry's runtime
  props (`DynamicProps`); `gap`, margin and `width` are build-time, so they would need a template per value or a
  registry change. Line heights, corner radius and the bar width stay build-time.
- **Other options:** keep RN's 21 / 4 / 20; a `density: "compact" | "comfortable"` prop (two template sets); a
  build-time line height choice later if an app needs other line heights.
- **Evidence wanted:** the prototype's offer screen on the Lava with these numbers. Checked on the Lava in the sample
  lab, before and after: the old 20 dp column pushed "10." text out of line; now 1-10 line up, bullet text is 16 dp
  from the dot, the quote bar runs the box's full height, and a compact `spacing` applies at runtime.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 143. Image viewer: `file://` only inside the app's own folders, `content://` through ContentResolver, `data:` capped at 5 MB, headers and `data:` in memory only (image viewer plugin, 2026-11-05; Pavan's ask, safe form)
- **Where:** `ViewerRules.kind` / `filePath` / `insideRoots` / `dataStart` / `safeHeader`, `ImageViewerScreen.kt` `appFile` /
  `imageModel`, `ViewerHeld.kt`, `SharpSource.open`, `src/index.ts` `viewerParts` / `open`. Replaces part of 138.
- **Chosen (`file://`):** loads only when the resolved path (`File.canonicalPath`: `../` and symlinks followed) is inside
  `cacheDir`, `filesDir`, `getExternalFilesDir(null)` or `externalCacheDir`, and is a file. Any other path shows the error and
  logs a refusal. A `file://` with a host other than empty or `localhost` is refused.
- **Why:** Pavan asked for `file://` (RN viewers take it). A bundle comes over the air, so a free `file://` would let a bad
  or broken OTA bundle read any path the app can read (`/sdcard/...`, shared folders) and show it. The app's own folders are
  what a real app needs (its downloads, media plugin photos, cache), and match the `zn://file` rule (guide §35).
- **Chosen (`content://`):** opened with `ContentResolver`, for Coil and for the sharp zoom. No extra check: Android decides
  (a provider the app may not read throws, and the picture shows the error).
- **Why:** a `content://` link only works when Android gave the app a grant (a picker, a share) or the provider is open to
  it. That is the same rule RN's `Image` follows.
- **Chosen (`data:`):** only `data:image/...;base64,`. The size is checked from the text length before decoding: over 5 MB
  decoded, or not base64, keeps no bytes and the picture shows the error. All `data:` pictures held together are capped at
  20 MB; over that, the oldest viewer's go first, and inside one viewer the later ones are dropped.
- **Chosen (headers and `data:` storage):** `ImageViewer.open` sends them to native (`ImageViewer.hold`, module v2) under a new
  key, then pushes the route with only the key. The params say `held:data` in place of a `data:` link. The held parts live in
  a process-wide map (newest 8 viewers), removed when the user closes that viewer. After a kill they are gone: those pictures
  show the error. Header names must be plain tokens and values have no CR / LF / NUL; others are dropped and only the name is
  logged. Values are never logged; `data:` content is never logged (only its first part up to the comma).
- **Why:** the route params are saved in the Activity's saved state (`ZnNav` writes the back stack there). That has a size
  limit (a big string risks `TransactionTooLargeException`) and is handed to the system, so a token there leaves the app.
- **Risk if wrong:** a picture fetched with a token sits in Coil's memory and disk cache under its link, like any picture; the
  same link opened later without the token shows the cached copy (README says so). A `nav.push` straight to the route with a
  `data:` link or headers doesn't get them (README: use `open`). A viewer closed from JS (`nav.back()`) keeps its held parts
  until newer viewers push them out (no core hook says "this screen left for good").
- **Other options:** headers in params (refused: token in saved state); a native "download first" call that writes a
  `zn://file` (more API, slower first view); `file://` anywhere with a runtime switch (an OTA bundle could flip it).
- **Evidence wanted:** a real ZeroBill receipt link behind a login, end to end, on the Lava. A `content://` link from
  another app's share sheet (only the app's own provider and a missing MediaStore id were checked).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 144. React habits that read a value once: build errors where the value can really change, `return null` draws nothing (compiler + runtime, 2026-11-05; Pavan's go)
- **Where:** `compile.ts` `checkOnceTraps`, `propUses`, `NOT_SIGNAL_METHODS`; `plugin.ts` `checkOnceTraps`; `view.ts`
  `mountChild`. Tests: `compiler/test/once-traps.test.ts`, `screen-roots.test.ts`. Guide §61.
- **The problem:** a zn component's body runs once (as in SolidJS). React runs it on every render, so RN code is full of
  values worked out in the body. Probed on 3da5efc: all of these compiled and then went wrong without a word.
  - B1: a child that returns `null` threw a TypeError; the part stayed empty (and red in debug).
  - B2: an `async` component compiled, then failed at runtime ("v.setup is not a function").
  - T1: `const missing = p.amount <= 0` shown in the JSX stayed "missing" after the amount changed (the ZeroBill payment
    sheet's "missing ₹9" next to "₹9 APPLIED").
  - T2: `if (loading()) return <Spinner />` in a child kept the spinner for good.
  - T3: `function Row({ title })` never updated its title.
- **Chosen:**
  - B1: `null`, `undefined` or `false` from a child draws nothing, as in React. What its body started lives on until the
    parent removes the part.
  - B2: a build error.
  - T1–T3: build errors with the fix, but only where the value can really change:
    - A trap that reads a signal always counts. "A signal read" is a call with no arguments: `store.amount()` (not a
      built-in method such as `trim()` or `Date.now()`), or `loading()` where `loading` is made with `signal` / `computed`
      in the same file.
    - A trap that reads only props counts only when that component's props can change while it stays mounted: it is
      used outside a row with a prop that reads a signal, or it passes on the props of a parent whose props can (followed
      up the tree, in the app build).
    - Not in a screen: its props are its route's params, which don't change while it is open.
    - Not in a row (`.map`, a List's `renderItem`): a row mounts again when its item changes, so its body is fresh
      (checked 2026-11-05 on the fake host, both kinds).
    - A read inside a nested function is not checked: a handler or `computed(() => ...)` runs later.
- **Why so narrow:** the first, wide version (every props read, every no-argument call) flagged our own Lottie and
  WebView plugins (`const controller = lottieController()`), a signal made in a body, and 19 places in the ZeroBill
  prototype, nearly all of them rows (fresh on every change). Errors that are wrong get ignored. The narrow version finds
  0 in the sample and our plugins, and 1 in the prototype: `ChangeFieldScreen` reads `profile.user()` once, which is real.
- **Risk if wrong:** misses. A bare imported function call (`loading()` imported from a store) isn't seen as a signal
  read, because zn can't tell it from a factory. A prop that changes through something other than a signal (a parent's
  plain `let`) isn't followed. A value from props kept on purpose and shown in the JSX of a child whose props change is an
  error; the fix (`computed`, or read it in the JSX) is always correct, so no way to turn it off was added.
- **Other options:** rewrite these habits so they just work (destructured props into `p.title`, body values into
  `computed`, early returns into a ternary). Bigger compiler work; it would also hide what a zn component is. Later, if
  ports keep hitting it. Warnings instead of errors: easy to miss in a build log.
- **Evidence wanted:** the ZeroBill prototype building clean after its one fix; a second ported app.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 145. Registry 17: a Carousel with a height shares it out; TextField autoComplete as Android autofill hints (runtime + compiler, 2026-11-05; prototype asks R35, R36, Pavan's go)
- **Where:** `ZnRenderer.kt` `ZnCarousel`; `ZnAutofill.kt` `autofillHint`, `ZnTextField.kt`; `registry.ts`
  (`autoComplete` 284, `CAROUSEL_FILL_SINCE`), `writer.ts`, `compile.ts` `AUTOCOMPLETE_ALIASES`. Guide §11, §19.
- **R35, chosen:** only a Carousel with `height` or `flex` changes: in a `BoxWithConstraints`, the pager takes the
  height left after the dots (`weight(1f)`) and each page `fillMaxHeight()`. A Carousel with neither runs the exact
  old code (`Column(mod)`, pager with no height), so banners can't move. **Checked on the Lava:** the sample's offers
  banner has the same text positions to the pixel before and after; the lab's full-height carousel centres its page
  and puts the dots at the bottom. Pavan's hard condition (no change to carousels with no height) is met by that
  split, not by tuning. The prototype's banner (`BannerCarousel`, no height) takes the same old path; not seen on the
  Lava (needs a login).
- **Why a version mark:** it is a visible change to an existing component, so a bundle that uses it asks for 17 (as
  `ZINDEX_ANY_SINCE`). Only bundles with a Carousel that has a height or flex; others keep their version.
- **Know:** a page is as wide as its content (a horizontal pager's slot is full width, the page isn't stretched), as
  RN's horizontal FlatList item. `alignItems: "center"` on a page centres only if the page is full width (`width:
  "100%"`, or a full-width child). Left as is, because stretching pages would change carousels with no height too.
- **Risk if wrong:** a Carousel with `flex` inside a Row (flex there means width): it gets the new path; with a
  bounded height from the Row it fills it, otherwise it falls back to the old layout. Not seen in any app yet.
- **R36, chosen:** `autoComplete` with RN's names, mapped to Compose's `ContentType` (`semantics { contentType }`), on
  the `TextFieldState` field (which Compose autofill supports). RN's other names fold into one value in the compiler
  (`one-time-code` → `sms-otp`, `current-password` → `password`, ...). `textContentType` is dropped, as RN does on
  Android. An unknown name is a build error that lists the valid ones. "off" adds no hint (RN sets
  `importantForAutofill="no"`; Compose has no simple twin, so Android may still guess).
- **autoFocus waits for the screen's slide (found on the pilot's login):** Android's autofill reads a field's place once,
  when it gets focus. `autoFocus` focused it in the first frame of the push, when it was still 720 px to the right, so
  nothing was offered, and a later tap on the focused field didn't ask again (Compose keeps `requestAutofill`
  internal). Now a field with an `autoComplete` hint focuses once the screen's enter transition has ended
  (`LocalZnScreenSettled`, from navigation3's `LocalNavAnimatedContentScope`); without a hint it focuses at once, as
  before. Cost: the keyboard opens about 300 ms later on such a screen (after the slide, which most apps do anyway).
  Checked on the Lava: Dev → Text input (a push), the phone field's session had on-screen bounds and Gboard offered the
  number. **Still open:** a user who closes the keyboard and taps the still-focused field gets no new autofill offer.
- **No credit card hints** (`cc-number`, `cc-csc`, ...): a payments app framework shouldn't invite card autofill
  until an app asks for it with a reason. Easy to add later.
- **Checked on the Lava:** the sample's phone field with `tel-national`: Gboard's strip offers the phone's own number
  (not tapped). The prototype's login field (`phone-pad`, no hint, pre-17): nothing offered. Not checked: `sms-otp`
  with a real SMS, other keyboards and phone brands, TalkBack.
- **Other options:** a free-text `autofillHints` prop (Android's own strings): more power, but not RN's names, and
  typos would pass silently.
- **Evidence wanted:** the pilot's OTP field with a real SMS (with and without the app's hash); a Samsung phone.
- **Checked 2026-11-06:** a real SMS with the app's hash, in Pavan's real login on the Lava: the SMS Retriever read it and
  the code reached the field with no typing. Still wanted: Gboard's own `sms-otp` offer from an SMS without the hash, a
  Samsung phone.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.


## 146. OtpInput is a core native component, with react-native-otp-entry's API (registry 18, 2026-11-06; Pavan's go: "Option A, in the core")
- **Where:** `ZnOtpInput.kt` (boxes, hidden field, caret, filter, theme), `otp-input.ts` (ref), `compile.ts`
  `otpInputElement`, `registry.ts` (OtpInput 34, otpTheme 285, otpType 286, blurOnFilled 287, invalid 288,
  onFilled 24). Guide §62. Read first: react-native-otp-entry 1.8.6 (341 lines), the RN customer app's Verify screen.
- **Chosen:** native, in core. A zn JS component can't take box sizes from props (layout is fixed at build time,
  guide §47), so RN's `theme` would not port. As a core element the compiler reads `theme` where it is written and
  turns it into the template, so the boxes are drawn before JS, and focus, caret, paste and autofill need no JS per key.
- **Same as RN:** one hidden field over the boxes (react-native-otp-entry's own design), the props and defaults, the ref
  (`focus`, `blur`, `clear`, `setValue`), the box styles in RN's order (base, focusColor + focused, filled, disabled).
- **Different, on purpose:** a paste keeps the allowed characters (RN drops the whole paste); Indic digits become 0-9;
  boxes stay left to right in RTL; TalkBack gets one field (RN: one button per box); `clear()` fires onTextChange("");
  zn's `error` state. `setValue` travels in a value slot ("n\u0001code"), so the Keyboard module needed no new method.
- **Found while building:** the hidden field first used `alpha(0)`, as RN uses opacity 0. Compose leaves see-through
  nodes out of TalkBack, so the field wasn't in the accessibility tree at all. Now the text is drawn in no colour.
- **Checked on the Lava (debug):** RN's theme looks like RN's; Gboard offers "Auto-fill code from messages" (not
  tapped); typing, backspace, setValue (change, filled, blur, keyboard closed), a messy fill "12 34 56" → 1234, clear +
  focus, wrong OTP (red), disabled (typing ignored, no caret), 5-character secure alphanumeric ("a1-B2c3" → 5 dots).
  The accessibility tree has one focusable field with the code and the label.
- **Not checked:** TalkBack speaking it (the label shows as a child node of the field in the tree; whether TalkBack reads
  it as one item needs a person), a real SMS through `@zero-native/android-play-auth`, a long-press paste, other keyboards, release.
- **Checked 2026-11-06:** a real SMS through `@zero-native/android-play-auth` filled the boxes with `setValue`, then `onFilled`
  verified, in Pavan's real login on a release build (pilot app). TalkBack, long-press paste and other keyboards still open.
- **Risk if wrong:** keyboard quirks (Samsung keyboard, SwiftKey) around the hidden field. Fallback for an app: a plain
  `TextField` still works.
- **Other options:** a plugin on `<NativeView>` (theme as runtime JSON: boxes drawn only after JS); a JS component in the
  app (sizes fixed inside it).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 147. Native constants before the JS starts; device-info; push HTML and presses; links that match no route (core + plugins, 2026-11-06; Pavan's go)
- **What:**
  - Core: a native module can give constants (`ZnModule.constants()`), read in JS with `nativeConstants(name)`.
    Native sets them as one JSON string on the global `__zn_constants` before the main script (new engine call
    `setGlobalString`, JNI `ZnNative.setGlobalString` with UTF-8 bytes).
  - `@zero-native/device-info`: react-native-device-info's API on top of it.
  - Push: notification text is HTML when it has a tag or an entity; `Notifications.onPress` and
    `Notifications.getInitialNotification` for taps with no `link` (native version 3).
  - `startApp(routes, { onUnmatchedLink })`: a link that matches no route reaches JS with the whole URL.
- **Why this way:**
  - Constants: Hermes here runs bytecode only, so JS can't be set up by a source snippet; a global string is the
    smallest engine change. It is not part of the host API (no version raise): JS treats it as optional, and a bundle
    that needs device-info already needs the `DeviceInfo` module, which an older APK lacks.
  - Device-info's changing values have no `Sync` form: a sync call into native would block the JS thread on binder
    calls. RN code that uses them gets a type error, not a silent stale value.
  - HTML only when the text has a tag or entity: Android's HTML reader turns line breaks into spaces, so always
    parsing (as notifee does) would change plain text with `\n`. Text with tags gets `\n` → `<br>` first.
  - Press keys: one per show (`id@nanoTime`), kept in memory, as FCM's taps. A notification with `autoCancel: false`
    tapped twice counts once per show.
  - Presses can't be faked by another app (found by app-home-tabs the same day): the launcher Activity is exported, so
    any app could send it the press extras. Each press PendingIntent now also carries a random value per install
    (private SharedPreferences "zn-push-press"), compared in constant time; without it the Intent is ignored. Chosen
    over a non-exported trampoline Activity: no extra Activity hop next to `singleTop` and `handleExtraActivity`.
    **Still open, older than this:** FCM's own notification taps (`Push.getInitialNotification`,
    `onNotificationOpenedApp`) read the launcher Intent's extras and can be faked the same way, as in RN Firebase.
    Treat their data as outside input; a fix would need FCM's tap to go through our own PendingIntent.
  - Unmatched links go as the existing OPEN event with route -1: a bundle from before this logs "unknown route" and
    ignores it, so no host API raise.
- **Checked:** see the milestones entry of 2026-11-06 ("device-info, push presses, unmatched links").
- **Risk if wrong:** constants add to every cold start (measured in the milestones entry). A module whose
  `constants()` throws gives none that start (logged), the app still starts.
- **Other options:** constants in the app's storage (sync reads exist), written by native at each start: a disk
  write per start and a misuse of storage. A sync native call API: a bigger change, and a way to block the JS thread.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. FCM tap data can be faked by another app: ZeroBill must treat `data.link`
  as outside input and never open a pay screen from it without a check.

## 148. App layers: `startApp(routes, { top, overlay })` (core, 2026-11-06; asked by app-home-tabs for the offline strip, Pavan's go)
- **What:** two roots outside the screen stack. `top` sits above the screens and pushes them down by its height;
  `overlay` is over every screen. New NAV kind 11 LAYER (entry = root id, route = template id); host API 9.
- **Why this way:**
  - No compiler change: JS runs the layer component, reads its template id from the View, and sends LAYER before the
    slots, so native makes the root first (`renderRoot`'s new `beforeSetup`). Screens need the template in the
    manifest because native draws them before JS; a layer can wait for JS.
  - The screens are not given a smaller top inset. They keep their own status bar padding and are moved down by the
    layer's content height, so that padding sits under the layer. Shrinking the inset (RN's way) would change every
    screen's `insets()` and redraw full-bleed screens on each animation frame; this way nothing in a screen changes
    and the layer can animate in the layout phase with no JS.
  - The layer animates its own height (200 ms open, 250 ms close: RN's strip). `animate` can't do height yet, and
    the strip needs it. Removed content is gone at once, so the bar closes in its root's background colour (guide §64).
- **Checked:** JS tests (layers built after the first screens and before NAV STARTED; LAYER before slots; a layer that
  throws is left out), Kotlin tests, the debug sample on the emulator (strip on, screens moved down, native screen moved
  down, sheet kept over a screen change, Back closes it, green "Back online" then closed, real data and Wi-Fi off and on).
- **On the Lava:** a screen recording shows it opening in about 190 ms (one hitch of about 38 ms) and closing in about
  235 ms.
- **Not checked:** a dev reload with layers, landscape with a side cutout (the strip's text isn't kept clear of it), a release build.
- **Risk if wrong:** the layout of every screen now goes through one more Layout node; with no `top` it places the
  screens at 0 as before. A layer root that grows very tall would push the screens off: the app's choice.
- **Other options:** shrink the screens' top inset (above); draw the strip inside each screen (what the app would do
  without this: every screen changes).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 149. `<List inverted>` and a build error for a flipped List (registry 19, 2026-11-06; ask R13 from app-home-tabs, Pavan's go)
- **What:** RN FlatList's `inverted` on `<List>`, as Compose `LazyColumn(reverseLayout = true)`, bottom arrangement
  (also with `gap`), and a "follow the newest row" rule. A `<List>` with a static `scaleY: -1` (or `scale: -1`)
  transform fails the build.
- **Why this way:**
  - The merchant chat flipped the list and its rows with `scaleY -1` (how RN apps do it; RN's own `inverted` does the same
    internally). In Compose the drag follows the finger but the fling after it runs the other way (seen on the Lava and
    the emulator; likely Compose measures the fling speed outside the flipped layer). Fixing Compose's scrolling under a
    flip would be deep; reverseLayout is Compose's own way to do this.
  - Follow rule: Compose keeps the old first row in place by key when a row is added at index 0, which would hide a
    new message below. If the list was within 24 dp of the newest row before the change, it scrolls to row 0. Read
    from the old layout (a `derivedStateOf`, remembered per first key), so a user reading older messages is never moved.
  - The build error stops ported RN code from failing silently, as this chat did.
- **Checked:** compiler test (prop, refusal, flipped rows allowed), all JS tests, Kotlin tests, sample build; phone: see
  the milestones entry.
- **Not checked:** `stickyHeaderIndices` and pull to refresh on an inverted list.
- **Risk if wrong:** only lists that set `inverted` change; others get the same arrangement as before.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 150. Screens have no owner; native answers count only the runtime generation (core + runtime, 2026-11-06; bugs Pavan hit on the Lava, Pavan's go)
- **What:** (A) `nav.ts` `render()` and `mountLayer()` build with `runWithOwner(null, ...)`. (B) `ZnRuntime.dispatchAnswer`,
  `dispatchAnswerBytes` and `dispatchLatest` no longer drop while `reloading`; non-latest module events go through
  `dispatchLatest` too; `CallImpl.send` uses `active.remove(id, this)`.
- **Why this way:**
  - A: every root made by `createRoot` joins the current owner, which is right for parts of a screen and wrong for a
    screen: its life is the stack's, not the life of what opened it. Before, a push from a tap made the tapped row own
    the new screen, and a push from an effect made that effect own it. Detaching at the one place screens are built
    fixes every caller. The other choice, making `on()` handlers run with no owner, would break the rule that a
    timer a tap starts stops with its screen.
  - B: the generation check (JS thread) already drops answers for a replaced runtime, exactly. The `reloading` check
    (any thread) also dropped answers for the new runtime made before it was attached, which is when a main script's
    first calls come back. Taps (`dispatchEvent`) are still dropped while `reloading`: their instance ids belong to the
    old screens. Module events go to the runtime current on the JS thread; the new JS ignores events it has no
    listener for.
  - Batches the new JS makes before it is attached wait in native: `applyPending` takes nothing while `runtime == 0`,
    and the first apply after `attach()` takes them (unchanged).
- **Checked:** nav test (fails without A), all JS tests, Kotlin tests; emulator restart 0/2 answered before, 3/3 after.
- **Not checked:** the OTA phone matrix; the zn ZeroBill app on the Lava (its Back finishes the Activity, the sample's
  moves the task to the back on Android 12+, so the emulator check used `am start -f 0x10008000`).
- **Risk if wrong:** A: a screen that relied on being stopped by its opener (none known; close() and reset() still stop
  screens). B: an event from the old runtime's last moments reaching the new one (it has no listener yet, so ignored).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 151. What a tap's work belongs to: one-shot work to the screen, repeating work to the part (core, 2026-11-06; Pavan's pick "option 3")
- **What:** `on()` runs handlers through `runEventHandler`. Directly in a handler, `oneShotOwner()` gives the root above the
  part (the screen, an app layer). Native calls (`calls.ts`), `setTimeout` (and `requestAnimationFrame`, `setImmediate`)
  and `useAbortSignal()` attach to it. `setInterval` and listeners keep the current owner. A native call whose owner is
  an effect that runs again rejects `"cancelled"`; a call whose owner is disposed is still dropped quietly.
- **Why this way:**
  - Same family as bug A (150): the tapped part can go away before the tap's work ends (a tap that hides its own button,
    a list refresh that builds the row again). A native call then never settled and a timeout never fired, with no
    error: spinners forever, a frozen "Resend OTP".
  - Option 1 (everything to the screen) piles intervals and listeners up on the start screen, which never closes, and on
    `<List>` rows that scroll away. Option 2 (keep the part, reject "cancelled") leaves frozen timers and makes every
    tap handle "cancelled". Work that ends by itself costs nothing when moved up; work that repeats does.
  - Rejecting on an effect re-run: the code that waits is still on screen, so it must not hang. On dispose the screen
    is gone; rejecting there would show error toasts for a screen the user left.
- **Checked:** 6 tests (`one-shot-owner.test.ts`; 4 of them fail on the old code, 2 pin what didn't change), all JS
  tests (1141), types, the zn ZeroBill app's tests (870) and typecheck. ZeroBill: no `setInterval` started from a tap,
  and the UPI launch runs after an `await` (no owner).
- **Not checked:** a phone run (JS only, nothing native changed); every native call site in the ZeroBill app.
- **Risk if wrong:** a timeout or call started in a tap now lives until its screen closes instead of until its part
  goes. A timeout whose callback touched the gone part's signals now runs: harmless (no native node), but it runs.
  An unhandled "cancelled" from an effect re-run is now reported as an async error where it used to hang silently.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.
## 152. SecureStore: only "lost for good" deletes; "can't right now" rejects `temporarily_unavailable` (runtime + core, 2026-11-06; old-phone audit, Pavan's go)
- **What:** a read that fails is tried 3 times. It deletes the value and answers null only for errors that mean it can
  never be read again (`ZnSecureStore.Rules.lostForGood`). Every other error keeps the file and rejects with code
  `"temporarily_unavailable"` (`SecureStore.isTemporary(e)` in JS). A save makes a new key only when the error is not a
  known passing one (`Rules.passes`).
- **Why this way:**
  - Before, any read error deleted the value. Busy or not-ready Keystore errors are known on some Android 7-9 phones
    (and right after boot or an update). One such error meant: no token, logout, local data wiped, for a user who did
    nothing wrong. At 100M users a rare error is many users a day.
  - Deny-list, not allow-list: "lost for good" is a short known list (bad tag, broken or missing key, damaged file,
    Android 13+ "key does not exist / corrupted"). Unknown errors keep the value. A wrong "keep" costs a retry screen
    with "Log in again"; a wrong "delete" costs a logout and lost data.
  - A new code, not `"unavailable"`: zn already uses that for "no such module", and an app may treat it as "feature
    missing".
  - Older apps that don't know the code: the promise rejects instead of answering null. An app that catches and signs
    out is no worse than before; one that doesn't catch now shows an error instead of a silent logout.
- **Checked:** 6 Kotlin tests on the rules, 1 JS test, emulator: unreadable file → kept and rejected; damaged byte →
  null and deleted.
- **Not checked:** a real busy Keystore on an old phone (none here); vendor Keystores that report a lost key with an
  error outside the list (they now keep a dead file and reject every time: the app's "Log in again" button is the way
  out, and a save after login makes a new key, as before).
- **Risk if wrong:** an app that never offers "Log in again" on `temporarily_unavailable` could leave a user stuck on a
  retry screen if a vendor reports a lost key in a new way. The guide says to always offer it.
- **Reviewed 2026-11-10 (Fable 5.2):** change: two cases can still delete good values on old phones. (1)
  `UnrecoverableKeyException` counts as lost for good, but below Android 13 the Keystore wraps every load failure in
  it, also passing ones (binder or daemon trouble: "Failed to obtain information about key"). Treat it as
  `temporarily_unavailable` unless its cause says the key is missing or its blob is invalid. (2) On a save,
  `secretKey(create = true)` makes a new key when `getEntry` answers null. A null can come from a passing Keystore
  failure too; the new key then makes every other stored value unreadable (bad tag, deleted). If value files exist and
  the key looks missing, wait and try again, and reject the save instead of making a new key. Evidence: counts of
  `temporarily_unavailable` and of deleted values per Android version.
- **Built 2026-11-10 (Opus, Pavan's "get all small fixes done"): case (2) only.** `ZnSecureStore.secretKey`: when
  `getEntry` gives nothing but the Keystore still lists the key (`containsAlias`), reads and saves throw
  `KeyNotLoaded` (a ProviderException, so "passes": nothing deleted, no new key, JS gets `temporarily_unavailable`).
  With no stored value a save may still replace the key. Test: `ZnSecureStoreTest.aListedKeyThatDidNotLoadKeepsEverything`.
  Left: a key that stays listed but never loads would then fail every time (the app's "Log in again" covers it).
  **Case (1) not changed:** treating `UnrecoverableKeyException` as passing could leave a really lost key failing
  forever; first count it in the field (per Android version and maker), then decide.
## 153. `ZnSplash.holdUntilReady`: hold Android's splash until NAV STARTED, 1 s cap (runtime, 2026-11-07; R53 from app-home-tabs, Pavan's pick "(b)")
- **What:** a pre-draw listener on the Activity's content view cancels frames until `ZnNav.firstScreensUp` (set by
  NAV STARTED, or by START handled for a host API 2 bundle; reset when new first screens are opened) or until
  `capMs` (default 1000) has passed. Opt-in for each host; the sample turns it on only with
  `debug.zn.splash_hold_ms`, so its cold-start numbers keep their meaning.
- **Why this way:**
  - Android's own documented way to keep its splash (a pre-draw listener returning false); no
    `core-splashscreen` dependency. On Android 7-11 the theme's background shows instead.
  - NAV STARTED, not "first JS batch": it is the signal that the first screens are built, already used by the OTA
    safety nets. A first batch can be anything (an app layer, a timer's work).
  - A cap, because a JS error at start must reach the error screen, and a hung start must not look like a frozen icon.
- **Checked:** emulator API 33, debug: held until screens built (first frame right after "first JS batch"); cap
  reached → draws; recreated Activity → no frame held; fresh start in a kept process → held for the new screens;
  off → no listener.
- **Not checked:** a phone; Android 7-11 (no system splash there); the time cost on a real cold start.
- **Risk if wrong:** a start whose NAV STARTED never comes (a bundle that never calls `startApp`) always waits the full
  cap. The template-speed part of R53 (prepare faster) is still open; this only hides the blank frame.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 154. A branch runs before its parts: a `guard` on each part's root, and `runTop` in flush (core, 2026-11-07; ask from the ZeroBill payment pass, Pavan's go)
- **What:** `mountChild` sets `root.guard` to the `when` / `insert` / `each` / `<List>` effect that mounted the part.
  flush runs each queued effect through `runTop`: it walks up the owner chain, runs every stale guard it meets,
  outermost first, and skips the effect if a guard disposed it.
- **Why this way:**
  - Solid's answer to the same problem (`runTop`), and the order React gives by rendering top-down.
  - The part's root stays owned by the screen, not by the branch effect, as before: moving ownership would change
    what one-shot work and cleanups belong to (second-opinions 150, 151). A pointer changes only the run order.
  - The other fix, sorting the queue by depth, costs a sort on every flush and still needs a depth on each owner.
- **Checked:** the four shapes in `branch-order.test.ts` fail without it and pass with it; all JS tests; the sample's
  no-hands steps on the emulator.
- **Not checked:** a guard that throws (it is reported as today; the part stays, and its effect then runs with the new
  value, as before the fix). A `computed` inside a part is pulled by whoever reads it, not through `runTop`: a computed
  read from outside the part can still run with the new value.
- **Risk if wrong:** a screen that relied on a part's effect running before its branch (no known one). Cost: one walk
  up the owner chain per effect run, usually 2-5 steps.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 155. A push while START builds the first screens joins them, with no slide-in; Sheet `animateIn` (core + runtime, registry 21, 2026-11-07; asks from app-home-tabs, Pavan's go)
- **What:** `nav.push` while a screen is being built (or while START opens the first screens) is queued and done
  after that screen (or all the first screens) is in the stack, before NAV STARTED. Native marks a PUSH that comes
  before NAV STARTED `openedAtStart`: its push transition is none, its pop stays the route's. `<Sheet
  animateIn={false}>` snaps to its rest offset when opening and has no window animation.
- **Why this way:**
  - No new API for the app: the restore code it already has, moved out of a `setTimeout`. An explicit
    `startApp({ firstScreens })` hook was the other option; it needs the app to know at `startApp` time, before
    the store and launches are read in the first screen.
  - The queue also fixes a real bug: a push from a screen's body went below that screen in JS (show() renders, then
    adds to the stack) while native put it on top.
  - Native keys on "before NAV STARTED", the same signal the splash hold and OTA nets use, not on a new flag in the op:
    no host API bump, and an older APK still opens the screen (with a slide).
- **Checked:** `nav-start-push.test.ts` (body, effect, a restored stack of two, after START); all JS tests; emulator
  at 10x animations with the splash hold on: the splash fades straight onto the pushed screen with its
  `animateIn={false}` sheet at rest; with the hold off, the first screen shows for a moment first (its frames are not
  held), and the push still comes in without a slide.
- **Not checked:** the Lava; `nav.replace` / `reset` / `pushForResult` during a build (not queued: rare).
- **Risk if wrong:** an app that pushed from a screen body and relied on the old order (no known one).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 156. After a kill, the first resume waits up to 1 s for a late result before "lost" (runtime, 2026-11-07; found on the Lava in the ZeroBill payment pass, Pavan's go "start working on fixes")
- **What:** `ZnLaunch.onResumed`, at the first resume after a kill while a launch still waits: if the record has no
  result, it waits up to 1000 ms with START still held. A result in that time saves, then START runs at once. With
  none, the record becomes `lost` as before. A later result still replaces `lost` (unchanged).
- **Why:** on the Lava, in a process that a Firebase service had started before the Activity came back, the result
  came 24 ms after the resume. The app first saw `lost`, then the result. ZeroBill treats both right, but the first
  screen flashed the "we couldn't tell" state.
- **Why 1 s:** long enough for Android's late delivery (tens of ms) plus a busy cold start; short enough that a real
  `lost` (swipe away, see-through window) only adds 1 s behind the splash. Not a setting: no app needs another value yet.
- **Also changed:** the marker file is now deleted after the `lost` record is saved, not before. Before, a kill between
  the two left a "waiting" record nothing settles, and that key answered `busy` until it was acked.
- **Checked:** emulator, debug prop `debug.zn.launch_result_delay_ms`: 300 ms late, the first read is the result (no
  `lost`); 1800 ms late, `lost` then the result; 0, as before. Kotlin `ZnLaunchTest`. Matrix cases
  `late-result-after-kill`, `result-after-the-wait` added, not run in the full matrix yet.
- **Not checked:** the Lava; the full matrix (the see-through and swipe cases now take 1 s more).
- **Risk if wrong:** a start after a kill with a waiting launch takes up to 1 s more. No change when nothing waits.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 157. Sheet `animateIn` can be a value, read once when the sheet opens (registry 22, 2026-11-07; ask from app-home-tabs, Pavan's go)
- **What:** `animateIn` is in DynamicProps, so `animateIn={expr}` becomes a slot. Native reads it when the sheet opens
  (window fade and slide) and keeps that value while the sheet is open. A change while open does nothing.
- **Why:** one sheet for two cases: opened by the user (slides in) and brought back with the screen after a restart
  (already at rest). Before, an app needed two sheets or a key change.
- **Why read once:** the open animation happens once. A live value could stop a slide half way, with no gain.
- **Checked:** compiler test (literal = prop, expression = slot); emulator, RN props lab both ways.
- **Not checked:** the Lava.
- **Risk if wrong:** low. A literal works as before.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 158. Sheet and Modal windows clear `FLAG_DIM_BEHIND` (runtime, 2026-11-07; found on the Lava by app-home-tabs, Pavan's go)
- **What:** `Window.noDimLayer()` clears the flag on our Sheet and Modal dialog windows (only when it is set).
- **Why:** Android 14 drops a tap that passes through a window with a dim layer, even at alpha 0 ("untrusted touch",
  "Dim Layer for Task"). The closing sheet passed taps through but kept the flag, so the first keypad taps after
  closing the offers sheet were lost. Our own scrim draws the dim, so the system dim was never used.
- **Checked:** emulator (no change seen; Android 13 never dropped them); the Lava (Android 14): taps right after the
  close now land.
- **Risk if wrong:** a phone that draws its own dim from the flag would now show none. We set the amount to 0 before,
  so nothing visible changes.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 159. Scanner zoom: preview hidden until the zoom takes; auto-zoom glides; zoom in only (plugin, 2026-11-07; asks from app-home-tabs, Pavan's go)
- **`zoom`:** CameraX goes back to 1x at each camera open, so we set it at each open. The preview stays hidden until
  `setZoomRatio` takes (at most 600 ms), so no 1x frame shows. A refusal before the camera is active tries again,
  3 times, 120 ms apart. After 600 ms the preview shows anyway.
- **`autoZoom`:** ML Kit's `ZoomSuggestionOptions`. Each suggestion glides over 300 ms (`ValueAnimator`, decelerate,
  one `setZoomRatio` per frame). CameraX 1.4.2 has no smooth zoom (checked in the jar). Pavan called plain jumps
  "steppy". A new suggestion goes on from the current value; a pinch stops the glide and ML Kit's suggestions for
  that scan. With animations off in Android settings it jumps.
- **Zoom in only:** ML Kit only suggests zooming in (Google's docs). Our own zoom-out (for example after N s with no
  code) was offered; Pavan said no ("let's leave it here"). An app can still pass a lower `zoom` next time.
- **Checked:** `ScannerRulesTest` (3); Lava: zoom, auto-zoom steps and pinch work (before the glide).
- **Not checked:** the glide on the Lava (the emulator camera gives no frames).
- **Risk if wrong:** the glide calls CameraX up to ~18 times per suggestion. CameraX drops a call when a newer one
  comes, so this costs little; if a phone stutters, go back to jumps.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 160. `Splash.holdUntil`: release one JS turn late, then wait for the top screen to draw (core, 2026-11-07; ask from app-home-tabs, Pavan's go "Sure")
- **What:** `Splash.holdUntil(work, { maxMs })` asks native to keep Android's splash up. When `work` settles, JS sends
  `release` one JS turn later (`setTimeout 0`). Native lifts the splash when all holds are released AND the top screen
  is composed (`ZnNav.topComposed`), or at `maxMs` after the first screens are up. `capMs` still wins. A push while
  the splash is held comes in with no slide. A hold after the splash is gone is ignored, with a log line.
- **Why one turn late:** the app pushes its screen in the same `then` that ends the work. The nav batch goes out
  at the end of that turn; a release sent at once could reach native first, and the splash would lift onto Home.
- **Why `topComposed`:** even with the order right, the pushed screen needs one frame to draw. Without the wait,
  Home showed for one frame (emulator shots, 2026-11-07).
- **Why `maxMs` counts from the first screens:** the app can't know how long the cold start before JS takes. It
  knows how long it is willing to wait for its own work.
- **New module `Splash` v1, no host API bump:** a bundle that calls it needs a new APK; an old APK gives the normal
  "module missing" error.
- **Checked:** `splash.test.ts` (4); emulator: work done after 1.2 s lifts straight onto the pushed screen; work that
  never ends lifts at 412 ms (maxMs 400).
- **Lava, ZeroBill QR cold start (app-home-tabs):** the splash lifted at the 400 ms limit; `/init` answered about 30 ms
  later, so the black "starting" screen still showed. This is the app's call ([ZB]): a larger `maxMs`, or start
  `/init` earlier (before the first screens). Not decided yet.
- **Risk if wrong:** a cold start waits up to `maxMs` longer. A stuck `work` can't hold past `maxMs` or `capMs`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 161. WebSocket: 1 MB message cap, text frames only in v1 (core + runtime, 2026-11-08; parity batch 1)
- **What:** browser-compatible `WebSocket` API (`packages/core/src/websocket.ts`) backed by OkHttp (`ZnWebSocket.kt`)
  using the shared `ZnFetch.client` (so host certificate pinning, custom interceptors, and default user agent apply).
  Message sizes are capped at 1 MB (1,048,576 bytes) in both directions (measured as exact UTF-8 bytes in native via Okio Utf8.size). v1 is text frames only (`send(string)`).
- **Why 1 MB cap:** React Native apps frequently crash or run out of memory when continuous or oversized payloads flood
  the JS bridge. A hard 1 MB cap prevents Hermes heap exhaustion on low-memory Android devices. Sending > 1 MB throws
  `RangeError` in JS; an incoming server message > 1 MB emits an error event and closes the socket with code 1009
  ("Message too big").
- **Why text frames only in v1:** binary transfers across the bridge currently use one-off ArrayBuffers with call/answer
  lifecycles (`resolveBytes`). Without a streaming binary event channel, base64 encoding would incur unacceptable
  memory bloat. Rather than introducing a fragile workaround, v1 supports string frames cleanly and reports binary
  frames from servers as an error.
- **Teardown & background:** all active sockets are automatically closed on JS reload or OTA restart (`resetForReload`).
  Sockets are **not** closed when the app goes into the background; heartbeat and reconnection policies are left to the
  application.
- **Checked:** `websocket.test.ts` (10 cases covering URL syntax, subprotocols, lifecycle, invalid states, text-only and 1 MB guards).
- **Risk if wrong:** applications expecting binary WebSocket streams (e.g. audio/video raw buffers) must wait for
  binary event transport in a future milestone.
- **Correction (Opus review, 2026-11-08; see 179):**
  - A JS reload or OTA restart *cancels* the sockets (no close handshake), in `ZnWebSocket.reset()`.
  - Pings are not "left to the app": the shared fetch client pings every open socket every 10 s, also in the background
    (battery). Close sockets when the app goes to the background.
  - The 1 MB incoming cap protects JS only. OkHttp 5.5.1 reads the whole message into memory first and has no setting to stop that.
  - A binary frame from the server: one `error`, then we close with 1003. A message over 1 MB: `error`, then close 1009.
  - The handshake now sends the app's own User-Agent, as fetch does (it sent `okhttp/5.5.1`).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. The 10 s ping on open sockets in the background costs battery: close
  sockets on background in the app, or let the runtime do it.

## 162. Destructured props: rewrite at build time to read live (compiler, 2026-11-08; parity batch 1)
- **What:** simple destructured props in components and screens (`function Card({ title, size = "md", user: u }: Props)`)
  are rewritten at build time into `Card(__p: Props)`. Every read of a destructured prop in the component body, JSX,
  or nested handlers becomes `__p.title`, `(__p.size === undefined ? "md" : __p.size)`, or `__p.user`.
- **Why rewrite instead of build error:** React Native teams routinely destructure component props. In zero-native,
  component bodies run once at mount time, so destructuring would naively freeze prop values at mount. Rewriting to
  live property reads on `__p` preserves reactivity without requiring developers to change idiomatic component signatures.
- **Refused shapes:**
  1. `...rest`: would require object spread allocation or proxies at runtime.
  2. Nested destructuring (`{ user: { name } }`): reading nested properties at mount would evaluate once or crash if null.
  3. Array patterns (`[a, b]`): components take prop objects, not arrays.
  4. Non-constant default values (`{ size = computeDefault() }`): function invocations in defaults would re-execute on
     every read. Only literals and simple constants are allowed.
  5. Reassignments (`title = x`, `title++`): props are read-only.
- **Scope & shadowing:** inner scopes (e.g. `(title) => title.trim()` or `const title = ...` inside a block) shadow the prop
  name and are never rewritten.
- **Checked:** `destructured-props.test.ts` (16 cases covering simple, renamed, defaults, expression body, shorthand
  properties, all refused shapes, shadowing, handlers, `.map` rows, and template byte equivalence).
- **Risk if wrong:** an edge case in shadowing could either miss a prop rewrite or rewrite a shadowed inner variable.
  Mitigated by complete AST scope walking.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 163. Top-level `<Text onPress>` and row-laid Touchables (`flexDirection: "row"`) (compiler + runtime, 2026-11-08; registry 23; parity batch 1)
- **What:**
  1. `<Text onPress>` and `<Text onLongPress>` on top-level Text elements: allowed in the compiler and template writer
     (registry 23, `TEXT_PRESS_SINCE = 23`). In `ZnRenderer.kt`, `BasicText` receives a click / long-click modifier
     (`clickable` / `combinedClickable`) with `role = Role.Button` for TalkBack accessibility, without ripple or opacity
     change (matching React Native's `<Text>` behavior). Nested `<Text>` spans continue to use `onSpanPress`
     via `LinkAnnotation.Clickable`.
  2. Touchable / Pressable with build-time `flexDirection: "row"`: rewritten purely at build time in the compiler
     without runtime changes. Children are wrapped in a `<Row>`; layout keys (`alignItems`, `justifyContent`, `gap`,
     `rowGap`, `columnGap`) move to the `<Row>`; box styles (`padding`, `backgroundColor`, `borderRadius`, `height`,
     `width`, etc.) and press handlers stay on the outer `<Pressable>`.
- **Why pure compiler rewrite for row Touchables:** zero-native renders `Pressable` as a vertical Compose `Column`.
  Wrapping children in `<Row>` at build time allows full Compose layout support for row buttons without adding a second
  Pressable component or bifurcating the native runtime.
- **Why Row height is conditional:**
  - If the outer `<Pressable>` has an explicit `height` or `flex`, the child `<Row>` receives `height: "100%"`,
    ensuring that cross-axis centering (`alignItems: "center"`) centers vertically within the full Pressable height.
  - If the outer `<Pressable>` has wrap-content height (e.g. sized only by padding and its children), setting
    `height: "100%"` inside an unconstrained Compose `Column` would either expand to the entire screen or crash
    inside vertical scroll containers with `IllegalStateException: Vertically scrollable component was measured with an infinity maximum height constraints`.
    Therefore, wrap-content row Touchables leave the child `<Row>` height unset, so the Pressable naturally hugs the Row.
- **Why no ripple or opacity change on `<Text onPress>`:** in React Native, `<Text onPress>` provides no visual feedback
  unless nested in a touchable container. Setting `indication = null` matches React Native expectations while preserving
  proper screen reader semantics (`Role.Button`).
- **Checked:**
  - Compiler tests in `rn-compat.test.ts` and `compile.test.ts` (row Touchable key separation, wrap-content vs fixed height,
    top-level Text `onPress` and `onLongPress`, nested span `onPress` preserved, invalid `flexDirection` rejected).
  - Runtime Android unit tests pass (`:runtime:testDebugUnitTest`).
  - Sample bundle build: `sample_0` builds with `needs.registry = 23`.
  - Lab tiles in `RnPropsLab.tsx` for top-level Text press and row Touchables.
- **Risk if wrong:** a complex combination of `flexDirection: "row"` with custom Compose modifiers or unsupported layout
  keys could place a key on the wrong container. Mitigated by explicit key partitioning.
- **Correction (Opus review, 2026-11-08, M6):** `flex` gives the inner Row `height: "100%"` only when the Touchable's
  parent is not a Row. In a Row, flex sets the width, so two `flex: 1` buttons in a bottom bar filled the bar's whole
  free height. A written `height` still gives "100%". A dynamic `gap` already moved to the inner Row (checked).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 164. `<List horizontal>` / `<FlatList horizontal>` via `LazyRow` (runtime + compiler, 2026-11-08; registry 23; parity batch 1 G6)
- **Where:** `compile.ts`, `ZnRenderer.kt`, `writer.ts`, `registry.ts` (`LIST_HORIZONTAL_SINCE = 23`).
- **Chosen:**
  - `<List horizontal>` and `<FlatList horizontal>` lay out rows horizontally using Jetpack Compose's `LazyRow`.
  - The compiler requires `horizontal` on List to be a static boolean literal (`horizontal` or `horizontal={true}`).
  - Each item row root node in `LazyRow` is rendered with `definiteWidth = rootNode?.width != null` and unconstrained
    width (`Modifier`), allowing each card to size itself naturally or use an explicit width.
  - Padding from `contentContainerStyle` is applied as `contentPadding` on the `LazyRow`, so start/end paddings scroll
    cleanly with the items.
  - Gap is applied along the horizontal arrangement via `Arrangement.spacedBy(s.gap.dp)`.
  - Visible range tracking (`onRange`) and end pagination (`onEndReached`) continue to function without modification,
    as `LazyListState.layoutInfo.visibleItemsInfo` reports the visible item indices identically for both `LazyRow` and
    `LazyColumn`.
- **Refused features sideways (build errors):**
  1. `stickyHeaderIndices`: pinned headers along a horizontal rail have no standard mobile design analog and would
     obscure horizontal cards.
  2. `inverted`: inverted layouts are intended for vertical chat logs.
  3. Pull-to-refresh (`refreshing`, `onRefresh`, `refreshControl`): pull-to-refresh is a vertical gesture.
- **Why:** horizontal rails of unbounded or large items (e.g. merchant offerings, product rails with 100+ items) previously
  forced developers to use `<Scroll horizontal>` with `.map()`, eagerly mounting all card instances. `<List horizontal>`
  provides virtualized rendering with identical windowing and memory safety.
- **Risk if wrong:** horizontal rails with variable-height items could require alignment policies; solved by respecting
  `alignItems` mapped to `verticalAlignment(s.alignItems)`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 171. Dynamic layout values via reactive slots (compiler + runtime, 2026-11-08; registry 23; parity batch 2 H1)
- **Where:** `compiler/src/compile.ts`, `packages/template/src/registry.ts`, `packages/ui/src/index.ts`, `android/runtime/.../ZnRenderer.kt`, `ZnTemplate.kt`.
- **What:**
  1. Dynamic expression values (slots) are now supported for layout properties that previously required static numbers at build time:
     - Dimensions: `width`, `height`, `minWidth`, `maxWidth`, `minHeight`, `maxHeight`, `aspectRatio`.
     - Flex: `flex`, `flexGrow` (mapped to `flex`).
     - Offsets: `top`, `bottom`, `start`, `end` (on absolute children of `Stack`).
     - Margins & Padding: `margin` and all per-edge variants (`marginHorizontal`, `marginStart`, etc.), `padding` shorthands (`padding`, `paddingHorizontal`, `paddingVertical`).
     - Spacing: `gap`, `rowGap`, `columnGap`.
     - Radii & Typography: `borderRadius`, corner radii (`borderTopStartRadius`, etc.), `fontSize`, `lineHeight`, `letterSpacing`.
     - Visibility: `display: "none" | "flex"`.
  2. Structural keys remain build-time only: `flexDirection`, `flexWrap`, `alignItems`, `justifyContent`, `alignSelf`, `position`. They select the layout container or coordinate pass, so dynamic changes must use a ternary between elements (`cond ? <Row>...</Row> : <Column>...</Column>`). Dynamic expressions on these keys fail at build time with a clear explanatory error.
- **Compose Phasing Discipline:**
  - Sizing & Offsets: evaluated inside `Modifier.layout { measurable, constraints -> ... }` and `Modifier.offset { ... }`. Because slot state is read during the layout/measure pass, frame-by-frame dimension changes (e.g., animating width from 40 to 300 dp) execute with **zero recompositions** of the Composable node.
  - Margins, Gap, Shape, Typography: evaluated during node composition, recomposing **only that specific leaf node** without invalidating parent or sibling hierarchies.
  - `display: "none"`: returns `layout(0, 0) {}` during measure without placing the measurable, completely collapsing the node's space.
- **Percentages & Unset Values:**
  - Percentages (e.g. `"50%"`) resolve relative to the incoming `constraints.maxWidth` or `constraints.maxHeight`. If the axis is unconstrained (`Constraints.Infinity`), a developer warning is logged and the percentage is ignored.
  - Unset or unrecognized values (`null`, `undefined`, `"auto"`) fall back to default/unconstrained layout behavior rather than coercing to 0.
- **Why this architecture:**
  - Retains zero-native's core performance advantage (no Yoga layout bridge, direct native Jetpack Compose / SwiftUI mapping) while eliminating the major developer pain point of fixed layout dimensions.
  - Preserves byte-for-byte template equivalence for static layout props (no slots allocated when literals are used).
- **Checked:**
  - Dedicated compiler test suite in `compiler/test/dynamic-layout.test.ts`.
  - Android runtime unit tests pass (`:runtime:testDebugUnitTest`).
  - Sample bundle builds cleanly (`sample: wrote main.zn.ui`).
  - Full test suite passes: `1209 pass, 0 fail` and clean typecheck.
  - Interactive test screen `DynamicLayoutLab.tsx` added to sample app.
- **Correction (Opus review, 2026-11-08; see 175):**
  - Row and Column dropped `justifyContent` whenever `gap > 0` (B1). Fixed: `znHorizontalArrangement(justify, gap)` again.
  - A NaN or Infinity from JS (`done / total` with `total = 0`) crashed the app in `roundToInt`. Now every layout number
    from a slot goes through `ZnInstance.finiteNum`. A bad one counts as not written. A huge size is capped at 2^18 - 1 px.
  - A slot's shorthand (`paddingHorizontal`) beat a written per-edge value (`paddingStart`). RN's order now holds for
    both kinds (`ZnNodeSpec.mixedEdges`). The same applies to corner radii.
  - `display: "none"` now also leaves the child out of its Row or Column, so it takes no gap.
  - A slot's `aspectRatio` with no width or height uses the room the parent gives, as the static one does.
  - An Image with only a slot `borderRadius` is clipped to it.
  - `flexShrink` / `flexBasis` from a variable is a build error again (it was dropped silently).
  - "Zero recompositions" is true for sizes, min / max, aspectRatio and display (read while measuring). Margin, radius,
    gap and font values are read in composition and recompose that node.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 172. Top-level early returns rewritten to branch components (compiler, 2026-11-08; parity batch 2 H2)
- **Where:** `compiler/src/compile.ts`, `compiler/src/plugin.ts`, `compiler/test/early-returns.test.ts`, `compiler/test/once-traps.test.ts`, `compiler/test/screen-roots.test.ts`.
- **What:**
  1. Top-level guard returns (`if (cond) return X; return Y;`) in component bodies are now rewritten into generated module-level child components (`Card__after1`, `Card__after2`, ...).
  2. The parent component returns a nested ternary chain mounting the branches:
     `return loading() ? <Spinner /> : error() ? <ErrorView /> : <Card__after2 {...captured} />`.
  3. Pre-guard signals, functions, and plain values consumed by the tail are captured via AST free-variable analysis and passed as props to the generated tail component.
  4. Preserves fresh execution: in React Native, statements after a guard (e.g. `const sum = data().items.reduce(...)`) only execute when the guard branch is false. Plain ternaries evaluated the whole body once at mount, causing null-pointer crashes or stale values. The branch component unmounts and remounts when conditions change, running its body fresh every time.
  5. Screens with top-level guards now work: the screen check (`checkScreenRoots`) sees exactly one template return for the screen (the root ternary), satisfying the single-template manifest invariant.
- **Refused Shapes (Fail at build time):**
  - Returns inside loops (`for`, `while`, `do-while`), `try`/`catch`, `switch`/`case`, or nested blocks other than the top-level guard `if`.
  - A tail assigning to a local variable declared before the guard (it would mutate a local copy).
  - A pre-guard `let` variable that is reassigned anywhere in the component.
  - Generator components (`function*`).
  - Guards inside nested functions.
- **Checked:**
  - 15 dedicated compiler tests in `compiler/test/early-returns.test.ts`.
  - Updated `once-traps.test.ts` and `screen-roots.test.ts` to assert branch component generation and refusal of disallowed shapes.
  - Interactive lab section added in `examples/sample/src/DynamicLayoutLab.tsx` with toggleable loading/error signals and tail calculation over `data()`.
  - All 325 compiler tests pass, `test:types` clean, `sample:js` compiles cleanly (`DataCard__after1`).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Document one difference: state made after the guard starts fresh each
  time the guard flips.
- **Fixed 2026-11-18 (Opus; review findings #2 and #3):** point 3 only passed plain `const x = ...` names. Now every
  name bound before the first guard is passed: destructured (object, array, nested, rest), `function` / `class` / `enum`
  declarations, and a `var` inside a pre-guard block (it belongs to the whole function). A pre-guard JSX variable is
  no longer passed (it is not a value at runtime); the names its JSX reads (through JSX variables it holds, and the
  props) are passed instead. Tests check the output with TypeScript for names nothing declares.
  **Judgment calls (mine):** (a) the "pre-guard `let` reassigned" refusal now covers destructured names too
  (`let [a, b] = pair(); b = 2`). Same reason as for a plain `let`: the tail reads its copy once, at mount. This
  refuses a shape that built before (when the tail did not read it); no `.tsx` in this repo or in my-app has a destructured `let`. (b) The nested `var`
  and `class` / `enum` cases are rare, but cost a few lines and were the same ReferenceError.
  **Change:** drop (a) if a real app needs a reassigned destructured `let` before a guard that the tail never reads.

## 173. `<Canvas>` primitive: draw-only native 2D canvas vs bundling Skia (compiler + core + runtime, 2026-11-08; registry 23; parity batch 2 H4)
- **Where:** `packages/template/src/registry.ts` (Component `Canvas` = 35, Prop `commands` = 298), `packages/core/src/canvas.ts`, `packages/ui/src/index.ts`, `compiler/src/compile.ts`, `android/runtime/src/main/java/dev/zeronative/runtime/ZnCanvas.kt`, `ZnRenderer.kt`.
- **What:**
  1. `<Canvas>` primitive with reactive `commands` slot (prop id 298).
  2. Fluent builder `draw()` in `@zero-native/core`: `rect`, `roundRect`, `circle`, `oval`, `line`, `arc`, `path`, `text`, `save`, `restore`, `translate`, `scale`, `rotate`, `clipRect`.
  3. Paints support solid colours, stroke widths, caps (`butt`, `round`, `square`), joins (`miter`, `round`, `bevel`), dash effects, linear gradients, and radial gradients.
  4. Native Jetpack Compose implementation: executes inside `Modifier.drawWithCache` during the draw phase only. Updates trigger zero recompositions and zero layout passes.
  5. Safety ceiling: capped at 10,000 draw commands per frame. Overflows are logged and skipped to guarantee steady 60 fps without frame drops.
  6. Avoids bundling `@shopify/react-native-skia` (which adds 8–15 MB of C++ binaries).
- **Limits (Honest Framing):**
  - Draw-only: no child layout nodes inside `<Canvas>`.
  - No runtime GL shaders or custom SkSL color filters.
  - Commands serialized via JSON slot string across the bridge; suitable for 60 fps charts, progress rings, dials, and signature paths, but not continuous GPU raymarching.
- **Checked:**
  - `packages/core/test/canvas.test.ts` (3 tests verifying command generation, gradients, and method chaining).
  - `compiler/test/canvas.test.ts` (template generation and slot assignment).
  - `ZnCanvasTest.kt` (JVM unit tests verifying command JSON parser, paint parsing, 10,000 op limit, and graceful malformed JSON handling).
  - Interactive lab `examples/sample/src/CanvasLab.tsx` with live 200-point candlestick chart (500 ms live updates), interactive donut progress ring, dashed Bezier waves, and rotated text.
  - All unit tests pass, typechecks pass, sample compiles cleanly.
- **Correction (Opus review, 2026-11-08; see 180):**
  - `draw` is an object (`draw.rect(...)`), not a function. The commands are a list: `[draw.rect(...), cond && draw.circle(...)]`.
  - Not "zero recompositions": a new list recomposes the Canvas node. It is parsed once per change (`remember`) and
    drawn in `drawBehind`.
  - Two inputs crashed the app in the draw phase: a gradient with one colour, and `dash` with one value. Both are now
    checked when the list is parsed. The whole draw is also in a try/catch, and a throw leaves only that canvas empty.
  - Over 10,000 commands draws nothing (checked in JS and native), not "skipped at 60 fps".
  - There is no touch in v1, so no signature pad yet.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 174. List header / footer / empty and scroll commands, as fixed after review (core + runtime + compiler, 2026-11-08; registry 23; parity batch 2 H3, Opus review)
- **Where:** `packages/core/src/view.ts` (`list`, `listExtra`, `bindListController`), `ZnStore.kt` (`ZnList`), `ZnRenderer.kt` (`ZnLazyList`), `compile.ts` (`compileExtra`).
- **Chosen:**
  - The extras are separate states in `ZnList` (`header`, `footer`, `empty`), not entries of the row map. Reason: the
    List reads them at its top, and a read of the row map there recomposed the whole list on every row bind (M9).
  - One item order for every list: header, empty (only with no rows), rows, footer. An inverted list uses the same
    order, so the header sits next to row 0 at the bottom, as in RN (Gemini had them swapped, M10).
  - The visible range maps a lazy index to a row index by arithmetic (`index - header`), not with `indexOfFirst` per item
    per frame. Only pinned rows on screen: their range. Only the footer: the last row, so `onEndReached` still fires.
  - Row keys that start with `__zn_` get one more `_` in core, so they can't take an extra's place.
  - Header forms that compile: an element, a component, `() => <X/>`, `() => (<X/>)`, `() => { return <X/> }`,
    `cond ? <X/> : null`, `cond && <X/>`. Anything else (`props.header`) is called by core if it is a function.
- **Scroll commands (`listController`, `ref`), as RN means them:**
  - `scrollToIndex({ index, viewOffset })`: `viewOffset` in dp; the row ends up that far from the start.
  - `scrollToEnd`: the last item, the footer or the empty item included.
  - `scrollToOffset({ offset })`: absolute, in dp. Without animation it is exact (top, then down by the offset). With
    animation it is exact for 0. For other values it lands close: a lazy list knows only the rows near the screen, so
    the distance comes from the visible rows' average size. **Question for the reviewer:** is that good enough, or should
    animated non-zero offsets jump without animation?
  - A command sent before the List's part is mounted goes with the MOUNT (it was lost). A ref is cleared when its List goes away.
  - `listController` comes from `@zero-native/core`. A lower-case name imported from `@zero-native/ui` is a build error (178).
- **Also in H3:** auto-fit text uses Compose's `TextAutoSize.StepBased` (0.5 sp steps), so `textAlign` works and the
  search is done while measuring. A Carousel percent is of the pager's width inside its padding; the gap is not taken off.
- **Risk if wrong:** a List with a header and `stickyHeaderIndices` is the case most likely to show a wrong range.
  `review-fixes.test.ts` checks the compiler side only; the range and scroll paths need a phone check.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. To the question: "lands close" is good enough for an animated non-zero
  offset; RN's FlatList also estimates.

## 175. Layout values from JS can't crash the app; RN's edge order; negative margins (runtime, 2026-11-08; Opus review of H1, B1, M1, M8)
- **What:**
  - Every number a layout reads from a slot goes through `ZnInstance.finiteNum`: NaN or Infinity counts as not written.
    Sizes are capped at 2^18 - 1 px and clamped at 0, and `Constraints.fitPrioritizingWidth` builds the constraints.
    Before, `width: done / total` with `total = 0` threw in `roundToInt` and killed the app.
  - Margin and padding with slots use `ZnNodeSpec.mixedEdges`: edge, then axis, then all, for static and slot values alike.
  - A negative margin is measured with the room minus the margins, reports a size inside the parent's limits, and
    sits at (start, top), as Compose's padding does. Before, the size was too big and Compose moved the box by half the difference.
  - B1: Row and Column use `znHorizontalArrangement` / `znVerticalArrangement` again with a gap (P0.1, second-opinions 112).
- **Found on the way:** `return@key` inside a `key(...) { }` block in a composable loop made the Kotlin compiler emit a method
  named `<anonymous>`. The JVM refused to load `ZnRendererKt` (`ClassFormatError`); on a phone that would be a crash at start.
  Only a JVM unit test that loads the class caught it. Rule: don't use labelled returns out of `key { }` in composables.
- **Risk if wrong:** a full-bleed row (`marginHorizontal: -16`) now really bleeds. Check ZeroBill screens that had a
  negative margin "doing nothing" before.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 176. Soft core modules: core's own WebSocket and Splash calls don't go into a bundle's requirements (compiler + core, 2026-11-08; Opus review B4; Opus's call, told to Pavan)
- **Problem:** the build lists every `callNative("X")` in every loaded file, core's own included. Core loads all its files,
  so every bundle "needed" WebSocket (Gemini, batch 1) and Splash (Opus, 2026-11-07). Every APK built before those
  would then refuse every new OTA bundle, even one that never opens a socket.
- **Chosen:** `SOFT_CORE_MODULES` in `compiler/src/modules.ts` (`Splash`, `WebSocket`). A call to one of them inside
  `@zero-native/core` itself is left out of `requires.modules`. An app's own `callNative("WebSocket")` still counts.
  - These fail safely on an app without them: native answers "unavailable". WebSocket then gives `error`, then close 1006.
    `Splash.holdUntil` doesn't hold the splash, and now says nothing for "unavailable".
- **Rule for later:** a new core module goes into this set only if it fails safely the same way. Otherwise adding it
  cuts every older APK off from OTA, and that must be a decision, not a side effect.
- **Options not taken:** counting only modules reachable from the app's imports (needs a module graph in the build), and
  loading such modules only when imported (changes core's loading).
- **Risk if wrong:** an app on an old APK that uses `new WebSocket` gets a socket that fails at once, instead of the
  bundle being refused. That is the browser's own failure shape, and the app must handle it anyway (no network).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Good rule; keep the list short.

## 177. A registry marker the template can't show: `NodeSpec.needs`; negative margins need 23 (template + compiler, 2026-11-08; Opus review B5)
- **Problem:** List header / footer / empty live only in the JS, and negative margins are plain numbers. Neither raised
  the bundle's registry version, so an APK on registry 22 took the bundle and drew it wrong with no error.
- **Chosen:**
  - `NodeSpec.needs?: number`: the compiler marks a List with extras (`LIST_EXTRAS_SINCE = 23`). The writer raises the version; nothing is written to the file.
  - Any static margin below 0 needs `NEGATIVE_MARGIN_SINCE = 23`.
- **Checked:** `review-fixes.test.ts`: a List with only a header gives 23, the same List without one stays below 23.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 178. A lower-case name imported from `@zero-native/ui` is a build error (compiler, 2026-11-08; Opus review B2)
- **Problem:** the compiler removes every `@zero-native/ui` import (ui holds components and types). Gemini declared
  `listController` there, so `RnPropsLab` threw `ReferenceError` at runtime and the whole lab showed the error screen.
- **Chosen:** `listController` is exported from core only. A value import from ui whose name starts with a lower-case
  letter fails the build: "... is not part of @zero-native/ui at runtime. Import it from @zero-native/core". Type
  imports (`import type`, `type X`) pass. Every ui export today is a component (upper case), a type, or `StyleSheet`.
- **Risk if wrong:** a future lower-case ui export would be refused; then make it a core export, which is the rule anyway.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 179. WebSocket: call order and ids across JS runtimes (runtime + core, 2026-11-08; Opus review M2-M4; built by an Opus helper)
- **Call order:** `connect` / `send` / `close` are `onMain = true` only to keep JS call order (the main Handler runs
  in order). Each one hands its work to one `zn-websocket` worker thread, which also builds `ZnFetch.client` the first
  time. Plain main-thread work would build the client on main if a socket came before any fetch (PackageManager and TLS
  setup, maybe tens of ms). With one worker, a close can't overtake its connect, so no "remembered close" is needed.
  `close()` while CONNECTING cancels the socket: error, then close 1006, once.
- **Ids:** module events have no runtime-generation check (`emit` → `dispatchLatest`), so a late event from before a
  JS reset could reach a new socket with the same small id. Native keeps an `Entry` per socket and each listener drops
  events when its entry is no longer the one in the map; `reset()` empties the map under a lock with an epoch number and
  cancels the sockets. JS ids also start at a random number below 2^30 in each runtime (still Int, so a new bundle works
  on an older APK). Fetch progress ids got the same random start.
- **Server close:** `onClosing` sends our close frame back at once, so JS gets the server's code with `wasClean: true`
  (before: nothing for 10-20 s, then 1006).
- **Risk if wrong:** each send takes two thread hops (small, not measured). Checked against OkHttp 5.5.1's source and with
  JS tests only; no real server or phone test yet.
- **Revisit if:** `ZnModules.emit` gets a generation check (then ids can start at 0 again).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. It still needs one test against a real server on a phone.

## 180. Canvas colours become ARGB numbers in JS, not parsed in native (core + runtime + compiler, 2026-11-08; Opus review M12; built by an Opus helper)
- **Problem:** Gemini's `ZnCanvas` used `android.graphics.Color.parseColor`. That reads `#RRGGBBAA` as `#AARRGGBB` (a wrong
  colour, no error) and throws on `#RGB`, `rgb()`, `rgba()`, `hsl()` and `transparent` (drawn black).
- **Chosen:** the rest of zero-native's rule ("native never parses colour strings", core `color.ts`). The `draw.*`
  helpers and core's `canvasJson` (which the compiler now calls for the `commands` slot) turn colours into numbers.
  `canvasJson` walks the list once, copy-on-write, and warns about bad commands with their index. Native reads numbers
  only; a string is a dev error and black.
- **Cost:** one walk per list change in JS. A string-literal command list must use ARGB numbers.
- **Option not taken:** a small hex parser in Kotlin: a second colour parser that could drift from core's.
- **Question for the reviewer:** should a bad colour literal inside a `draw.*` call fail the build instead of warning at runtime?
- **Reviewed 2026-11-10 (Fable 5.2):** keep. To the question: yes, a bad colour literal in `draw.*` should fail the
  build, like a bad style colour.

## 181. onLayout x / y from the parent's box, through a marker node (runtime, 2026-11-08; A11-2; Opus)
- **Problem:** RN gives x / y from the parent's top-left corner, padding and border included. Compose's
  `positionInParent()` starts inside the parent's padding and border (a child of `padding: 10` reported 0, 0).
- **Chosen:** every container (Column, Box, Pressable, Row, Stack) carries a small `ZnBoxNode` in its chain at its own box
  (after margin and size, before padding and border); a vertical Scroll puts it on its scrolling content. A child's
  onLayout reads the nearest one through a Compose ModifierLocal and measures from it, but only when it belongs to the
  child's own parent layout (both have the same `parentLayoutCoordinates`). List rows, Sheet bodies and rail items
  fall back to `positionInParent()`, as before, so they never move with a scroll.
- **Also moved:** onLayout and testID now sit after the size modifiers, so they report a box clamped by maxWidth.
  A box hidden by `display: "none"` from a slot now sends no onLayout (before: one with 0 x 0).
- **Cost:** one inert modifier node per container; no work per frame (its coordinates are read only when a child's
  onLayout fires).
- **Option not taken:** passing the parent's padding and border numbers down: wrong for dynamic padding, borders from
  slots and Scroll content padding, and easy to drift from the chain's real order.
- **Question for the reviewer:** should onLayout rows inside a List report x / y from the List (RN's FlatList does)?
- **Reviewed 2026-11-10 (Fable 5.2):** keep. To the question: leave List rows as they are until an app needs RN's
  numbers.

## 182. A max beats a stretch; the box keeps its room and sits at the start (runtime, 2026-11-08; A11-3; Opus)
- **Problem:** Compose's `widthIn(max)` can't go below the minimum the parent asks for, so `fillMaxWidth()` from a stretch
  (or `width: "100%"`) won over `maxWidth`. RN clamps.
- **Chosen:** `znSizeIn` (static) and the same rule in `dynamicSize` (slots): the max lowers the parent's minimum, a min
  still beats the max (RN). The box then reports the room it was given (so Compose doesn't centre it) and draws its
  content at the start and top, as RN places a clamped stretch.
- **Cost / difference:** in a Row, a flex child clamped by maxWidth keeps its whole flex share as room; RN would give
  the rest to its siblings. Rare; not seen in ZeroBill.
- **Option not taken:** have each parent read its child's maxWidth and margins before stretching: needs the child's
  dynamic margins, and every parent type (Column, Stack, Scroll, Row, Sheet) would repeat it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 183. NAV BACK_WANTED for any screen with an app back handler; native back gestures only on screens without one (2026-11-08, iOS work, A8)
- **What:** JS sends BACK_WANTED (kind 10, no host API change) while a screen has a `useBack` / `BackHandler` or its
  tabs want Back; once per change, after a screen build ends, never for a closed screen (`nav.ts syncBackWanted`).
  Tabs' own "go to the first tab" handler doesn't count (`useBackUncounted`). Native: on such a screen a back gesture
  plays nothing ahead of JS. Android: one `BackHandler` after `NavDisplay` (keyed by the top entry) wins over the
  predictive pop. iOS: our own edge pan (`ZnNavController.backPan`) sends BACK to JS instead of moving the screen;
  on other screens it drives an interactive pop and JS hears FORCED_BACK.
- **Why not ask JS during the gesture:** the gesture moves the screen at once; JS answers in milliseconds, but
  whatever it answers, the screen has already been shown leaving.
- **Why not every handler's result:** native can't run JS synchronously, and the handler's answer depends on state
  (the amount screen's handler answers false at ₹0). So the cost: a screen with a handler loses the interactive
  gesture even when the handler would let it go. Guide §7 says to register handlers only while they would keep the
  screen.
- **Why our own pan on iOS:** UIKit's `interactivePopGestureRecognizer` often never began in our screens (their left
  edge is mostly Pressables, `UIControl`s); the drag became a tap. Our pan cancels the press under the finger.
- **Checked:** JS tests (1166 pass, only A7 fails). iOS simulator: Dev (no handler) pops with the finger, JS hears
  FORCED_BACK and pushes again normally; Amount at ₹0: BACK to JS, popped; Amount at ₹6: stays, "Discard ₹6?".
  **Android: not compiled here**; checks in `android-issues-found-when-building-ios.md` A8.
- **Risk if wrong:** an app with a handler on every screen gets no native back gestures anywhere (works, feels less
  native). A root screen with `useBack` now catches Back instead of leaving the app.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 184. Predictive back on for Android 13+; native pops a screen without a back handler (runtime, 2026-11-08; Opus)
- **Problem:** our apps target SDK 36 and never chose. Android 16 then turns predictive back on by itself; Android 13-15
  leave it off unless the app opts in. So Back looked and behaved differently by Android version, and the Android 16
  path was never tested. With it on, NavDisplay's onBack (a finished gesture) sent BACK to JS and waited for its POP:
  the screen froze where the finger let go (~150 ms on the Lava), then jumped to the screen below.
- **Chosen:** (1) the runtime's AndroidManifest.xml sets `<application android:enableOnBackInvokedCallback="true"/>`;
  the manifest merger puts it in every app (an app opts out with tools:replace). (2) `ZnNav.navDisplayBack`: on a
  screen that doesn't want Back first (no NAV BACK_WANTED), native pops at once and sends FORCED_BACK, the path the
  iOS swipe and the 300 ms fallback already use (JS closes the entry, a waiting pushForResult gets null). Screens with
  a handler keep A8: ZnNavHost's BackHandler takes Back first, no preview, JS decides.
- **Cost / difference:** JS now hears FORCED_BACK, not BACK, for a plain Back on a screen without a handler (also with
  3-button navigation). Nothing in JS listens to BACK for such screens. A press JS hasn't answered yet loses its
  fallback timer (the native pop replaces it).
- **Option not taken:** keep predictive back off everywhere (`false`): one line, but Google calls it temporary, and
  the iOS-like gesture is what ZeroBill wants.
- **Not verified:** an Android 16 phone; the finish after the lift is quick (1-2 frames on the Lava's recording)
  rather than a full slide, and Pavan judged it fine.
- **Reviewed 2026-11-10 (Fable 5.2):** concern (known, parked): the 3-button case is not fixed and Android 16 is not
  tested. For the first Play release the safe choice is to turn predictive back off in the ZeroBill manifest
  (`tools:replace`, one line) and turn it on again when the fix is in. Not a blocker: no Back is lost today.
- **ZeroBill, 2026-11-10 (Pavan):** off for the first Play release (`enableOnBackInvokedCallback="false"` with
  `tools:replace` in its manifest). Turning it on again is that line only, in a new APK: the JS bundle's needs don't
  change, so OTA bundles keep reaching both APKs. The framework keeps it on.

## 185. Linking.openURL opens any app's link, as in RN (runtime, 2026-11-08; Pavan + Opus)
- **Problem:** `Os.openUrl` / `Linking.openURL` opened only http, https, mailto and tel (entry 13), so an OTA bundle
  couldn't open a payment link. RN opens any scheme. ZeroBill's "share on WhatsApp" always fell back to the share sheet
  (framework-asks R26), and every `sms:`, `geo:` or `market:` link needed a plugin.
- **Chosen (Pavan: "it's not framework issue right.. app developers need to take care.. just like in react native
  ecosystem"):** any scheme opens with ACTION_VIEW. Blocked: `intent:` (would need Intent.parseUri and can name any
  part of any app; RN doesn't open it either), `file:` (FileUriExposedException on Android 7+), `javascript:`, and text
  with no valid scheme. Launches for a result stay in plugins (ZnLaunch).
- **Risk:** a bad OTA bundle (stolen key) or unfiltered data could open `upi://pay?pa=...` with a payee filled in. The
  user still confirms and enters the PIN in the UPI app; RN apps with CodePush / EAS Update carry the same risk. Apps
  that show others' links must filter them (guide-notes §39); ZeroBill's offer text already does (https, tel, mailto).
- **Option not taken:** an allowlist in app config (Gemini's roadmap §6.3): a list inside the JS bundle can be widened by
  the same OTA it guards against; a native list adds a step RN doesn't have.
- **Reviewed 2026-11-10 (Fable 5.2):** keep (Pavan's call, same as RN). Know the cost: the OTA signing key now also
  guards "open `upi://pay` with any payee", so key handling matters more.

## 186. Motion objects are made at runtime, not stored in a `.zn.ui` section (gestures and motion, 2026-11-09; Opus)
- **Problem:** plan §5 put values, gestures, formulas and bindings in a new `motion` section of the template, with a
  load-time verifier. But motion values are made by hooks inside components (per instance, per list row), take
  arguments known only at runtime (`initial`, a row's id, anchors from data), and bind to slots that already exist.
- **Chosen:** runtime objects of the `Motion` module. JS calls the module (fire-and-forget, posted to the main thread
  before the batch that binds them, so they exist first) and puts a reference in the slot. Each object is checked when
  made (formula limits, known ids, numbers); a source can only name existing sources, so cycles can't be made.
  Versioning: registry 24 props, plus `Motion` 1 in `requires` whenever an app file imports a motion API.
- **Cost:** a call per object at mount (cheap, batched in one tick); errors show at the line that made the object, not
  at bundle load.
- **Option not taken:** the section. It would need the compiler to know every instance up front, or a second id space
  per instance; and a load-time check catches nothing a make-time check doesn't.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 187. Inside derive, motion values are read as `v()` (2026-11-09; Opus, after the lab agent's cast hack)
- **Problem:** a motion value is callable (a signal), so TypeScript rejects `Math.abs(pan.x) / 120`. The lab agent
  wrote `const n = v as unknown as number` everywhere.
- **Chosen:** the compiler takes `pan.x()` as the same input as `pan.x` (a zero-argument call of a name or property).
  It typechecks as a number and reads like JS. Bare `pan.x` still compiles (old code), but the docs use `()`.
- **Risk:** `count()` where `count` is a signal compiles to an input that isn't a motion value: a clear error at run
  time ("a signal or your own function can't drive a formula").
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 188. `m.follow(v)` drives scroll from a value; no `scroll.follow` prop (2026-11-09; Opus)
- **Chosen:** an element-motion command (`elementFollow`), no new registry prop. A Scroll follows dp, a List an item
  index (fraction = part of that item, if laid out), a Carousel a page. Each change of v scrolls at once; smoothness
  comes from v (a spring, a drag). The user can still scroll; the next change of v wins.
- **Option not taken:** an animated scroll per change (fights a dragging finger, lags a spring).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 189. Shared elements: SharedTransitionLayout around NavDisplay; Image = sharedElement, others = sharedBounds (2026-11-09; Opus)
- **Chosen:** `sharedTag` (registry 24, a slot). Navigation 3's NavDisplay gets the scope; each screen gives its
  AnimatedContent scope. Predictive back seeks the same transition, so the element follows the finger with no code of
  ours. An `<Image>` uses sharedElement (same picture both sides, no cross-fade); other elements sharedBounds.
- **Guard:** not in a Sheet or Modal (composition locals reach their windows; the shared overlay would draw in the
  activity window). Checked by comparing root views.
- **Not verified:** on a phone. Screens with a back handler (A8) skip the predictive preview, so their shared element
  plays only after JS pops.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 190. List reorder shows its own order until JS moves the data (2026-11-09; Opus)
- **Chosen:** while dragging, the List keeps a local order (positions → rows), so the picked row stays composed under
  the finger even far from where it started (auto-scroll). On the drop JS hears onReorder(from, to); the local order
  stays until JS's rows change, or 1 s passes (then the row glides back: JS refused). A JS row change mid-drag that
  changes the count drops the local order (never a key twice).
- **Option not taken:** offsets only (translate rows, keep the order): the picked row would be disposed once it scrolls
  out of the visible window.
- **Not with** stickyHeaderIndices. A row's own onLongPress competes with the pick-up.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 191. No `Tabs` progress source; tabs that follow the finger use a Carousel (2026-11-09; Opus)
- **Why:** `<Tabs>` draws one child and has no swipe, so it has no progress between tabs. A Carousel already pages
  natively; `m.page` drives an indicator and `m.follow` moves the pages from tab taps. Plan §2.8's Tabs row is covered
  this way.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 192. Plugin motion: values, drivers and view props through `ZnMotionApi`; gated by the plugin's module (2026-11-09; Opus)
- **Chosen (D8):** a public `ZnMotionApi`: `value(id)` (JS made the id with `nativeMotion`), `onFrame`, `registerDriver`,
  `reader(prop)` / `ZnViewScope.motion(name)`. Bundles are gated because the plugin's TS helpers call its own module
  (its version in `requires`); a driver unknown to the app fails the command with a clear error.
- **Option not taken:** separate ids for sources and drivers in `requires`: a second gating system next to modules.
- **Tilt** is built in (`useTilt`, gravity sensor, smoothed, only while held and in front).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 193. A slow first frame of a new screen eats its push slide; not fixed yet (2026-11-09; Opus, found from Pavan's report)
- **Seen (Lava, sample):** the first push to a screen often has no slide: it just appears. Pavan: Home → Dev screens and
  Dev → Amount / Offers were abrupt the first time, smooth later. The main thread is busy while the new screen is
  built, and the 300 ms slide is over before the next frame is drawn.
- **Numbers** (Android's "Skipped N frames", Home → Dev, three pushes in a row):
  - debug, before the motion work (2a69aac): 59 / 46 / 36 frames;
  - debug, now: 94 / 79 / 65 (the Dev screen has 48 rows now, was 39);
  - Home → Offers, same screen in both builds: 41 / 41 / 43 before, 49 / 31 / under 30 now (no slowdown from motion);
  - release (R8): the first push to Dev 32 frames (~0.5 s); later pushes smooth (frame stats: ~30 frames of ~11 ms at
    90 Hz during the slide).
- **So:** mostly a debug build cost. In release, only the first visit to a big screen. Not from the motion work.
- **Options, not decided:** (a) start the slide on the frame after the new screen's first frame (Navigation 3 starts it
  in the frame the screen is added); (b) build the screen before it is pushed (needs JS to mount it hidden first);
  (c) a baseline profile that covers first screen builds (the sample's profile covers start only); (d) leave it: the
  real app's screens are smaller than the Dev list. Needs a Perfetto trace of one slow push first.
- **Trace result (2026-11-09, atrace on the Lava, HEAD ec2a895; push-slide perf session):** Navigation 3 1.2.0 starts
  the slide in `LaunchedEffect(scene) { transitionState.animateTo(scene) }`, so its clock starts at the frame that
  composes and measures the new screen. When that frame is long, the first frame the user sees is part way through
  the slide (FastOutSlowIn: 33% of the time is ~45% of the distance).
  - release, Home → Dev, first push in a new process (4 runs): build frame 99–123 ms (Compose build 22–48 ms,
    measure + layout 60–93 ms); 33–42% of the slide time gone. Second push in the same process: 59–70 ms, 21–24% gone.
  - release, Home → Offers: first push 67–96 ms (measure + layout 56–84 ms), 24–33% gone; second push 44 ms, 15% gone.
  - debug: Dev 1077 ms first push (Skipped 97 frames), 938 ms second push; Offers 524 ms. No slide frame is shown.
  - Class loading and JIT are a small part. The repo has **no** baseline profile at all (generation is parked,
    docs/after-foundations.md), so (c) above is wrong about "covers start only". Upper limit of any profile: with
    the whole app AOT-compiled (`cmd package compile -m speed`), Dev took 73–107 ms and Offers 71–82 ms: a small win.
  - So (c) and (d) don't fix it: even second pushes lose part of the slide.
- **Proposed fix (not built; Pavan: check later):** build the new screen one frame before NavDisplay sees it.
  `ZnNav.stack` changes as today; NavDisplay gets the stack without the new entry for one frame, while `ZnNavHost`
  composes and measures the screen body hidden (in a `movableContentOf`, measured, not placed or drawn). Next frame
  the entry joins NavDisplay, the body moves in with its state, and the slide clock starts on a cheap frame.
  Expected: the full slide in release and debug; the first pixel comes ~1 frame later, and the slide ends 60–120 ms
  later in release. To check when built: a second measure after the move (could still cost 30–60 ms),
  `LocalNavAnimatedContentScope` / `sharedTag` must stay outside the hidden part, a pop during the hidden frame.
  Not for start screens, native screens or `transition: none`. A time-shifted animation spec doesn't work: Compose
  reads the duration once at the start.
- **Reviewed 2026-11-10 (Fable 5.2):** concern (known, parked): looks only, no harm to payments. Not a blocker. The
  proposed one-frame pre-build is the right fix.

## 194. `keyboardDismissMode` on Scroll / List: Compose imeNestedScroll for "interactive", focus cleared for "on-drag" (2026-11-09; Opus, Pavan's chat idea)
- **What:** RN's prop, registry 24 (not shipped, so no new number). "interactive" = `Modifier.imeNestedScroll()` on the
  scrolling element (Android 11+): a drag down hides the keyboard first (pre-scroll), a drag up that the list can't use
  shows it (post-scroll). "on-drag" = a nested scroll parent that, once per drag and only while the keyboard is open,
  clears focus and hides the keyboard (`ZnKeyboardScroll.kt`).
- **Calls made:** (1) "on-drag" clears focus, as zn's `Keyboard.dismiss()` and iOS (resign first responder); RN Android
  only hides the keyboard. (2) It does nothing when no keyboard is open, so a drag never takes focus from a button.
  (3) Below Android 11 and on horizontal scrolling, "interactive" works like "on-drag" (imeNestedScroll does nothing
  there). (4) Fixed at build time, like `inverted`.
- **Not checked:** inside a `Sheet` (its own window) and with pull to refresh on the same list; TalkBack.
- **Risk if wrong:** only elements that set the prop change.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 196. Notifications split from push; `PushEvents` is the door for any push service (2026-11-09; Opus, Pavan's idea)
- **What:** `plugins/notifications` (`@zero-native/notifications`) holds everything `Notifications` did, with no Firebase
  (its Gradle module depends only on `:runtime`). `plugins/firebase-messaging` is FCM only and depends on it. `PushPlugin()` registers
  `NotificationsPlugin()` itself (a second registration does nothing), so an app that lists only `PushPlugin()` (the
  ZeroBill host) needs no change. `@zero-native/firebase-messaging` re-exports the notifications package.
- **Hook:** `PushEvents` (Kotlin object + JS) lives in the notifications plugin: `message(PushMessage)`, `deleted`,
  `token`, `taps(...)` for a service's own notifications, `inFront`. FCM's service calls it; the JS message shape gains
  `provider`. Alternatives weighed: a third package (`push-core`), or leaving it in push (then an app on another
  service imports FCM's JS package to hear messages). Pavan left it to us; the parent session chose the notifications
  plugin: no new package, and no FCM anywhere for an app on APNs or OneSignal. A reviewer may prefer the name or the
  place to change before iOS starts.
- **Names:** no apps in production (Pavan), so receiver classes, prefs, intent extras and log tags moved to
  `dev.zeronative.plugins.notifications` / `zn-notifications` with no old-name classes. Alarms and shown notifications
  from an older build of the same app don't survive the update (accepted). Kept: the JS task names (`push.*`, an OTA
  bundle names them), module names and versions, and the old manifest meta-data keys as a deprecated fallback.
- **Checked:** both plugins' Kotlin and JS tests; a throwaway sample build with only the notifications plugin (merged
  manifest has no FCM service; its dex has 0 `com/google/firebase/messaging` classes, 0 push classes) ran the local
  phone steps on the emulator. Not done: iOS.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 197. Canvas parse problems are warnings, not a red dev screen (runtime, 2026-11-09; Opus, canvas session)
- **Chosen:** a bad command in a `<Canvas>` list (a NaN, an odd dash, an unknown type, a motion value where none may
  go) is logged with `Log.w` (tag `zn`), once per distinct text per node, naming the indexes. JS warns as before
  (`__zn_log` level 2). No ZnDev screen, no onJsError.
- **Why:** the bad command is skipped and the rest of the canvas draws; the screen still works. A full-screen red error
  in debug for a half-drawn chart hid the whole screen (the lab's tile 8 did this by design) and taught people to
  ignore the dev screen. Real crashes still show it.
- **Kept as a dev error:** a throw while drawing (an Android error). That one leaves the canvas empty and is a bug in
  the runtime or a case the parse checks missed.
- **Option not taken:** a small dev badge on the canvas itself: needs a draw of its own and a design; the log is enough
  while the JS warning names the same index.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 198. Motion values in canvas commands: what may move, what may not (core + runtime, 2026-11-09; Opus, canvas session)
- **Chosen:** every number of a shape, text, paragraph, image, transform and clip may be a motion value, and paint
  `color` / `opacity` / `strokeWidth` and text `color`. They go as "\u0000m<id>" (as `<NativeView props>` do), are
  found once when the list is read (`ZnMotion.ref`) and are read inside drawBehind, so a moving value redraws only.
  No allocation per frame: a number is a small object (constant or source), read through one getter.
- **May not move:** gradient points and colours, `dash`, path `d`, `fontSize` / `fontWeight`, paragraph `width` /
  `lineHeight` / `maxLines`, shadow, blur. **Why:** each is built once per list into an Android object (a shader, a
  dash effect, a parsed path, a StaticLayout, a mask filter). Moving one would rebuild it each frame: allocations and
  GC on the frame path, the thing this design avoids. A motion value there is a JS warning and native skips the
  command, like a bad number. Authors move the whole drawing with transforms instead.
- **Small costs accepted:** a moving `strokeWidth` makes a new Stroke only when the width changes; an image's decode
  size is its size when the list is read. A gradient's shader is made once even when its shape's size moves (our
  gradients have fixed points, so the size never changes the shader).
- **Option not taken:** moving gradient stops (a shimmer). Possible later with a shader matrix that moves (a translate
  of a fixed shader, no rebuild); not needed by the labs or ZeroBill now.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 199. Canvas blend modes draw into their own layer; canvas images are software bitmaps (runtime, 2026-11-09; Opus, canvas session)
- **Blend modes:** a list with any blendMode other than srcOver is drawn inside one `saveLayer` the size of the canvas.
  **Why:** without it, "clear" or "dstOut" erase the window under the canvas (a black hole on screen), and "multiply"
  mixes with whatever is behind the view, which changes with the theme. With it, a mode mixes only with what this
  canvas drew. **Cost:** one offscreen picture per such canvas per frame; lists without a blend mode pay nothing.
- **Images:** `draw.image` asks Coil for a software bitmap (`allowHardware(false)`). **Why:** a hardware bitmap throws
  when the canvas is drawn into a software canvas (a screenshot, a software layer); the draw-failure net would catch it
  but leave the whole canvas empty. **Cost:** the bitmap's pixels are in app memory, at the drawn size (decoded at about
  w × h × density, at most 4096 px a side).
- **Image source forms:** the runtime's `imageModel` (ZnRenderer.kt) is private, so ZnCanvasImage.kt has its own copy
  of the same three rules (`asset:`, `zn://`, URL). If `<Image>` learns a new form, add it in both places (or make
  that function internal and share it).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 200. `useZoom` is its own recognizer, not usePinch + usePan in a group (runtime + core, 2026-11-09; Opus, motion batch 2)
- **Chosen:** one native recognizer (ZoomRec, kind 8) that reads all fingers and works out scale and move together
  around the fingers' centre, with the limits worked out from the photo's shape (`aspect`) and the box. The maths is a
  pure object (`ZnZoomMath`) with unit tests. A double tap is a normal `useTap` that calls the zoom natively (no JS).
- **Why:** a pinch and a pan in a group each clamp on their own, so the photo slides away from under the fingers when
  both move, and neither knows the other's limits. Photo viewers (the image viewer, a receipt zoom) need the "point
  under the fingers stays under the fingers" rule, which needs both at once.
- **Hand-off:** not zoomed with one finger, it fails after the touch slop, so a parent pager or a drag to close takes
  the touch. Zoomed and dragged sideways while at the edge it is dragged toward, it also fails, so the pager turns the
  page. This is what `react-native-image-viewing` does by hand.
- **Option not taken:** Compose's `transformable`. Its values are not zn motion values and it can't hand off to the
  zn arbiter's parents.
- **Check on the phone:** a slow sideways drag of a zoomed photo near the edge. It may feel sticky if the edge test
  fires late; today it needs the photo within half a pixel of its edge.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 201. Scroll snapping in the fling, and one event id for five scroll events (runtime + compiler, 2026-11-09; Opus, motion batch 2)
- **Chosen:** the snap props become one compact string prop (`snap`, id 161, "p1;i80;a1;..."), read into a Compose
  FlingBehavior that springs to the chosen snap point (or decays when nothing snaps). The five events share one event
  id (27) with a kind field; `scrollEvents` (id 162) says which ones JS listens to and the throttle.
- **Why:** event ids are nearly used up (28-29 are the last free ones). One string prop keeps the registry small and
  lets the compiler fold a constant set of props into one value. A fling behavior is the only place Compose lets us
  choose where a fling ends without a visible jump.
- **onScroll default:** at most one per frame (Pavan's pick, Q5), not RN's "once on Android" quirk. A `List` gives an
  estimated offset after the measured rows; documented.
- **Option not taken:** Compose's `SnapFlingBehavior` with a `SnapLayoutInfoProvider`: it works on LazyList only, and
  RN's `snapToOffsets` with free scrolling before / after (snapToStart / End false) needs our own pick.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 202. Lottie progress from a motion value: no Lottie module bump (plugin, 2026-11-09; Opus, motion batch 2)
- **Chosen:** `progress` on `<LottieView>` may be a motion value; the native view reads it while drawing. The Lottie
  module stays at version 1. The plan said 1 → 2.
- **Why:** a motion value needs registry 24 and the Motion module (1) anyway, and every APK with Motion 1 already ships
  this Lottie code (the plugin and the runtime are in the same APK build). A bump would make every ZeroBill bundle
  that uses Lottie (also the ones that never pass a value) refuse older APKs, for no gain.
- **Risk:** a bundle with a value-driven Lottie on an APK that has Motion 1 but an older Lottie plugin. That APK does
  not exist: Motion 1 and this Lottie change land in the same release.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 203. `width` / `height` may follow a motion value (runtime, 2026-11-09; Opus, motion batch 2)
- **Chosen:** allowed for `width` and `height` only, read in the layout phase (no recomposition; one relayout per
  frame of the element and what its size moves). Other layout keys stay refused.
- **Why:** a collapsing header that pushes the list below it, or a panel dragged taller, is common in RN apps
  (Reanimated `height` in useAnimatedStyle) and a transform can't move the neighbours.
- **Cost:** not measured yet on the Lava (Layout lab, Height tab, `dumpsys gfxinfo` with and without). Docs and the
  guide say "one element, not rows".
- **Option not taken:** all layout keys. Margins and padding per frame would invite rows that relayout a whole list.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 204. See-through routes as a Navigation 3 overlay scene (runtime + compiler, 2026-11-09; Opus, motion batch 2)
- **Chosen:** route option `transparent: true`. ZnNavHost puts such an entry in its own `OverlayScene` (strategy
  `ZnSeeThroughStrategy` before the single-pane one), so the screens below stay composed and drawn. The entry gets no
  enter / exit transition and no AnimatedVisibilityScope.
- **Why:** the image viewer (and any lightbox, story viewer or custom dialog screen) must show the screen below while
  it fades its own background. Nav 3's overlay scene is the supported way; a Compose Dialog would be its own window
  (no shared back stack, no predictive back, its own insets).
- **Cost:** no shared elements into a see-through screen (no AnimatedVisibilityScope), so the viewer's flight is done
  by hand from a measured box (205). Back closes it with no system animation: the screen plays its own.
- **Check on the phone:** predictive back over a see-through screen, and a screen below that keeps running effects
  (a video) while covered.
- **Changed 2026-11-09 (review fix, seen on the Lava):** an OverlayScene vanished at once when a screen was pushed
  over it (the new screen slid in over the screen below the viewer) and came back at once on Back. It is now a normal
  Scene that draws the last opaque screen and the see-through ones above it in one Box; Navigation 3 draws an entry
  two scenes share only in the newest. Push and Back now slide the whole scene. Checked on the Lava (release).
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 205. The image viewer's flight uses a measured box, not `sharedTag` (plugin, 2026-11-09; Opus, motion batch 2)
- **Chosen:** `ImageViewer.open({ from })` takes the thumbnail's `useElementMotion()` (measured once) or a box. The
  screen maps the fitted photo onto that box with derive formulas on `shown` (0 → 1, 280 ms), so the photo flies out
  and back. It only flies back when closed on the photo it opened on; else it fades.
- **Why:** shared elements need the AnimatedVisibilityScope a see-through screen doesn't have (204, and close to A8,
  which is out of scope). The box is enough for a photo: the thumbnail is a cropped `cover` of the same picture, so
  the end frames match within the crop.
- **Known gap:** the thumbnail's crop (`cover`) vs the viewer's `contain`: the flight lands on the thumbnail's box, not
  its crop, so the last frames show the whole photo shrinking into the box rather than a crop opening up. A clip that
  animates from the crop is a follow-up if Pavan wants it.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 206. ImageViewer module 3 and the old screen kept for now (plugin, 2026-11-09; Opus, motion batch 2)
- **Chosen:** the TSX screen draws each photo with a new native view `imageviewer.page`, so the module goes 2 → 3. The
  old Compose screen (`imageviewer.full`) stays registered; `ImageViewer.open` uses it when the app's route says
  `native`, and the TSX screen when the route has `screen`. The old screen and `ios/ImageViewerPlugin.swift` are
  deleted only after the phone pass (Pavan's rule).
- **Side effect for ZeroBill:** its next bundle that imports the plugin needs an APK with ImageViewer 3 (new native
  view), and its routes.ts viewer line changes to the TSX form. Handed to the app-home-tabs session.
- **Why keep `open()` the same:** the call sites in ZeroBill don't change; only the route line does.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 207. Registry needs read from the source, for features that ride in an older prop (compiler, 2026-11-09; Opus, review fix)
- **Chosen:** `compiler/src/needs.ts` scans app files that import the canvas API (`draw`, `smoothPath`, the Canvas
  types) for the registry-24 commands (`draw.image`, `paragraph`, `clipRoundRect`, `clipPath`, `clipRect` with `op`)
  and paint / path keys (`sweepGradient`, `blendMode`, `shadow`, `blur`, `trimStart / End / Offset`). Any hit raises
  the bundle's `requires.registry` to 24. `<Scroll ref>` raises it in the writer (a Scroll with `scrollCommand`).
- **Why:** both ride in props of registry 23 (`commands`, `scrollCommand`), so the template file alone said 23. A 23
  app would run the bundle and skip the clip, image or shadow (a warning only), or ignore scrollTo, with no error.
- **Over-counts on purpose:** a key name like `blur` in any object of such a file counts, even if it never reaches a
  canvas. The cost is a bundle that needs the newer app; a miss would draw wrong on an older one.
- **Option not taken:** a runtime check in `draw.*`: the need is decided at build time (zn-bundle.json), so a runtime
  check can't stop an older app from taking the bundle.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 208. List snapping lines up a row after the fling (runtime, 2026-11-09; Opus, review fix)
- **Chosen:** the snap point is picked as before (from the List's offset, an estimate past the measured rows); when
  the spring stops, a short second spring moves the nearest row on screen to the start, centre or end (snapToAlignment;
  paging uses the start). Not for `snapToOffsets` (distances, not rows) and not when the list hit its end.
- **Why:** with a header or rows of mixed size the estimate is off, so a page or card stopped a few dp off. Rows on
  screen have exact places, so the correction is exact. It is invisible when the estimate was right (all rows the same
  size, the common case: a pager or a card rail).
- **Meaning:** on a List a snap lands on a row. `snapToInterval` shorter than a row still stops on rows. RN does the
  same in practice, as apps set the interval to the row size.
- **Option not taken:** Compose's `SnapLayoutInfoProvider`: its fling ends on rows too, but it doesn't do RN's
  `snapToStart / snapToEnd`, one-at-a-time paging or our momentum events; the correction keeps one fling code path.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 209. decelerationRate numbers: iOS's scale; Android-style numbers converted (core, 2026-11-09; Opus, review fix)
- **Chosen:** zn reads the iOS meaning (speed kept per ms: "normal" 0.998, "fast" 0.99). A number of 0.95 or less can
  only be Android's meaning (OverScroller friction 1 - rate: normal 0.985, fast 0.9), so it is converted (friction
  0.015 = 0.998). "fast" stays 0.99.
- **Why:** the reviewer suggested sending 0.9 for "fast" (RN Android's value), but our decay reads per-ms speed; 0.9
  there was outside the valid range and fell back to "normal". iOS 0.99 and Android 0.9 stop at about the same place.
  An RN app that wrote `decelerationRate={0.9}` for Android now gets a short fling instead of a normal one.
- **Gap:** numbers between 0.95 and 0.985 are read as iOS's scale (a very short fling); RN apps don't use those.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 210. App fonts: a font table built from file names and OS/2, Compose picks the face (compiler + runtime, 2026-11-09; Opus, RN gaps pack)
- **Chosen:** fonts live in `<app>/assets/fonts/` and ship as bundle files. The build reads each file's OS/2 weight and
  italic bit, groups files into families by name (`Poppins-SemiBold` → `Poppins`, 600; RN's `_bold` too), and writes
  `fonts` into the manifest: family → faces, plus each file name as a one-face family. Native makes one Compose
  `FontFamily` per family (`Font(file | asset, weight, style)`), and Compose's matcher picks the face per text.
- **Why:** both RN Android names work (file name, and family + fontWeight as RN's ReactFontManager), so ported code needs
  no change. The weight from OS/2 beats the name, so odd names ("Book", "Heavy", "SemiBold" vs "DemiBold") do no harm.
  Bundle files mean OTA can add fonts and a bundle always carries what it names; the per-bundle table (not global)
  keeps a running update or a rollback from mixing two bundles' fonts.
- **OTA safety:** an unknown name, a missing file, or a file that doesn't start like a font draws the system font with
  one log line. The check is only the 4-byte tag, on first use; a font with a good tag and bad tables would fail inside
  Compose. The build already parsed it and the bundle's file hashes are checked before it runs, so this is left as is.
- **Not taken:** reading the family name from the font's `name` table (iOS's PostScript name). RN Android uses file
  names; iOS will need the PostScript name mapped from the same table (ios-parity-checklist).
- **Known gaps:** no variable fonts (build error), no app-wide default font (a styled `AppText` component, as in RN),
  Canvas and SVG text use the system font. First use loads the font on the main thread (a few ms per face, measured
  only on the emulator).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Measure the first-use font load on the Lava: 5 or 6 faces on the first
  screen all load on the main thread at a cold start.

## 211. flexWrap: our own wrap layout, not Compose's FlowRow (runtime, 2026-11-09; Opus, RN gaps pack)
- **Chosen:** `ZnWrapLayout` (ZnWrap.kt), about 150 lines, with Yoga's rules: lines decided in px with half a pixel of
  room per child and gap, `flex` children count 0 wide when lines are made (RN's flexBasis 0) and share what their line
  has left, justifyContent per line and alignContent for the lines reuse the Row / Column arrangements (gap included).
- **Why:** FlowRow was tried first. It rounds each child to whole pixels and the gap **up**, then breaks lines: three
  60 dp boxes with 10 dp gaps in a 200 dp Row went on two lines on a 2.625x screen (layout lab case 30), and two
  `width: "50%"` children can do the same on some widths. That would make an RN two-column pattern break on some phones
  only. With the slack, a line may hang out by at most a pixel.
- **Kept from zn's Row:** unset alignItems is flex-start; only an explicit stretch stretches (to the line's height). A
  stretched child's width comes from its max intrinsic width, as FlowRow's fillMaxRowHeight; a child that can't answer
  (a lazy list inside) is not stretched instead of crashing.
- **Not built:** a wrapping Column (rare in RN apps; FlowColumn later if asked), `wrap-reverse`, `alignContent: stretch`.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 212. Grids: rows of a LazyColumn laid out as RN's rows, not LazyVerticalGrid (runtime, 2026-11-09; Opus, RN gaps pack)
- **Chosen:** `<List numColumns>` stays one LazyColumn; each lazy item is one grid row, a `Row` styled by
  `columnWrapperStyle`, holding the n item instances. A short last row gets invisible copies (alpha 0, no taps, no
  TalkBack) of its last item. The JS side and the window protocol don't change (indexes are item indexes).
- **Why:** RN's FlatList itself renders rows of items in a row View, so `flex: 1` items, `width: "48%"` with
  `space-between`, wrapper gap and padding all give RN's result. LazyVerticalGrid gives each item a 1/n cell: a "48%"
  item would be 48% of a cell, and justifyContent would mean nothing. Header, footer, empty, pull to refresh, inverted
  and scroll commands keep working with no new code paths.
- **Found while building:** zn's `Row` gives a percent-width child a percent of the width **left** by the children
  before it (Compose's Row measures children with what remains): two `width: "48%"` children came out 48% and 25%. The
  grid row fixes this for its items (a percent of the row's content width). **Fixed for every `<Row>` the same day**
  (Pavan's ask; `znPercentOfRow` in ZnRenderer.kt, LayoutLab cases 38-40, 84/84 on the Lava). ZeroBill has no % widths,
  so none of its screens moved. Left as before: a dynamic % width (a slot) in a Row still takes a percent of what is left.
- **Not taken:** the short last row as in RN (widened flex items). Most RN apps pad their data to avoid it; the brief
  asked for padded rows.
- **Costs:** a grid row recomposes when any of its items mounts (n items per row); measured only on the emulator.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 213. OTA patches: bsdiff with deflate, our own ZNBSDIFF1 container (framework, 2026-11-09; Opus, OTA parity)
- **Chosen:** Percival's bsdiff 4.3 (tools/ota/bsdiff.ts; phone ZnBsPatch.kt), its control / diff / extra parts in one
  file stored deflated in a patch zip. Not the classic BSDIFF40 (bzip2 blocks).
- **Why:** measured on 6 real ZeroBill builds (docs/ota-patches.md §1): deflate is 5-10 % bigger than bzip2 (3 KB vs
  2 KB small, 61 vs 56 KB medium) and needs no library on Android or iOS. zstd was dropped by Pavan (native library).
- **Trust:** nothing new signed. Every built file is checked against the signed bundle SHA's file list.
- **Open:** the 60 % keep rule and the 5 bundles + 3 store builds as bases are RN's numbers, not measured for zn.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Read `ZnBsPatch.kt` and `buildFromPatch`: every number is checked, every
  built file is checked against the signed list, and a failed patch falls back to the full zip in the same check. The
  60 % rule and the base counts can be measured later.

## 214. OTA launch gate: 800 ms to wait for the answer, not RN's 400 ms (runtime, 2026-11-09; Opus, OTA parity)
- **Chosen:** at a start with UI the check runs at once; the launch screen waits for its answer at most 800 ms from
  the tap (`launchDecisionMs`). Caps 4 s / 5.8 s as RN (Pavan: "sure" to RN's numbers).
- **Why not 400:** RN's JS was ready ~1 s after the tap, so its check had answered by then; RN's 400 ms never cost
  anything. zn's first screen is up ~0.3 s after the tap, and a new HTTPS check needs a few hundred ms on 4G. With
  400 ms the gate would almost never see an answer. Pavan asked to "feel" the swap on opening.
- **Cost:** a start with no update waits until the answer comes, only when the answer is slower than the first
  screen, at most ~0.5 s. To be measured on the Lava (check time at a cold start); 0 turns the gate off.
- **Also:** the old bundle's first screen is built under the update screen, then built again after the swap (JS
  start work can run twice). RN had the same (its JS splash ran before the reload).
- **Reviewed 2026-11-10 (Fable 5.2):** concern: (1) the check now starts at process start, so its JSON, state file and
  TLS work run next to the JS start on a slow phone; the old rule was "never in the way of startup". Measure the first
  frame on the Lava on 4G with the gate on and with `launchDecisionMs = 0`. (2) A user on a slow network pays up to
  ~0.5 s at every cold start. Send the gate's wait time with the outcomes to see how often. (3) A swap at the gate
  replaces the JS runtime while the old bundle's start work is running. A call that must not be lost (a refresh token
  that the server rotates) can be answered into a runtime that is gone. Check ZeroBill's start calls before the first
  high or critical update is published.

## 215. Wi-Fi ↔ mobile: a new client with a fresh pool, not cancelling calls (runtime, 2026-11-09; Opus, network review)
- **Chosen:** when the default network changes, `ZnFetch.client` becomes `old.newBuilder().connectionPool(new)` and the
  old pool's idle connections are closed. Calls already running finish on the old client. Clients with other settings
  come from `ZnFetch.derived(key)`, built again after each change (OTA check / download, PDF, images, no-redirect).
- **Why:** `ConnectionPool.evictAll()` closes idle connections only. An HTTP/2 connection still in use on the old
  network kept taking new calls, which hung until its 10 s ping failed (review finding 3: the verify after the UPI app).
- **Not chosen:** cancelling every call in flight at a change. A POST (pay, verify) may already have reached the server;
  cancelling it would turn a likely success into "failed". Letting it finish or fail by its own ping is safer.
- **Open:** a plugin or app that keeps `ZnFetch.client` (or its own `newBuilder()`) in a field still uses the old pool
  (guide §89). Same dispatcher for old and new clients, so per-host limits count both. Not measured: the cost of
  `newBuilder().build()` at each change (no new TLS setup is expected; the socket factory is shared).
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Not cancelling POSTs is right. Old and new clients share one dispatcher,
  so calls hung on the old network hold per-host slots until their ping fails; fine unless many are in flight.

## 216. Store updates: the answer rides on the OTA check, kept per APK (framework + server, 2026-11-10; Opus, Pavan's ask)
- **Chosen:** `POST /v1/check` takes `store: { os, version }` and answers `store: { update, appStoreId? }` from the
  Store page's rules for the phone's channel. ZnOta keeps the last answer with the versionCode it was for, and shows it
  as `Updates.status().store` only while that versionCode runs. The store-only routes (`/v1/store`, the legacy
  `/v1/updates/check`) are gone. Pavan: "one end point saying whether to OTA update or store update ... simple one
  network call".
- **Why per APK:** an answer saved before a Play update ("forced to 174") would ask again on 174 until the next check
  answers. Tying it to the versionCode drops it at once.
- **Kept on a failed check:** the last good answer stays (offline start). A forced update still needs Play to have the
  build, and the engine asks Play first, so a stale "forced" can't block an offline user.
- **Open:** the answer is not signed (like rollout / priority): a man in the middle could only make the app ask Play,
  which shows nothing if Play has no newer build.
- **Reviewed 2026-11-10 (Fable 5.2):** keep. Not signing it is fine: the worst a wrong answer does is ask Play.

## 217. Check on every return: a 10 s floor on automatic checks (runtime, 2026-11-10; Opus)
- **Chosen:** `ZnOta.Config.checkIntervalMs = 0` means a check on every return (ZeroBill, Pavan: "let app devs decide
  ... every onresume"), but two automatic checks are never less than 10 s apart.
- **Why:** at a cold start the launch gate's check runs from `onActivityCreated`, and `onActivityStarted` then asks for
  the automatic check; with 0 and no floor every cold start would make two calls. A quick back-and-forth (UPI app
  closes in 2 s) also makes one call, not two.
- **Not chosen:** a separate "first start" flag. The floor covers both cases with one rule.
- **Changed the same day (Pavan: "allow override ... let it be 5s"):** the floor is `Config.minCheckGapMs`, 5 s by
  default. ZeroBill sets 0 (any return checks), and so takes the second call at a cold start.
- **Reviewed 2026-11-10 (Fable 5.2):** change: each failed check adds an outcome, and only the last 20 are kept
  (`MAX_OUTCOMES`). With a check on every return and no floor (ZeroBill), a phone that is offline for 20 returns
  pushes its `launch_crashed` / `error_rollback` outcomes out before they reach the server. Fix: count failed checks
  in one outcome (or don't store network failures), and never drop a serious outcome for a plain one. Also load-test:
  every return is one `/v1/check` with two database writes.
- **Built 2026-11-10 (Opus):** both parts, Android and iOS. The same failed-check outcome again (same kind, no
  bundle, not serious) replaces the last one instead of adding one; the saved list drops plain outcomes before serious
  ones (`ZnOtaOutcomes.kt` + `ZnOtaOutcomesTest`, iOS `ZnOtaOutcomeRules` + `ios/tests/ota`). No server change: a
  repeated failure now counts once on the dashboard. The load test is still open.

## 218. Release builds ship every CPU type, 32-bit ARM included (runtime + ZeroBill, 2026-11-10; Opus, Pavan's ask)
- **Chosen:** release builds `armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64` (`-PznArm64Only` for a quick local build).
  `libjsi.so` for v7a and x86 comes from the same `react-android-0.88.1` AAR as the others (checked byte for byte).
  Pavan: "final aab that really goes into play store with all cpu types". RN shipped arm64 only.
- **Why it matters:** many low-cost Indian phones run a 32-bit Android (Android Go) on 64-bit chips; Play doesn't offer
  an arm64-only app to them. Play splits the AAB, so a phone downloads only its own libraries.
- **Risk:** zn's C++ (`jni_bridge.cpp`, core) was only ever run on 64-bit. It stores the runtime pointer in a `jlong`
  (fine on 32-bit), and mmaps the bytecode. Not yet run on a 32-bit process: test with `adb install --abi armeabi-v7a`
  on the Lava (its chip runs 32-bit code) before the release.
- **Open:** an app moving from RN to zn on a 32-bit phone: RN never installed there, so there is no RN data to move.
- **Reviewed 2026-11-10 (Fable 5.2):** concern: right to ship it, but nothing native has run in a 32-bit process yet.
  I read `jni_bridge.cpp` and `core/src`: file formats use fixed-size numbers and the pointer in a `jlong` is fine, so
  I expect it to work. Still run the full sample steps and a ZeroBill payment with `adb install --abi armeabi-v7a`
  before the release, and turn on Crashlytics NDK (92) so 32-bit crashes have stacks. Blocks the release until that
  run passes.

## 219. A forced store update opens natively at launch (runtime + app-updates + ZeroBill, 2026-11-10; Opus, Pavan's ask)
- **Chosen:** a `ZnStoreLauncher` hook in the launch gate. At a start with UI the plugin asks Play at once; the OTA
  check's store answer goes to it before the gate hears of an OTA update. Forced + Play has it: Play's IMMEDIATE screen
  opens natively while the launch screen is up (gate phase STORE, at most `launchCapCriticalMs`). A saved forced answer
  opens as soon as Play answers, without waiting for our check. Pavan: "call inappupdates right away when we start ...
  wait for status and act on it".
- **Why:** from JS it came 3-4 s after the app opened (gate 0.8 s, then JS asked Play twice). Pavan's internal app
  sharing test, 173 forced.
- **Kept in JS:** optional updates, returns to the app, iOS. JS's forced start within 10 s of a native one does nothing
  (and Play reports the flow as in progress anyway, so JS sees "no update").
- **Risk:** ZnSplash's own cap (ZeroBill 2 s) still lets the app draw if Play is slow; Play's screen then opens a moment
  later over it. An OTA swap waits while a forced store answer is open; if Play can't serve it, the swap goes on.
- **Not tested on a phone yet** (needs Play: internal app sharing, 173/174 AABs).
- **Reviewed 2026-11-10 (Fable 5.2):** concern: (1) not tested on a phone: blocks using a forced rule until it is. (2)
  `onLaunch` asks Play at every cold start, also when no forced rule exists; that wakes the Play Store process on
  low-RAM phones during our start. Measure cold start on the Lava with and without the launcher; if it costs, ask Play
  only when the saved or the fresh answer is forced. (3) A saved forced answer opens Play's screen before the fresh
  answer comes, so a rule that was taken back still shows once.

## 220. A closing Sheet ignores the user's drags, and always removes its window (runtime, 2026-11-09; Opus, Pavan's bug)
- **Bug:** ZeroBill, right after login: the referral reward sheet was swiped down, and an empty white strip with the
  handle plus the full grey scrim stayed over the app, while taps went through to the screen. Cause in `ZnSheet.kt`:
  once JS closed the sheet (`visible` false), a drag still running (`dragBy` snapTo, then `settle`) stopped the close
  animation and sprang the sheet back to rest; `onGone` never ran. The window stayed in its "closing" state (passes
  taps). Likely path: swipe, JS busy after login so the sheet springs back after 0.7 s, swipe again, JS's close lands
  during that drag. Reproduced on the Lava with the sample (JS closes the sheet during a slow drag): stuck 1 of 1
  before, closed 3 of 3 after.
- **Chosen:** the user may move the sheet only while it is open (`visible` and not waiting for JS's answer to a
  dismiss): drag, settle, predictive back and the non-dismissible spring do nothing then. And the close itself: if its
  animation is stopped by anything but a restart of its own effect, the window goes at once (`onGone`).
- **Trade-off:** a drag that starts in the moment between "user asked to close" and the window passing taps no longer
  moves the sheet. Before, it could leave the sheet open in the "passes taps" state.
- **Not covered by a unit test:** the runtime's tests are JVM-only, with no Compose UI test setup. Checked on the Lava:
  the repro, plus short drag springs back, fast swipe / Back / scrim tap close, first tap after a close reaches the
  screen.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 221. Fetch gets a thread of its own, and the call pool gets a watch (runtime, 2026-11-09; Opus, HTTP stall)
- **Problem:** every native call, `Fetch.send` too, ran on one 2-thread pool. A module function that never returns
  (ZeroBill's `InAppUpdate.isUpdateAvailable`: `Tasks.await` with no limit) holds a thread for good; two of them and no
  fetch can start, until a new process. Reproduced with `Device.slowEcho` (docs/http-stall-investigation.md).
- **Chosen:** `Fetch.send` runs on its own single thread (`zn-fetch`). It never waits (it builds the request and calls
  OkHttp's `enqueue`), so one thread is enough, and sends now go out in the order JS made them. A watch logs any pool
  call that holds its thread over 5 s (`ZnSlowCalls`), with the queue length. The Play callers in ZeroBill and in
  `@zero-native/app-updates` answer from Play's listener, with a 10 s native limit and a 15 s JS limit.
- **Not chosen (yet):** a bigger pool. It would hide a blocking module instead of showing it, and a module that never
  returns would still eat one thread per call. Also not done: a JS-side timer for fetch's `timeout` (fix 5 in the
  report): with fetch off the pool, the only wait before `send` is the `zn-fetch` thread itself.
- **Open:** the watch only writes logcat. An app hook (for example Crashlytics breadcrumbs) would make it visible on
  users' phones; not built. Other pool users that wait with a limit (geocoding, up to 10 s) still hold up other modules
  meanwhile, not fetch.
- **Reviewed 2026-11-10 (Fable 5.2):** change: fetch on its own thread is right, but SecureStore, Storage and every
  plugin still share 2 threads. Two slow calls (a geocode at 10 s, a Keystore read that retries) hold up a token read
  in a payment. The reason against a bigger pool ("it hides a blocking module") is weaker now that the watch exists.
  Give the core storage modules their own thread, or raise the pool to 4, and send `ZnSlowCalls` to `onReport` so it
  shows in Crashlytics.

## 222. Images get their own OkHttp dispatcher, 10 per host (runtime, 2026-11-09; Opus, image lab)
- **Problem:** images (Coil, `ZnFetch.useForImages`) and fetch shared one dispatcher, 10 calls per host. ZeroBill's
  merchant icons come from the API host, so a screen of icons could take all 10 slots and an API call (a payment
  verify too) waited for one. Measured in the sample's image lab: a fetch to the same host waited 1973 ms.
- **Chosen:** the image client (`derived("zn.images")`) uses a dispatcher of its own, one per process, 10 per host.
  After: the same fetch took 44-207 ms.
- **Not chosen:** 6 per host for images (what browsers allow). Measured with a 2 s server: 5 of the 11 pictures on
  screen then waited for a second round (done at 4.5 s instead of 2.7 s); with 10, only the 11th. Images were already
  slow-looking on the offers tab; no reason to slow them.
  Also not chosen: raising fetch's limit; it doesn't keep pictures apart from payments.
- **Trade-off:** on an HTTP/1.1 host, up to 20 connections at once from one phone (10 fetch + 10 images). On HTTP/2
  both share one connection per host, so nothing changes there.
- **Reviewed 2026-11-10 (Fable 5.2):** keep.

## 223. Every built-in bundle gets a real serial; test APKs share the next one (tools + server, 2026-11-10; Opus, Pavan's ask)
- **Bug:** `app:js` (zn-build) wrote the built-in bundle with serial 0. A phone takes an OTA bundle only when its serial is
  bigger than the built-in one, so every OTA bundle beat serial 0: the Lava's staging APK with today's JS ran OTA #14.
- **Chosen:** `updates builtin`, the app's `app:js`, asks the server (`POST …/serials/peek`, read-only). The same bytes
  get the serial they have; new bytes get the next free one, **not taken**. Pavan: "unless it's published apks are
  meaningless": ten staging APKs before a release all show #22; the release (or a store build) then takes #22.
  Play / App Store builds still take their number with `store-build`.
- **Why it is safe:** a test APK on #22 keeps its own JS until an OTA bundle above #22 comes. Patches are matched by
  bundle SHA-256, never by serial, so a test APK whose bytes differ from the real #22 gets a full download, never a
  wrong patch. Capabilities are learned for a store build only when the phone's built-in SHA-256 matches.
- **Offline:** dev keeps serial 0 with a warning (work goes on); staging / production stop. ZeroBill's Gradle refuses
  staging and production builds with serial 0, so a forgotten step can't ship.
- **Not chosen:** taking a serial for every build (numbers jump by dozens a day, Pavan said no); making the phone ignore
  OTA when the built-in serial is 0 (it would stop the sample's OTA tests).
- **Reviewed 2026-11-10 (Fable 5.2):** change: add a guard so a store build can't ship with a serial that was only
  looked at. `updates builtin` for production only prints a hint. If a Play build goes out with a peeked #N and an OTA
  bundle later takes #N with other bytes, every phone on that build skips that OTA for good (`APK_NEWER`, and the
  phone's own `serial <= builtIn` rule), with no error. Fix: write "taken: false" next to the bundle and make the
  release Gradle task refuse it for production; or count an equal serial as "APK newer" only when the SHA-256 is the
  same.
- **Built 2026-11-10 (Opus):** option (a). `updates builtin` writes `"serialTaken": false` into `zn-bundle.json`
  when the serial is only the next free one (the phone ignores the field); ZeroBill's Gradle check refuses it for
  `mergeProductionReleaseAssets` (`-PznAllowUntakenSerial` for a local test build). Option (b) not done. iOS: no Xcode
  check yet (an IPA for the App Store must come from `store-build` too).

## 224. List rows load their pictures ahead, into the disk cache only; a 150 ms fade (runtime, 2026-11-10; Opus, from Fable's image plan, Pavan's go)
- **Where:** `ZnImagePreload.kt`, `ZnPreloadAhead` in `ZnRenderer.kt` (called by `ZnLazyList`), `ZnFetch.useForImages`.
- **Problem:** pictures looked slower than in RN. zn asked for a picture only when its `<Image>` was drawn, and a lazy
  list draws only the rows on screen; RN's FlatList renders ~10 screens ahead.
- **Chosen:** for the next 8 rows past the screen in the scroll direction (rows that already have an instance), Coil
  downloads each http(s) `src` into its disk cache, decoded at 1×1 px, memory cache off. Own queue, 3 at once in all
  (`ZnFetch.PRELOAD_MAX`, image plan C1). Cancelled when the row's instance goes or the list leaves the screen; off
  with Data Saver, for a minute after a trim-memory call, and when the app set its own Coil loader. Plus
  `crossfade(150)` on zn's loader (no fade for a memory-cache hit).
- **Why disk and not memory (Fable's plan said memory):** Coil's memory cache key holds the drawn pixel size, and only
  layout knows it (padding, borders, flex and percent sizes). A wrong size misses and holds memory for nothing. The
  download is the slow part; a decode from disk is quick.
- **Measured (Lava, sample debug, `bun run tools/repro/http-stall.ts list`, 1 s pictures):** before any scroll the
  server was asked for rows 1-18 (10 on screen + 8 ahead). Preloaded rows showed 515-610 ms after a 400 ms swipe
  began; rows past the 8 took 1.9-2.2 s. 4 of 42 pictures were downloaded twice (rows at the window's edge: the
  on-screen load started while the preload ran; Coil doesn't join the two). `/dev/image-par` unchanged: 11 of 21 (all
  on screen), a same-host fetch 35 ms.
- **Found on ZeroBill (Lava, staging):** one merchant's icon in several payment rows was downloaded twice at start (a
  preload for a row below while a row on screen loaded it). A URL an on-screen <Image> has asked for is now never
  preloaded.
- **Risk if wrong:** more data on a metered network (8 rows of pictures the user may never see); ~10 % double
  downloads on a fast scroll. Memory: no bitmaps are kept.
- **Not done:** `Carousel` pages and `Scroll horizontal` children (not list rows); joining a preload and the on-screen
  load (would remove the doubles); Coil's decode limit (4) left as it is (more peak bitmap memory on low-end phones; Opus's advice, Pavan's "sure").
- **Change:** `ROWS_AHEAD`, `PRELOAD_MAX`, `IMAGE_FADE_MS`.

## 225. Pictures get their own connection pool (runtime, 2026-11-10; Opus, Fable's image plan C2, Pavan's go)
- **Where:** `ZnFetch.imageClient()` (`derived("zn.images")` with `connectionPool(newPool())`), `freshPool`.
- **Problem:** the image client was derived from the fetch client and shared its pool. On HTTP/2 one connection to a
  host carried API calls and picture bytes together, so one lost packet of a picture stalled a payment verify on it.
- **Chosen:** a pool of its own (same 30 s idle rule), made again with the image client after each network change;
  `freshPool` also closes the idle connections of derived clients with their own pool. Preloads use the same pool.
- **Cost:** one more TLS setup for a host that serves both. ZeroBill (Pavan, 2026-11-10) now loads merchant icons from
  `storage.googleapis.com/my-gcp-project.appspot.com/merchant_icons/{zmc}.png` instead of `api.example.com/merchants/icon`
  (which only redirected there with a signed URL), so its icons no longer touch the API host at all.
- **Not verified:** an HTTP/2 host with a lost packet (the lab server is local HTTP/1.1); a Wi-Fi ↔ mobile switch with
  pictures loading.

## 226. OTA dashboard: delete with a 30-day hold, a manual live mark, source maps on the server (server, 2026-11-10; Opus, Pavan's ask)
- **Where:** `server/src/model.ts` (`markBundleDelete`, `setStoreBuildLive`, `markStoreBuildDelete`, `purgeDeleted`),
  `server/src/maps.ts`, migration 007, `tools/updates/cli.ts` (`uploadMap`, `updates maps`), dashboard `server/web`.
  Doc: `docs/zn-updates-server.md` §5.2, §5.3.
- **Chosen (Pavan):** anything not marked "live on Play / App Store" may be deleted, also a bundle production served
  before. Delete is a mark: hidden, removed 30 days later by an hourly purge, with an undo. The serial stays taken.
- **Judgment calls (mine):**
  - The live mark is set by hand. The server can't know what Play offers. A store build nobody marked live can be deleted
    while phones still run it: the dialog shows "N phones ran it in the last 30 days" to catch that.
  - Deleting a bundle production served before means a rollback to it is no longer possible after 30 days.
  - The purge keeps the patches from a bundle's bytes (and its map) while a store build has the same built-in bundle
    (one bundle = one serial = one SHA): that build's phones still use them. A bug in my first version deleted them;
    the test covers it now.
  - A channel serving a due bundle (rows changed by hand) only takes its mark off; the purge never removes what phones get.
  - `DELETE /admin/apps/<app>/bundles/<serial>` now marks instead of removing (an older dashboard or script gets the
    hold, not an instant removal).
  - Files are removed after the rows commit; a failed remove is only logged (an orphan file of a few KB, never a row that
    points to a missing file).
  - "Size by file" is read from the source map alone (positions in the JS, before Hermes). On the sample it was about 9 %
    under the exact sizes, evenly. Exact numbers would need the build to write sizes; not worth it for "what is big".
  - Maps are readable by any admin session (same as everything else on the admin API). They hold file names and
    positions, no source text (Bun writes no `sourcesContent`).
- **Not verified:** the purge on the GCS store in production (tested on the folder store and in PGlite); the dashboard on a
  phone-width screen; `updates maps` against production (it writes to the production bucket: waits for Pavan's go).

## 227. SVG: an absolute M after every z, in the compiler and the runtime (compiler + runtime, 2026-11-10; Opus, Pavan's bug)
- **Bug:** filled icons with holes looked melted on an Infinix Hot 8 (Android 9), fine on the Lava (Android 14).
- **Cause (proven):** not the GPU. Compose's `toPath` passes a relative `m` to `android.graphics.Path.rMoveTo`. Old Skia's
  `rMoveTo` after `close()` starts from the last point drawn; newer Skia starts from the start of the closed shape (SVG's
  rule). A small probe (`Path` built in `app_process`, bounds read back) on `M2 2h4v4h-4zm6 0h4v4h-4z`: API 24 emulator
  gives bottom 10 (wrong), Lava API 34 gives bottom 6 (right). Our compiler wrote `zm...` as relative whenever shorter.
  The GPU guesses (small path atlas, scaled path cache) were dropped: the shape is wrong before any drawing.
- **Fix:** `writePath` (compiler/src/svg-data.ts) always writes `M` absolute after `z` (a few bytes per icon). The runtime
  (`znAbsoluteMovesAfterClose`, ZnSvg.kt) turns a relative move right after a close into an absolute one when it reads
  path data: SVG data, canvas `path` / `clipPath`, `Icon`. Same shape on Android 10+, once per parse, no per-frame cost.
- **Judgment calls (mine):** fixed in both places. The compiler fix reaches phones by OTA (old APKs too); the runtime fix
  covers path data that never goes through the compiler and bundles built by an older compiler. Applied on every API
  level, not only <= 28: one code path, and the shape is the same on new Android.
- **Not verified:** the Infinix itself (not connected; Android 9 is expected to behave like API 24 here, as the Skia
  change came later). ZnSvgMorph is safe: it builds its `android.graphics.Path` from absolute `M` / `Z` only (checked in code).
- **iOS (checked in code, 2026-11-10):** not affected. Every iOS path (SVG data in `ZnSvgData.swift`, `<Icon>`) goes
  through our own `SvgPathParser` (`ios/ZnRuntime/Swift/ZnIcon.swift`), which keeps the point itself and sets it back to
  the shape's start on `z` (SVG's rule), so a relative `m` after `z` is right; Core Graphics never sees a relative move.
  Morphs (`ZnSvgMorph` in `ZnSvgGeometry.swift`) use absolute `M` / `Z` only. The compiler fix also covers it. Rule for
  a new parser on any platform: after `z`, the current point is the shape's start.

## 228. The runtime's Baseline Profile is wide: our classes plus the libraries we use (runtime, 2026-11-11; Opus, Pavan's lean)
- **Where:** the `baselineProfile { filter { } }` block in `android/runtime/build.gradle.kts`; the profile in
  `android/runtime/src/main/generated/baselineProfiles/baseline-prof.txt`; journeys in `android/baselineprofile/`.
- **Problem:** list scroll lagged on a slow Android 9 phone (Infinix). A JIT trace while scrolling ZeroBill showed 499
  methods compiled on the phone during the first flings, 99 of them ours; ZeroBill's merged profile had 0 rules for
  `dev/zeronative`. The runtime's profile had never been recorded (the Lava drops the "save profile" broadcast).
- **Choices:** (a) runtime only (`dev.zeronative.runtime.**`; Compose and the others ship their own profiles), or
  (b) wide: also `androidx.compose.**`, `kotlinx.coroutines.**`, `kotlin.**`, `coil3.**`, `okhttp3.**`, `okio.**`.
- **Chosen: (b).** The libraries' own profiles cover their common paths, not the paths our renderer, lists, sheets and
  image loading take; most of the 400 non-zn methods in the trace were Compose and Kotlin. The phone compiles those
  methods anyway once the app is used, so ahead-of-time only moves the work to install time. Pavan leaned to wide
  ("your call").
- **Cost:** a bigger compiled file on the phone (odex) and a longer install-time compile. Size: 24,679 lines, of them 2,706 for `dev/zeronative` (Compose ~16,700, Kotlin ~4,000, coroutines ~1,800, OkHttp ~1,500, Coil ~1,100, Okio ~470; a method line can name two of them). Two packages only the sample uses are excluded (`kotlinx.coroutines.tasks`, `kotlinx.serialization.json`; the `kotlin.**` include also takes `kotlinx.*`). The AAR's `baseline-prof.txt` is 2.7 MB of text; the compiled size on a phone is not measured yet (the before / after test).
- **Risk if wrong:** more odex for methods some apps never run (an app with no lists still gets the list rules).
  Lambda classes (`$$ExternalSyntheticLambdaN`) are numbered per build, so those rules may not match in an app's R8
  build; R8 should keep a lambda's rules when its outer method is in the profile (to check in the before / after test).
- **Change:** remove includes from the filter and record again (`bun run tools/baseline-profile.ts`).

## 229. No 300 ms back fallback on a screen with a back handler (runtime, 2026-11-18; Opus, review finding 1)
- **Where:** `ZnNav.systemBack` and `backFallbackArms` in `android/runtime/.../ZnNav.kt`.
- **Problem:** Back on a screen with `useBack` / `BackHandler` (NAV BACK_WANTED) armed the same 300 ms timer as any
  other screen. When the JS thread was busy for 300 ms (common on low-end phones), native popped the screen. Entry 184
  says such screens keep A8 ("JS decides"); the timer broke that, and ZeroBill's checkout guard with it.
- **Choices:** (a) no timer for such a screen; (b) a long timer, as long as the JS time limit; (c) keep 300 ms.
- **Chosen: (a).** A handler may keep the screen, so a native pop at any time can be wrong. A really stuck JS entry
  is already stopped by the time limit (Engine::setTimeLimit, step 3.9); then the waiting BACK runs and JS decides.
  (b) adds a second clock that must stay in step with the time limit and still pops a screen JS wanted to keep.
  Screens without a handler keep the 300 ms fallback: nothing in JS can keep them.
- **Risk if wrong:** if JS stays stuck in a way the time limit doesn't stop (a native call that blocks the JS thread,
  for example), Back on that screen does nothing until JS frees up. The hang error screen still shows for a
  time-limit stop.
- **Change:** in `backFallbackArms`, return true for every screen (old behaviour), or arm a longer timer in
  `systemBack` when it returns false.

## 230. iOS: a Sheet that leaves the screen while open closes with it, with no onDismiss (runtime, 2026-11-18; Opus, review finding 4)
- **Where:** `ZnSheetPresenter.dismantleUIViewController` and the present's completion in
  `ios/ZnRuntime/Swift/ZnSheet.swift`.
- **Problem:** the UIKit sheet layer is presented over the full screen from the root, so it outlived its node (screen
  popped / replaced / reset, `{cond && <Sheet/>}` turned false, the error screen took the screen's place) and could
  never be closed: the user had to kill the app.
- **Choices:** (1) send onDismiss when the node goes, or not; (2) slide it down or close at once; (3) a node removed
  while UIKit is still presenting its layer.
- **Chosen:** (1) no onDismiss, as ZnModal sends nothing and Android's Dialog just leaves with its node: the node and
  its handler are gone, and the user did not ask to close. (2) slide down, unless the same batch changes the stack
  (then at once, as when JS sets `visible` false). (3) wait for the present's completion, as the `visible` false path
  does; if SwiftUI already dropped the coordinator, the completion closes the layer itself (before, it returned).
- **Risk if wrong:** if SwiftUI does not call dismantle when a popped screen's hosting controller goes away, the
  pop / replace case stays as before (ZnModal relies on the same call). Not built yet: Mac check needed.
- **Change:** the dismantle function is ~15 lines; remove it to get the old behaviour.

## 231. iOS: Sheets and Modals live in our own layer box, not UIKit presentations (runtime, 2026-11-18; Opus, review finding 20)
- **Where:** `ios/ZnRuntime/Swift/ZnPopups.swift` (new), `ZnSheet.swift`, `ZnModal.swift`, `ZnLayers.swift`
  (ZnRootController), `ZnApp.swift` (the nav-step hooks).
- **Problem:** a UIKit dismiss closes everything presented over the closing controller, so closing a lower Sheet or
  Modal closed the ones over it (JS still thought them open). And a leaving screen's layers closed only when UIKit
  released it, ~0.6 s later, taking down what the next screen had opened over them.
- **Choices:** (1) keep presenting and work around dismiss (re-present what was over it); (2) a passthrough window over
  the app window; (3) a box in the root controller, layers as its child view controllers; (4) a plain view in the
  window, re-attached at each new root.
- **Chosen:** (3), with a registry keyed by (screen entry, node, template index). ZnRootController already holds the
  nav controller and startApp's layers, so the box is one more child view; system controllers (Alert, share sheet,
  StoreKit, document camera) still present from the root and draw over every layer; the status bar and the keyboard
  need nothing new. (2) needs the status bar forwarded and every presenter taught to use the other window; (4) needs
  re-attaching at every restart and fights the root's own subviews. Leaving screens close their layers at the nav step,
  with no slide (the batch's stack diff, a swipe back, an app layer replaced); dismantle stays as the close for
  `{cond && ...}` and the error screen, and is a no-op after a nav-step close.
- **Behaviour changes:** a popped / replaced / reset screen's layer now goes at the step, not ~0.6 s later (Android's
  Dialog stays for its 300 ms exit: A24). A Modal on a leaving screen goes without its fade. A Sheet or Modal opened
  while an Alert or share sheet is up opens under it. S5 (a share sheet or store page opened from a sheet goes with
  it) is now a rule: closing the top layer dismisses what was presented after it opened, but not one still sliding in (JS
  started it in the same turn that closed the layer: `open.set(false); Alert.alert(...)` keeps the Alert; before this
  change that Alert went with the sheet). ZN_IOS_NAV=swiftui (a
  comparison root) has no box: Sheets and Modals don't show there (logged).
- **Risk if wrong:** a layer whose screen entry is wrong would be closed with another screen, or kept; the key comes
  from `znScreenEntry` (the instance's root), as `<StatusBar>` already uses it.
- **Change:** revert the six files to go back to presentations.

## 232. Maven publishing: one block in android/build.gradle.kts, the version from packages/core (publishing, 2026-11-20; Opus, Windows)
- **Chose:** the runtime and the 19 official plugins get their Maven setup from one `subprojects` block in
  `android/build.gradle.kts` (`com.vanniktech.maven.publish.base` 0.37.0), not from a convention plugin that each
  build file applies. The version is read from `packages/core/package.json`, not kept in `gradle.properties`.
  The POM names `p2pdops` as the developer (id, name, GitHub url; no email).
- **Why:** none of the 20 build files changes, and `device-test` and the sample stay out by name. The plugin is tested
  with AGP 9.2.1 and Gradle 9.6. One version file means the release's version check has no Gradle file to change, and
  the app template's `gradle.properties` stays equal to the framework's (tools/test/zn-new.test.ts checks that).
- **Also:** `versionMapping` from `releaseRuntimeClasspath` writes real versions into the POMs. Without it, a
  Firebase plugin's POM had `firebase-messaging` with no version (the BoM comes from `plugin-firebase-app`). Gradle
  apps read the `.module` file, which keeps the BoM. Only the release variant is published, with a sources jar and an
  empty javadoc jar.
- **Risk if wrong:** a `subprojects` block doesn't work with Gradle's "isolated projects" mode, if we turn that on
  later. The POM versions are the ones this build resolved; an app with a newer Firebase BoM still wins in Gradle.
- **Change:** move the block into a `build-logic` convention plugin applied by each published project.
