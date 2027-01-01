const { app, BrowserWindow, shell } = require('electron');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, 'webapp');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};

// file:// blocks ES modules, so the game is served from loopback instead
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT)) {
        res.writeHead(403).end();
        return;
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

async function createWindow() {
  const port = await serve();
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 640,
    minHeight: 360,
    backgroundColor: '#05070a',
    autoHideMenuBar: true,
    title: 'Silent Vector',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { nodeIntegration: false, contextIsolation: true, backgroundThrottling: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  // ?online keeps co-op on the public relay instead of looking for a LAN server
  win.loadURL(`http://127.0.0.1:${port}/index.html?online=1`);
  if (process.env.SV_SMOKE) {
    win.webContents.once('did-finish-load', async () => {
      const probe = await win.webContents.executeJavaScript(
        `JSON.stringify({ game: !!window.__GAME__, coop: !!document.querySelector('[data-action="host"]') })`);
      console.log(`SMOKE ${probe}`);
      if (process.env.SV_SMOKE_SHOT) {
        const img = await win.webContents.capturePage();
        fs.writeFileSync(process.env.SV_SMOKE_SHOT, img.toPNG());
        console.log(`SHOT ${process.env.SV_SMOKE_SHOT}`);
      }
      app.exit(0);
    });
    win.webContents.once('did-fail-load', (_e, code, desc) => {
      console.log(`SMOKE_FAIL ${code} ${desc}`);
      app.exit(1);
    });
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
