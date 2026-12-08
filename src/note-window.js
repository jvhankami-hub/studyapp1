// Floating note windows.
//  - Main note window (note.html): one or more note panels side by side. "+" adds a panel.
//  - Separated note (note.html?id=…): one note in its own window. Closing it puts it back.
// Every panel has its own background colour. All windows share localStorage 'quickNotes'
// and stay in sync through 'storage' events.
const KEY = 'quickNotes';
const COLORS = ['default', 'yellow', 'green', 'blue', 'pink', 'purple', 'gray'];
const PANEL_W = 260; // how much the window grows per added panel
const app = window.studyApp;
const $ = (id) => document.getElementById(id);
const soloId = new URLSearchParams(location.search).get('id'); // set in a separated window
const winName = (id) => `note-${id}`;
const uid = () => crypto.randomUUID();

// ---------- Data ----------
function load() {
  let d;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!d || !Array.isArray(d.notes)) {
    // First run: bring over the old single quick note.
    let old = '';
    try { old = (JSON.parse(localStorage.getItem('quickNote')) || {}).text || ''; } catch {}
    d = { notes: [{ id: uid(), text: old, color: 'default', detached: false }] };
    localStorage.setItem(KEY, JSON.stringify(d));
  }
  return d;
}
let data = load();
function save() { localStorage.setItem(KEY, JSON.stringify(data)); }
const find = (id) => data.notes.find((n) => n.id === id);
const shown = () => (soloId ? data.notes.filter((n) => n.id === soloId) : data.notes.filter((n) => !n.detached));

// ---------- Window size helpers ----------
function grow(dx) {
  const b = app.floatGetBounds();
  app.floatSetSize(Math.max(240, b.width + dx), b.height);
}

// ---------- Panels ----------
const panelsBox = $('qn-panels');
const els = new Map(); // id -> { panel, text }

function makePanel(n) {
  const panel = document.createElement('div');
  panel.className = 'qn-panel';
  const bar = document.createElement('div');
  bar.className = 'qn-panel-bar';

  const colorBtn = document.createElement('button');
  colorBtn.className = 'qn-mini qn-color-btn';
  colorBtn.title = 'Background colour';
  const palette = document.createElement('div');
  palette.className = 'qn-palette';
  palette.hidden = true;
  COLORS.forEach((c) => {
    const sw = document.createElement('button');
    sw.className = 'qn-swatch';
    sw.dataset.color = c;
    sw.title = c[0].toUpperCase() + c.slice(1);
    sw.addEventListener('click', () => {
      find(n.id).color = c;
      save();
      palette.hidden = true;
      render();
    });
    palette.append(sw);
  });
  colorBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    document.querySelectorAll('.qn-palette').forEach((p) => { if (p !== palette) p.hidden = true; });
    palette.hidden = !palette.hidden;
  });
  bar.append(colorBtn, palette);

  if (!soloId) {
    const sep = document.createElement('button');
    sep.className = 'qn-mini';
    sep.textContent = '⧉';
    sep.title = 'Separate into its own window';
    sep.addEventListener('click', () => separate(n.id, panel.offsetWidth));
    const del = document.createElement('button');
    del.className = 'qn-mini qn-del';
    del.textContent = '×';
    del.title = 'Delete this note';
    let armed = null;
    del.addEventListener('click', () => {
      const note = find(n.id);
      if (note.text.trim() && !armed) { // ask once if there's something written
        del.classList.add('armed');
        del.textContent = 'Delete?';
        armed = setTimeout(() => { armed = null; del.classList.remove('armed'); del.textContent = '×'; }, 2500);
        return;
      }
      clearTimeout(armed);
      remove(n.id, panel.offsetWidth);
    });
    bar.append(sep, del);
  }

  const text = document.createElement('textarea');
  text.className = 'qn-text';
  text.spellcheck = false;
  text.placeholder = 'Write anything…';
  text.addEventListener('input', () => {
    const note = find(n.id);
    if (!note) return;
    note.text = text.value;
    save();
    if (soloId) renderTitle();
  });

  panel.append(bar, text);
  return { panel, text };
}

function render() {
  const list = shown();
  // Drop panels that are no longer here.
  for (const [id, e] of els) if (!list.some((n) => n.id === id)) { e.panel.remove(); els.delete(id); }
  list.forEach((n, i) => {
    let e = els.get(n.id);
    if (!e) {
      e = makePanel(n);
      els.set(n.id, e);
      e.text.value = n.text;
    }
    // Don't overwrite what's being typed right now.
    if (e.text.value !== n.text && !(document.activeElement === e.text && document.hasFocus())) e.text.value = n.text;
    e.panel.dataset.color = n.color || 'default';
    e.panel.querySelectorAll('.qn-swatch').forEach((s) => s.classList.toggle('is-on', s.dataset.color === (n.color || 'default')));
    e.panel.querySelectorAll('.qn-del').forEach((d) => { d.hidden = !soloId && list.length < 2 && !data.notes.some((x) => x.detached); });
    if (panelsBox.children[i] !== e.panel) panelsBox.insertBefore(e.panel, panelsBox.children[i] || null);
  });
  $('qn-empty').hidden = list.length > 0;
  if (soloId && list[0]) {
    document.body.classList.add('solo');
    document.body.dataset.color = list[0].color || 'default';
  }
  renderTitle();
}

function renderTitle() {
  if (soloId) {
    const n = find(soloId);
    const first = n ? n.text.split('\n').find((l) => l.trim()) : '';
    $('qn-title').textContent = first ? first.trim().slice(0, 40) : 'Note';
    document.title = $('qn-title').textContent;
  } else {
    const n = shown().length, away = data.notes.filter((x) => x.detached).length;
    $('qn-title').textContent = n > 1 ? `Notes · ${n}` : 'Note';
    $('qn-title').title = away ? `${away} more in separate windows` : '';
  }
}

// ---------- Actions ----------
function add() {
  const n = { id: uid(), text: '', color: 'default', detached: false };
  data.notes.push(n);
  save();
  if (shown().length > 1) grow(PANEL_W);
  render();
  const e = els.get(n.id);
  e.panel.classList.add('entering');
  e.text.focus();
}

function separate(id, width) {
  find(id).detached = true;
  save();
  if (shown().length) grow(-width);
  render();
  app.openFloat(winName(id));
}

function remove(id, width) {
  data.notes = data.notes.filter((n) => n.id !== id);
  save();
  if (shown().length) grow(-width);
  const e = els.get(id);
  if (e) {
    e.panel.classList.add('leaving');
    e.panel.addEventListener('animationend', render, { once: true });
  } else render();
}

// Separated window: put the note back into the main window and close this one.
function attachBack() {
  const n = find(soloId);
  if (n) { n.detached = false; save(); }
  app.floatClose();
}

// ---------- Header buttons ----------
$('qn-add').addEventListener('click', add);
if (soloId) {
  $('qn-add').hidden = true;
  $('qn-attach').hidden = false;
  $('qn-attach').addEventListener('click', attachBack);
  $('qn-close').title = 'Close (puts the note back into the main note window)';
  $('qn-close').addEventListener('click', attachBack);
} else {
  $('qn-close').addEventListener('click', () => app.floatClose());
}
$('qn-min').addEventListener('click', () => app.floatMinimize());

const pin = $('qn-pin');
function renderPin(on) {
  pin.classList.toggle('is-on', on);
  pin.title = on ? 'On top of other apps (click to unpin)' : 'Keep on top of other apps';
}
renderPin(app.floatIsPinned());
pin.addEventListener('click', () => {
  const on = !pin.classList.contains('is-on');
  app.floatPin(on);
  renderPin(on);
});

document.addEventListener('click', () => document.querySelectorAll('.qn-palette').forEach((p) => { p.hidden = true; }));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelectorAll('.qn-palette').forEach((p) => { p.hidden = true; });
  if (!soloId && e.ctrlKey && e.key.toLowerCase() === 't') { e.preventDefault(); add(); }
});

// ---------- Sync with other windows ----------
window.addEventListener('storage', (e) => {
  if (e.key === 'theme') document.documentElement.dataset.theme = e.newValue || 'light';
  if (e.key !== KEY) return;
  data = load();
  if (soloId) {
    const n = find(soloId);
    if (!n || !n.detached) { app.floatClose(); return; } // deleted or put back elsewhere
  }
  render();
});

// ---------- Start ----------
if (soloId) {
  const n = find(soloId);
  if (!n) app.floatClose();
  else if (!n.detached) { n.detached = true; save(); }
}
render();
(els.values().next().value || {}).text?.focus();
// Opening the main note also brings back the notes that were separated last time.
if (!soloId) data.notes.filter((n) => n.detached).forEach((n) => app.openFloat(winName(n.id)));
