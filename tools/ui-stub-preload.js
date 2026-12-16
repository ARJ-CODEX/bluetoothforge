'use strict';
/* BluetoothForge UI-smoke stub preload by A.R.J. Seeded data, including a
   hostile device name that must render escaped, never as markup. */
const { contextBridge } = require('electron');
const hostile = '<script>alert(1)</script>';
const devices = [
  { mac: 'AA:BB:CC:DD:EE:01', name: 'Forge Headphones', type: 'Headphones', paired: true, connected: true, trusted: true, batteryPercent: 85, rssi: null },
  { mac: 'AA:BB:CC:DD:EE:02', name: 'Forge Keyboard With A Very Long Name That Must Wrap Cleanly On Small Screens', type: 'Keyboard', paired: true, connected: false, trusted: false, batteryPercent: null, rssi: null },
  { mac: 'AA:BB:CC:DD:EE:03', name: hostile, type: 'Phone', paired: false, connected: false, trusted: false, batteryPercent: 12, rssi: -67 },
  { mac: 'AA:BB:CC:DD:EE:04', name: 'Unknown device', type: 'Bluetooth device', paired: false, connected: false, trusted: false, batteryPercent: null, rssi: null },
];
let settings = { reducedMotion: false, showUnknown: true, scanSeconds: 10 };
let scanCancelled = false;
contextBridge.exposeInMainWorld('bluetoothForge', {
  snapshot: async () => ({
    at: Date.now(), available: true, unavailableReason: null,
    adapter: { address: '00:1A:7D:DA:71:13', name: 'forge-workstation', alias: 'forge-workstation', powered: true, discoverable: false, pairable: true, discovering: false, uuidCount: 12 },
    devices,
    rfkill: [{ index: 0, name: 'hci0', type: 'bluetooth', softBlocked: false, hardBlocked: false }],
    rfkillAvailable: true,
  }),
  settingsGet: async () => settings,
  settingsSet: async s => { settings = { ...settings, ...s }; return settings; },
  scan: async seconds => {
    scanCancelled = false;
    await new Promise(r => setTimeout(r, 2500));
    return { ok: true, cancelled: scanCancelled, seconds, discoveredCount: 2,
      devices: [devices[0], { mac: 'AA:BB:CC:DD:EE:05', name: 'Forge Speaker' }] };
  },
  cancel: async () => { scanCancelled = true; return { ok: true }; },
  plan: async (action, mac, name) => {
    if (mac && !/^[0-9A-Fa-f:]{17}$/.test(mac)) return { ok: false, error: 'Invalid address.' };
    const command = action.startsWith('rfkill')
      ? ['rfkill', action === 'rfkill-block' ? 'block' : 'unblock', 'bluetooth']
      : ['bluetoothctl', action, mac];
    return { ok: true, token: 'stub-token', preview: {
      action, mac, name, title: 'Confirm ' + action, danger: action === 'remove' || action === 'rfkill-block',
      command, commandText: command.join(' '),
      effect: `This will run ${action} for ${name || mac || 'Bluetooth'}.` } };
  },
  execute: async () => ({ ok: true, message: 'Done.' }),
  exportReport: async kind => ({ ok: true, filePath: `/tmp/bluetoothforge-report.${kind === 'json' ? 'json' : 'txt'}` }),
  openGithub: async () => {},
});
