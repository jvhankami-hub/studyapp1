// ---------- View switching ----------
const navItems = document.querySelectorAll('.nav-item[data-view]');
const views = document.querySelectorAll('.view');

// navName lets a sub-page (like a single subject) keep its parent highlighted.
function showView(name, navName = name) {
  navItems.forEach((b) => b.classList.toggle('is-active', b.dataset.view === navName));
  views.forEach((v) => v.classList.toggle('is-active', v.dataset.view === name));
}

navItems.forEach((btn) => btn.addEventListener('click', () => showView(btn.dataset.view)));

// ---------- Theme ----------
const root = document.documentElement;
const themeButtons = document.querySelectorAll('#theme-toggle .mode');

function markTheme(name) {
  themeButtons.forEach((b) => b.classList.toggle('is-active', b.dataset.theme === name));
}

function setTheme(name) {
  if (root.dataset.theme === name) return;
  root.classList.add('theme-fade');
  root.dataset.theme = name;
  localStorage.setItem('theme', name);
  window.studyApp?.setTheme(name);
  markTheme(name);
  setTimeout(() => root.classList.remove('theme-fade'), 350);
}

themeButtons.forEach((b) => b.addEventListener('click', () => setTheme(b.dataset.theme)));
markTheme(root.dataset.theme);

// ---------- Today header ----------
const now = new Date();
document.getElementById('today-date').textContent = now.toLocaleDateString(undefined, {
  weekday: 'long', month: 'long', day: 'numeric',
});

const hour = now.getHours();
document.getElementById('greeting').textContent =
  hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

// ---------- Calendar (current month, Monday first) ----------
function renderCalendar(year, month) {
  const grid = document.getElementById('cal-grid');
  const title = document.getElementById('cal-title');
  title.textContent = new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // Monday = 0
  const start = new Date(year, month, 1 - offset);

  grid.innerHTML = '';
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const cell = document.createElement('div');
    cell.className = 'cal-day';
    if (d.getMonth() !== month) cell.classList.add('other');
    if (d.toDateString() === now.toDateString()) cell.classList.add('today');
    const num = document.createElement('span');
    num.textContent = d.getDate();
    cell.appendChild(num);
    grid.appendChild(cell);
  }
}

renderCalendar(now.getFullYear(), now.getMonth());
