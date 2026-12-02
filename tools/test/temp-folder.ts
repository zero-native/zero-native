// Loaded before every `bun test` run (bunfig.toml). Tests make temp folders with mkdtempSync(join(tmpdir(), "zn-…")) and
// most never remove them: on Windows that left thousands of folders and 5 GB in %TEMP% (2026-12-02). Here the run gets
// one folder of its own, os.tmpdir() points into it (it reads TEMP / TMP / TMPDIR each call, in this process and in the
// tools the tests start), and the folder is removed when the run ends. A run that crashed leaves its folder; the next
// run removes such folders once they are a day old.
import { afterAll } from "bun:test"
import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const system = tmpdir()
const prefix = "zn-test-run-"
const day = 24 * 60 * 60 * 1000

for (const name of readdirSync(system)) {
  if (!name.startsWith(prefix)) continue
  const dir = join(system, name)
  try {
    if (Date.now() - statSync(dir).mtimeMs > day) rmSync(dir, { recursive: true, force: true })
  } catch {
    // Still in use or already gone: leave it.
  }
}

const run = mkdtempSync(join(system, prefix))
for (const key of ["TMPDIR", "TEMP", "TMP"]) process.env[key] = run

// In a preload file afterAll runs once, after every test file (process "exit" doesn't fire here under bun test).
afterAll(() => {
  try {
    rmSync(run, { recursive: true, force: true, maxRetries: 3 })
  } catch {
    // A file a test's child process still holds open (Windows): the next run's sweep removes it after a day.
  }
})
