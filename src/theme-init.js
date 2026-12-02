// Runs in <head> before first paint so the saved theme never flashes.
document.documentElement.dataset.theme = localStorage.getItem('theme') || 'light';
window.studyApp?.setTheme(document.documentElement.dataset.theme);
