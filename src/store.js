// Small persistence helper for the newer sections. Each store is one JSON file in the
// app's data folder (see DOC_STORES in main.js), written safely by storage.js.
//   const notes = Store.open('notes', { notes: [] });
//   notes.data.notes.push(...); notes.save();
const Store = (() => {
  const open = (name, fallback) => {
    let data;
    try {
      const raw = window.studyApp.loadStore(name);
      data = raw ? JSON.parse(raw) : null;
    } catch { data = null; }
    // Fill in any fields added since the file was written (keeps old data intact).
    data = data && typeof data === 'object' ? { ...structuredClone(fallback), ...data } : structuredClone(fallback);

    let timer = null;
    const listeners = new Set();
    const store = {
      get data() { return data; },
      save() {
        listeners.forEach((fn) => fn(data));
        clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          window.studyApp.saveStore(name, JSON.stringify(data)).then((ok) => setSaveError(name, !ok));
        }, 300);
      },
      flush() {
        if (!timer) return;
        clearTimeout(timer);
        timer = null;
        setSaveError(name, !window.studyApp.saveStoreSync(name, JSON.stringify(data)));
      },
      onChange: (fn) => listeners.add(fn),
    };
    window.addEventListener('beforeunload', () => store.flush());
    return store;
  };

  // Reuse the sidebar's "couldn't save" notice.
  const failing = new Set();
  function setSaveError(name, bad) {
    bad ? failing.add(name) : failing.delete(name);
    const el = document.getElementById('save-status');
    if (el && failing.size) el.hidden = false;
  }

  return { open };
})();

// Shared date helpers (local time, YYYY-MM-DD).
const Day = {
  key: (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  parse: (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); },
  add: (k, n) => { const d = Day.parse(k); d.setDate(d.getDate() + n); return Day.key(d); },
};
