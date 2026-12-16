# BluetoothForge 1.0.0 — Release Notes

Owner: A.R.J. FORGE brand. Native Ubuntu/Linux packages only: AppImage and Debian package. Packages are **unsigned**; verify integrity with `sha256sum -c SHA256SUMS.txt`.

## What is included

- Adapter status from `bluetoothctl show`: powered, discoverable, pairable, discovering, name, alias, address, supported-service count.
- Radio state from `rfkill list`, with confirmed block/unblock.
- Paired and known devices: name, MAC address, type, paired/connected/trusted state, signal when reported, battery only when the device reports it. Search and filters included.
- Bounded discovery scan (5–30 seconds) with progress and cancellation.
- Connect, disconnect, pair, trust, untrust, and remove — every action shows an exact command preview and plain-language effect, and runs only after confirmation with a single-use, expiring token.
- Text and JSON report export, generated locally.
- In-app Guide (mirrors `GUIDE.md`), Settings with reduced motion, hamburger navigation with Back and Close, keyboard access and visible focus.
- Sandboxed renderer, context isolation, validated IPC, `execFile` argument arrays (no shell), strict MAC validation, hostile device-name escaping, `connect-src 'none'`, single instance, full offline operation, child processes terminated on close.

## Requirements

- BlueZ tools (`bluetoothctl`, Ubuntu package `bluez`) — listed as a Debian package dependency. Without it, BluetoothForge fails closed with a clear message and changes nothing.
- `rfkill` (Ubuntu package `util-linux`) for the radio switch; without it only that panel is unavailable.
- Pairing codes are confirmed on the device or through the system pairing agent.

## Honest limits

- Real Bluetooth hardware was not available in the build environment: parsing, scanning, cancellation, and every action flow were verified against recorded-shape mock fixtures and a stateful mock simulation, plus GUI tests under a virtual display. Adapter and device behaviour on physical hardware should be confirmed on a real Ubuntu desktop.
- Battery level appears only for devices that expose it to BlueZ.
- No Pro checkout or sponsor payment path exists yet; the Pro view is planned architecture only, with no wallet address.

## License

Proprietary A.R.J License. See `LICENSE`. Copyright (c) A.R.J. All rights reserved.
