/* BluetoothForge mock fixtures by A.R.J. Recorded-shape bluetoothctl and
   rfkill output. Tests and simulation use these through an injected runner
   and never touch real Bluetooth hardware. */
export const SHOW = `Controller 00:1A:7D:DA:71:13 (public)
\tName: forge-workstation
\tAlias: forge-workstation
\tClass: 0x006c0104
\tPowered: yes
\tDiscoverable: no
\tDiscoverableTimeout: 0x000000b4 (180)
\tPairable: yes
\tUUID: Generic Access Profile    (00001800-0000-1000-8000-00805f9b34fb)
\tUUID: Device Information        (0000180a-0000-1000-8000-00805f9b34fb)
\tDiscovering: no
`;
export const SHOW_OFF = SHOW.replace('Powered: yes', 'Powered: no');
export const NO_CONTROLLER = 'No default controller available\n';

export const HOSTILE = '<script>alert(1)</script>';
export const DEVICES = `Device AA:BB:CC:DD:EE:01 Forge Headphones
Device AA:BB:CC:DD:EE:02 Forge Keyboard
Device AA:BB:CC:DD:EE:03 ${HOSTILE}
Device AA:BB:CC:DD:EE:04
Device not-a-mac Broken Row
Device AA:BB:CC:DD:EE:01 Forge Headphones
`;
export const DEVICES_PAIRED = `Device AA:BB:CC:DD:EE:01 Forge Headphones
Device AA:BB:CC:DD:EE:02 Forge Keyboard
`;
export const DEVICES_CONNECTED = `Device AA:BB:CC:DD:EE:01 Forge Headphones
`;
export const INFO_HEADPHONES = `Device AA:BB:CC:DD:EE:01 (public)
\tName: Forge Headphones
\tAlias: Forge Headphones
\tClass: 0x00240418
\tIcon: audio-headphones
\tPaired: yes
\tBonded: yes
\tTrusted: yes
\tBlocked: no
\tConnected: yes
\tUUID: Audio Sink                (0000110b-0000-1000-8000-00805f9b34fb)
\tBattery Percentage: 0x55 (85)
`;
export const INFO_KEYBOARD = `Device AA:BB:CC:DD:EE:02 (public)
\tName: Forge Keyboard
\tAlias: Forge Keyboard
\tIcon: input-keyboard
\tPaired: yes
\tBonded: yes
\tTrusted: no
\tBlocked: no
\tConnected: no
`;
export const INFO_HOSTILE = `Device AA:BB:CC:DD:EE:03 (public)
\tName: ${HOSTILE}
\tAlias: ${HOSTILE}
\tIcon: phone
\tPaired: no
\tTrusted: no
\tConnected: no
\tRSSI: -67
`;
export const INFO_UNKNOWN = `Device AA:BB:CC:DD:EE:04 (public)
\tPaired: no
\tTrusted: no
\tConnected: no
`;
export const RFKILL = `0: hci0: Bluetooth
\tSoft blocked: no
\tHard blocked: no
1: phy0: Wireless LAN
\tSoft blocked: yes
\tHard blocked: no
`;
export const RFKILL_BLOCKED = RFKILL.replace('Soft blocked: no', 'Soft blocked: yes');
export const SCAN_OUTPUT = `Discovery started
[NEW] Device AA:BB:CC:DD:EE:01 Forge Headphones
[NEW] Device AA:BB:CC:DD:EE:05 Forge Speaker
[CHG] Device AA:BB:CC:DD:EE:05 RSSI: -54
[NEW] Device AA:BB:CC:DD:EE:03 ${HOSTILE}
Discovery stopped
`;

/* Stateful mock runner: records every command, simulates pairing state,
   scan cancellation, and failure modes. */
export function makeMockRunner(overrides = {}) {
  const calls = [];
  const state = {
    connected: new Set(['AA:BB:CC:DD:EE:01']),
    paired: new Set(['AA:BB:CC:DD:EE:01', 'AA:BB:CC:DD:EE:02']),
    trusted: new Set(['AA:BB:CC:DD:EE:01']),
    removed: new Set(),
    rfkillBlocked: false,
    scanCancelled: false,
  };
  const infoByMac = {
    'AA:BB:CC:DD:EE:01': INFO_HEADPHONES,
    'AA:BB:CC:DD:EE:02': INFO_KEYBOARD,
    'AA:BB:CC:DD:EE:03': INFO_HOSTILE,
    'AA:BB:CC:DD:EE:04': INFO_UNKNOWN,
  };
  const ok = (stdout = '') => ({ code: 0, stdout, stderr: '', errorCode: null, timedOut: false, cancelled: false });

  async function run(command, args, opts = {}, jobs) {
    calls.push([command, ...args]);
    const key = [command, ...args].join(' ');
    if (overrides[key]) return overrides[key];
    if (overrides.missingBluetoothctl && command === 'bluetoothctl') {
      return { code: 1, stdout: '', stderr: '', errorCode: 'ENOENT', timedOut: false, cancelled: false };
    }
    if (overrides.missingRfkill && command === 'rfkill') {
      return { code: 1, stdout: '', stderr: '', errorCode: 'ENOENT', timedOut: false, cancelled: false };
    }
    if (command === 'rfkill') {
      if (args[0] === 'list') return ok(state.rfkillBlocked ? RFKILL_BLOCKED : RFKILL);
      if (args[0] === 'block') { state.rfkillBlocked = true; return ok(); }
      if (args[0] === 'unblock') { state.rfkillBlocked = false; return ok(); }
    }
    if (command !== 'bluetoothctl') return { code: 1, stdout: '', stderr: 'unknown', errorCode: null, timedOut: false, cancelled: false };
    const [verb, arg] = args[0] === '--timeout' ? [args[2], args[3]] : args;
    if (verb === 'show') return ok(overrides.noController ? NO_CONTROLLER : SHOW);
    if (verb === 'devices') {
      if (arg === 'Paired') return ok(DEVICES_PAIRED);
      if (arg === 'Connected') return ok(DEVICES_CONNECTED);
      // Removed devices disappear from the real list (read-back checks).
      return ok(DEVICES.split('\n')
        .filter(line => ![...state.removed].some(mac => line.includes(mac))).join('\n'));
    }
    if (verb === 'info') {
      // Real bluetoothctl info reflects current state (read-back checks).
      let text = infoByMac[arg] || `Device ${arg} (public)\n\tPaired: no\n\tTrusted: no\n\tConnected: no\n`;
      const yn = v => (v ? 'yes' : 'no');
      text = text.replace(/Connected: (yes|no)/, `Connected: ${yn(state.connected.has(arg))}`);
      text = text.replace(/Paired: (yes|no)/, `Paired: ${yn(state.paired.has(arg))}`);
      text = text.replace(/Trusted: (yes|no)/, `Trusted: ${yn(state.trusted.has(arg))}`);
      return ok(text);
    }
    if (verb === 'scan') {
      // Long-running until cancelled via the jobs registry, like the real tool.
      return new Promise(resolve => {
        const timer = setTimeout(() => resolve(ok(SCAN_OUTPUT)), overrides.scanMs ?? 30);
        if (opts.jobId && jobs) {
          jobs.set(opts.jobId, {
            cancel() {
              clearTimeout(timer);
              state.scanCancelled = true;
              resolve({ code: 1, stdout: 'Discovery started\n[NEW] Device AA:BB:CC:DD:EE:05 Forge Speaker\n', stderr: '', errorCode: null, timedOut: false, cancelled: true });
            },
          });
        }
      });
    }
    const mac = arg;
    if (verb === 'connect') {
      if (overrides.connectFails) return ok(`Attempting to connect to ${mac}\nFailed to connect: org.bluez.Error.Failed\n`);
      state.connected.add(mac); return ok(`Attempting to connect to ${mac}\nConnection successful\n`);
    }
    if (verb === 'disconnect') { state.connected.delete(mac); return ok(`Attempting to disconnect from ${mac}\nSuccessful disconnected\n`); }
    if (verb === 'pair') { state.paired.add(mac); return ok(`Attempting to pair with ${mac}\nPairing successful\n`); }
    if (verb === 'remove') { state.removed.add(mac); state.paired.delete(mac); return ok(`[DEL] Device ${mac} removed\nDevice has been removed\n`); }
    if (verb === 'trust') { state.trusted.add(mac); return ok(`Changing ${mac} trust succeeded\n`); }
    if (verb === 'untrust') { state.trusted.delete(mac); return ok(`Changing ${mac} trust succeeded\n`); }
    return { code: 1, stdout: '', stderr: 'unknown verb', errorCode: null, timedOut: false, cancelled: false };
  }
  return { run, calls, state };
}
