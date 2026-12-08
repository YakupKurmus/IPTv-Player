const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('emsnyDesktop', {
  isElectron: true,
  platform: process.platform,
  proxyBaseUrl: 'http://127.0.0.1:4789',
});
