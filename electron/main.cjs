const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { startProxyServer, fetchUrlBuffer } = require('../server/proxy.cjs');

let mainWindow = null;
let proxyServer = null;
let activeProxyPort = 4789;

ipcMain.handle('emsny:get-proxy-port', () => activeProxyPort);

ipcMain.handle('emsny:fetch-url', async (_event, { url, userAgent }) => {
  const result = await fetchUrlBuffer(url, userAgent, 120000);
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`HTTP ${result.status} ${result.statusMessage}`.trim());
  }
  return result.buffer.toString('utf8');
});

async function ensureProxyRunning() {
  if (process.env.ELECTRON_DEV_URL) {
    activeProxyPort = 4789;
    return;
  }
  const distDir = path.join(__dirname, '..', 'dist');
  const started = await startProxyServer(4789, { serveDist: true, distDir });
  proxyServer = started.server;
  activeProxyPort = started.port;
}

async function createWindow() {
  await ensureProxyRunning();

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'Emsny-IpTv',
    backgroundColor: '#121214',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 16 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  const devUrl = process.env.ELECTRON_DEV_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadURL(`http://127.0.0.1:${activeProxyPort}`);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (proxyServer) {
    proxyServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
