// "Pop-up note" button on the Notes page (and Ctrl+Shift+N) opens/closes the floating note window.
// The note itself lives in its own window (note.html) so it can float over other apps.
(() => {
  const btn = document.getElementById('qn-toggle');
  btn.addEventListener('click', () => window.studyApp.toggleFloat('note'));
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'n') {
      e.preventDefault();
      window.studyApp.toggleFloat('note');
    }
  });
  window.studyApp.onFloatOpen((name, open) => { if (name === 'note') btn.classList.toggle('is-on', open); });
})();
