'use strict';
/* BluetoothForge engine by A.R.J. Runs fixed bluetoothctl / rfkill commands
   with spawn argument arrays (never a shell), bounded time and output,
   tracked children killed on quit, and single-use confirmation plans for
   every mutating action. The runner is injectable so tests use mocks and
   never touch real Bluetooth hardware. */
const { spawn } = require('child_process');
const crypto = require('crypto');
const core = require('./core');

const MAX_OUTPUT = 512 * 1024;
const PLAN_TTL_MS = 120000;
const MAX_INFO_DEVICES = 48;

function createEngine(options = {}) {
  const children = new Set();
  const jobs = new Map(); // jobId -> { cancel() }
  const plans = new Map(); // token -> { preview, expiresAt }
  let mutating = false; // main-process single-active-job claim (scan + execute)

  /* Kill the child's whole process group (the child is spawned detached,
     so it leads its own group): killing only the direct child would leave
     grandchildren orphaned and holding the output pipes. */
  function killGroup(child, signal) {
    if (!child || child.pid == null) return;
    try { process.kill(-child.pid, signal); return; } catch { /* no group */ }
    try { child.kill(signal); } catch { /* already gone */ }
  }

  /* Default runner: real spawn. Resolves, never rejects, so callers can
     fail closed on errorCode (for example ENOENT when bluetoothctl is
     missing). It settles on 'exit' (with a short drain grace), not only on
     'close': a grandchild inheriting the pipes must not hang the wrapper
     after the direct child is gone. Timeout and cancellation terminate
     the whole process group (SIGTERM, then SIGKILL, then a hard settle),
     so no orphaned grandchildren survive. */
  function defaultRun(command, args, { timeoutMs = 15000, jobId = null } = {}) {
    return new Promise(resolve => {
      let settled = false;
      let cancelled = false;
      let timedOut = false;
      let overflow = false;
      let stdout = '';
      let stderr = '';
      let child = null;
      let timer = null;
      let killTimer = null;
      let hardTimer = null;
      let drainTimer = null;
      function finish(code, errorCode = null) {
        if (settled) return;
        settled = true;
        clearTimeout(timer); clearTimeout(killTimer);
        clearTimeout(hardTimer); clearTimeout(drainTimer);
        if (child) {
          children.delete(child);
          killGroup(child, 'SIGKILL'); // no orphaned grandchildren
          try { child.stdout.destroy(); } catch { /* gone */ }
          try { child.stderr.destroy(); } catch { /* gone */ }
        }
        if (jobId) jobs.delete(jobId);
        resolve({
          code,
          stdout, stderr,
          errorCode: overflow ? 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' : errorCode,
          timedOut,
          cancelled,
        });
      }
      function terminate() {
        killGroup(child, 'SIGTERM');
        clearTimeout(killTimer); clearTimeout(hardTimer);
        killTimer = setTimeout(() => killGroup(child, 'SIGKILL'), 800);
        hardTimer = setTimeout(() => finish(1), 2000);
      }
      try {
        child = spawn(command, args, {
          stdio: ['ignore', 'pipe', 'pipe'], shell: false, detached: true,
          windowsHide: true, env: { ...process.env, LC_ALL: 'C' },
        });
      } catch (e) {
        return finish(1, e && typeof e.code === 'string' ? e.code : null);
      }
      children.add(child);
      timer = setTimeout(() => { timedOut = true; terminate(); }, timeoutMs);
      child.stdout.on('data', d => {
        if (stdout.length < MAX_OUTPUT) stdout += d;
        if (stdout.length > MAX_OUTPUT) {
          stdout = stdout.slice(0, MAX_OUTPUT);
          if (!overflow) { overflow = true; terminate(); }
        }
      });
      child.stderr.on('data', d => { if (stderr.length < MAX_OUTPUT) stderr += d; });
      child.on('error', e => finish(1, e && typeof e.code === 'string' ? e.code : null));
      child.on('exit', code => {
        killGroup(child, 'SIGKILL'); // leader gone: reap pipe-holding grandchildren
        drainTimer = setTimeout(() => finish(code == null ? 1 : code), 75);
      });
      child.on('close', code => finish(code == null ? 1 : code));
      if (jobId) {
        jobs.set(jobId, {
          cancel() {
            if (settled) return;
            cancelled = true;
            terminate();
          },
        });
      }
    });
  }

  const run = typeof options.run === 'function'
    ? (command, args, opts) => options.run(command, args, opts, jobs)
    : defaultRun;

  function cancelJob(jobId) {
    const job = jobs.get(jobId);
    if (!job) return false;
    job.cancel();
    return true;
  }
  function killAllChildren() {
    for (const job of [...jobs.values()]) { try { job.cancel(); } catch { /* ignore */ } }
    jobs.clear();
    for (const child of [...children]) killGroup(child, 'SIGKILL');
    children.clear();
    plans.clear();
  }
  function activeChildren() { return children.size; }

  async function snapshot() {
    const at = Date.now();
    const show = await run('bluetoothctl', ['show'], { timeoutMs: 10000 });
    if (show.errorCode === 'ENOENT') {
      return {
        at, available: false, adapter: null, devices: [], rfkill: [],
        rfkillAvailable: false,
        unavailableReason: 'bluetoothctl was not found. Install the BlueZ tools (the bluez package on Ubuntu) and reopen BluetoothForge. Nothing was changed.',
        devicesTruncated: false, devicesTotal: 0,
      };
    }
    const adapter = core.parseShow(show.stdout);
    const [all, paired, connected, rf] = await Promise.all([
      run('bluetoothctl', ['devices'], { timeoutMs: 10000 }),
      run('bluetoothctl', ['devices', 'Paired'], { timeoutMs: 10000 }),
      run('bluetoothctl', ['devices', 'Connected'], { timeoutMs: 10000 }),
      run('rfkill', ['list'], { timeoutMs: 10000 }),
    ]);
    const pairedMacs = new Set(core.parseDeviceList(paired.stdout).map(d => d.mac));
    const connectedMacs = new Set(core.parseDeviceList(connected.stdout).map(d => d.mac));
    const listed = core.parseDeviceList(all.stdout);
    const devices = [];
    for (const entry of listed.slice(0, MAX_INFO_DEVICES)) {
      const infoRes = await run('bluetoothctl', ['info', entry.mac], { timeoutMs: 8000 });
      const info = core.parseDeviceInfo(infoRes.stdout);
      devices.push({
        mac: entry.mac,
        name: (info.alias && info.alias !== 'Unknown device') ? info.alias
          : (info.name && info.name !== 'Unknown device') ? info.name : entry.name,
        type: info.type, icon: info.icon,
        paired: info.paired !== null ? info.paired : pairedMacs.has(entry.mac),
        bonded: info.bonded,
        trusted: info.trusted,
        blocked: info.blocked,
        connected: info.connected !== null ? info.connected : connectedMacs.has(entry.mac),
        batteryPercent: info.batteryPercent,
        rssi: info.rssi,
      });
    }
    devices.sort((a, b) =>
      (b.connected === true) - (a.connected === true) ||
      (b.paired === true) - (a.paired === true) ||
      a.name.localeCompare(b.name, 'en-US'));
    return {
      at, available: true,
      unavailableReason: adapter ? null
        : 'No Bluetooth adapter was found. Check that Bluetooth hardware exists and is not disabled in firmware or by a hardware switch.',
      adapter, devices,
      devicesTruncated: listed.truncated === true || listed.length > MAX_INFO_DEVICES,
      devicesTotal: listed.total || listed.length,
      rfkill: rf.errorCode === 'ENOENT' ? [] : core.parseRfkill(rf.stdout),
      rfkillAvailable: rf.errorCode !== 'ENOENT',
    };
  }

  /* Bounded discovery scan. The scan child is tracked under jobId so the UI
     can cancel it; the timeout is enforced both by bluetoothctl itself and
     by the runner. Discovered devices are merged with the known list. */
  async function scan(input) {
    const seconds = core.validateScanSeconds(input && input.seconds);
    const jobId = core.validateJobId(input);
    if (seconds === null) return { ok: false, error: 'Scan length must be between 5 and 30 seconds.' };
    if (!jobId) return { ok: false, error: 'Invalid scan job.' };
    if (jobs.has(jobId)) return { ok: false, error: 'That scan is already running.' };
    if (mutating) return { ok: false, error: 'Another Bluetooth action is in progress. Wait for it to finish.' };
    mutating = true;
    try { return await scanInner(seconds, jobId); }
    finally { mutating = false; }
  }
  async function scanInner(seconds, jobId) {
    const res = await run('bluetoothctl', ['--timeout', String(seconds), 'scan', 'on'],
      { timeoutMs: (seconds + 8) * 1000, jobId });
    jobs.delete(jobId); // settled either way; a later cancel must be a no-op
    if (res.errorCode === 'ENOENT') {
      return { ok: false, error: 'bluetoothctl was not found. Install the BlueZ tools (the bluez package on Ubuntu). Nothing was changed.' };
    }
    if (/no default controller/i.test(res.stdout + res.stderr)) {
      return { ok: false, error: 'No Bluetooth adapter was found, so scanning is not possible.' };
    }
    const discovered = core.parseDeviceList(res.stdout);
    const listed = await run('bluetoothctl', ['devices'], { timeoutMs: 10000 });
    const known = new Map(core.parseDeviceList(listed.stdout).map(d => [d.mac, d]));
    for (const d of discovered) if (!known.has(d.mac)) known.set(d.mac, d);
    const allKnown = [...known.values()];
    return {
      ok: true, cancelled: res.cancelled === true, seconds,
      devices: allKnown.slice(0, core.MAX_DEVICES),
      devicesTruncated: allKnown.length > core.MAX_DEVICES || discovered.truncated === true,
      devicesTotal: Math.max(allKnown.length, discovered.total || 0),
      discoveredCount: discovered.length,
    };
  }

  /* Two-step mutation: createPlan returns an exact preview plus a
     single-use, expiring token; executePlan only runs that exact command. */
  function createPlan(input) {
    const action = input && typeof input.action === 'string' ? input.action : '';
    const preview = core.buildPlanPreview(action, input && input.mac, input && input.name);
    if (!preview) {
      return { ok: false, error: 'That action or device address is not valid. Nothing was changed.' };
    }
    const now = Date.now();
    for (const [token, plan] of plans) if (plan.expiresAt < now) plans.delete(token);
    if (plans.size >= 16) plans.delete(plans.keys().next().value);
    const token = crypto.randomBytes(24).toString('hex');
    plans.set(token, { preview, expiresAt: now + PLAN_TTL_MS });
    return { ok: true, token, preview, expiresInSeconds: PLAN_TTL_MS / 1000 };
  }

  async function verifyAction(preview) {
    // Read-back completeness: success text alone is not verification.
    const { action, mac } = preview;
    if (action === 'rfkill-block' || action === 'rfkill-unblock') {
      const r = await run('rfkill', ['list'], { timeoutMs: 10000 });
      if (r.errorCode) return false;
      const entries = core.parseRfkill(r.stdout);
      if (!entries.length) return false;
      const want = action === 'rfkill-block';
      return entries.every(e => e.softBlocked === want);
    }
    if (action === 'remove') {
      const r = await run('bluetoothctl', ['devices'], { timeoutMs: 10000 });
      if (r.errorCode) return false;
      return !core.parseDeviceList(r.stdout).some(d => d.mac === mac);
    }
    const r = await run('bluetoothctl', ['info', mac], { timeoutMs: 10000 });
    if (r.errorCode) return false;
    const info = core.parseDeviceInfo(r.stdout);
    if (action === 'connect') return info.connected === true;
    if (action === 'disconnect') return info.connected === false;
    if (action === 'pair') return info.paired === true;
    if (action === 'trust') return info.trusted === true;
    if (action === 'untrust') return info.trusted === false;
    return false;
  }

  async function executePlan(input) {
    // Claim synchronously before consuming the token: a busy refusal
    // must leave the preview usable after the running action ends.
    if (mutating) return { ok: false, busy: true,
      error: 'Another Bluetooth action is in progress. Wait for it to finish, then confirm again (your preview is kept).' };
    mutating = true;
    try { return await executePlanInner(input); }
    finally { mutating = false; }
  }
  async function executePlanInner(input) {
    const token = input && typeof input.token === 'string' ? input.token : '';
    const plan = plans.get(token);
    if (!plan) return { ok: false, error: 'This confirmation has expired or was already used. Review the action again. Nothing was changed.' };
    plans.delete(token); // single use, whatever happens next
    if (plan.expiresAt < Date.now()) {
      return { ok: false, error: 'This confirmation expired. Review the action again. Nothing was changed.' };
    }
    const [command, ...args] = plan.preview.command;
    const res = await run(command, args, { timeoutMs: plan.preview.timeoutMs });
    if (res.errorCode === 'ENOENT') {
      return { ok: false, error: `${command} was not found on this system. Nothing was changed.` };
    }
    if (res.timedOut) {
      return { ok: false, error: 'The action timed out and was stopped. Check the device and try again.' };
    }
    const result = core.parseActionResult(plan.preview.action, res.stdout, res.stderr, res.code);
    if (!result.ok) {
      return { ok: false, message: result.message, action: plan.preview.action, mac: plan.preview.mac };
    }
    const verified = await verifyAction(plan.preview);
    if (!verified) {
      return { ok: false, verified: false, action: plan.preview.action, mac: plan.preview.mac,
        message: 'The command reported success but read-back did not confirm the new state. Refresh and check the device before trying again.' };
    }
    return { ok: true, verified: true, message: result.message, action: plan.preview.action, mac: plan.preview.mac };
  }

  return {
    snapshot, scan, createPlan, executePlan, cancelJob, killAllChildren,
    activeChildren,
    buildReport: snap => core.buildReport(snap),
    _plans: plans, _jobs: jobs, _run: defaultRun,
  };
}

const engine = createEngine();
module.exports = { ...engine, createEngine };
