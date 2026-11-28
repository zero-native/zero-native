# Releasing

How zero-native's published pieces are made. The plan behind them is [publishing-plan.md](publishing-plan.md).

## A zero-native release

`.github/workflows/release.yml` makes one version of everything from one tag, `v<x.y.z>`: the npm packages, the Android
libraries on Maven Central, the Swift package plugin repos (`zero-native-firebase`, `zero-native-lottie`) and a
GitHub Release with the contract numbers and the version's section of [CHANGELOG.md](../CHANGELOG.md)
(`tools/release-notes.ts`). The main repo's Swift package needs no upload: its tag is its release.
Nothing is published until every item of the release gate (publishing-plan §11) is done.

**Once: the `release` environment.** In GitHub, Settings → Environments → `release`: Pavan as required reviewer, and
these secrets (only Pavan pastes them; they never go in a file or a chat):

| Secret | What |
|---|---|
| `NPM_TOKEN` | a granular npm access token: read and write on the whole `@zeronative` scope (a token for chosen packages can't publish a new name), with "bypass 2FA" on (else CI is asked for a one-time code). The first publish of each package needs it. npm's classic automation tokens are gone, and a granular token expires: check its date right before tagging |
| `SIGNING_KEY` | the release GPG key's private half, ASCII-armored: the whole block, `BEGIN`/`END` lines included (`gpg --export-secret-keys --armor 07D1C917F7C60A8D`) |
| `SIGNING_KEY_PASSWORD` | its passphrase |
| `CENTRAL_USERNAME`, `CENTRAL_PASSWORD` | the Maven Central **user token** pair (Central Portal → View Account → Generate User Token), not the login |
| `PLUGIN_REPOS_TOKEN` | a fine-grained GitHub token with "Contents: read and write" on `zero-native-firebase` and `zero-native-lottie` |

After the first release, move to npm's trusted publishing (publishing-plan §5.1): set the trusted publisher on each
package on npmjs.com, make the npm job use npm 11.5.1 or newer, then remove `NPM_TOKEN`.

The release key `07D1C917F7C60A8D` is a primary key that signs (`[SC]`), so no key id is needed. A signing *subkey*
would also need `ORG_GRADLE_PROJECT_signingInMemoryKeyId`.

**A dry run first.** Actions → Release → Run workflow. Run by hand, the workflow is always a dry run of the same jobs
on the current versions: the checks and tests, `npm publish --dry-run` of all 25 packages, `publishToMavenLocal` (it
counts 20 artifacts), the Swift package sample built for the simulator and an iPhone, and the plugin package copies
made and checked. Nothing is uploaded, pushed or tagged, and no secret is used.

**The release:**

1. Every package at the new version, then commit and push:

   ```bash
   bun run tools/check-release.ts --set 0.1.0
   ```

   In the same commit, change CHANGELOG.md's heading `## 0.1.0 (unreleased)` to the release date:
   `## 0.1.0 (YYYY-MM-DD)`. The release notes take that section, and the release check stops a version that has no
   section with text in it (the dry run's `0.0.0` needs none).

2. Check it's ready (the workflow checks again):

   ```bash
   bun run tools/check-release.ts --version 0.1.0
   ```

3. Tag that commit and push the tag:

   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   ```

4. The workflow runs `check`, then `ios` (the Swift package sample, and the plugin package copies checked). Only after
   both pass do the publishing jobs start: `maven` and `plugin-packages`, then `npm` once `maven` is green, then
   `github-release`. Each waits for Pavan's approval. npm waits for Maven because an npm version can never be used
   again, and the dry run never signs or uploads to Central, so those are first tried at the tag: a failed Maven
   upload stops the release before npm. npm publishes in dependency order and skips versions it already has, so a
   failed run can run again.
   The Maven deployment waits in the Central Portal until it is published there by hand (the first releases).
   The `maven` job only uploads it: Central checks it in the portal after the job is green, and nothing in the
   workflow waits for that check. So a rejection there is still caught only by hand, after npm has published: check
   that it passed, and press Publish, before you tell anyone the version is out.

### If a release fails partway

Once `v<x.y.z>` is pushed, that version is out. The tag is the main repo's SwiftPM release, a version on npm can never be
replaced or reused, and a release on Central can never be deleted. So:

- **A fix ships as the next patch** (`0.1.1`): `bun run tools/check-release.ts --set 0.1.1`, commit, push, tag
  `v0.1.1`. Never release the same version twice.
- **Never move or delete a `v*` or `hermes-*` tag**, here or in `zero-native-firebase` and `zero-native-lottie`. SwiftPM
  apps pin the tag's revision, and the Hermes zip's checksum. A moved tag breaks every app that resolved it.
- **Re-run a job only when it failed for a reason outside the code** (a runner, the network, an expired or wrong
  secret, a portal that was down). If the code is wrong, fix it on `main` and release the next patch.

What to do for each job (Actions → the run → Re-run failed jobs; the publishing jobs wait for approval again):

| Job failed | What was published | What to do |
|---|---|---|
| `check` or `ios` | nothing (the publishing jobs wait for both), but the tag is out | a fault in the code: fix it and release the next patch. A runner fault: re-run |
| `npm` | the Maven deployment (waiting in the portal), maybe the plugin repos, and the npm packages before the one that failed | re-run: `tools/publish-npm.ts` skips the versions npm already has. A token fault: Pavan replaces `NPM_TOKEN` in the `release` environment first |
| `maven` | maybe a deployment in the Central Portal, not published; maybe the plugin repos. Nothing on npm (npm waits for `maven`) | drop that deployment in the portal, then re-run (npm then runs too). Nothing is on Central until someone presses Publish there |
| `maven` passed, but the Central Portal rejects the deployment | npm, maybe the plugin repos and the GitHub Release (they don't wait for the portal) | drop the deployment. It can't be fixed under the same version, because the tag can't move: fix it on `main` and release the next patch |
| `plugin-packages` | maybe one plugin repo committed and tagged | re-run: a repo that already has the tag with the same files is skipped. If it fails with "already has v<x.y.z> with other files", see below |
| `github-release` | npm, Maven and the plugin repos | re-run. It runs only on a pushed tag |

**If a plugin repo's tag has other files** than this release's copy (someone tagged it by hand, or from another
commit), `plugin-packages` still pushes or skips the other repo, then fails, and `github-release`, which needs it, is
skipped. The tag is never moved, so that plugin package's version stays as it is: fix it on `main` and release the
next patch. To still give this version its GitHub Release, make it by hand in a checkout of the tag `v<x.y.z>`, as the
`github-release` job does:

```bash
bun install --frozen-lockfile && bun run sample:js
bun run tools/release-notes.ts --version <x.y.z> > notes.md
gh release create v<x.y.z> --verify-tag --title "zero-native <x.y.z>" --notes-file notes.md --latest
```

## Hermes for the Swift package

The Swift package (`Package.swift`) gets Hermes as a binary target: a zip of `hermesvm.xcframework` on a GitHub Release
of this repo, named `hermes-<version>`. `Package.swift` names its url and SHA-256. A checkout that has fetched Hermes
(`bun run tools/fetch-hermes-apple.ts release`) uses that local copy instead, so working on the framework needs no
release.

**What is in the zip:** Meta's release Hermes from Maven Central (`com.facebook.hermes:hermes-ios`, the version and
SHA-256 pinned in `tools/fetch-hermes-apple.ts`), only its iOS device and simulator slices (5.2 MB zipped, against
19.3 MB for all of Meta's), zero-native's privacy manifest in each slice, and Hermes's MIT `LICENSE`.
`tools/make-hermes-zip.ts` makes it.

**When:** once now, and again each time Hermes is upgraded. An upgrade changes all of these together, because the
bytecode compiler, the JSI headers, `libjsi.so` and the engine must come from one release:
- `VERSION` and the two hashes in `tools/fetch-hermes-apple.ts`;
- `hermes-android` in `android/runtime/build.gradle.kts`;
- `hermes-compiler` in `package.json` and `tools/package.json`, then `bun install` and commit `bun.lock` (CI installs
  with `--frozen-lockfile`);
- the JSI headers (`core/third_party/jsi`) and the four `libjsi.so` in `android/runtime/src/main/jniLibs/`, from the
  React Native release that matches the new Hermes ([how](../core/third_party/jsi/README.md));
- the Hermes headers (`core/third_party/hermes`, [how](../core/third_party/hermes/README.md));
- the url and checksum in `Package.swift` (step 3 below).

### Steps

1. Push the Hermes version you want released to `main`. Then in GitHub: **Actions → Hermes release → Run workflow**
   (on `main`; the workflow refuses other branches). Or:

   ```bash
   gh workflow run hermes-release.yml --repo zero-native/zero-native --ref main
   ```

2. The workflow (`.github/workflows/hermes-release.yml`, on a GitHub Mac runner):
   - makes the zip and its checksum (`swift package compute-checksum`);
   - stops if the tag `hermes-<version>` exists;
   - builds the package sample against the new zip, for the simulator and for an iPhone (unsigned);
   - uploads the zip to a **draft** release `hermes-<version>` and writes the `url:` and `checksum:` lines in the run's
     summary;
   - downloads the zip back and checks its checksum, then publishes the release (not marked "latest": that stays for
     zero-native's own releases). If the checksum differs, it deletes the draft and fails, so it can run again.
3. Put those two lines in `Package.swift` (the `hermesvm` binary target) and commit, for example
   `ios: Package.swift uses Hermes 260318099.0.5 from its release`.
4. Check that the package now builds from the release: move `ios/third_party/hermes/release` away for a moment and
   build `ios/SamplePackage` with an empty package cache:

   ```bash
   xcodebuild -project ios/SamplePackage/ZnSamplePackage.xcodeproj -scheme ZnSamplePackage -destination 'generic/platform=iOS Simulator' -clonedSourcePackagesDirPath "$(mktemp -d)" build
   ```

   Its log should have `Downloading binary artifact https://github.com/zero-native/zero-native/releases/download/hermes-<version>/hermesvm.xcframework.zip`.
   An app outside the repo resolves the same url.

**Before releasing, try a zip locally:** `bun run tools/make-hermes-zip.ts` writes `build/hermes-zip/`. To build
against it, set `ZN_HERMES_ZIP=build/hermes-zip/hermesvm.xcframework.zip` for `xcodebuild`.

**SwiftPM caches `Package.swift`'s answer.** Which Hermes it picks (a zip, the local copy, the release) is decided when
the manifest is read, and SwiftPM keeps that. After fetching, moving or deleting Hermes: in Xcode, File → Packages →
Reset Package Caches; on the command line, `-clonedSourcePackagesDirPath` with a new folder as above, or
`swift package purge-cache`.

### Never

- **Never replace or delete a published `hermes-*` release, or upload another zip to it.** Apps that resolved the
  package keep its checksum, and SwiftPM refuses a zip whose checksum changed. A new zip is a new Hermes version, so a
  new release. (A draft the workflow left behind, after a failed download, can be deleted: it has no tag.)
- Don't make the zip on your own machine and upload it by hand: the workflow makes it from the pinned download, and the
  release notes say which commit made it.

**Signing.** Meta's framework isn't code-signed, and neither is the zip released today. Decided: the zip will be
signed. Still open: which Apple Developer team signs it, and whether that happens before 0.1.0 (publishing-plan §9).
A signed zip has a new checksum, so it is a new release and a new url and checksum in `Package.swift`, shipped in the
next zero-native version.

Its tag needs a name first. The workflow names the release `hermes-<version>` from Meta's version and stops if that
tag exists, so a signed zip of the same Hermes (`260318099.0.5`) can't use it. And `tools/check-release.ts` reads the
Hermes version from `Package.swift`'s url (`hermes-([^/]+)`): a name like `hermes-260318099.0.5-signed` reads as the
version `260318099.0.5-signed`, which differs from the other pins and fails the check. So the new name and the changes
to `hermes-release.yml` and `check-release.ts` (and its test) go in together, before the signed release.

## The plugin packages (Firebase, Lottie)

The plugins that need an outside SDK are Swift packages of their own, one per SDK, so an app only downloads the SDKs it
uses: `ios/packages/firebase` (the four Firebase plugins) and `ios/packages/lottie`. Here their targets are symlinks to
`plugins/<name>/ios` and they depend on the main package by path. Apps can't use them from this repo: SwiftPM wants a
package at the root of its own repo. So each zero-native release also makes a copy of each for its own repo:

```bash
bun run tools/make-plugin-packages.ts --version 0.1.0
```

It writes `build/plugin-packages/firebase/` and `build/plugin-packages/lottie/`: the Swift files themselves (not
symlinks), `Package.swift` depending on `https://github.com/zero-native/zero-native.git` at exactly that version, the
package's `README.release.md` as `README.md`, `LICENSE` and `NOTICE`. Each folder is committed to its repo
(`zero-native-firebase`, `zero-native-lottie`) and tagged with the same version, after the main repo's tag exists. The
repos exist and stay empty until then; `release.yml`'s `plugin-packages` job fills them.

The packages ask for Firebase and Lottie **from** a version, up to the next major, not exactly: an app that adds
Firebase or Lottie itself at a newer version must still resolve. The lowest versions are the ones the CMake build pins.
When upgrading, raise them in `ios/packages/<name>/Package.swift` and in `tools/fetch-firebase-apple.ts` /
`tools/fetch-lottie-apple.ts` together (a test checks they match), then let Xcode update the sample's
`Package.resolved` (CI builds only with the versions in it).
