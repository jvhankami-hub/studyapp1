const { app, BrowserWindow, ipcMain, clipboard, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStore } = require('./storage');

const THEMES = {
  light: { bg: '#f6f4ef', symbol: '#3a3833' },
  dark: { bg: '#1c1b19', symbol: '#d8d4cc' },
};

const stores = {};
const getStore = (name = 'subjects') => (stores[name] ??= createStore(path.join(app.getPath('userData'), 'data'), name));
let mainWin = null;
let lastTheme = 'light';

// ---------- IPC: app basics ----------

// Renderer tells us the theme so the native title bar buttons match.
ipcMain.on('set-theme', (event, name) => {
  const t = THEMES[name] || THEMES.light;
  lastTheme = THEMES[name] ? name : 'light';
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win !== mainWin) return; // floating windows have no title bar overlay
  win.setBackgroundColor(t.bg);
  win.setTitleBarOverlay({ color: t.bg, symbolColor: t.symbol, height: 40 });
});

ipcMain.handle('copy-text', (_event, text) => clipboard.writeText(String(text)));
ipcMain.handle('read-clipboard', () => clipboard.readText());

function loadData(name) {
  try {
    return getStore(name).load();
  } catch (err) {
    console.error('Load failed:', err);
    return null;
  }
}
ipcMain.on('data-load', (event) => { event.returnValue = loadData('subjects'); });

function saveData(json, name) {
  try {
    getStore(name).save(json);
    return true;
  } catch (err) {
    console.error('Save failed:', err);
    return false;
  }
}
ipcMain.handle('data-save', (_event, json) => saveData(json));
ipcMain.on('data-save-sync', (event, json) => { event.returnValue = saveData(json); });

// Other sections (notes, flashcards, tasks, nutrition, ...): one file each, same safety
// (atomic writes, .bak, daily snapshots). Only these names are allowed.
const DOC_STORES = new Set(['notes', 'cards', 'tasks', 'food', 'activity', 'habits', 'profile', 'journal']);
const okStore = (name) => DOC_STORES.has(name);
ipcMain.on('store-load', (event, name) => { event.returnValue = okStore(name) ? loadData(name) : null; });
ipcMain.handle('store-save', (_event, name, json) => okStore(name) && saveData(json, name));
ipcMain.on('store-save-sync', (event, name, json) => { event.returnValue = okStore(name) && saveData(json, name); });

// Calendar events: same storage, separate file (events.json).
ipcMain.on('events-load', (event) => { event.returnValue = loadData('events'); });
ipcMain.handle('events-save', (_event, json) => saveData(json, 'events'));
ipcMain.on('events-save-sync', (event, json) => { event.returnValue = saveData(json, 'events'); });

// ---------- Main window ----------

const EXTERNAL_LINK_ORIGINS = new Set([
  'https://docs.cdp.coinbase.com',
  'https://www.coinbase.com',
  'https://www.tradingview.com',
  'https://tradingview.github.io',
]);
function isAllowedExternalUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && EXTERNAL_LINK_ORIGINS.has(u.origin);
  } catch {
    return false;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1240,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#f6f4ef',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#f6f4ef',
      symbolColor: '#3a3833',
      height: 40,
    },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep the timer alarm on time while minimized
    },
  });

  // Links (e.g. in the Trading page) open in the browser, but only for known sites.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Never let the app (or the trading frame) navigate away from its own files.
  win.webContents.on('will-frame-navigate', (e) => {
    if (!e.url.startsWith('file://')) e.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
  win.once('ready-to-show', () => win.show());
  mainWin = win;
  // Closing the main window closes the whole app, floating windows included.
  win.on('closed', () => {
    mainWin = null;
    Object.values(floats).forEach((w) => w.close());
  });
}

const sendToMain = (channel, ...args) => {
  if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send(channel, ...args);
};

// ---------- Floating windows (note, mini quiz) ----------
// Small frameless windows that can sit on top of other apps. Size, position and
// pin state are remembered per window in <userData>/<name>-window.json.

const FLOATS = {
  note: { file: 'note.html', width: 320, height: 280, transparent: false },
  quiz: { file: 'quiz-mini.html', width: 380, height: 360, transparent: true },
  timer: { file: 'timer-mini.html', width: 240, height: 150, transparent: true, minWidth: 170, minHeight: 110, title: 'Timer' },
};
const floats = {}; // name -> BrowserWindow
// Separated notes get their own window each: 'note-<id>' (same page, one note).
const floatCfg = (name) => FLOATS[name] ||
  (/^note-[\w-]{6,64}$/.test(name) ? { ...FLOATS.note, width: 280, height: 260, query: { id: name.slice(5) }, title: 'Note' } : null);

const floatStateFile = (name) => path.join(app.getPath('userData'), `${name}-window.json`);
function readFloatState(name) {
  try { return JSON.parse(fs.readFileSync(floatStateFile(name), 'utf8')); } catch { return {}; }
}
const floatSaveTimers = {};
function saveFloatState(name) {
  clearTimeout(floatSaveTimers[name]);
  floatSaveTimers[name] = setTimeout(() => {
    const win = floats[name];
    if (!win || win.isDestroyed() || win.isMinimized()) return;
    try { fs.writeFileSync(floatStateFile(name), JSON.stringify({ ...win.getBounds(), onTop: win.isAlwaysOnTop() })); } catch {}
  }, 300);
}
const floatName = (sender) => Object.keys(floats).find((k) => floats[k].webContents === sender);

function openFloat(name) {
  if (floats[name]) {
    const w = floats[name];
    if (w.isMinimized()) w.restore();
    w.show();
    w.focus();
    return;
  }
  const cfg = floatCfg(name);
  if (!cfg) return;
  const s = readFloatState(name);
  const area = screen.getPrimaryDisplay().workArea;
  const width = s.width || cfg.width, height = s.height || cfg.height;
  // Only reuse the saved position if it's still on a connected screen.
  const onScreen = s.x != null && screen.getAllDisplays().some(({ workArea: w }) =>
    s.x >= w.x - 50 && s.y >= w.y - 10 && s.x < w.x + w.width - 50 && s.y < w.y + w.height - 30);

  const win = new BrowserWindow({
    width, height,
    x: onScreen ? s.x : defaultX(name, width, area),
    y: onScreen ? s.y : area.y + area.height - height - 24,
    minWidth: cfg.minWidth || 220,
    minHeight: cfg.minHeight || 140,
    frame: false,
    transparent: cfg.transparent,
    hasShadow: !cfg.transparent,
    backgroundColor: cfg.transparent ? '#00000000' : lastTheme === 'dark' ? THEMES.dark.bg : '#fbfaf7',
    title: cfg.title || (name === 'note' ? 'Note' : 'Quiz'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  floats[name] = win;
  win.setAlwaysOnTop(s.onTop !== false, 'floating');
  win.loadFile(path.join(__dirname, 'src', cfg.file), cfg.query ? { query: cfg.query } : undefined);
  win.once('ready-to-show', () => win.show());
  win.on('moved', () => saveFloatState(name));
  win.on('resized', () => saveFloatState(name));
  win.on('closed', () => { delete floats[name]; sendToMain('float-open', name, false); });
  sendToMain('float-open', name, true);
}

// New separated notes appear just left of the main note window instead of on top of it.
function defaultX(name, width, area) {
  const main = floats.note;
  if (name.startsWith('note-') && main && !main.isDestroyed()) {
    const count = Object.keys(floats).filter((k) => k.startsWith('note-')).length;
    return Math.max(area.x, main.getBounds().x - (width + 12) * (count + 1));
  }
  return area.x + area.width - width - 24;
}

const toggleFloat = (name) => (floats[name] ? floats[name].close() : openFloat(name));

ipcMain.on('float-toggle', (_e, name) => { if (floatCfg(name)) toggleFloat(name); });
ipcMain.on('float-close-named', (_e, name) => { if (floatCfg(name) && floats[name]) floats[name].close(); });
ipcMain.on('float-open', (_e, name) => { if (floatCfg(name)) openFloat(name); });
ipcMain.on('float-minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('float-close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.on('float-is-pinned', (e) => { e.returnValue = !!BrowserWindow.fromWebContents(e.sender)?.isAlwaysOnTop(); });
ipcMain.on('float-pin', (e, on) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  win.setAlwaysOnTop(!!on, 'floating');
  saveFloatState(floatName(e.sender));
});
// Corner-grip resizing (transparent windows can't be resized from their edges on Windows).
ipcMain.on('float-get-bounds', (e) => { e.returnValue = BrowserWindow.fromWebContents(e.sender)?.getBounds() || null; });
ipcMain.on('float-set-size', (e, { width, height }) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return;
  const [minW, minH] = win.getMinimumSize();
  win.setSize(Math.max(minW, Math.round(width)), Math.max(minH, Math.round(height)));
  saveFloatState(floatName(e.sender));
});

// ---------- Mini quiz relay ----------
// The quiz runs in the main window; the mini window shows its state and sends answers back.
let lastQuizState = { kind: 'none' };
ipcMain.on('quiz-state', (_e, state) => {
  lastQuizState = state;
  floats.quiz?.webContents.send('quiz-state', state);
});
ipcMain.on('quiz-get-state', (e) => { e.returnValue = lastQuizState; });
ipcMain.on('quiz-action', (_e, action) => sendToMain('quiz-action', action));

// ---------- App lifecycle ----------

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
