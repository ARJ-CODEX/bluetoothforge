'use strict';
/* BluetoothForge in-app guide by A.R.J. Mirrors GUIDE.md. */
window.BLUETOOTHFORGE_GUIDE = [
  ['Install and start',
   'AppImage: make the file executable (chmod +x BluetoothForge-1.0.2-linux-x86_64.AppImage), then run it. ' +
   'Debian package: sudo apt install ./BluetoothForge-1.0.2-linux-amd64.deb, then launch BluetoothForge from the applications menu. ' +
   'Verify downloads with sha256sum -c SHA256SUMS.txt before installing. Packages are unsigned; the checksums are the integrity check. ' +
   'BluetoothForge needs the BlueZ tools (bluetoothctl, from the bluez package on Ubuntu) and rfkill for the radio switch.'],
  ['Overview',
   'Adapter name and address, powered / discoverable / pairable / discovering state, radio block state, ' +
   'paired and connected counts, and text or JSON report export. If bluetoothctl or an adapter is missing, ' +
   'the Overview says so plainly and nothing is changed.'],
  ['Devices',
   'Paired and known devices with name, address (MAC), type, paired / connected / trusted state, signal ' +
   'strength when reported, and battery only when the device itself reports it. Search by name, address, or ' +
   'type, and filter by paired or connected. Device names come from nearby radios, so they are treated as ' +
   'untrusted text and always displayed safely.'],
  ['Connect, disconnect, pair, trust, remove',
   'Every change first shows an exact preview: what will happen and the precise command that will run. ' +
   'Nothing runs until you press Confirm, and each confirmation can be used only once and expires after ' +
   'two minutes. Removing a device deletes its pairing keys and cannot be undone. Pairing may require you ' +
   'to confirm a code on the device or through your system pairing agent; BluetoothForge cannot type codes for you.'],
  ['Scan',
   'Discovery runs for a fixed length you choose (5 to 30 seconds) and can be cancelled at any moment; ' +
   'cancelling stops the scan process immediately. Put the device in pairing mode first. Results list each ' +
   'found device with Pair and Connect actions, which follow the same preview-and-confirm rule.'],
  ['Radio switch (rfkill)',
   'Block turns every Bluetooth radio off in software and drops all connections; unblock removes that ' +
   'software block. A hardware switch or firmware setting that disables Bluetooth still wins over unblock, ' +
   'and the Overview shows hard-blocked state when the system reports it.'],
  ['Settings and accessibility',
   'Reduced motion, unknown-name device visibility, and default scan length are saved on this device only. ' +
   'Navigation is via the hamburger menu, with a Back button for the previous view and a Close button in ' +
   'the menu. All controls are keyboard reachable with visible focus, type is sized for readability, and ' +
   'the system reduced-motion preference is respected.'],
  ['Data safety',
   'BluetoothForge runs only fixed system commands (bluetoothctl and rfkill) with validated argument arrays ' +
   'and no shell. Device addresses are validated strictly before any command is built. It works fully ' +
   'offline, sends no network traffic, requests no administrator rights, and stores only its own settings. ' +
   'On close, scans are cancelled and every child process is terminated; no zombie or orphaned processes remain.'],
  ['Pro and sponsorship',
   'Planned architecture only in this release: no checkout, no wallet address, and no paid feature is required. ' +
   'Official details will be published by A.R.J when available.'],
  ['Troubleshooting',
   'No adapter found: check for Bluetooth hardware, a hardware switch, airplane mode, and firmware settings. ' +
   'bluetoothctl not found: install the bluez package. Pairing fails: put the device in pairing mode, keep it ' +
   'close, remove any old pairing on both sides, then scan and pair again. A device will not connect: charge it, ' +
   'wake it, disconnect it from other computers or phones first, then retry. Battery missing: many devices ' +
   'simply do not report battery level to Linux; BluetoothForge never invents a value.'],
  ['Closing the app',
   'Closing BluetoothForge always asks first: choose Stay to keep using the app, or Exit to close it. If something could be lost or interrupted — for example a Bluetooth scan or device action that is still running — the dialog says exactly what will happen before you decide. Stay is the safe default. Cleanup runs only after you confirm Exit, so no helper processes, timers, or half-finished operations are left behind. Moving between views inside the app stays immediate unless unsaved data or a running operation would be affected.'],
];
