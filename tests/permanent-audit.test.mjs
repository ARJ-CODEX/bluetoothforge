/* Permanent-test audit regression tests by A.R.J (2026-12-17, group D):
   main-process job claim, read-back verification, truncated flags. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makeMockRunner } from './fixtures.mjs';
const require = createRequire(import.meta.url);
const { createEngine } = require('../engine.js');
const core = require('../core.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('device list cap is flagged truncated with total', () => {
  const lines = [];
  for (let i = 0; i < core.MAX_DEVICES + 4; i++) {
    const mac = 'AA:BB:CC:DD:' +
      Math.floor(i / 256).toString(16).padStart(2, '0').toUpperCase() + ':' +
      (i % 256).toString(16).padStart(2, '0').toUpperCase();
    lines.push(`Device ${mac} Dev${i}`);
  }
  const out = core.parseDeviceList(lines.join('\n'));
  assert.equal(out.length, core.MAX_DEVICES);
  assert.equal(out.truncated, true);
  assert.equal(out.total, core.MAX_DEVICES + 4);
});

test('concurrent execute: one wins, busy refusal keeps the other plan', async () => {
  const mock = makeMockRunner();
  let release;
  const gate = new Promise(r => { release = r; });
  let gated = false;
  const run = async (cmd, args, opts, jobs) => {
    if (!gated && args[0] === 'connect') { gated = true; await gate; }
    return mock.run(cmd, args, opts, jobs);
  };
  const engine = createEngine({ run });
  const p1 = engine.createPlan({ action: 'connect', mac: 'AA:BB:CC:DD:EE:02' });
  const p2 = engine.createPlan({ action: 'trust', mac: 'AA:BB:CC:DD:EE:02' });
  const first = engine.executePlan({ token: p1.token });
  await sleep(20);
  const busy = await engine.executePlan({ token: p2.token });
  assert.equal(busy.ok, false);
  assert.equal(busy.busy, true);
  release();
  assert.equal((await first).ok, true);
  const second = await engine.executePlan({ token: p2.token });
  assert.equal(second.ok, true, JSON.stringify(second));
  assert.equal(second.verified, true);
});

test('scan and execute cannot run concurrently', async () => {
  const mock = makeMockRunner({ scanMs: 300 });
  const engine = createEngine({ run: mock.run });
  const scanP = engine.scan({ seconds: 5, jobId: 'scan-claim' });
  await sleep(20);
  const plan = engine.createPlan({ action: 'trust', mac: 'AA:BB:CC:DD:EE:02' });
  const busy = await engine.executePlan({ token: plan.token });
  assert.equal(busy.busy, true);
  assert.equal((await scanP).ok, true);
  assert.equal((await engine.executePlan({ token: plan.token })).ok, true);
});

test('read-back mismatch is failure, not success', async () => {
  // bluetoothctl claims success but info still shows Connected: no.
  const run = async (cmd, args) => {
    const ok = stdout => ({ code: 0, stdout, stderr: '', errorCode: null, timedOut: false, cancelled: false });
    if (args[0] === 'connect') return ok('Connection successful\n');
    if (args[0] === 'info') return ok('Device AA:BB:CC:DD:EE:02 (public)\n\tPaired: yes\n\tTrusted: no\n\tConnected: no\n');
    return ok('');
  };
  const engine = createEngine({ run });
  const plan = engine.createPlan({ action: 'connect', mac: 'AA:BB:CC:DD:EE:02' });
  const r = await engine.executePlan({ token: plan.token });
  assert.equal(r.ok, false);
  assert.equal(r.verified, false);
  assert.match(r.message, /read-back did not confirm/);
});
