'use strict';
/* BluetoothForge engine by A.R.J. Runs fixed bluetoothctl / rfkill commands
   with execFile argument arrays (never a shell), bounded time and output,
   tracked children killed on quit, and single-use confirmation plans for
   every mutating action. The runner is injectable so tests use mocks and
   never touch real Bluetooth hardware. */
const { execFile } = require('child_process');
const crypto = require('crypto');
const core = require('./core');

const MAX_OUTPUT = 512 * 1024;
const PLAN_TTL_MS = 120000;
const MAX_INFO_DEVICES = 48;

function createEngine(options = {}) {
  const children = new Set();
  const jobs = new Map(); // jobId -> { cancel() }
  const plans = new Map(); // token -> { preview, expiresAt }

  /* Default runner: real execFile. Resolves, never rejects, so callers can
     fail closed on errorCode (for example ENOENT when bluetoothctl is
     missing). Cancellation kills the child; a timeout does the same. */
  function defaultRun(command, args, { timeoutMs = 15000, jobId = null } = {}) {
    return new Promise(resolve => {
      let settled = false;
      let cancelled = false;
      const child = execFile(command, args, {
        timeout: timeoutMs, maxBuffer: MAX_OUTPUT,
        windowsHide: true, env: { ...process.env, LC_ALL: 'C' },
      }, (error, stdout, stderr) => {
        if (settled) return;
        settled = true;
        children.delete(child);
        if (jobId) jobs.delete(jobId);
        resolve({
          code: error && typeof error.code === 'number' ? error.code : (error ? 1 : 0),
          stdout: String(stdout || ''), stderr: String(stderr || ''),
          errorCode: error && typeof error.code === 'string' ? error.code : null,
          timedOut: !!(error && error.killed && !cancelled),
          cancelled,
        });
      });
      children.add(child);
      if (jobId) {
        jobs.set(jobId, {
          cancel() {
            cancelled = true;
            try { child.kill('SIGTERM'); } catch { /* already gone */ }
            setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* gone */ } }, 1500).unref();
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
    for (const child of [...children]) { try { child.kill('SIGKILL'); } catch { /* gone */ } }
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
    return {
      ok: true, cancelled: res.cancelled === true, seconds,
      devices: [...known.values()].slice(0, core.MAX_DEVICES),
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

  async function executePlan(input) {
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
    return { ok: result.ok, message: result.message, action: plan.preview.action, mac: plan.preview.mac };
  }

  return {
    snapshot, scan, createPlan, executePlan, cancelJob, killAllChildren,
    activeChildren,
    buildReport: snap => core.buildReport(snap),
    _plans: plans, _jobs: jobs,
  };
}

const engine = createEngine();
module.exports = { ...engine, createEngine };
