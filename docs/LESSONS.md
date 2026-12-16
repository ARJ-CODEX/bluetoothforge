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
