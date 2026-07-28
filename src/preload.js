import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('arionAI', {
  chat: (payload) => ipcRenderer.invoke('nvidia-chat', payload),
  cancel: () => ipcRenderer.invoke('nvidia-cancel'),
  testConnection: (model) =>
    ipcRenderer.invoke('nvidia-connection-test', { model }),
  generateImage: (payload) => ipcRenderer.invoke('nvidia-image-generate', payload),
  analyzeImage: (payload) => ipcRenderer.invoke('nvidia-image-analyze', payload),
  generateVideo: (payload) => ipcRenderer.invoke('nvidia-video-generate', payload),
});

contextBridge.exposeInMainWorld('arionBrowser', {
  open: () => ipcRenderer.invoke('browser-open'),
  goto: (url) => ipcRenderer.invoke('browser-goto', { url }),
  click: (selector) => ipcRenderer.invoke('browser-click', { selector }),
  type: (selector, text) =>
    ipcRenderer.invoke('browser-type', { selector, text }),
  scroll: (amount) => ipcRenderer.invoke('browser-scroll', { amount }),
  screenshot: () => ipcRenderer.invoke('browser-screenshot'),
  close: () => ipcRenderer.invoke('browser-close'),
});

contextBridge.exposeInMainWorld('arionDiagnostics', {
  appStatus: () => ipcRenderer.invoke('diagnostics-app'),
  nvidiaStatus: () => ipcRenderer.invoke('diagnostics-nvidia'),
  browserStatus: () => ipcRenderer.invoke('diagnostics-browser'),
  upgradePlan: () => ipcRenderer.invoke('diagnostics-upgrade-plan'),
});

contextBridge.exposeInMainWorld('arionTriad', {
  diagnostics: (payload) => ipcRenderer.invoke('triad-diagnostics', payload),
  preview: (payload) => ipcRenderer.invoke('triad-preview', payload),
  nvidiaModels: () => ipcRenderer.invoke('triad-nvidia-models'),
  plan: (payload) => ipcRenderer.invoke('triad-plan', payload),
  implement: (payload) => ipcRenderer.invoke('triad-implement', payload),
});
