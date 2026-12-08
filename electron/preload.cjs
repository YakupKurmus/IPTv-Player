const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('emsnyDesktop', {
  isElectron: true,
  platform: process.platform,
  getProxyPort: () => ipcRenderer.invoke('emsny:get-proxy-port'),
  fetchUrl: (url, userAgent) => ipcRenderer.invoke('emsny:fetch-url', { url, userAgent }),
});
