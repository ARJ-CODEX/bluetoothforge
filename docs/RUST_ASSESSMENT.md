# Rust Assessment — BluetoothForge

Owner: A.R.J. Rule: Rust only where a measured benefit exists, with a safe fallback.

## Hot path assessed

Device-list parsing: turning `bluetoothctl devices` / scan output (the largest text BluetoothForge parses) into the deduplicated, capped device list. The other candidate paths are not hot: `bluetoothctl show` and per-device `info` are a few dozen lines each, rfkill output is a handful of entries, and snapshot cost is dominated by spawning `bluetoothctl` itself, not by parsing. Output from every command is already bounded (512 KB `maxBuffer`, 128-device cap, 48 info lookups), so no unbounded input can reach the parser.

## Measurement

`cargo build --release --manifest-path rust/Cargo.toml`, then `node tools/bench.mjs`. Identical input for both implementations, identical output required (the benchmark fails on any mismatch, including the shared 128-device safety cap). Rust timing includes process spawn and stdin transfer, because that is how a helper would actually be used. The build machine was under shared load from parallel builds, so absolute times are pessimistic; the comparison is what matters.

| Workload | JavaScript | Rust helper (incl. spawn) | Speedup |
|---|---|---|---|
| Typical known devices (12 lines) | 0.199 ms | 21.176 ms | 0.01x |
| Busy scan at the 128-device cap | 1.586 ms | 26.403 ms | 0.06x |
| Synthetic flood (100,000 lines, capped at 128) | 734.855 ms | 470.838 ms | 1.56x |

## Decision

Defer Rust; do not ship a helper. At every realistic size (a dozen known devices, up to the 128-device cap) process spawn alone costs 15–100x the entire JavaScript parse, so a Rust helper would make every refresh and scan slower. Rust only wins on a synthetic 100,000-line flood that the 512 KB output bound already prevents from ever reaching the parser. The JavaScript parser in `core.js` is therefore the shipped path, with the device cap, output bound, and timeouts as its safety limits — which also serve as the fallback story: there is no native component to fail.

The benchmark source is kept in `rust/` so the decision can be re-measured if the refresh model or data volume changes. Revisit if a future feature parses sustained high-volume streams (for example continuous advertisement monitoring), where a long-lived Rust process could amortise spawn cost.
