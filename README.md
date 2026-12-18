# BluetoothForge

FORGE brand. Owner and author: A.R.J. Official GitHub: https://github.com/ARJ-CODEX — repository: https://github.com/ARJ-CODEX/bluetoothforge

BluetoothForge is a native Ubuntu/Linux Bluetooth manager by A.R.J, published under the FORGE brand.

It shows adapter status (powered, discoverable, pairable, discovering, address), paired and known devices with name, address, type, connection and trust state, and battery level when a device reports it; bounded, cancellable discovery scanning; and connect, disconnect, pair, trust, remove, and radio-switch (rfkill block/unblock) actions that always show an exact preview and require confirmation before anything runs.

## Install

Downloadable native packages only (no web/PWA release):

- **AppImage:** make executable (`chmod +x BluetoothForge-*.AppImage`) and run it.
- **Debian package:** `sudo apt install ./BluetoothForge-*.deb`

Verify downloads against `SHA256SUMS.txt` in the release folder: `sha256sum -c SHA256SUMS.txt`. Packages are unsigned; the checksums are the integrity check.

BluetoothForge needs the BlueZ tools (`bluetoothctl`, from the `bluez` package on Ubuntu, included in the Debian package dependencies) and `rfkill` (from `util-linux`) for the radio switch. If `bluetoothctl` or an adapter is missing, the app says so plainly and changes nothing.

## Features

- Overview: adapter state and address, paired/connected counts, radio block state, text/JSON report export
- Devices: paired and known devices with type, paired/connected/trusted state, signal when reported, battery only when the device reports it; search and filters
- Scan: fixed-length discovery (5–30 seconds) with progress and immediate cancellation
- Actions: connect, disconnect, pair, trust, untrust, remove, rfkill block/unblock — each with an exact command preview, plain-language effect, and single-use expiring confirmation
- Hamburger navigation with Back and Close, keyboard access, visible focus, reduced-motion support, readable type
- Fully offline, no telemetry, settings stored locally only
- No administrator rights requested; no orphaned timers or helper processes on close

## How it talks to Bluetooth

Fixed system commands only (`bluetoothctl show/devices/info/scan/connect/disconnect/pair/trust/untrust/remove`, `rfkill list/block/unblock`) run with validated argument arrays and no shell. Device addresses are validated strictly before any command is built. Device names come from nearby radios and are treated as untrusted text: control characters are stripped and names are HTML-escaped before display. The renderer is sandboxed with context isolation, no Node integration, a narrow IPC bridge, and `connect-src 'none'`. Pairing codes are confirmed on the device or through your system pairing agent; BluetoothForge never types codes for you.

## Documentation

See `GUIDE.md` for the full user guide (also available inside the app), `docs/RUST_ASSESSMENT.md` for the measured Rust decision, `docs/LESSONS.md` for engineering lessons, and `RELEASE_NOTES.md` for release details.

## Pro and sponsorship

A Pro tier and sponsorship path are planned architecture only in this release. There is no checkout and no wallet address. Do not send payment to any address claiming to represent BluetoothForge unless A.R.J publishes it in the official repository.

## Contributors

Verified bug reporters may opt in to be credited by name and GitHub profile as development contributors (see `CONTRIBUTORS.md`). A.R.J remains the owner. No credit is added without verification and explicit consent.

## License

Proprietary A.R.J License. See `LICENSE`. Copyright (c) A.R.J. All rights reserved.

## Download

BluetoothForge 1.0.2 for Linux x86-64 (AppImage and `.deb`, unsigned) is published by
A.R.J at https://github.com/ARJ-CODEX/bluetoothforge/releases — download the
`BluetoothForge-1.0.2-linux-x86_64.AppImage` or `BluetoothForge-1.0.2-linux-amd64.deb` asset
and verify it against the release `SHA256SUMS` file before running.

## Closing the app

Closing the BluetoothForge window always asks first: choose **Stay** to keep using
the app, or **Exit** to close it. Stay is the safe default. If unsaved data
or a running operation could be affected, the dialog says exactly what will
happen before you decide, and cleanup runs only after you confirm Exit, so
no helper processes or timers are left behind.
