// Bridge between the main process and the UI.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studyApp', {
  platform: process.platform,
  setTheme: (name) => ipcRenderer.send('set-theme', name),
  copyText: (text) => ipcRenderer.invoke('copy-text', text),
  readClipboard: () => ipcRenderer.invoke('read-clipboard'),

  // Study data lives in a JSON file managed by storage.js.
  loadData: () => ipcRenderer.sendSync('data-load'),
  saveData: (json) => ipcRenderer.invoke('data-save', json),
  saveDataSync: (json) => ipcRenderer.sendSync('data-save-sync', json),
  loadEvents: () => ipcRenderer.sendSync('events-load'),
  saveEvents: (json) => ipcRenderer.invoke('events-save', json),
  saveEventsSync: (json) => ipcRenderer.sendSync('events-save-sync', json),
  // Named stores for the other sections (see DOC_STORES in main.js).
  loadStore: (name) => ipcRenderer.sendSync('store-load', name),
  saveStore: (name, json) => ipcRenderer.invoke('store-save', name, json),
  saveStoreSync: (name, json) => ipcRenderer.sendSync('store-save-sync', name, json),

  // Floating windows ('note', 'quiz') — used from the main window
  toggleFloat: (name) => ipcRenderer.send('float-toggle', name),
  openFloat: (name) => ipcRenderer.send('float-open', name),
  closeFloat: (name) => ipcRenderer.send('float-close-named', name),
  onFloatOpen: (cb) => ipcRenderer.on('float-open', (_e, name, open) => cb(name, open)),

  // ...and from inside a floating window
  floatMinimize: () => ipcRenderer.send('float-minimize'),
  floatClose: () => ipcRenderer.send('float-close'),
  floatIsPinned: () => ipcRenderer.sendSync('float-is-pinned'),
  floatPin: (on) => ipcRenderer.send('float-pin', on),
  floatGetBounds: () => ipcRenderer.sendSync('float-get-bounds'),
  floatSetSize: (width, height) => ipcRenderer.send('float-set-size', { width, height }),

  // Mini quiz: main window publishes state and receives actions; mini window the reverse.
  sendQuizState: (state) => ipcRenderer.send('quiz-state', state),
  onQuizAction: (cb) => ipcRenderer.on('quiz-action', (_e, a) => cb(a)),
  getQuizState: () => ipcRenderer.sendSync('quiz-get-state'),
  onQuizState: (cb) => ipcRenderer.on('quiz-state', (_e, s) => cb(s)),
  sendQuizAction: (a) => ipcRenderer.send('quiz-action', a),
});
