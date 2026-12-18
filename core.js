'use strict';
/* BluetoothForge core by A.R.J. Pure parsing and validation for
   bluetoothctl / rfkill output. No I/O, no shell, fail-closed. */

const MAC_RE = /^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$/;
const MAX_DEVICES = 128;
const MAX_NAME = 80;

function validateMac(input) {
  if (typeof input !== 'string') return null;
  const s = input.trim();
  if (!MAC_RE.test(s)) return null;
  return s.toUpperCase();
}
function isValidMac(input) { return validateMac(input) !== null; }

/* Device names come from nearby radios and are fully hostile: strip ANSI
   escapes, control characters and bidi overrides, cap the length. The UI
   additionally escapes HTML before rendering. */
function sanitizeName(input) {
  if (typeof input !== 'string') return 'Unknown device';
  const cleaned = input
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '')
    .replace(/[\x00-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME)
    .trim();
  return cleaned || 'Unknown device';
}

function escapeHtml(input) {
  return String(input == null ? '' : input)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function yesNo(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  if (s === 'yes' || s === 'true' || s === 'on') return true;
  if (s === 'no' || s === 'false' || s === 'off') return false;
  return null;
}

/* Parse `bluetoothctl show`. Returns null when there is no controller. */
function parseShow(text) {
  if (typeof text !== 'string' || !text.trim()) return null;
  if (/no default controller/i.test(text)) return null;
  const adapter = {
    address: null, name: null, alias: null, powered: null,
    discoverable: null, pairable: null, discovering: null,
    classHex: null, uuidCount: 0,
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
    let m = line.match(/Controller\s+([0-9A-Fa-f:]{17})\b/);
    if (m) { adapter.address = validateMac(m[1]); continue; }
    m = line.match(/^\s*(Name|Alias|Powered|Discoverable|Pairable|Discovering|Class):\s*(.+?)\s*$/);
    if (m) {
      const [, key, value] = m;
      if (key === 'Name') adapter.name = sanitizeName(value);
      else if (key === 'Alias') adapter.alias = sanitizeName(value);
      else if (key === 'Class') adapter.classHex = value.slice(0, 32);
      else adapter[key.toLowerCase()] = yesNo(value);
      continue;
    }
    if (/^\s*UUID:/.test(line)) adapter.uuidCount++;
  }
  if (!adapter.address && adapter.powered === null && !adapter.name) return null;
  return adapter;
}

/* Parse `bluetoothctl devices [Paired|Connected]` and scan output lines:
   "Device AA:BB:CC:DD:EE:FF Some Name", "[NEW] Device ...", "[CHG] ...".
   Deduplicated by MAC, capped. */
function parseDeviceList(text) {
  const byMac = new Map();
  let total = 0;
  if (typeof text !== 'string') return [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
    const m = line.match(/Device\s+([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})(?:\s+(.*))?$/);
    if (!m) continue;
    const mac = validateMac(m[1]);
    if (!mac) continue;
    const name = sanitizeName(m[2] || '');
    const prev = byMac.get(mac);
    if (!prev) {
      total++;
      if (byMac.size >= MAX_DEVICES) continue;
      byMac.set(mac, { mac, name });
    } else if (prev.name === 'Unknown device' && name !== 'Unknown device') {
      prev.name = name;
    }
  }
  const out = [...byMac.values()];
  out.truncated = total > out.length; out.total = total;
  return out;
}

const ICON_TYPES = {
  'audio-headphones': 'Headphones', 'audio-headset': 'Headset',
  'audio-card': 'Audio device', 'audio-speakers': 'Speaker',
  'input-keyboard': 'Keyboard', 'input-mouse': 'Mouse',
  'input-gaming': 'Game controller', 'input-tablet': 'Tablet',
  'phone': 'Phone', 'computer': 'Computer', 'camera-video': 'Camera',
  'camera-photo': 'Camera', 'printer': 'Printer', 'scanner': 'Scanner',
  'video-display': 'Display', 'multimedia-player': 'Media player',
  'network-wireless': 'Network device',
};
function typeFromIcon(icon) {
  if (typeof icon !== 'string' || !icon) return 'Bluetooth device';
  return ICON_TYPES[icon.trim().toLowerCase()] || 'Bluetooth device';
}

/* Parse `bluetoothctl info <MAC>`. Battery is only present when the device
   exposes it; it stays null otherwise (never invented). */
function parseDeviceInfo(text) {
  const info = {
    name: null, alias: null, icon: null, type: 'Bluetooth device',
    paired: null, bonded: null, trusted: null, blocked: null,
    connected: null, batteryPercent: null, rssi: null, uuidCount: 0,
  };
  if (typeof text !== 'string') return info;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
    let m = line.match(/^\s*(Name|Alias|Icon|Paired|Bonded|Trusted|Blocked|Connected|RSSI):\s*(.+?)\s*$/);
    if (m) {
      const [, key, value] = m;
      if (key === 'Name') info.name = sanitizeName(value);
      else if (key === 'Alias') info.alias = sanitizeName(value);
      else if (key === 'Icon') { info.icon = value.slice(0, 48); info.type = typeFromIcon(value); }
      else if (key === 'RSSI') {
        const n = Number.parseInt(value, 10);
        info.rssi = Number.isFinite(n) && n >= -127 && n <= 20 ? n : null;
      } else info[key.toLowerCase()] = yesNo(value);
      continue;
    }
    m = line.match(/Battery Percentage:\s*(?:0x[0-9A-Fa-f]+\s*)?\((\d{1,3})\)/);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      info.batteryPercent = n >= 0 && n <= 100 ? n : null;
      continue;
    }
    if (/^\s*UUID:/.test(line)) info.uuidCount++;
  }
  return info;
}

/* Parse `rfkill list`. Only Bluetooth entries are returned. */
function parseRfkill(text) {
  const entries = [];
  if (typeof text !== 'string') return entries;
  let current = null;
  for (const raw of text.split(/\r?\n/)) {
    // Type names can contain spaces ("Wireless LAN"), so capture the rest
    // of the line; a \S+ type would silently merge the next radio's block
    // state into the Bluetooth entry above it.
    const head = raw.match(/^(\d+):\s*([^:]+):\s*(.+?)\s*$/);
    if (head) {
      current = {
        index: Number.parseInt(head[1], 10),
        name: sanitizeName(head[2]),
        type: head[3].toLowerCase(),
        softBlocked: null, hardBlocked: null,
      };
      if (current.type === 'bluetooth') entries.push(current);
      continue;
    }
    if (!current) continue;
    let m = raw.match(/Soft blocked:\s*(yes|no)/i);
    if (m) { current.softBlocked = yesNo(m[1]); continue; }
    m = raw.match(/Hard blocked:\s*(yes|no)/i);
    if (m) current.hardBlocked = yesNo(m[1]);
  }
  return entries.slice(0, 16);
}

/* ---- Mutating actions: exact command + plain-language effect ---- */
const ACTIONS = {
  connect: {
    needsMac: true, danger: false, timeoutMs: 30000,
    command: mac => ['bluetoothctl', 'connect', mac],
    title: 'Connect device',
    effect: d => `Connect to ${d}. The device must be powered on and in range.`,
  },
  disconnect: {
    needsMac: true, danger: false, timeoutMs: 30000,
    command: mac => ['bluetoothctl', 'disconnect', mac],
    title: 'Disconnect device',
    effect: d => `Disconnect ${d}. Pairing is kept, so you can reconnect later.`,
  },
  pair: {
    needsMac: true, danger: false, timeoutMs: 60000,
    command: mac => ['bluetoothctl', 'pair', mac],
    title: 'Pair device',
    effect: d => `Start pairing with ${d}. The device may ask you to confirm a code on the device itself or through your system pairing agent. BluetoothForge cannot type codes for you.`,
  },
  remove: {
    needsMac: true, danger: true, timeoutMs: 30000,
    command: mac => ['bluetoothctl', 'remove', mac],
    title: 'Remove device',
    effect: d => `Remove ${d} and delete its pairing keys from this computer. You will need to pair again to use it. This cannot be undone.`,
  },
  trust: {
    needsMac: true, danger: false, timeoutMs: 30000,
    command: mac => ['bluetoothctl', 'trust', mac],
    title: 'Trust device',
    effect: d => `Mark ${d} as trusted, so it may reconnect automatically without asking.`,
  },
  untrust: {
    needsMac: true, danger: false, timeoutMs: 30000,
    command: mac => ['bluetoothctl', 'untrust', mac],
    title: 'Stop trusting device',
    effect: d => `Stop trusting ${d}. It will no longer reconnect automatically. Pairing is kept.`,
  },
  'rfkill-block': {
    needsMac: false, danger: true, timeoutMs: 15000,
    command: () => ['rfkill', 'block', 'bluetooth'],
    title: 'Turn Bluetooth radio off (rfkill block)',
    effect: () => 'Software-block every Bluetooth radio on this computer. All Bluetooth connections will drop until you unblock it.',
  },
  'rfkill-unblock': {
    needsMac: false, danger: false, timeoutMs: 15000,
    command: () => ['rfkill', 'unblock', 'bluetooth'],
    title: 'Turn Bluetooth radio on (rfkill unblock)',
    effect: () => 'Remove the software block from Bluetooth radios on this computer. A hardware switch, if present and off, still keeps Bluetooth off.',
  },
};

function buildPlanPreview(action, macInput, nameInput) {
  const spec = ACTIONS[action];
  if (!spec) return null;
  let mac = null;
  if (spec.needsMac) {
    mac = validateMac(macInput);
    if (!mac) return null;
  }
  const name = nameInput ? sanitizeName(nameInput) : null;
  const label = mac ? (name && name !== 'Unknown device' ? `${name} (${mac})` : mac) : 'Bluetooth';
  const command = spec.command(mac);
  return {
    action, mac, name, title: spec.title, danger: spec.danger,
    command, commandText: command.join(' '),
    effect: spec.effect(label), timeoutMs: spec.timeoutMs,
  };
}

/* bluetoothctl frequently exits 0 even when an operation failed, so the
   output text decides. Fail closed: unknown output is not a success. */
function parseActionResult(action, stdout, stderr, code) {
  const out = `${stdout || ''}\n${stderr || ''}`;
  const clean = out.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').trim();
  if (/failed to|not available|no default controller|does not exist|not connected|invalid|error/i.test(clean)) {
    const line = clean.split(/\r?\n/).find(l => /failed|not available|error|invalid/i.test(l)) || clean.split(/\r?\n/)[0];
    return { ok: false, message: sanitizeName(line).slice(0, 200) };
  }
  const success = {
    connect: /connection successful/i,
    disconnect: /successful disconnected|disconnection successful/i,
    pair: /pairing successful/i,
    remove: /device has been removed/i,
    trust: /trust succeeded|changing .* trust succeeded/i,
    untrust: /untrust succeeded|changing .* trust succeeded/i,
    'rfkill-block': /^$/,
    'rfkill-unblock': /^$/,
  }[action];
  if (action.startsWith('rfkill-')) {
    return code === 0
      ? { ok: true, message: 'Done. Refreshing radio state.' }
      : { ok: false, message: sanitizeName(clean.split(/\r?\n/)[0] || 'rfkill failed.').slice(0, 200) };
  }
  if (success && success.test(clean)) return { ok: true, message: 'Done.' };
  if (/already (connected|paired|trusted)/i.test(clean)) {
    return { ok: true, message: 'Already in that state.' };
  }
  return {
    ok: false,
    message: clean
      ? `Bluetooth did not confirm success: ${sanitizeName(clean.split(/\r?\n/).filter(Boolean).pop()).slice(0, 160)}`
      : 'Bluetooth gave no confirmation. The action may not have completed.',
  };
}

function validateScanSeconds(input) {
  const n = Number(input);
  if (!Number.isFinite(n)) return null;
  const s = Math.round(n);
  return s >= 5 && s <= 30 ? s : null;
}
function validateJobId(input) {
  const id = input && typeof input === 'object' ? input.jobId : input;
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}
function validateSettings(input) {
  const s = input && typeof input === 'object' ? input : {};
  const scan = validateScanSeconds(s.scanSeconds);
  return {
    reducedMotion: s.reducedMotion === true,
    showUnknown: s.showUnknown !== false,
    scanSeconds: scan === null ? 10 : scan,
  };
}

function buildReport(snapshot) {
  const snap = snapshot || {};
  return {
    app: 'BluetoothForge', version: '1.0.2', owner: 'A.R.J',
    generatedAt: new Date(snap.at || Date.now()).toISOString(),
    available: snap.available === true,
    unavailableReason: snap.unavailableReason || null,
    adapter: snap.adapter || null,
    rfkill: snap.rfkill || [],
    devices: (snap.devices || []).map(d => ({
      name: d.name, mac: d.mac, type: d.type, paired: d.paired,
      connected: d.connected, trusted: d.trusted,
      batteryPercent: d.batteryPercent == null ? null : d.batteryPercent,
    })),
  };
}
function boolText(v) { return v === true ? 'yes' : v === false ? 'no' : 'unknown'; }
function buildReportText(report) {
  const lines = [
    'BluetoothForge report by A.R.J',
    `Generated: ${report.generatedAt}`,
    '',
  ];
  if (!report.available) {
    lines.push(`Bluetooth unavailable: ${report.unavailableReason || 'unknown reason'}`);
  } else if (report.adapter) {
    const a = report.adapter;
    lines.push(
      `Adapter: ${a.alias || a.name || 'Bluetooth adapter'} (${a.address || 'address unknown'})`,
      `Powered: ${boolText(a.powered)}  Discoverable: ${boolText(a.discoverable)}  Pairable: ${boolText(a.pairable)}  Discovering: ${boolText(a.discovering)}`,
    );
  } else {
    lines.push('Adapter: none found');
  }
  for (const r of report.rfkill) {
    lines.push(`Radio ${r.name}: soft blocked ${boolText(r.softBlocked)}, hard blocked ${boolText(r.hardBlocked)}`);
  }
  lines.push('', `Known devices (${report.devices.length}):`);
  for (const d of report.devices) {
    lines.push(`- ${d.name} [${d.mac}] ${d.type}; paired ${boolText(d.paired)}, connected ${boolText(d.connected)}, trusted ${boolText(d.trusted)}` +
      (d.batteryPercent == null ? '' : `, battery ${d.batteryPercent}%`));
  }
  lines.push('', 'BluetoothForge by A.R.J. No data leaves this device.');
  return lines.join('\n') + '\n';
}

module.exports = {
  MAC_RE, MAX_DEVICES, ACTIONS,
  validateMac, isValidMac, sanitizeName, escapeHtml, yesNo,
  parseShow, parseDeviceList, parseDeviceInfo, parseRfkill, typeFromIcon,
  buildPlanPreview, parseActionResult,
  validateScanSeconds, validateJobId, validateSettings,
  buildReport, buildReportText,
};
