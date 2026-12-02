// ---------- Calendar: exams, due dates and study sessions ----------
// Uses globals: el, uid, subjects (subjects.js), showView (renderer.js).
//
// Event: { id, title, date: 'YYYY-MM-DD', time: 'HH:MM' | '', type, subjectId, notes }
// Saved to events.json in the data folder (see storage.js), separate from subjects.

(() => {
const EVENT_TYPES = {
  exam: 'Exam',
  assignment: 'Assignment',
  study: 'Study',
  other: 'Other',
};

// Dates are kept as local 'YYYY-MM-DD' strings so time zones can't shift a day.
const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const todayKey = () => dateKey(new Date());

function loadEvents() {
  try {
    const v = JSON.parse(window.studyApp.loadEvents());
    if (!Array.isArray(v)) return [];
    return v.filter((e) => e && e.id && /^\d{4}-\d{2}-\d{2}$/.test(e.date)).map((e) => ({
      title: '', time: '', type: 'other', subjectId: '', notes: '', ...e,
    }));
  } catch {
    return [];
  }
}

let events = loadEvents();
let eventsTimer = null;

function saveEvents() {
  clearTimeout(eventsTimer);
  eventsTimer = setTimeout(() => {
    eventsTimer = null;
    window.studyApp.saveEvents(JSON.stringify(events));
  }, 300);
}

window.addEventListener('beforeunload', () => {
  if (eventsTimer === null) return;
  clearTimeout(eventsTimer);
  window.studyApp.saveEventsSync(JSON.stringify(events));
});

// Sorted by date; within a day exams first, then assignments, study, other; then by time.
const TYPE_ORDER = Object.keys(EVENT_TYPES);
const byWhen = (a, b) =>
  a.date.localeCompare(b.date) ||
  TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
  (a.time || '').localeCompare(b.time || '');
const eventsOn = (key) => events.filter((e) => e.date === key).sort(byWhen);
const subjectOf = (e) => subjects.find((s) => s.id === e.subjectId);

// 14:30 → "2:30 PM" (or 24h, following the system locale).
function formatTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

// Compact time for calendar chips: 09:30 → "9:30a", 14:00 → "2p".
function shortTime(t) {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + pad(m) : ''}${h < 12 ? 'a' : 'p'}`;
}

// ---------- Month grid ----------
const calGrid = document.getElementById('cal-grid');
const calTitle = document.getElementById('cal-title');
let shown = (() => { const d = new Date(); return { year: d.getFullYear(), month: d.getMonth() }; })();
const MAX_IN_CELL = 3;

function renderCalendar() {
  const { year, month } = shown;
  calTitle.textContent = new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const offset = (new Date(year, month, 1).getDay() + 6) % 7; // Monday = 0
  const today = todayKey();
  calGrid.innerHTML = '';

  for (let i = 0; i < 42; i++) {
    const d = new Date(year, month, 1 - offset + i);
    const key = dateKey(d);
    const cell = el('div', 'cal-day');
    if (d.getMonth() !== month) cell.classList.add('other');
    if (key === today) cell.classList.add('today');
    if (key < today) cell.classList.add('past');
    cell.append(el('span', 'cal-num', d.getDate()));

    const list = eventsOn(key);
    list.slice(0, list.length > MAX_IN_CELL ? MAX_IN_CELL - 1 : MAX_IN_CELL).forEach((e) => cell.append(eventChip(e)));
    if (list.length > MAX_IN_CELL) {
      const more = el('button', 'cal-more', `+${list.length - (MAX_IN_CELL - 1)} more`);
      more.addEventListener('click', (ev) => { ev.stopPropagation(); showDay(cell, list); });
      cell.append(more);
    }

    cell.addEventListener('click', () => openEditor(null, key));
    calGrid.appendChild(cell);
  }
}

function eventChip(e) {
  const chip = el('button', `cal-event type-${e.type}`);
  const subject = subjectOf(e);
  if (e.time) chip.append(el('span', 'cal-event-time', shortTime(e.time)));
  chip.append(el('span', 'cal-event-title', e.title || '(untitled)'));
  chip.title = [e.title, formatTime(e.time), EVENT_TYPES[e.type], subject?.name, e.notes].filter(Boolean).join(' · ');
  chip.addEventListener('click', (ev) => { ev.stopPropagation(); openEditor(e); });
  return chip;
}

// "+N more": expand the day in place to show all of its events.
function showDay(cell, list) {
  cell.querySelectorAll('.cal-event, .cal-more').forEach((n) => n.remove());
  cell.classList.add('expanded');
  list.forEach((e) => cell.append(eventChip(e)));
}

function goMonth(delta) {
  const d = new Date(shown.year, shown.month + delta, 1);
  shown = { year: d.getFullYear(), month: d.getMonth() };
  renderCalendar();
}

document.getElementById('cal-prev').addEventListener('click', () => goMonth(-1));
document.getElementById('cal-next').addEventListener('click', () => goMonth(1));
document.getElementById('cal-today').addEventListener('click', () => {
  const d = new Date();
  shown = { year: d.getFullYear(), month: d.getMonth() };
  renderCalendar();
});
document.getElementById('cal-add').addEventListener('click', () => openEditor(null, defaultNewDate()));

// New events from the toolbar land on today if this month is shown, else the 1st.
function defaultNewDate() {
  const now = new Date();
  if (now.getFullYear() === shown.year && now.getMonth() === shown.month) return dateKey(now);
  return dateKey(new Date(shown.year, shown.month, 1));
}

// ←/→ change month while the calendar is open (not while typing or in the editor).
document.addEventListener('keydown', (e) => {
  if (!document.querySelector('.view[data-view="calendar"].is-active') || dialog.open) return;
  if (e.target.closest('input, textarea, select')) return;
  if (e.key === 'ArrowLeft') goMonth(-1);
  if (e.key === 'ArrowRight') goMonth(1);
});

// ---------- Event editor ----------
const dialog = document.getElementById('cal-dialog');
const form = document.getElementById('cal-form');
const f = {
  heading: document.getElementById('cal-dialog-title'),
  title: document.getElementById('ev-title'),
  date: document.getElementById('ev-date'),
  time: document.getElementById('ev-time'),
  type: document.getElementById('ev-type'),
  subject: document.getElementById('ev-subject'),
  notes: document.getElementById('ev-notes'),
  del: document.getElementById('ev-delete'),
};
let editing = null; // event being edited, or null for a new one
let chosenType = 'exam';

function setType(t) {
  chosenType = t;
  f.type.querySelectorAll('.mode').forEach((b) => b.classList.toggle('is-active', b.dataset.type === t));
}
f.type.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => setType(b.dataset.type)));

function fillSubjects(selectedId) {
  f.subject.innerHTML = '';
  f.subject.append(new Option('None', ''));
  subjects.forEach((s) => f.subject.append(new Option(s.name || 'Untitled subject', s.id)));
  // Keep a deleted subject's link visible rather than silently dropping it.
  if (selectedId && !subjects.some((s) => s.id === selectedId)) f.subject.append(new Option('(deleted subject)', selectedId));
  f.subject.value = selectedId || '';
}

function openEditor(e, date) {
  editing = e;
  f.heading.textContent = e ? 'Edit event' : 'New event';
  f.title.value = e?.title || '';
  f.date.value = e?.date || date || todayKey();
  f.time.value = e?.time || '';
  f.notes.value = e?.notes || '';
  setType(e?.type || 'exam');
  fillSubjects(e?.subjectId);
  f.del.hidden = !e;
  resetDelete();
  dialog.showModal();
  f.title.focus();
}

function closeEditor() {
  dialog.close();
  editing = null;
}

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const title = f.title.value.trim();
  if (!title || !f.date.value) return;
  const data = { title, date: f.date.value, time: f.time.value, type: chosenType, subjectId: f.subject.value, notes: f.notes.value.trim() };
  if (editing) Object.assign(editing, data);
  else events.push({ id: uid(), ...data });
  saveEvents();
  // Jump to the event's month so it's visible after saving.
  const d = parseKey(data.date);
  shown = { year: d.getFullYear(), month: d.getMonth() };
  closeEditor();
  refreshCalendar();
});

document.getElementById('ev-cancel').addEventListener('click', closeEditor);
// Clicking the dimmed backdrop closes the editor.
dialog.addEventListener('click', (ev) => { if (ev.target === dialog) closeEditor(); });

// Delete needs a second click to confirm.
let deleteTimer = null;
function resetDelete() {
  clearTimeout(deleteTimer);
  f.del.classList.remove('armed');
  f.del.textContent = 'Delete';
}
f.del.addEventListener('click', () => {
  if (!f.del.classList.contains('armed')) {
    f.del.classList.add('armed');
    f.del.textContent = 'Delete?';
    deleteTimer = setTimeout(resetDelete, 2500);
    return;
  }
  events = events.filter((x) => x !== editing);
  saveEvents();
  closeEditor();
  refreshCalendar();
});

// ---------- Today page: "Coming up" ----------
const upcomingList = document.getElementById('upcoming');
const upcomingEmpty = document.getElementById('upcoming-empty');
const UPCOMING_MAX = 6;

function relativeDay(key) {
  const days = Math.round((parseKey(key) - parseKey(todayKey())) / 86400000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return parseKey(key).toLocaleDateString(undefined, { weekday: 'short' });
  return parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function countdown(key) {
  const days = Math.round((parseKey(key) - parseKey(todayKey())) / 86400000);
  return days <= 1 ? '' : `in ${days} days`;
}

function renderUpcoming() {
  const today = todayKey();
  const next = events.filter((e) => e.date >= today).sort(byWhen).slice(0, UPCOMING_MAX);
  upcomingList.innerHTML = '';
  upcomingEmpty.hidden = next.length > 0;
  next.forEach((e) => {
    const li = el('li', `upcoming-item type-${e.type}`);
    const subject = subjectOf(e);
    const body = el('span', 'upcoming-body');
    body.append(el('span', 'upcoming-title', e.title));
    const meta = [EVENT_TYPES[e.type], subject?.name, formatTime(e.time), countdown(e.date)].filter(Boolean).join(' · ');
    body.append(el('span', 'upcoming-meta', meta));
    li.append(el('span', 'when', relativeDay(e.date)), body);
    li.addEventListener('click', () => {
      const d = parseKey(e.date);
      shown = { year: d.getFullYear(), month: d.getMonth() };
      renderCalendar();
      showView('calendar');
      openEditor(e);
    });
    upcomingList.appendChild(li);
  });
}

document.getElementById('upcoming-add').addEventListener('click', () => {
  showView('calendar');
  openEditor(null, todayKey());
});

function refreshCalendar() {
  renderCalendar();
  renderUpcoming();
}

// Re-render when switching to Calendar/Today (picks up renamed subjects and a new day).
document.querySelectorAll('.nav-item[data-view="calendar"], .nav-item[data-view="today"]').forEach((b) =>
  b.addEventListener('click', refreshCalendar));

refreshCalendar();

// Read-only access for reminders (dashboard.js).
window.Calendar = { events: () => events.slice() };
})();
