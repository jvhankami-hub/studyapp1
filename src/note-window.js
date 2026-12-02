// The floating note window. Text is shared with the app through localStorage.
const KEY = 'quickNote';
const text = document.getElementById('qn-text');
const pin = document.getElementById('qn-pin');

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
text.value = load().text || '';
text.focus();

text.addEventListener('input', () => {
  localStorage.setItem(KEY, JSON.stringify({ ...load(), text: text.value }));
});

function renderPin(on) {
  pin.classList.toggle('is-on', on);
  pin.title = on ? 'On top of other apps (click to unpin)' : 'Keep on top of other apps';
}
renderPin(window.studyApp.floatIsPinned());
pin.addEventListener('click', () => {
  const on = !pin.classList.contains('is-on');
  window.studyApp.floatPin(on);
  renderPin(on);
});

document.getElementById('qn-min').addEventListener('click', () => window.studyApp.floatMinimize());
document.getElementById('qn-close').addEventListener('click', () => window.studyApp.floatClose());

// Follow theme changes made in the main window.
window.addEventListener('storage', (e) => {
  if (e.key === 'theme') document.documentElement.dataset.theme = e.newValue || 'light';
});
