const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { startProxyServer, fetchUrlBuffer } = require('../server/proxy.cjs');

// Enable native hardware video decoding (VideoToolbox on macOS, D3D11VA/DXVA2 on Windows, VAAPI on Linux)
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('enable-accelerated-video-decode');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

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

function resolveDistDir() {
  const defaultDist = path.join(__dirname, '..', 'dist');
  const unpackedDist = defaultDist.replace('app.asar', 'app.asar.unpacked');
  if (unpackedDist !== defaultDist && fs.existsSync(path.join(unpackedDist, 'index.html'))) {
    return unpackedDist;
  }
  return defaultDist;
}

async function ensureProxyRunning() {
  if (process.env.ELECTRON_DEV_URL) {
    activeProxyPort = 4789;
    return;
  }
  if (proxyServer) {
    return;
  }
  const distDir = resolveDistDir();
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

app.whenReady().then(() => {
  createWindow().catch((err) => {
    console.error('[Emsny-IpTv] Startup error:', err);
    dialog.showErrorBox(
      'Emsny-IpTv Startfehler',
      `Die App konnte nicht gestartet werden:\n${err instanceof Error ? err.message : String(err)}`
    );
  });
});

app.on('window-all-closed', () => {
  if (proxyServer) {
    proxyServer.close();
    proxyServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow().catch((err) => {
      console.error('[Emsny-IpTv] Activate error:', err);
    });
  }
});
