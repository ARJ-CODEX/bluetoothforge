/* BluetoothForge simulation by A.R.J: full mock workflow — snapshot, scan,
   cancel, connect, pair, trust, remove, rfkill — plus hostile names,
   invalid MACs, missing tools, and plan-token abuse. Real Bluetooth
   hardware is never touched. */
import { createRequire } from 'node:module';
import { makeMockRunner, HOSTILE } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const { createEngine } = require('../engine.js');
const core = require('../core.js');

let checks = 0, failures = 0;
function check(name, cond, detail = '') {
  checks++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) failures++;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

const mock = makeMockRunner();
const engine = createEngine({ run: mock.run });

const snap = await engine.snapshot();
check('snapshot: adapter powered with address', snap.adapter.powered === true && snap.adapter.address === '00:1A:7D:DA:71:13');
check('snapshot: 4 known devices, connected first', snap.devices.length === 4 && snap.devices[0].connected === true);
check('snapshot: battery 85% for headphones, null for keyboard',
  snap.devices.find(d => d.mac.endsWith('01')).batteryPercent === 85 &&
  snap.devices.find(d => d.mac.endsWith('02')).batteryPercent === null);
check('snapshot: hostile name kept as inert text',
  snap.devices.some(d => d.name === HOSTILE) &&
  core.escapeHtml(HOSTILE) === '&lt;script&gt;alert(1)&lt;/script&gt;');
check('snapshot: rfkill bluetooth entry only', snap.rfkill.length === 1 && snap.rfkill[0].softBlocked === false);

const scan = await engine.scan({ seconds: 5, jobId: 'sim-scan' });
check('scan: discovers speaker', scan.ok && scan.devices.some(d => d.mac === 'AA:BB:CC:DD:EE:05'));
check('scan: exact bounded command', mock.calls.some(c => c.join(' ') === 'bluetoothctl --timeout 5 scan on'));

const slowMock = makeMockRunner({ scanMs: 60000 });
const slowEngine = createEngine({ run: slowMock.run });
const pending = slowEngine.scan({ seconds: 30, jobId: 'sim-cancel' });
await sleep(20);
check('scan cancel: job found', slowEngine.cancelJob('sim-cancel') === true);
const cancelled = await pending;
check('scan cancel: reported cancelled with partial results', cancelled.ok && cancelled.cancelled === true);
check('scan cancel: second cancel is a no-op', slowEngine.cancelJob('sim-cancel') === false);

async function act(eng, input) {
  const plan = eng.createPlan(input);
  if (!plan.ok) return plan;
  const result = await eng.executePlan({ token: plan.token });
  return { ...result, preview: plan.preview };
}
let r = await act(engine, { action: 'connect', mac: 'AA:BB:CC:DD:EE:02', name: 'Forge Keyboard' });
check('connect: preview exact + success', r.ok && r.preview.commandText === 'bluetoothctl connect AA:BB:CC:DD:EE:02');
r = await act(engine, { action: 'pair', mac: 'AA:BB:CC:DD:EE:05', name: 'Forge Speaker' });
check('pair: success', r.ok && mock.state.paired.has('AA:BB:CC:DD:EE:05'));
r = await act(engine, { action: 'trust', mac: 'AA:BB:CC:DD:EE:05' });
check('trust: success', r.ok && mock.state.trusted.has('AA:BB:CC:DD:EE:05'));
r = await act(engine, { action: 'untrust', mac: 'AA:BB:CC:DD:EE:05' });
check('untrust: success', r.ok && !mock.state.trusted.has('AA:BB:CC:DD:EE:05'));
r = await act(engine, { action: 'disconnect', mac: 'AA:BB:CC:DD:EE:02' });
check('disconnect: success', r.ok && !mock.state.connected.has('AA:BB:CC:DD:EE:02'));
r = await act(engine, { action: 'remove', mac: 'AA:BB:CC:DD:EE:05', name: 'Forge Speaker' });
check('remove: danger preview + success', r.ok && r.preview.danger === true && mock.state.removed.has('AA:BB:CC:DD:EE:05'));
r = await act(engine, { action: 'rfkill-block' });
check('rfkill block: success', r.ok && mock.state.rfkillBlocked === true);
r = await act(engine, { action: 'rfkill-unblock' });
check('rfkill unblock: success', r.ok && mock.state.rfkillBlocked === false);

for (const mac of ['AA:BB:CC:DD:EE:FF; reboot', '$(id)', '--timeout 5', 'AA:BB:CC:DD:EE', '']) {
  check(`invalid MAC refused: ${JSON.stringify(mac)}`,
    engine.createPlan({ action: 'connect', mac }).ok === false);
}
check('unknown action refused', engine.createPlan({ action: 'power-on', mac: 'AA:BB:CC:DD:EE:01' }).ok === false);
check('forged token refused', (await engine.executePlan({ token: 'a'.repeat(48) })).ok === false);

const missing = createEngine({ run: makeMockRunner({ missingBluetoothctl: true }).run });
const missingSnap = await missing.snapshot();
check('missing bluetoothctl: fail-closed snapshot', missingSnap.available === false && /not found/.test(missingSnap.unavailableReason));
check('missing bluetoothctl: scan refused honestly', (await missing.scan({ seconds: 5, jobId: 'm1' })).ok === false);

const report = engine.buildReport(snap);
check('report: owner and devices', report.owner === 'A.R.J' && report.devices.length === 4);
check('report text: readable', /Forge Headphones/.test(core.buildReportText(report)));

engine.killAllChildren();
check('killAllChildren leaves no jobs or plans', engine._jobs.size === 0 && engine._plans.size === 0);
check('every command was an argument array', mock.calls.every(c => Array.isArray(c) && c.length >= 2));

console.log(`\nSimulation: ${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
