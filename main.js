'use strict';
/* BluetoothForge main process by A.R.J. Least-privilege IPC, no shell,
   sandboxed renderer, tracked child processes killed on quit. */
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');
const core = require('./core');
const engine = require('./engine');

let win = null;
let settings = core.validateSettings(null);

function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
async function loadSettings() {
  try { settings = core.validateSettings(JSON.parse(await fsp.readFile(settingsPath(), 'utf8'))); }
  catch { settings = core.validateSettings(null); }
  return settings;
}
async function saveSettings(next) {
  settings = core.validateSettings(next);
  await fsp.mkdir(path.dirname(settingsPath()), { recursive: true });
  // Unique tmp name opened with 'wx': a pre-planted symlink at a fixed
  // .tmp path must never redirect this write outside the settings file.
  const tmp = settingsPath() + '.tmp-' + process.pid + '-' +
    Math.random().toString(36).slice(2);
  try {
    await fsp.writeFile(tmp, JSON.stringify(settings, null, 2),
      { mode: 0o600, flag: 'wx' });
    await fsp.rename(tmp, settingsPath());
  } catch (e) {
    try { await fsp.unlink(tmp); } catch { /* never created */ }
    throw e;
  }
  return settings;
}


/* ---------- Back/close law (2026-12-17) ----------
   Closing the window from the root screen always asks Stay/Exit first
   (Stay is the default). Unsaved data or a running operation gets
   stronger wording naming exactly what would be lost or stopped.
   Cleanup (child processes, timers, auto-revert/restore) runs only
   after Exit is confirmed, so a confirmed exit leaves no zombie or
   orphaned processes behind. Internal navigation stays immediate
   unless unsaved data or a running operation is involved. */
let arjAllowClose = false;
let arjClosePromptOpen = false;
const arjMainCloseState = () => engine.activeChildren() > 0
    ? { running: true, detail: 'A Bluetooth scan or action is still running and will be stopped.' } : null;
const arjCleanupBeforeExit = () => { engine.killAllChildren(); };
async function arjRendererCloseState(target) {
  try {
    if (!target || target.isDestroyed() || target.webContents.isDestroyed()) return null;
    return await Promise.race([
      target.webContents.executeJavaScript(
        'window.__arjCloseState ? window.__arjCloseState() : null'),
      new Promise(resolve => setTimeout(() => resolve(null), 1500)),
    ]);
  } catch { return null; }
}
function installCloseGuard(target) {
  target.on('close', event => {
    if (arjAllowClose) return;
    event.preventDefault();
    if (arjClosePromptOpen) return;
    arjClosePromptOpen = true;
    void (async () => {
      try {
        const states = [await arjRendererCloseState(target)];
        try { states.push(arjMainCloseState ? arjMainCloseState() : null); } catch {}
        const details = [];
        let dirty = false;
        let running = false;
        for (const state of states) {
          if (!state || typeof state !== 'object') continue;
          if (state.dirty) dirty = true;
          if (state.running) running = true;
          if (typeof state.detail === 'string' && state.detail.trim() &&
              !details.includes(state.detail.trim())) details.push(state.detail.trim());
        }
        const atRisk = dirty || running || details.length > 0;
        const { response } = await dialog.showMessageBox(target, {
          type: atRisk ? 'warning' : 'question',
          title: 'Exit BluetoothForge?',
          message: atRisk
            ? 'Exit BluetoothForge and discard or stop what is in progress?'
            : 'Exit BluetoothForge?',
          detail: details.length ? details.join('\n\n')
            : 'Choose Stay to keep using BluetoothForge, or Exit to close it.',
          buttons: ['Stay', 'Exit'],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        });
        if (response !== 1) return;
        try { await arjCleanupBeforeExit(); } catch {}
        arjAllowClose = true;
        if (!target.isDestroyed()) target.close();
      } finally {
        arjClosePromptOpen = false;
      }
    })();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1180, height: 840, minWidth: 380, minHeight: 560,
    backgroundColor: '#0a0a0c', title: 'BluetoothForge',
    icon: path.join(__dirname, 'icon-512.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.removeMenu();
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('closed', () => { win = null; });
  installCloseGuard(win);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.quit();
else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(async () => {
    await loadSettings();
    ipcMain.handle('bf:snapshot', () => engine.snapshot());
    ipcMain.handle('bf:settings-get', () => settings);
    ipcMain.handle('bf:settings-set', (_e, input) => saveSettings(input));
    ipcMain.handle('bf:scan', (_e, input) => engine.scan(input));
    ipcMain.handle('bf:cancel', (_e, input) => {
      const jobId = core.validateJobId(input);
      return { ok: jobId ? engine.cancelJob(jobId) : false };
    });
    ipcMain.handle('bf:plan', (_e, input) => engine.createPlan(input));
    ipcMain.handle('bf:execute', (_e, input) => engine.executePlan(input));
    ipcMain.handle('bf:export', async (_e, input) => {
      const kind = input && input.kind;
      if (!['json', 'text'].includes(kind)) return { ok: false, error: 'Invalid export type.' };
      // The report is generated in the main process from fresh system data,
      // never from renderer-supplied content.
      const report = engine.buildReport(await engine.snapshot());
      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        title: 'Export BluetoothForge report',
        defaultPath: kind === 'json' ? 'bluetoothforge-report.json' : 'bluetoothforge-report.txt',
        filters: [{ name: kind === 'json' ? 'JSON' : 'Text', extensions: [kind === 'json' ? 'json' : 'txt'] }],
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      const body = kind === 'json' ? JSON.stringify(report, null, 2) + '\n' : core.buildReportText(report);
      await fsp.writeFile(filePath, body, 'utf8');
      return { ok: true, filePath };
    });
    ipcMain.handle('bf:open-github', () => shell.openExternal('https://github.com/ARJ-CODEX'));
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}
app.on('before-quit', () => engine.killAllChildren());
app.on('window-all-closed', () => {
  engine.killAllChildren();
  if (process.platform !== 'darwin') app.quit();
});
