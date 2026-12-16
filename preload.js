'use strict';
/* BluetoothForge preload by A.R.J. Narrow, explicit bridge only. */
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('bluetoothForge', {
  snapshot: () => ipcRenderer.invoke('bf:snapshot'),
  settingsGet: () => ipcRenderer.invoke('bf:settings-get'),
  settingsSet: s => ipcRenderer.invoke('bf:settings-set', s),
  scan: (seconds, jobId) => ipcRenderer.invoke('bf:scan', { seconds, jobId }),
  cancel: jobId => ipcRenderer.invoke('bf:cancel', { jobId }),
  plan: (action, mac, name) => ipcRenderer.invoke('bf:plan', { action, mac, name }),
  execute: token => ipcRenderer.invoke('bf:execute', { token }),
  exportReport: kind => ipcRenderer.invoke('bf:export', { kind }),
  openGithub: () => ipcRenderer.invoke('bf:open-github'),
});
