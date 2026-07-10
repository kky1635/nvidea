import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('arionAI', {
  chat: (payload) => ipcRenderer.invoke('nvidia-chat', payload),
  testConnection: (model) =>
    ipcRenderer.invoke('nvidia-connection-test', { model }),
});

contextBridge.exposeInMainWorld('arionBrowser', {
  open: () => ipcRenderer.invoke('browser-open'),
  goto: (url) => ipcRenderer.invoke('browser-goto', { url }),
  screenshot: () => ipcRenderer.invoke('browser-screenshot'),
  close: () => ipcRenderer.invoke('browser-close'),
});

contextBridge.exposeInMainWorld('arionDiagnostics', {
  appStatus: () => ipcRenderer.invoke('diagnostics-app'),
  nvidiaStatus: () => ipcRenderer.invoke('diagnostics-nvidia'),
  browserStatus: () => ipcRenderer.invoke('diagnostics-browser'),
  upgradePlan: () => ipcRenderer.invoke('diagnostics-upgrade-plan'),
});
