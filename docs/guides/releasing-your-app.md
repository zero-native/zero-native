# Releasing your app to Google Play and the App Store

How to make the build you upload to a store, when your app uses OTA updates (`zn-updates`). Without OTA updates, build
the JS (`bun run app:js`) and then the AAB or IPA as usual; only the parts on speed (§5) and crash reports (§4) apply.

Commands run in your app's folder (the one with `zn-updates.json`). Each takes `--help` for every flag:
`zn store-build --help`.

## 1. Why a store build needs its own step
Every JS bundle has a **serial**: a number the server gives to one set of bytes. A phone takes an OTA bundle only when
its serial is higher than the one it runs, so the bundle built into your AAB / IPA must have a real, **taken** serial:
- Serial 0 (a plain `zn build`) counts as older than every OTA bundle: the phone swaps your new store JS for an older
  OTA bundle.
- A serial that is only "the next free one" (`zn builtin`) can later go to an OTA bundle with other bytes. Every phone
  on that store build would then skip that OTA bundle for good.

`zn store-build` builds the JS, **takes** the serial for those bytes, records the store build on the server and uploads
its bundle as the base for small patches. So it always comes first.

## 2. Android (Google Play)
1. Raise `versionCode` (and `versionName`) in `android/app/build.gradle.kts`, and commit. A production store build
   needs a clean working tree.
2. Build the JS into the host's assets and take its serial:
   ```bash
   zn store-build --os android --channel production --version-code 12 --version-name 1.2.0
   ```
   Give `--version-code` the same number as the AAB's `versionCode`: the dashboard lists store builds by it, and a
   store update rule (`zn rule --version`) names a build by it.
3. Build the AAB **without building the JS again** (an `app:js` or `zn builtin` now would replace the bundle in the
   assets with one whose serial isn't taken):
   ```bash
   cd android && ./gradlew :app:bundleRelease
   ```
4. Upload the AAB to Play. When customers can download it, open the dashboard (`zn dashboard`), Store builds, and
   press **Mark live**: a build marked live, and its bundle, can't be deleted (their phones need it as a patch base).

### A Gradle check that stops a wrong upload (recommended)
Add this to `android/app/build.gradle.kts`. It fails a release build whose bundle has serial 0, or a serial that isn't
taken, so a forgotten `zn store-build` never reaches Play. Pass `-PznAllowUntakenSerial` only for a local test build
that never goes to a store.

```kotlin
tasks.configureEach {
    if (name != "mergeReleaseAssets") return@configureEach // with flavors: merge<Flavor>ReleaseAssets
    val info = file("src/main/assets/zn-bundle.json")
    val allowUntaken = project.hasProperty("znAllowUntakenSerial")
    inputs.property("znAllowUntakenSerial", allowUntaken)
    doFirst {
        val text = if (info.isFile) info.readText() else ""
        val serial = Regex(""""serial"\s*:\s*(\d+)""").find(text)?.groupValues?.get(1)?.toInt() ?: 0
        if (serial < 1) throw GradleException("zn-bundle.json has serial $serial: run `zn store-build` first")
        if (!allowUntaken && Regex(""""serialTaken"\s*:\s*false""").containsMatchIn(text)) {
            throw GradleException("bundle #$serial's serial isn't taken: run `zn store-build` first (or -PznAllowUntakenSerial for a local test build)")
        }
    }
}
```

## 3. iOS (App Store)
1. Raise `CFBundleVersion` (and `CFBundleShortVersionString`) in `ios/App/Info.plist`. Build the iOS store build from
   the **same commit** as the Android one.
2. Build the JS into the iOS host's folder and take its serial:
   ```bash
   zn store-build --os ios --channel production --version-code 12 --version-name 1.2.0 --into ios/bundle
   ```
   `--version-code` is the `CFBundleVersion`.
3. Archive and upload the IPA in Xcode, without building the JS again. Mark it live on the dashboard when it is on the
   App Store.

**The same JS gets the same serial on both OSes.** It is one bundle for both (each OS only checks the native modules it
needs). So the iOS `zn store-build` should print the serial the Android one printed. If it prints another one, the JS
bytes differ: check that both builds ran from the same commit, with no uncommitted changes, the same `bun install`
(the same zero-native version) and the same `build` command in `zn-updates.json`. Both builds still work, each on its
own serial; find the cause before the next store build, so both OSes follow the same releases again.

## 4. Readable crash reports
| What | Android | iOS |
|---|---|---|
| JS stack traces (TSX lines) | `zn store-build` and `zn release` upload each bundle's source map to `zn-updates` by themselves | Same |
| Kotlin / Swift names | The R8 mapping. With `@zeronative/firebase-crashlytics`, zero-native's `firebase.gradle.kts` uploads it when you pass `-PznUploadMapping` (`./gradlew :app:bundleRelease -PznUploadMapping`) | The dSYM: upload it with Crashlytics' `upload-symbols` after each archive ([plugin README](../../plugins/firebase-crashlytics/README.md)) |
| Native (C++) frames: the zero-native runtime and Hermes | NDK symbols: add `com.google.firebase:firebase-crashlytics-ndk`, set `nativeSymbolUploadEnabled` on the release build type, and run `uploadCrashlyticsSymbolFileRelease` after the bundle task | In the dSYM |

Do this for every build that goes to a store, so a crash from the field can be read.

## 5. Startup speed: the baseline profile
**Your app needs to do nothing.** The zero-native Android runtime ships a baseline profile (the code a start and the
common screens run, compiled ahead of time on the phone). The Android build merges it into your app by itself, and
Play installs it with the app. A sideloaded release APK starts without it at first; with
`androidx.profileinstaller` (a new app has it) Android compiles it later in the background.

To check that it is in your build: after a release build, count the runtime's lines in the merged profile.

```bash
grep -c "dev/zeronative" android/app/build/intermediates/merged_art_profile/release/mergeReleaseArtProfile/baseline-prof.txt
```

It should be a few thousand lines (with flavors the folder is `<flavor>Release`). Zero means the profile was lost:
check that your release build isn't debuggable and uses the release runtime.

An app's **own** profile is optional: it adds your own Kotlin code (native modules, plugins of your own). Make one with
the Jetpack Macrobenchmark library's `BaselineProfileRule`, as for any Android app. Your TSX screens don't need one:
they run on the runtime's code, which is already in the profile.

Judge start time only on a release build installed from Play (or with the profile installed). A debug build, or an APK
that was just sideloaded, starts slower and says little.

## 6. A fix in native code, and older store builds
An OTA bundle updates your JS only. A fix in Kotlin or Swift (in zero-native, a plugin or your own native module)
reaches phones only with a new store build. So when your JS starts to rely on a native fix, older store builds still
get that JS by OTA, without the fix.

- **The server can't see it.** A bundle's needs (below) list the registry, the bytecode format, the host API and each
  native module with its version: what the bundle **calls**. A bug fixed inside a module that keeps its version
  doesn't change them, so the server still sends the bundle to every store build.
- **Which store build has which fix:** each store build was made with one zero-native version (your `package.json` and
  Gradle files at that commit; the dashboard's Store builds page shows each build's commit in the Git column). The
  [CHANGELOG](../../CHANGELOG.md) says in which version each fix landed.
- **What to do**, one of:
  1. Keep the JS that works around the bug until every store build marked live has the fix.
  2. For your own native module: raise its version when its behaviour changes. A bundle that calls it then needs the
     new version, and older store builds keep their current bundle.
  3. For a fix in zero-native or one of its plugins that your JS can't do without: ask for the change to come with a
     registry or module version step, so bundles that need it can say so.

### The dashboard's "needs" tags and "Can run" column
- **`needs abc123`** (a coloured tag on a bundle or a store build's built-in bundle): a short name for everything the
  bundle needs. Bundles with the same tag and colour need exactly the same native modules and versions; hover it to
  see which. The bundle's page lists the needs in full, per OS.
- **Can run** (Store builds page): what that store build's app can run (its registry, host API range and module
  count), learned from the first phone that checked in with it ("not known yet" until then). A red
  **can't run #N (production)** means the bundle that channel serves needs something this build doesn't have; its
  phones keep the bundle they run. Hover the badge to see what is missing. `zn release` and `zn publish` print the
  same warning.
