/* BluetoothForge tests by A.R.J. Mock fixtures only; real Bluetooth is
   never touched. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import {
  SHOW, SHOW_OFF, NO_CONTROLLER, DEVICES, INFO_HEADPHONES, INFO_KEYBOARD,
  RFKILL, SCAN_OUTPUT, HOSTILE, makeMockRunner,
} from './fixtures.mjs';

const require = createRequire(import.meta.url);
const core = require('../core.js');
const { createEngine } = require('../engine.js');
const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

/* ---- MAC validation ---- */
test('valid MACs normalize to upper case', () => {
  assert.equal(core.validateMac('aa:bb:cc:dd:ee:ff'), 'AA:BB:CC:DD:EE:FF');
  assert.equal(core.validateMac(' AA:BB:CC:DD:EE:01 '), 'AA:BB:CC:DD:EE:01');
});
test('invalid and hostile MACs are rejected', () => {
  for (const bad of ['', null, undefined, 42, 'AA:BB:CC:DD:EE', 'AA:BB:CC:DD:EE:FF:00',
    'AA-BB-CC-DD-EE-FF', 'GG:BB:CC:DD:EE:FF', 'AA:BB:CC:DD:EE:FF; rm -rf /',
    '$(reboot)', '--help', 'AA:BB:CC:DD:EE:FF\nconnect AA:BB:CC:DD:EE:01',
    'A:BB:CC:DD:EE:FF', 'AAA:BB:CC:DD:EE:FF', 'AA:BB:CC:DD:EE:FG']) {
    assert.equal(core.validateMac(bad), null, JSON.stringify(bad));
  }
});

/* ---- Hostile names ---- */
test('hostile device names are sanitized and escaped', () => {
  assert.equal(core.sanitizeName('\x1b[31mRed\x1b[0m'), 'Red');
  assert.equal(core.sanitizeName('a\x00b\x07c'), 'a b c');
  assert.equal(core.sanitizeName('x'.repeat(300)).length, 80);
  assert.equal(core.sanitizeName(''), 'Unknown device');
  assert.equal(core.sanitizeName(null), 'Unknown device');
  assert.equal(core.escapeHtml(HOSTILE), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(core.escapeHtml(`a"b'c&d`), 'a&quot;b&#39;c&amp;d');
});

/* ---- Parsers ---- */
test('parseShow reads adapter state', () => {
  const a = core.parseShow(SHOW);
  assert.equal(a.address, '00:1A:7D:DA:71:13');
  assert.equal(a.name, 'forge-workstation');
  assert.equal(a.powered, true);
  assert.equal(a.discoverable, false);
  assert.equal(a.pairable, true);
  assert.equal(a.discovering, false);
  assert.equal(a.uuidCount, 2);
  assert.equal(core.parseShow(SHOW_OFF).powered, false);
});
test('parseShow fails closed without a controller', () => {
  assert.equal(core.parseShow(NO_CONTROLLER), null);
  assert.equal(core.parseShow(''), null);
  assert.equal(core.parseShow(null), null);
  assert.equal(core.parseShow('garbage\nmore garbage'), null);
});
test('parseDeviceList dedupes, skips broken rows, keeps hostile names as text', () => {
  const devices = core.parseDeviceList(DEVICES);
  assert.equal(devices.length, 4);
  assert.equal(devices[0].name, 'Forge Headphones');
  assert.equal(devices[2].name, HOSTILE);
  assert.equal(devices[3].name, 'Unknown device');
});
test('parseDeviceList caps at MAX_DEVICES', () => {
  const many = Array.from({ length: 300 }, (_, i) =>
    `Device AA:BB:CC:DD:${(i >> 8).toString(16).padStart(2, '0')}:${(i & 255).toString(16).padStart(2, '0')} Dev${i}`).join('\n');
  assert.equal(core.parseDeviceList(many).length, core.MAX_DEVICES);
});
test('parseDeviceInfo reads battery only when exposed', () => {
  const h = core.parseDeviceInfo(INFO_HEADPHONES);
  assert.equal(h.batteryPercent, 85);
  assert.equal(h.type, 'Headphones');
  assert.equal(h.paired, true);
  assert.equal(h.connected, true);
  assert.equal(h.trusted, true);
  const k = core.parseDeviceInfo(INFO_KEYBOARD);
  assert.equal(k.batteryPercent, null);
  assert.equal(k.type, 'Keyboard');
  assert.equal(k.connected, false);
});
test('parseDeviceInfo rejects out-of-range battery and rssi', () => {
  const info = core.parseDeviceInfo('\tBattery Percentage: 0xff (255)\n\tRSSI: 999\n');
  assert.equal(info.batteryPercent, null);
  assert.equal(info.rssi, null);
});
test('parseRfkill returns only Bluetooth entries', () => {
  const entries = core.parseRfkill(RFKILL);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'hci0');
  assert.equal(entries[0].softBlocked, false);
  assert.equal(entries[0].hardBlocked, false);
  assert.deepEqual(core.parseRfkill(''), []);
});
test('parseScan output yields discovered devices', () => {
  const found = core.parseDeviceList(SCAN_OUTPUT);
  assert.deepEqual(found.map(d => d.mac).sort(),
    ['AA:BB:CC:DD:EE:01', 'AA:BB:CC:DD:EE:03', 'AA:BB:CC:DD:EE:05']);
});

/* ---- Plans and result parsing ---- */
test('buildPlanPreview gives exact commands for every action', () => {
  const mac = 'AA:BB:CC:DD:EE:01';
  assert.equal(core.buildPlanPreview('connect', mac, 'Forge Headphones').commandText, `bluetoothctl connect ${mac}`);
  assert.equal(core.buildPlanPreview('disconnect', mac).commandText, `bluetoothctl disconnect ${mac}`);
  assert.equal(core.buildPlanPreview('pair', mac).commandText, `bluetoothctl pair ${mac}`);
  assert.equal(core.buildPlanPreview('remove', mac).danger, true);
  assert.equal(core.buildPlanPreview('trust', mac).commandText, `bluetoothctl trust ${mac}`);
  assert.equal(core.buildPlanPreview('untrust', mac).commandText, `bluetoothctl untrust ${mac}`);
  assert.equal(core.buildPlanPreview('rfkill-block').commandText, 'rfkill block bluetooth');
  assert.equal(core.buildPlanPreview('rfkill-unblock').commandText, 'rfkill unblock bluetooth');
});
test('buildPlanPreview rejects bad actions and bad MACs', () => {
  assert.equal(core.buildPlanPreview('power', 'AA:BB:CC:DD:EE:01'), null);
  assert.equal(core.buildPlanPreview('connect', 'not-a-mac'), null);
  assert.equal(core.buildPlanPreview('connect', null), null);
  assert.equal(core.buildPlanPreview('connect; reboot', 'AA:BB:CC:DD:EE:01'), null);
});
test('parseActionResult fails closed on failure text despite exit 0', () => {
  assert.equal(core.parseActionResult('connect', 'Failed to connect: org.bluez.Error.Failed', '', 0).ok, false);
  assert.equal(core.parseActionResult('connect', 'Connection successful', '', 0).ok, true);
  assert.equal(core.parseActionResult('connect', '', '', 0).ok, false);
  assert.equal(core.parseActionResult('connect', 'Attempting to connect', '', 0).ok, false);
  assert.equal(core.parseActionResult('remove', 'Device has been removed', '', 0).ok, true);
  assert.equal(core.parseActionResult('rfkill-block', '', '', 0).ok, true);
  assert.equal(core.parseActionResult('rfkill-block', '', 'Operation not permitted', 1).ok, false);
});
test('settings, scan seconds and job ids validate', () => {
  assert.deepEqual(core.validateSettings(null), { reducedMotion: false, showUnknown: true, scanSeconds: 10 });
  assert.equal(core.validateSettings({ scanSeconds: 999 }).scanSeconds, 10);
  assert.equal(core.validateSettings({ scanSeconds: 15 }).scanSeconds, 15);
  assert.equal(core.validateScanSeconds(4), null);
  assert.equal(core.validateScanSeconds(31), null);
  assert.equal(core.validateScanSeconds('10'), 10);
  assert.equal(core.validateJobId({ jobId: 'scan-1' }), 'scan-1');
  assert.equal(core.validateJobId({ jobId: 'a;b' }), null);
});

/* ---- Engine with mock runner ---- */
test('snapshot merges adapter, devices, info and rfkill', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  const snap = await engine.snapshot();
  assert.equal(snap.available, true);
  assert.equal(snap.adapter.powered, true);
  assert.equal(snap.devices.length, 4);
  const headphones = snap.devices.find(d => d.mac.endsWith('01'));
  assert.equal(headphones.batteryPercent, 85);
  assert.equal(headphones.connected, true);
  assert.equal(snap.devices[0].mac, 'AA:BB:CC:DD:EE:01'); // connected first
  assert.equal(snap.rfkill.length, 1);
  assert.ok(mock.calls.every(c => Array.isArray(c)));
});
test('snapshot fails closed when bluetoothctl is missing', async () => {
  const engine = createEngine({ run: makeMockRunner({ missingBluetoothctl: true }).run });
  const snap = await engine.snapshot();
  assert.equal(snap.available, false);
  assert.match(snap.unavailableReason, /bluetoothctl was not found/);
  assert.deepEqual(snap.devices, []);
});
test('snapshot reports no adapter honestly', async () => {
  const engine = createEngine({ run: makeMockRunner({ noController: true }).run });
  const snap = await engine.snapshot();
  assert.equal(snap.adapter, null);
  assert.match(snap.unavailableReason, /No Bluetooth adapter/);
});
test('missing rfkill degrades only the radio switch', async () => {
  const engine = createEngine({ run: makeMockRunner({ missingRfkill: true }).run });
  const snap = await engine.snapshot();
  assert.equal(snap.available, true);
  assert.equal(snap.rfkillAvailable, false);
});
test('scan returns discovered devices and enforces bounds', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  const result = await engine.scan({ seconds: 5, jobId: 'scan-test' });
  assert.equal(result.ok, true);
  assert.equal(result.cancelled, false);
  assert.ok(result.devices.some(d => d.mac === 'AA:BB:CC:DD:EE:05'));
  assert.deepEqual(mock.calls.find(c => c.includes('scan')),
    ['bluetoothctl', '--timeout', '5', 'scan', 'on']);
  assert.equal((await engine.scan({ seconds: 999, jobId: 'x' })).ok, false);
  assert.equal((await engine.scan({ seconds: 5, jobId: 'bad;id' })).ok, false);
});
test('scan cancellation stops the job and reports partial results', async () => {
  const mock = makeMockRunner({ scanMs: 60000 });
  const engine = createEngine({ run: mock.run });
  const pending = engine.scan({ seconds: 30, jobId: 'scan-cancel' });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(engine.cancelJob('scan-cancel'), true);
  const result = await pending;
  assert.equal(result.ok, true);
  assert.equal(result.cancelled, true);
  assert.equal(mock.state.scanCancelled, true);
});
test('plan tokens are single-use and run the exact previewed command', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  const plan = engine.createPlan({ action: 'connect', mac: 'aa:bb:cc:dd:ee:02', name: 'Forge Keyboard' });
  assert.equal(plan.ok, true);
  assert.equal(plan.preview.commandText, 'bluetoothctl connect AA:BB:CC:DD:EE:02');
  const done = await engine.executePlan({ token: plan.token });
  assert.equal(done.ok, true);
  assert.ok(mock.state.connected.has('AA:BB:CC:DD:EE:02'));
  const reuse = await engine.executePlan({ token: plan.token });
  assert.equal(reuse.ok, false);
  assert.match(reuse.error, /expired or was already used/);
});
test('expired and forged plan tokens never run anything', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  const plan = engine.createPlan({ action: 'remove', mac: 'AA:BB:CC:DD:EE:01' });
  engine._plans.get(plan.token).expiresAt = Date.now() - 1;
  assert.equal((await engine.executePlan({ token: plan.token })).ok, false);
  assert.equal((await engine.executePlan({ token: 'f'.repeat(48) })).ok, false);
  assert.equal(mock.calls.length, 0);
});
test('invalid MAC plans are refused before any command', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  for (const mac of ['AA:BB:CC:DD:EE:FF; reboot', '$(id)', '--timeout', '']) {
    assert.equal(engine.createPlan({ action: 'remove', mac }).ok, false, mac);
  }
  assert.equal(mock.calls.length, 0);
});
test('remove, trust and rfkill flows run through plans', async () => {
  const mock = makeMockRunner();
  const engine = createEngine({ run: mock.run });
  const run = async input => {
    const plan = engine.createPlan(input);
    assert.equal(plan.ok, true);
    return engine.executePlan({ token: plan.token });
  };
  assert.equal((await run({ action: 'trust', mac: 'AA:BB:CC:DD:EE:02' })).ok, true);
  assert.ok(mock.state.trusted.has('AA:BB:CC:DD:EE:02'));
  assert.equal((await run({ action: 'remove', mac: 'AA:BB:CC:DD:EE:02' })).ok, true);
  assert.ok(mock.state.removed.has('AA:BB:CC:DD:EE:02'));
  assert.equal((await run({ action: 'rfkill-block' })).ok, true);
  assert.equal(mock.state.rfkillBlocked, true);
  assert.equal((await run({ action: 'rfkill-unblock' })).ok, true);
  assert.equal(mock.state.rfkillBlocked, false);
});
test('failed connect output is reported as failure', async () => {
  const engine = createEngine({ run: makeMockRunner({ connectFails: true }).run });
  const plan = engine.createPlan({ action: 'connect', mac: 'AA:BB:CC:DD:EE:02' });
  const result = await engine.executePlan({ token: plan.token });
  assert.equal(result.ok, false);
  assert.match(result.message, /Failed to connect/);
});
test('report contains adapter and devices, text form is readable', async () => {
  const engine = createEngine({ run: makeMockRunner().run });
  const report = engine.buildReport(await engine.snapshot());
  assert.equal(report.owner, 'A.R.J');
  assert.equal(report.devices.length, 4);
  const text = core.buildReportText(report);
  assert.match(text, /Forge Headphones/);
  assert.match(text, /battery 85%/);
});

/* ---- Static guarantees ---- */
test('package targets are AppImage and deb only', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '1.0.1');
  assert.equal(pkg.author, 'A.R.J');
  assert.deepEqual(pkg.build.linux.target.map(t => t.target).sort(), ['AppImage', 'deb']);
  assert.ok(pkg.build.deb.depends.includes('bluez'));
});
test('renderer is sandboxed with strict CSP and no shell anywhere', () => {
  const main = read('main.js');
  assert.match(main, /contextIsolation: true/);
  assert.match(main, /sandbox: true/);
  assert.match(main, /nodeIntegration: false/);
  assert.match(main, /requestSingleInstanceLock/);
  assert.match(read('index.html'), /connect-src 'none'/);
  for (const f of ['main.js', 'engine.js', 'core.js', 'app.js', 'preload.js']) {
    const src = read(f);
    assert.doesNotMatch(src, /exec\(|execSync|shell:\s*true/, f);
  }
  // spawn with an argument array and shell: false (process-group control
  // so grandchildren cannot hang or outlive the wrapper).
  assert.match(read('engine.js'), /spawn\(command, args/);
  assert.match(read('engine.js'), /shell: false, detached: true/);
});
test('license is the proprietary A.R.J license', () => {
  assert.match(read('LICENSE'), /A\.R\.J Proprietary License/);
});
test('no competitor names in shipped text', () => {
  const banned = /\b(blueman|bluedevil|gnome-bluetooth|blueberry|overskride)\b/i;
  for (const f of ['README.md', 'GUIDE.md', 'RELEASE_NOTES.md', 'index.html', 'app.js', 'guide.js']) {
    assert.doesNotMatch(read(f), banned, f);
  }
});
