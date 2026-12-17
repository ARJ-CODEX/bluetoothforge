# Lessons — BluetoothForge

Owner: A.R.J. Mistakes found while building and testing, with their fixes, recorded so they are not repeated.

## 1. rfkill type names contain spaces

The first `parseRfkill` matched the entry header with a `\S+` type token. Real rfkill output includes `1: phy0: Wireless LAN`, whose type has a space, so the header failed to match, the "current entry" stayed on the Bluetooth radio above it, and the Wi-Fi entry's `Soft blocked: yes` overwrote the Bluetooth entry's state — the app would have reported Bluetooth blocked when only Wi-Fi was. The unit test with a two-radio fixture caught it. Fix: capture the rest of the line as the type. Lesson: fixtures must include neighbouring non-target entries in their real format, not only the entry being parsed.

## 2. Settled scan jobs must be deregistered by the engine, not the runner

Scan cancellation worked, but a second cancel still found the job: the real runner deletes its job entry when the child settles, while the mock runner did not, and the engine relied on the runner. Fix: the engine deletes the job id itself as soon as the scan settles, whichever runner is injected. Lesson: lifecycle bookkeeping belongs in the layer that owns the registry; injected test doubles will not faithfully reproduce cleanup side effects.

## 3. bluetoothctl exit code 0 does not mean success

A refused connection prints `Failed to connect: org.bluez.Error.Failed` and still exits 0. Trusting the exit code would report false success for connect/pair/remove. Fix: `parseActionResult` decides from output text, requires an explicit success phrase, and fails closed on empty or unrecognised output. Lesson: for CLI tools that wrap a daemon, verify the daemon's verdict in the text; test the failure-shaped success exit explicitly.

## 4. Environment limits are product behaviour, not test failures

The build environment has no Bluetooth hardware and no `bluetoothctl`/`rfkill`. That path is a designed, tested state (fail-closed snapshot, honest scan refusal) verified through mock fixtures; real-hardware behaviour is stated as untested in the release notes rather than simulated as fact. Lesson: missing-tool and missing-hardware states are first-class features with their own tests.

## 5. UI-smoke scripts share one renderer context

Two `executeJavaScript` calls that each declared `const i` collided: snippets run in the same renderer global scope, so the second declaration threw and the smoke run hung on an unhandled rejection. Fix: avoid top-level `const`/`let` in injected snippets (query the DOM inline), and wrap the smoke runner so any error exits non-zero immediately instead of hanging. Lesson: injected test snippets are not isolated modules; write them like console pastes.

## Back/close law (2026-12-17, 1.0.1)

- Root window close previously exited silently. The main process now intercepts `close` (`preventDefault`), asks the renderer for unsaved/running state via `window.__arjCloseState()`, merges main-process state, and shows a native Stay/Exit dialog with Stay as default/cancel. At-risk state for BluetoothForge: a Bluetooth scan or device action that is still running.
- Cleanup (child processes, timers, auto-revert/restore where applicable) runs only after Exit is confirmed; a second close attempt while the dialog is open is ignored, and a renderer that does not answer within 1.5 s still gets the plain Stay/Exit prompt.
- Lesson: never let `before-quit` cleanup double as the exit prompt — by then the window is already gone and the user had no choice. Prompt first, clean up second.

## Similar-bugs audit (2026-12-17, GameBoostForge MiniMax patterns)

- Spawn wrapper: the `execFile` callback only fires when the stdio pipes
  close, so a grandchild inheriting the pipes could hang a scan/action
  after `bluetoothctl` itself exited, and cancel/kill only signalled the
  direct child (the SIGKILL escalation timer was also `unref()`'d). Fix:
  `spawn` detached in its own process group, settle on `exit` with a short
  drain grace, terminate the whole group (SIGTERM, SIGKILL, hard settle)
  on timeout/cancel/quit, and reap leftover group members on exit. Real
  grandchild-pipe, stubborn-timeout, cancel, and kill-all tests added.
- CSP bars: device battery bars used inline width styles in markup, which
  `style-src 'self'` blocks, so every bar rendered full width. Fix: carry
  the value in `data-bar-pct` and set the width through CSSOM after
  render; the CSP was not weakened. A computed-width check (85% bar) was
  added to the UI smoke.
- Atomic settings write used a fixed `.tmp` path that a planted symlink
  could redirect; it now uses a unique tmp name opened with `wx`.
- Checked and absent: no crash-recovery journal exists to overwrite
  (plans are in-memory, single-use, expiring); no auto-restore/revert
  timer; no renderer-supplied file path (export is dialog-only, kind is
  an enum); no first-item-only read-back (device info is read for every
  listed device, bounded at 48).

- **Overflow audit 2026-12-17:** `.card .value{word-break:keep-all}` (meant to keep addresses intact) made a long unbroken adapter name overflow its card by ~1400px at every audited size; small-width device rows also overflowed via nowrap pills / `min-width:220px` growers. Fix: appended overflow guard to
  `style.css` (`overflow-wrap:anywhere` on headings/card values/muted text/kv
  labels, `word-break:normal` on card values, wrapping pills, `min-width:0`
  / `min-width:min(220px,100%)` on flex/grid children, `max-width:100%` on
  gauge name/media/controls). Regression: `tools/ui-smoke.js` now audits every
  view at 800x600, 1024x768 and 1280x800 at default root font and root
  font-size 22px with hostile long unbroken names/numbers in
  `tools/ui-stub-preload.js`, asserting document scrollWidth, visible element
  bounding boxes inside the viewport, text containers not overflowing
  (ellipsis/scroll wrappers allowed), and big numbers/gauges inside their
  cards; failures save screenshots to
  `~/workspace/desktop-overflow-audit-2026-12-17-shots/<app>/`. Also: xvfb
  `setSize` races (renderer briefly at innerWidth 0) caused false overflow
  failures; the smoke now polls `innerWidth` before measuring.

- **Permanent-test audit group D 2026-12-17:** no main-process job claim
  (concurrent execute/scan could race), success text was trusted without
  read-back, and the 48-device info cap / 128-device list cap were silent.
  Fix: single claim for scan+execute (busy refusal keeps the plan token),
  read-back via `info`/`devices`/`rfkill list` per action (mismatch =
  failure), truncated/total in snapshot+scan+UI. Mock fixture now reflects
  state in `info`/`devices` like real bluetoothctl. Regression:
  `tests/permanent-audit.test.mjs`. Real Bluetooth hardware untested.
