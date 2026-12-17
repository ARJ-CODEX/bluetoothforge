# BluetoothForge User Guide

Owner: A.R.J. FORGE brand. Version 1.0.1. This guide is also available inside the app (hamburger menu → Guide).

## Install and start

- **AppImage:** make the file executable (`chmod +x BluetoothForge-1.0.1-linux-x86_64.AppImage`), then run it.
- **Debian package:** `sudo apt install ./BluetoothForge-1.0.1-linux-amd64.deb`, then launch BluetoothForge from the applications menu.
- Verify downloads with `sha256sum -c SHA256SUMS.txt` before installing. Packages are unsigned; the checksums are the integrity check.
- BluetoothForge needs the BlueZ tools (`bluetoothctl`, from the `bluez` package on Ubuntu) and `rfkill` for the radio switch. The Debian package lists both as dependencies.

## Overview

Adapter name, alias, and address; powered / discoverable / pairable / discovering state; supported-service count; paired and connected device counts; radio block state; and text or JSON report export. If `bluetoothctl` or an adapter is missing, the Overview explains that plainly and nothing is changed. Use **Refresh** in the top bar to re-read the current state.

## Devices

Paired and known devices with name, address (MAC), type (headphones, keyboard, phone, and so on, when the device reports it), paired / connected / trusted state, signal strength when reported, and battery level only when the device itself reports it — BluetoothForge never invents a battery value. Search by name, address, or type, and filter by paired, connected, or not paired. Device names come from nearby radios, so they are treated as untrusted text and always displayed safely.

## Connect, disconnect, pair, trust, remove

Every change first shows an exact preview: what will happen, in plain language, and the precise command that will run. Nothing runs until you press **Confirm**, and each confirmation can be used only once and expires after two minutes. Cancelling changes nothing.

- **Connect / Disconnect** — pairing is kept either way.
- **Pair** — the device may ask you to confirm a code on the device itself or through your system pairing agent. BluetoothForge cannot type codes for you.
- **Trust / Stop trusting** — trusted devices may reconnect automatically without asking.
- **Remove** — deletes the device's pairing keys from this computer. You will need to pair again to use it. This cannot be undone.

If Bluetooth does not confirm success, BluetoothForge reports that honestly instead of claiming the action worked.

## Scan

Discovery runs for a fixed length you choose (5 to 30 seconds) with a progress bar, and can be cancelled at any moment; cancelling stops the scan process immediately and shows whatever was found so far. Put the device in pairing mode first and keep it close. Results list each found device with Pair and Connect actions, which follow the same preview-and-confirm rule. Scanning changes nothing on this computer.

## Radio switch (rfkill)

**Block radio (off)** software-blocks every Bluetooth radio and drops all connections. **Unblock radio (on)** removes that software block. A hardware switch or firmware setting that disables Bluetooth still wins over unblock; the Overview shows hard-blocked state when the system reports it. Both actions require the same exact-preview confirmation.

## Settings and accessibility

Reduced motion, unknown-name device visibility, and default scan length are saved on this device only. Navigation is via the hamburger menu, with a Back button for the previous view and a Close button in the menu. All controls are keyboard reachable with visible focus, type is sized for readability, layouts work from phone-width windows to full desktop, and the system reduced-motion preference is respected.

## Data safety

BluetoothForge runs only fixed system commands (`bluetoothctl` and `rfkill`) with validated argument arrays and no shell. Device addresses are validated strictly before any command is built. It works fully offline, sends no network traffic, requests no administrator rights, and stores only its own settings. Reports are generated locally from current system state when you export them. On close, scans are cancelled and every child process is terminated; no zombie or orphaned processes remain.

## Pro and sponsorship

Planned architecture only in this release: no checkout, no wallet address, and no paid feature is required. Official details will be published by A.R.J when available. Do not send payment to any address claiming to represent BluetoothForge unless it is published in the official repository.

## Troubleshooting

- **No adapter found:** check for Bluetooth hardware, a hardware switch, airplane mode, and firmware settings.
- **bluetoothctl not found:** install the `bluez` package, then reopen BluetoothForge.
- **Pairing fails:** put the device in pairing mode, keep it close, remove any old pairing on both sides, then scan and pair again. Confirm any code on the device or in your system pairing prompt.
- **A device will not connect:** charge it, wake it, disconnect it from other computers or phones first, then retry.
- **Battery level missing:** many devices simply do not report battery level to Linux.
- **Radio stays off after unblock:** a hardware switch or firmware setting is keeping it off (hard blocked).

## Closing the app

Closing BluetoothForge always asks first: choose Stay to keep using the app, or Exit to close it. If something could be lost or interrupted — for example a Bluetooth scan or device action that is still running — the dialog says exactly what will happen before you decide. Stay is the safe default. Cleanup runs only after you confirm Exit, so no helper processes, timers, or half-finished operations are left behind. Moving between views inside the app stays immediate unless unsaved data or a running operation would be affected.
