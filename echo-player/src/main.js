const { app, BrowserWindow, ipcMain, dialog, session, Menu, net } = require('electron');
const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');
const { Store } = require('./store');
const { YandexMusic, CLIENT_ID, ALLOWED } = require('./yandex');
const local = require('./local');
const { SoundCloud, ALLOWED: SC_ALLOWED } = require('./soundcloud');

// Медиаклавиши и системный виджет "Сейчас играет" через Chromium (без глобальных хуков — легче)
app.commandLine.appendSwitch('enable-features', 'HardwareMediaKeyHandling,MediaSessionService');

if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
let store, ym, sc;
const imgCache = new Map(); // url -> dataURL (маленький LRU)

function createWindow() {
  const isMac = process.platform === 'darwin';
  win = new BrowserWindow({
    width: 1280, height: 780, minWidth: 980, minHeight: 620,
    backgroundColor: '#0a0a0c',
    autoHideMenuBar: true,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset' }
      : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#0a0a0c', symbolColor: '#ffffff', height: 44 } }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      spellcheck: false, devTools: !app.isPackaged,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

// hls.js грузит сегменты из рендерера — разрешаем CORS для доменов Яндекса
function allowYandexCors() {
  session.defaultSession.webRequest.onHeadersReceived(
    { urls: ['https://*.yandex.ru/*', 'https://*.yandex.net/*', 'https://*.yandex.com/*', 'https://*.sndcdn.com/*', 'https://*.soundcloud.cloud/*'] },
    (details, cb) => {
      const h = details.responseHeaders;
      for (const k of Object.keys(h)) if (k.toLowerCase().startsWith('access-control-allow-')) delete h[k];
      h['Access-Control-Allow-Origin'] = ['*'];
      h['Access-Control-Allow-Headers'] = ['*'];
      cb({ responseHeaders: h });
    },
  );
}

// ---------- OAuth (implicit flow: токен приходит во фрагменте редиректа) ----------
function oauthLogin() {
  return new Promise((resolve) => {
    let done = false;
    const w = new BrowserWindow({
      width: 520, height: 720, parent: win, modal: true, autoHideMenuBar: true, title: 'Вход через Яндекс',
      webPreferences: { partition: 'persist:yandex-auth', sandbox: true },
    });
    const finish = (token) => { if (done) return; done = true; resolve(token); if (!w.isDestroyed()) w.destroy(); };
    const check = (e, url) => {
      const m = /[#&?]access_token=([^&]+)/.exec(url);
      if (m) { if (e && e.preventDefault) e.preventDefault(); finish(decodeURIComponent(m[1])); }
    };
    w.webContents.on('will-redirect', check);
    w.webContents.on('will-navigate', check);
    w.webContents.on('did-navigate', (e, url) => check(null, url));
    w.webContents.on('did-navigate-in-page', (e, url) => check(null, url));
    w.on('closed', () => finish(null));
    w.loadURL(`https://oauth.yandex.ru/authorize?response_type=token&client_id=${CLIENT_ID}`);
  });
}

async function authStatus() {
  if (!ym.token) return { loggedIn: false };
  try {
    const s = await ym.status();
    return { loggedIn: true, ...s };
  } catch (e) {
    if (e.status === 401 || e.status === 403) { ym.setToken(null); store.clearToken(); }
    return { loggedIn: false, error: e.message };
  }
}

function setupIpc() {
  const {shell} = require('electron');
  const {Community,stream} = require('./community');
  const Spotify = require('./spotify');
  const community = new Community(), spotify = new Spotify();
  const links = new Map(Object.entries({
    github:'https://github.com/new?name=echo-music', access:'https://github.com/settings/personal-access-tokens/new',
    spotify:'https://open.spotify.com/', apple:'https://music.apple.com/',
    soundcloud:'https://soundcloud.com/you/likes', youtube:'https://music.youtube.com/library',
  }));
  ipcMain.handle('service:open', (_,name) => links.has(name) && shell.openExternal(links.get(name)));
  ipcMain.handle('community:login', (_,key) => community.login(key));
  ipcMain.handle('community:logout', () => community.logout());
  ipcMain.handle('community:read', (_,login) => community.read(login));
  ipcMain.handle('community:publish', (_,profile,audio) => community.publish(profile,audio));
  ipcMain.handle('community:stream', (_,id) => stream(id));
  ipcMain.handle('community:activity', async (_,login) => (await community.activity(login)).state);
  ipcMain.handle('community:status', (_,song) => community.update(song));
  ipcMain.handle('community:react', (_,to,track,emoji) => community.update(null,{to,track,emoji}));
  ipcMain.handle('spotify:login', (_,id) => spotify.login(id,url => shell.openExternal(url)));
  ipcMain.handle('spotify:logout', () => spotify.logout());
  ipcMain.handle('spotify:play', (_,uri) => spotify.play(uri));
  ipcMain.handle('deezer', async (_, id, index) => {
    if (!/^\d+$/.test(id) || !Number.isInteger(index)) throw new Error('Неверная ссылка');
    const r = await net.fetch('https://api.deezer.com/playlist/' + id + '/tracks?limit=100&index=' + index, { signal: AbortSignal.timeout(15000) });
    return r.json();
  });
  ipcMain.handle('auth:status', authStatus);
  ipcMain.handle('auth:login', async () => {
    const token = await oauthLogin();
    if (!token) return { loggedIn: false, cancelled: true };
    ym.setToken(token);
    store.saveToken(token);
    return authStatus();
  });
  ipcMain.handle('auth:logout', async () => {
    ym.setToken(null); store.clearToken();
    await session.fromPartition('persist:yandex-auth').clearStorageData();
    return { loggedIn: false };
  });

  ipcMain.handle('ym', async (e, method, ...args) => {
    if (!ALLOWED.has(method)) throw new Error('Неизвестный метод: ' + method);
    return ym[method](...args);
  });

  ipcMain.handle('sc', async (e, method, ...args) => {
    if (!SC_ALLOWED.has(method)) throw new Error('Неизвестный метод: ' + method);
    return sc[method](...args);
  });

  // Картинка -> data URL: обходит CORS и позволяет читать пиксели для динамического фона
  ipcMain.handle('img:data', async (e, url) => {
    if (!url) return null;
    if (imgCache.has(url)) { const v = imgCache.get(url); imgCache.delete(url); imgCache.set(url, v); return v; }
    try {
      let buf, mime = 'image/jpeg';
      if (url.startsWith('file:')) {
        const p = fileURLToPath(url);
        buf = fs.readFileSync(p);
        if (p.toLowerCase().endsWith('.png')) mime = 'image/png';
      } else {
        const r = await net.fetch(url);
        if (!r.ok) return null;
        mime = r.headers.get('content-type') || mime;
        buf = Buffer.from(await r.arrayBuffer());
      }
      const data = `data:${mime};base64,${buf.toString('base64')}`;
      imgCache.set(url, data);
      if (imgCache.size > 24) imgCache.delete(imgCache.keys().next().value);
      return data;
    } catch { return null; }
  });

  // ---------- локальная библиотека ----------
  const coversDir = () => path.join(app.getPath('userData'), 'covers');
  const merge = (tracks) => {
    const lib = store.get('local', []);
    const known = new Set(lib.map((t) => t.id));
    const fresh = tracks.filter((t) => !known.has(t.id));
    store.set('local', lib.concat(fresh));
    return fresh.length;
  };
  ipcMain.handle('local:list', () => store.get('local', []));
  ipcMain.handle('local:addFiles', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Добавить музыку', properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Аудио', extensions: [...local.EXT].map((x) => x.slice(1)) }],
    });
    if (r.canceled) return { added: 0, tracks: store.get('local', []) };
    const added = merge(await local.readAll(r.filePaths, coversDir()));
    return { added, tracks: store.get('local', []) };
  });
  ipcMain.handle('local:addFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Добавить папку с музыкой', properties: ['openDirectory'] });
    if (r.canceled) return { added: 0, tracks: store.get('local', []) };
    const files = await local.scanFolder(r.filePaths[0]);
    const added = merge(await local.readAll(files, coversDir()));
    return { added, tracks: store.get('local', []) };
  });
  ipcMain.handle('local:remove', (e, id) => {
    store.set('local', store.get('local', []).filter((t) => t.id !== id));
    return store.get('local', []);
  });

  ipcMain.handle('win:fullscreen', () => { if (win) win.setFullScreen(!win.isFullScreen()); });
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  store = new Store('echo-player');
  ym = new YandexMusic();
  sc = new SoundCloud(store);
  ym.setToken(store.loadToken());
  allowYandexCors();
  setupIpc();
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('before-quit', () => store && store.flush());
app.on('window-all-closed', () => app.quit());
