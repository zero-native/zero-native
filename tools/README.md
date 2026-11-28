# @zeronative/cli

The `zn` command of [zero-native](https://github.com/zero-native/zero-native). Runs on [Bun](https://bun.sh).

A new app, on the published packages at this version (iOS and Android hosts, two screens):

```bash
bunx @zeronative/cli new my-app
```

Or in an app you have:

```bash
bun add -d --exact @zeronative/cli
```

From the app's folder:

| Command | What it does |
|---|---|
| `zn build <appDir> --name <app> --assets <dir>` | the app's JS bundle: templates, Hermes bytecode, `zn-bundle.json` |
| `zn dev [appDir] [--lan]` | live reload to debug builds: an Android phone over USB (`adb reverse`), the iOS simulator (no setup), and with `--lan` an iPhone on the same Wi-Fi (Bonjour; opt in, as anyone on the network can then fetch the app's code) |
| `zn builtin`, `zn release`, `zn store-build`, `zn status`, ... | OTA releases with a zn-updates server (`zn-updates.json` in the app) |
| `zn new <dir> [--name N] [--id ID] [--ios packages] [--from npm]` | a new app on the published packages at this `zn`'s version: `@zeronative/*` from npm and the Swift package by URL, both at that exact version (the Android host still names a checkout until its template has `zn:npm` blocks) |
| `zn where` | the folder this `zn` runs from |

`zn ota` and `zn server` need a zero-native checkout for now. Hermes's bytecode compiler comes with this package,
pinned to the Hermes version of the runtime, so the bytecode matches the app. In the repo, this folder also holds
the framework's own scripts; only the files listed in `package.json` are published. Apache-2.0.

## In the repo

The test servers an iPhone uses for the sample's labs (no `adb reverse` there) are in
[iphone-test-servers.md](https://github.com/zero-native/zero-native/blob/main/tools/iphone-test-servers.md); that file is not published.
