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

// Calendar lives in calendar.js.
