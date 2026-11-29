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

**npm's trusted publishing** (publishing-plan §5.1). The npm job publishes with npm 11.6.2, which uses GitHub's OIDC
token for a package that has a trusted publisher and `NPM_TOKEN` for one that doesn't. To move off the token, once:
1. On npmjs.com, for each of the 25 `@zeronative/*` packages: the package → Settings → Trusted Publisher → GitHub
   Actions, with organization `zero-native`, repository `zero-native`, workflow `release.yml` and environment
   `release`. Only an owner of the package can (Pavan).
2. Release once (or the next patch) and check the npm job's log: no package should fall back to the token.
3. Then remove the `NPM_TOKEN` secret from the `release` environment, and on each package set Publishing access to
   "Require two-factor authentication and disallow tokens", so only the release workflow can publish.

The release key `07D1C917F7C60A8D` is a primary key that signs (`[SC]`), so no key id is needed. A signing *subkey*
would also need `ORG_GRADLE_PROJECT_signingInMemoryKeyId`.

**A dry run first.** Actions → Release → Run workflow. Run by hand, the workflow is always a dry run of the same jobs
on the current versions: the checks and tests, `npm publish --dry-run` of all 25 packages, `publishToMavenLocal` (it
counts 20 artifacts), the Swift package sample built for the simulator and an iPhone, and the plugin package copies
made and checked. Nothing is uploaded, pushed or tagged, and no secret is used. The dry run checks the version the
packages have. Before the first release that is `0.0.0`, so it skips the checks that only a real version needs (below);
after a release it is that release's version, which passes them. A dry run never waits for Maven Central: it isn't a
tag.

**The release:**

1. Every package at the new version, then commit and push:

   ```bash
   bun run tools/check-release.ts --set 0.1.0
   ```

   In the same commit, change CHANGELOG.md's heading `## 0.1.0 (unreleased)` to the release date:
   `## 0.1.0 (YYYY-MM-DD)`. The release notes take that section, and the release check stops a version that has no
   section with text in it, or whose heading has no such date (still "unreleased", say). `0.0.0` needs neither.

2. Check it's ready (the workflow checks again):

   ```bash
   bun run tools/check-release.ts --version 0.1.0
   ```

   For any version but `0.0.0` it also needs `Package.swift` on a signed Hermes release (`hermes-<version>-signed.<n>`,
   see "Signing" below) and the CHANGELOG.md section of step 1. On a pushed tag the workflow adds `--from-tag`, which
   refuses `0.0.0`: a tag `v0.0.0` would publish the placeholder version.

   Then make an app the way an app author will, from that commit with nothing published (a local Verdaccio, a local
   tag through `file://`, Bun's cache in a work folder). On a Mac:

   ```bash
   bun run tools/test-published-new.ts --version 0.1.0 --device "<simulator name>"
   ```

   It runs `bunx @zeronative/cli@0.1.0 new`, `bun install`, the type check and the JS build, builds the app on the
   Swift package from the tag, runs it on the simulator and checks a saved change reaches it through `zn dev`.
   `--android` adds the Android build against the runtime published to a Maven folder in the work folder (`--no-ios`
   on a computer without Xcode).

3. Tag that commit and push the tag:

   ```bash
   git tag v0.1.0 && git push origin v0.1.0
   ```

4. The workflow runs `check`, then `ios` (the Swift package sample, and the plugin package copies checked). Only after
   both pass do the publishing jobs start, and each waits for Pavan's approval:
   - `maven` first. It only uploads a deployment to the Central Portal, where it waits until someone publishes it by
     hand (the first releases). Central checks it in the portal after the job is green: check that it passed, then
     press Publish. The dry run never signs or uploads to Central, so those are first tried at the tag; everything
     after waits for `maven`, so a failed upload stops the release before npm or the plugin repos.
   - Then `npm` and `plugin-packages`. `npm` first waits until Maven Central serves
     `io/github/zero-native/runtime/<x.y.z>/runtime-<x.y.z>.pom` on `repo1.maven.org`, asking every 60 seconds for up
     to 120 minutes, so npm never has a version whose Android libraries Central doesn't have yet, and a deployment
     the portal rejects stops npm too. Approving `npm` before pressing Publish is fine: it waits. npm publishes in
     dependency order and skips versions it already has, so a failed run can run again.
   - `github-release` last, after all of them.

   Tell people the version is out only after `github-release` is green.

### If a release fails partway

Once `v<x.y.z>` is pushed, that version is out. The tag is the main repo's SwiftPM release, a version on npm can never be
replaced or reused, and a release on Central can never be deleted. So:

- **A fix ships as the next patch** (`0.1.1`): `bun run tools/check-release.ts --set 0.1.1`, commit, push, tag
  `v0.1.1`. Never release the same version twice.
- **Never move or delete a `v*` or `hermes-*` tag**, here or in `zero-native-firebase` and `zero-native-lottie`. SwiftPM
  apps pin the tag's revision, and the Hermes zip's checksum. A moved tag breaks every app that resolved it. GitHub
  tag rulesets refuse both.
- **Re-run a job only when it failed for a reason outside the code** (a runner, the network, an expired or wrong
  secret, a portal that was down). If the code is wrong, fix it on `main` and release the next patch.

What to do for each job (Actions → the run → Re-run failed jobs; the publishing jobs wait for approval again):

| Job failed | What was published | What to do |
|---|---|---|
| `check` or `ios` | nothing (the publishing jobs wait for both), but the tag is out | a fault in the code: fix it and release the next patch. A runner fault: re-run |
| `npm`, while waiting for Maven Central ("still has no runtime ... after 120 minutes") | nothing on npm; the Maven deployment as far as the portal got; maybe the plugin repos | if the deployment still waits in the Central Portal, press Publish. Once the `.pom` url in the message answers, re-run `npm` |
| `npm`, while publishing | Maven Central, maybe the plugin repos, and the npm packages before the one that failed | re-run: `tools/publish-npm.ts` skips the versions npm already has. A token fault: Pavan replaces `NPM_TOKEN` in the `release` environment first |
| `maven` | maybe a deployment in the Central Portal, not published. Nothing on npm or in the plugin repos (they wait for `maven`) | drop that deployment in the portal, then re-run (npm and plugin-packages then run too). Nothing is on Central until someone presses Publish there |
| `maven` passed, but the Central Portal rejects the deployment | maybe the plugin repos (they don't wait for the portal). npm waits for Central, so it fails after 120 minutes having published nothing, and the GitHub Release is skipped | drop the deployment. It can't be fixed under the same version, because the tag can't move: fix it on `main` and release the next patch |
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
of this repo, named `hermes-<version>-signed.<n>` (Meta's version, and which signed release of it, from 1).
`Package.swift` names its url and SHA-256. A checkout that has fetched Hermes
(`bun run tools/fetch-hermes-apple.ts release`) uses that local copy instead, so working on the framework needs no
release. The first release, `hermes-260318099.0.5` (2026-11-20), is unsigned; it stays for the apps that resolved it,
and `Package.swift` uses it until the first signed release exists ("Signing" below).

**What is in the zip:** Meta's release Hermes from Maven Central (`com.facebook.hermes:hermes-ios`, the version and
SHA-256 pinned in `tools/fetch-hermes-apple.ts`), only its iOS device and simulator slices (5.2 MB zipped, against
19.3 MB for all of Meta's), zero-native's privacy manifest in each slice, and Hermes's MIT `LICENSE`. The
XCFramework is code-signed with zero-native's Apple Distribution certificate. `tools/make-hermes-zip.ts` makes it.

**When:** once now, and again each time Hermes is upgraded. Every run that isn't a dry run publishes the next
`-signed.<n>` release, whose tag can never be moved or deleted, even when nothing changed: run it only for a new
Hermes, a new certificate or a fix to the zip. An upgrade changes all of these together, because the bytecode
compiler, the JSI headers, `libjsi.so` and the engine must come from one release:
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

   The job waits for Pavan's approval in the `apple-signing` environment ("Signing" below). With the `dry_run` box
   ticked (`-f dry_run=true`), it makes and checks an unsigned zip and builds the sample against it, from any branch,
   with no secret and no approval, and releases nothing.

2. The workflow (`.github/workflows/hermes-release.yml`, on a GitHub Mac runner):
   - stops if a signing secret or `APPLE_TEAM_ID` is missing: there is no unsigned release;
   - puts the certificate in a keychain of its own, which it deletes at the end of the job whatever happens;
   - makes the zip, with the XCFramework signed (`codesign --timestamp`), and checks the signature before and after
     zipping: it verifies (`codesign --verify --strict`), it is an Apple Distribution certificate, its
     `TeamIdentifier` is `APPLE_TEAM_ID`, and it has a secure timestamp. Then the checksum
     (`swift package compute-checksum`);
   - picks the tag: `hermes-<version>-signed.<n>`, with `n` one more than the highest such tag (1 for the first);
   - builds the package sample against the new zip, for the simulator and for an iPhone (the app unsigned);
   - uploads the zip to a **draft** release with that tag and writes the `url:` and `checksum:` lines in the run's
     summary;
   - downloads the zip back and checks its checksum, then publishes the release (not marked "latest": that stays for
     zero-native's own releases). If the checksum differs, it deletes the draft and fails, so it can run again.
3. Put those two lines in `Package.swift` (the `hermesvm` binary target), update the comment above it (the date and
   the commit that made the zip) and commit, for example
   `ios: Package.swift uses Hermes 260318099.0.5 from its signed release`.
4. Check that the package now builds from the release: move `ios/third_party/hermes/release` away for a moment and
   build `ios/SamplePackage` with an empty package cache:

   ```bash
   xcodebuild -project ios/SamplePackage/ZnSamplePackage.xcodeproj -scheme ZnSamplePackage -destination 'generic/platform=iOS Simulator' -clonedSourcePackagesDirPath "$(mktemp -d)" build
   ```

   Its log should have `Downloading binary artifact https://github.com/zero-native/zero-native/releases/download/hermes-<version>-signed.<n>/hermesvm.xcframework.zip`.
   An app outside the repo resolves the same url.

**Before releasing, try a zip locally:** `bun run tools/make-hermes-zip.ts` writes `build/hermes-zip/`, unsigned. To
build against it, set `ZN_HERMES_ZIP=build/hermes-zip/hermesvm.xcframework.zip` for `xcodebuild`.

**SwiftPM caches `Package.swift`'s answer.** Which Hermes it picks (a zip, the local copy, the release) is decided when
the manifest is read, and SwiftPM keeps that. After fetching, moving or deleting Hermes: in Xcode, File → Packages →
Reset Package Caches; on the command line, `-clonedSourcePackagesDirPath` with a new folder as above, or
`swift package purge-cache`.

### Never

- **Never replace or delete a published `hermes-*` release, or upload another zip to it.** Apps that resolved the
  package keep its checksum, and SwiftPM refuses a zip whose checksum changed. A new zip is a new release with a new
  tag: a new Hermes version, or the next `-signed.<n>` of the same one. (A draft the workflow left behind, after a
  failed download, can be deleted: it has no tag.)
- Don't make the zip on your own machine and upload it by hand: the workflow makes it from the pinned download, and the
  release notes say which commit made it. Only the workflow signs, with the certificate in the `apple-signing`
  environment.
- Never release an unsigned zip again, or one signed by another team. Xcode can stop a build when a framework it
  has seen signed comes back unsigned or signed by another team, so every later zip is signed by this team too.

### Signing

Meta's framework isn't code-signed, and neither is the first zip (`hermes-260318099.0.5`). **Decided 2026-11-29:** the
zip is signed before 0.1.0, with an Apple Distribution certificate of the Apple Developer team of Pavan's company. The
signature says who made the zip (`codesign -dv` prints the team, and Xcode shows an XCFramework's signature), and any
change to the files breaks it. A signed zip has a new checksum, so it is a new release with a new tag, and a new url
and checksum in `Package.swift`.

**The tag.** Tags never move, and the first release has `hermes-260318099.0.5`. Signed releases are named
`hermes-<Meta's version>-signed.<n>`: `n` starts at 1 and the workflow takes the next free one, so a second signed zip
of the same Hermes (a new certificate, a fix to the zip) is `-signed.2`, and so on. `tools/check-release.ts` reads
Meta's version from that name without the suffix (it must match the other Hermes pins) and, for any version but
`0.0.0`, refuses a `Package.swift` whose tag has no `-signed.<n>`. So no zero-native release goes out on an unsigned
Hermes, while the dry run keeps working on the unsigned one until the signed release exists.

**Where the certificate lives: the `apple-signing` environment**, not `release`. Only the Hermes workflow names it, it
allows only `main`, and Pavan approves each run. The `release` jobs (npm, Maven, the plugin repos) never see the
certificate, and the Hermes job never sees their tokens.

| In `apple-signing` | What |
|---|---|
| secret `APPLE_SIGNING_CERT_P12_BASE64` | the Apple Distribution certificate with its private key, exported as a `.p12`, in base64 |
| secret `APPLE_SIGNING_CERT_PASSWORD` | the password the `.p12` was exported with |
| variable `APPLE_TEAM_ID` | the team id (10 letters and digits) the signature must have. Not secret: every signed file shows it |

**Once, Pavan: make the certificate.** It needs the Account Holder or Admin role in the team.

1. In Xcode: Settings → Accounts → the team → Manage Certificates → **+** → Apple Distribution. Xcode makes the private
   key in the login keychain and the certificate on developer.apple.com. (Or on developer.apple.com: Certificates,
   Identifiers & Profiles → Certificates → **+** → Apple Distribution, with a certificate signing request from Keychain
   Access → Certificate Assistant → Request a Certificate From a Certificate Authority, saved to disk.) Make a new one
   for this rather than reusing the one the team's apps are signed with, so it can be replaced on its own.
2. Export it with its key: in Keychain Access, login keychain → My Certificates → "Apple Distribution: <team name>
   (<team id>)" → right-click → Export → `.p12`, with a new strong password. (Xcode's Manage Certificates →
   right-click → Export Certificate does the same.) The team id is the part in brackets.

**Once, Pavan: the environment.** In GitHub, Settings → Environments → New environment `apple-signing`: Pavan as
required reviewer, and under "Deployment branches and tags", Selected branches: `main`. Then, in the folder with the
`.p12` (here `hermes-signing.p12`):

```bash
base64 -i hermes-signing.p12 | gh secret set APPLE_SIGNING_CERT_P12_BASE64 --env apple-signing --repo zero-native/zero-native
gh secret set APPLE_SIGNING_CERT_PASSWORD --env apple-signing --repo zero-native/zero-native
gh variable set APPLE_TEAM_ID --env apple-signing --repo zero-native/zero-native --body <team id>
rm hermes-signing.p12
```

The second command asks for the password and doesn't show it. Like the `release` secrets, these never go in a file in
the repo or a chat.

**Then, the Mac: the first signed release.**

1. A dry run: `gh workflow run hermes-release.yml --repo zero-native/zero-native --ref main -f dry_run=true`. It
   checks everything but the signing.
2. The release, as in [Steps](#steps): `gh workflow run hermes-release.yml --repo zero-native/zero-native --ref main`,
   and Pavan approves it. The summary has the tag (`hermes-260318099.0.5-signed.1`), the team and the two
   `Package.swift` lines.
3. Check the released zip's signature:

   ```bash
   d=$(mktemp -d)
   gh release download hermes-260318099.0.5-signed.1 --repo zero-native/zero-native -p hermesvm.xcframework.zip -D "$d"
   ditto -x -k "$d/hermesvm.xcframework.zip" "$d/x"
   codesign --verify --strict --verbose=2 "$d/x/hermesvm.xcframework"
   codesign -dvv "$d/x/hermesvm.xcframework" 2>&1 | grep -E '^(Authority|TeamIdentifier|Timestamp)='
   ```

   It should say "valid on disk", `Authority=Apple Distribution: ...`, the team id and a timestamp.
4. Steps 3 and 4 above: the url, checksum and comment in `Package.swift`, committed, and the sample built from the
   release with an empty package cache.
5. After `--set 0.1.0`, `bun run tools/check-release.ts --version 0.1.0` no longer lists the unsigned Hermes.

**When the certificate expires** (after a year) or is replaced: the released zips stay valid, because their
signatures have a secure timestamp. Before the next Hermes release, Pavan makes a new Apple Distribution certificate of
the same team and replaces the two secrets.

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
