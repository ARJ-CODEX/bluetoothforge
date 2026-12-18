# BluetoothForge 1.0.2 — Release Notes

Release date: December 18, 2026
Owner and author: A.R.J

Scrollability audit fix: the navigation drawer now scrolls internally (`overflow-y: auto`), so menu items below the window height are reachable at short window heights and larger font sizes. The confirmation modal now caps its height at 88vh and scrolls internally, so a tall dialog can no longer clip its buttons off-screen. No other behaviour changed in this release.

Assets: `BluetoothForge-1.0.2-linux-x86_64.AppImage`, `BluetoothForge-1.0.2-linux-amd64.deb`, and `SHA256SUMS`. Builds are **unsigned**; verify the checksums before running. Existing settings and user data are preserved.

Honest limits: this build was tested with the automated test suite and packaged-build verification in the build environment; real Ubuntu desktop hardware testing is still pending.

---

# BluetoothForge 1.0.1 — Release Notes

Release date: December 17, 2026
Owner and author: A.R.J

Back/close law update: closing the window now asks Stay/Exit first (Stay is the default), with stronger wording naming anything unsaved or still running (a Bluetooth scan or device action that is still running). Cleanup runs only after Exit is confirmed, so no zombie or orphaned processes are left behind. Internal navigation stays immediate unless unsaved data or a running operation would be affected.

Hardening in this build: Bluetooth commands now run in their own process group and are terminated as a group on timeout, cancel, or exit, so no helper process can hang or outlive the app; device battery bars now render at their true width under the strict content security policy; the settings file write can no longer be redirected through a planted symlink.

Permanent-test audit: Bluetooth actions and scans now run one at a time in the main process, every action is verified by reading the device/radio state back, and device-list caps report truncation.

Assets: `BluetoothForge-1.0.1-linux-x86_64.AppImage`, `BluetoothForge-1.0.1-linux-amd64.deb`, and `SHA256SUMS`. Builds are **unsigned**; verify the checksums before running. Existing settings and user data are preserved.

---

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
