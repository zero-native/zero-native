# Security

## Reporting a problem

Please report security problems privately, not in a public issue:

1. Open the repository's **Security** tab on GitHub.
2. Choose **Report a vulnerability**.
3. Describe what you found, how to reproduce it, and which version and platform (Android, iOS) you used.

Only the maintainers see the report. We reply in the report, work on a fix there, and credit you when the fix ships,
unless you ask us not to.

Some areas we especially want to hear about:

- OTA updates: bundle and patch signatures, the contract checks, rollback (`docs/ota.md`, `docs/ota-patches.md`).
- The `zn-updates` server and its admin login (`docs/zn-updates-server.md`).
- `SecureStore`, `FlowStore` and `storage` (`docs/storage.md`).
- `fetch`, `WebSocket`, the WebView and PDF plugins, and deep links.

## Supported versions

Fixes go into the newest release. While zero-native is below 1.0, older versions don't get fixes: please update to the
newest one.
