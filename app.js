'use strict';
/* BluetoothForge renderer by A.R.J. All device names are untrusted radio
   text: they are HTML-escaped before every render, never inserted raw. */
const api = window.bluetoothForge;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const boolText = v => v === true ? 'Yes' : v === false ? 'No' : 'Unknown';

let snapshot = null;
let settings = { reducedMotion: false, showUnknown: true, scanSeconds: 10 };
let currentView = 'overview';
const viewStack = [];
let scanJob = null;
let scanTimer = null;
let pendingPlan = null;

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 4200);
}

function showView(view, push = true) {
  if (push && view !== currentView) viewStack.push(currentView);
  currentView = view;
  for (const section of document.querySelectorAll('.view')) {
    section.hidden = section.id !== `view-${view}`;
  }
  for (const item of document.querySelectorAll('.nav-item')) {
    item.classList.toggle('active', item.dataset.view === view);
  }
  $('backBtn').disabled = viewStack.length === 0;
  closeDrawer();
}
function openDrawer() {
  $('drawer').hidden = false; $('scrim').hidden = false;
  $('hamburger').setAttribute('aria-expanded', 'true');
}
function closeDrawer() {
  $('drawer').hidden = true; $('scrim').hidden = true;
  $('hamburger').setAttribute('aria-expanded', 'false');
}

function pill(label, cls) { return `<span class="pill ${cls || ''}">${esc(label)}</span>`; }

function deviceActions(d) {
  const buttons = [];
  const btn = (action, label, cls) =>
    `<button class="btn small ${cls || 'ghost'}" data-action="${action}" data-mac="${esc(d.mac)}" data-name="${esc(d.name)}">${label}</button>`;
  if (d.connected) buttons.push(btn('disconnect', 'Disconnect'));
  else buttons.push(btn('connect', 'Connect', 'primary'));
  if (!d.paired) buttons.push(btn('pair', 'Pair'));
  if (d.trusted) buttons.push(btn('untrust', 'Stop trusting'));
  else if (d.paired) buttons.push(btn('trust', 'Trust'));
  buttons.push(btn('remove', 'Remove', 'danger'));
  return `<div class="row-gap wrap device-actions">${buttons.join('')}</div>`;
}

/* Bar widths are set through CSSOM, never inline style attributes:
   the CSP is style-src 'self', which blocks inline width styles in markup
   (the bar would render at full width), while CSSOM assignments apply. */
function applyBarWidths() {
  document.querySelectorAll('[data-bar-pct]').forEach(el => {
    const pct = Math.max(0, Math.min(100, Number(el.dataset.barPct) || 0));
    el.style.width = pct + '%';
  });
}

function deviceCard(d, withActions = true) {
  const pills = [
    pill(d.type || 'Bluetooth device'),
    d.connected ? pill('Connected', 'up') : pill('Not connected', 'down'),
    d.paired ? pill('Paired', 'mine') : pill('Not paired'),
    d.trusted ? pill('Trusted', 'mine') : '',
    d.batteryPercent != null ? pill(`Battery ${d.batteryPercent}%`, d.batteryPercent <= 20 ? 'down' : 'up') : '',
    d.rssi != null ? pill(`Signal ${d.rssi} dBm`) : '',
  ].filter(Boolean).join(' ');
  const batteryBar = d.batteryPercent != null
    ? `<div class="bar ${d.batteryPercent <= 20 ? 'hot' : ''}" aria-hidden="true"><i data-bar-pct="${Math.max(0, Math.min(100, d.batteryPercent))}"></i></div>`
    : '';
  return `<div class="iface-card device-card">
    <div class="head"><span class="name">${esc(d.name)}</span><span class="addr">${esc(d.mac)}</span></div>
    <div class="pills">${pills}</div>${batteryBar}
    ${withActions ? deviceActions(d) : ''}
  </div>`;
}

function render() {
  if (!snapshot) return;
  const devices = snapshot.devices || [];
  const paired = devices.filter(d => d.paired).length;
  const connected = devices.filter(d => d.connected);
  $('liveDot').className = 'live' + (snapshot.available && snapshot.adapter ? '' : ' paused');
  $('sourceNote').textContent = snapshot.available ? 'Source: bluetoothctl + rfkill' : 'Bluetooth unavailable';

  const un = $('unavailable');
  if (!snapshot.available || !snapshot.adapter) {
    un.hidden = false;
    un.innerHTML = `<h2>Bluetooth unavailable</h2><p>${esc(snapshot.unavailableReason || 'No Bluetooth adapter was found.')}</p>`;
  } else un.hidden = true;

  const a = snapshot.adapter;
  $('statCards').innerHTML = [
    ['Adapter', a ? (a.alias || a.name || 'Bluetooth') : 'None found', a ? (a.address || '') : ''],
    ['Powered', a ? boolText(a.powered) : 'Unknown', a ? `Discoverable ${boolText(a.discoverable).toLowerCase()}` : ''],
    ['Paired devices', String(paired), `${devices.length} known` +
      (snapshot.devicesTruncated ? ` (list truncated from ${snapshot.devicesTotal})` : '')],
    ['Connected', String(connected.length), connected.map(d => d.name).join(', ') || 'None connected'],
  ].map(([label, value, sub]) =>
    `<div class="card"><div class="label">${esc(label)}</div><div class="value">${esc(value)}</div><div class="sub">${esc(sub)}</div></div>`).join('');

  $('adapterBody').innerHTML = a ? `<dl class="kv">
    <dt>Name</dt><dd>${esc(a.name || 'Unknown')}</dd>
    <dt>Alias</dt><dd>${esc(a.alias || 'Unknown')}</dd>
    <dt>Address</dt><dd class="addr">${esc(a.address || 'Unknown')}</dd>
    <dt>Powered</dt><dd>${boolText(a.powered)}</dd>
    <dt>Discoverable</dt><dd>${boolText(a.discoverable)}</dd>
    <dt>Pairable</dt><dd>${boolText(a.pairable)}</dd>
    <dt>Discovering</dt><dd>${boolText(a.discovering)}</dd>
    <dt>Supported services</dt><dd>${esc(String(a.uuidCount))} reported</dd></dl>`
    : '<p class="muted">No adapter details are available.</p>';

  const rf = snapshot.rfkill || [];
  $('rfkillBody').innerHTML = !snapshot.rfkillAvailable
    ? '<p class="muted">rfkill was not found, so the radio switch is unavailable. Adapter and device views still work.</p>'
    : rf.length === 0
      ? '<p class="muted">No Bluetooth radio entries were reported by rfkill.</p>'
      : rf.map(r => `<div class="list-row"><div class="grow"><strong>${esc(r.name)}</strong>
          <span class="muted">soft blocked ${boolText(r.softBlocked).toLowerCase()} · hard blocked ${boolText(r.hardBlocked).toLowerCase()}</span></div>
          ${r.hardBlocked ? pill('Hardware switch off', 'down') : ''}</div>`).join('') +
        `<div class="row-gap wrap rfkill-actions">
           <button class="btn danger small" data-action="rfkill-block">Block radio (off)</button>
           <button class="btn primary small" data-action="rfkill-unblock">Unblock radio (on)</button>
         </div>`;

  $('connectedSummary').innerHTML = connected.length
    ? connected.map(d => deviceCard(d, false)).join('')
    : '<p class="muted">No devices are connected right now.</p>';
  renderDevices();
  applyBarWidths();
}

function visibleDevices() {
  let devices = (snapshot && snapshot.devices) || [];
  if (!settings.showUnknown) devices = devices.filter(d => d.name !== 'Unknown device');
  const q = $('deviceSearch').value.trim().toLowerCase();
  if (q) devices = devices.filter(d =>
    d.name.toLowerCase().includes(q) || d.mac.toLowerCase().includes(q) ||
    (d.type || '').toLowerCase().includes(q));
  const f = $('deviceFilter').value;
  if (f === 'paired') devices = devices.filter(d => d.paired);
  if (f === 'connected') devices = devices.filter(d => d.connected);
  if (f === 'unpaired') devices = devices.filter(d => !d.paired);
  return devices;
}
function renderDevices() {
  const devices = visibleDevices();
  $('deviceCount').textContent = `${devices.length} shown`;
  $('deviceList').innerHTML = devices.length
    ? devices.map(d => deviceCard(d)).join('')
    : '<p class="muted">No devices match. Run a scan to discover nearby devices.</p>';
  applyBarWidths();
}

async function refresh() {
  try {
    snapshot = await api.snapshot();
    render();
  } catch {
    toast('Could not read Bluetooth state.');
  }
}

/* Preview-and-confirm flow for every mutating action. */
async function requestAction(action, mac, name) {
  const plan = await api.plan(action, mac || null, name || null);
  if (!plan || !plan.ok) { toast((plan && plan.error) || 'That action is not valid.'); return; }
  pendingPlan = plan;
  $('confirmTitle').textContent = plan.preview.title;
  $('confirmEffect').textContent = plan.preview.effect;
  $('confirmCommand').textContent = plan.preview.commandText;
  $('confirmOk').className = 'btn ' + (plan.preview.danger ? 'danger' : 'primary');
  $('confirmOk').textContent = plan.preview.danger ? 'Confirm — do it' : 'Confirm';
  $('confirmWrap').hidden = false;
  $('confirmCancel').focus();
}
function closeConfirm() { $('confirmWrap').hidden = true; pendingPlan = null; }
async function confirmAction() {
  if (!pendingPlan || arjActionRunning) return;
  const token = pendingPlan.token;
  closeConfirm();
  arjActionRunning = true;
  let result;
  try { result = await api.execute(token); } finally { arjActionRunning = false; }
  toast(result && result.ok ? (result.message || 'Done.') : ((result && result.error) || (result && result.message) || 'The action did not complete.'));
  await refresh();
}

async function startScan() {
  const seconds = Number($('scanSeconds').value);
  scanJob = 'scan-' + Date.now().toString(36);
  $('scanBtn').disabled = true;
  $('scanCancel').hidden = false;
  $('scanStatus').textContent = `Scanning for ${seconds} seconds…`;
  $('scanResults').innerHTML = '';
  const bar = $('scanBar'); const fill = $('scanBarFill');
  bar.hidden = false; fill.style.width = '0%';
  const started = Date.now();
  clearInterval(scanTimer);
  scanTimer = setInterval(() => {
    const pct = Math.min(100, ((Date.now() - started) / (seconds * 1000)) * 100);
    fill.style.width = pct + '%';
  }, 200);
  try {
    const result = await api.scan(seconds, scanJob);
    if (!result || !result.ok) {
      $('scanStatus').textContent = (result && result.error) || 'Scan failed.';
    } else {
      $('scanStatus').textContent = result.cancelled
        ? `Scan cancelled. ${result.devices.length} device(s) known.`
        : `Scan finished. ${result.discoveredCount} device(s) seen during the scan, ${result.devices.length} known in total.` +
          (result.devicesTruncated ? ` List truncated from ${result.devicesTotal}.` : '');
      const known = new Map(((snapshot && snapshot.devices) || []).map(d => [d.mac, d]));
      $('scanResults').innerHTML = result.devices.length
        ? result.devices.map(d => deviceCard(known.get(d.mac) || {
            ...d, type: 'Bluetooth device', paired: false, connected: false, trusted: false, batteryPercent: null, rssi: null,
          })).join('')
        : '<p class="muted">No devices were found. Put the device in pairing mode and scan again.</p>';
      applyBarWidths();
    }
  } finally {
    clearInterval(scanTimer);
    $('scanBar').hidden = true;
    $('scanBtn').disabled = false;
    $('scanCancel').hidden = true;
    scanJob = null;
    await refresh();
  }
}

function applySettings() {
  document.body.classList.toggle('reduced-motion', settings.reducedMotion === true);
  $('optMotion').checked = settings.reducedMotion === true;
  $('optUnknown').checked = settings.showUnknown !== false;
  $('optScan').value = String(settings.scanSeconds || 10);
  $('scanSeconds').value = String(settings.scanSeconds || 10);
}

function init() {
  $('guideBody').innerHTML = (window.BLUETOOTHFORGE_GUIDE || [])
    .map(([title, body]) => `<div class="guide-item"><h3>${esc(title)}</h3><p>${esc(body)}</p></div>`).join('');
  $('hamburger').addEventListener('click', openDrawer);
  $('drawerClose').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  $('backBtn').addEventListener('click', () => {
    const prev = viewStack.pop();
    if (prev) showView(prev, false);
  });
  for (const item of document.querySelectorAll('.nav-item')) {
    item.addEventListener('click', () => showView(item.dataset.view));
  }
  for (const btn of document.querySelectorAll('[data-goto]')) {
    btn.addEventListener('click', () => showView(btn.dataset.goto));
  }
  document.addEventListener('click', event => {
    const btn = event.target.closest('[data-action]');
    if (btn) requestAction(btn.dataset.action, btn.dataset.mac, btn.dataset.name);
  });
  $('confirmCancel').addEventListener('click', closeConfirm);
  $('confirmOk').addEventListener('click', confirmAction);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeConfirm(); closeDrawer(); }
  });
  $('refreshBtn').addEventListener('click', refresh);
  $('deviceSearch').addEventListener('input', renderDevices);
  $('deviceFilter').addEventListener('change', renderDevices);
  $('scanBtn').addEventListener('click', startScan);
  $('scanCancel').addEventListener('click', async () => {
    if (scanJob) await api.cancel(scanJob);
  });
  $('exportText').addEventListener('click', async () => {
    const r = await api.exportReport('text');
    toast(r && r.ok ? `Report saved to ${r.filePath}` : 'Export cancelled.');
  });
  $('exportJson').addEventListener('click', async () => {
    const r = await api.exportReport('json');
    toast(r && r.ok ? `Report saved to ${r.filePath}` : 'Export cancelled.');
  });
  $('saveSettings').addEventListener('click', async () => {
    settings = await api.settingsSet({
      reducedMotion: $('optMotion').checked,
      showUnknown: $('optUnknown').checked,
      scanSeconds: Number($('optScan').value),
    });
    applySettings();
    renderDevices();
    $('settingsMsg').textContent = 'Settings saved.';
  });
  $('githubBtn').addEventListener('click', () => api.openGithub());
  showView('overview', false);
  api.settingsGet().then(s => { settings = s; applySettings(); }).catch(() => {});
  refresh();
}
document.addEventListener('DOMContentLoaded', init);

/* Back/close law (2026-12-17): report unsaved/running state to the
   main process, which asks Stay/Exit before the window closes. */
let arjActionRunning = false;
window.__arjCloseState = () => {
  const details = [];
  const running = !!scanJob || arjActionRunning;
  if (scanJob) details.push('A Bluetooth scan is still running and will be stopped.');
  if (arjActionRunning) details.push('A Bluetooth device action is still running and will be stopped.');
  if (pendingPlan || !$('confirmWrap').hidden)
    details.push('A previewed Bluetooth action has not been confirmed; exiting cancels it and changes nothing.');
  if ($('optMotion').checked !== !!settings.reducedMotion ||
      $('optUnknown').checked !== (settings.showUnknown !== false) ||
      Number($('optScan').value) !== Number(settings.scanSeconds))
    details.push('Settings changes have not been saved.');
  return { dirty: details.length > 0 && !running, running, detail: details.join(' ') };
};
