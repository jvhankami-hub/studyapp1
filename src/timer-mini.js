// Mini timer / stopwatch window. Shares state with the Timer page through clock.js;
// the main window plays the alarm, so this one only shows and controls.
(() => {
  const $ = (id) => document.getElementById(id);
  const app = window.studyApp;
  const mini = $('mini');
  const display = $('tm-display'), bar = $('tm-bar'), label = $('tm-label');
  const start = $('tm-start'), second = $('tm-second'), modeBtn = $('tm-mode');

  const isTimer = () => Clock.state.mode === 'timer';

  modeBtn.addEventListener('click', () => Clock.setMode(isTimer() ? 'stopwatch' : 'timer'));
  start.addEventListener('click', () => (isTimer() ? Clock.timerToggle() : Clock.swToggle()));
  second.addEventListener('click', () => {
    if (isTimer()) Clock.timerReset();
    else if (Clock.swRunning()) Clock.swLap();
    else Clock.swReset();
  });

  function renderStatic() {
    const s = Clock.state;
    mini.classList.toggle('is-sw', !isTimer());
    modeBtn.textContent = isTimer() ? 'Timer' : 'Stopwatch';
    if (isTimer()) {
      label.textContent = Clock.LABELS[s.timer.preset];
      start.textContent = Clock.timerRunning() ? 'Pause' : Clock.remaining() <= 0 ? 'Restart' : s.timer.elapsed ? 'Resume' : 'Start';
      second.textContent = 'Reset';
    } else {
      const n = s.stopwatch.laps.length;
      label.textContent = n ? `Lap ${n} · ${Clock.fmt(s.stopwatch.laps[0], { hundredths: true })}` : '';
      start.textContent = Clock.swRunning() ? 'Pause' : s.stopwatch.elapsed ? 'Resume' : 'Start';
      second.textContent = Clock.swRunning() ? 'Lap' : 'Reset';
    }
    mini.classList.toggle('is-done', isTimer() && !!s.timer.doneAt);
    tick();
  }

  function tick() {
    if (isTimer()) {
      display.textContent = Clock.fmt(Clock.remaining(), { ceil: true });
      bar.style.width = `${Clock.progress() * 100}%`;
    } else {
      display.textContent = Clock.fmt(Clock.swElapsed(), { hundredths: true });
    }
  }

  Clock.subscribe(renderStatic);
  renderStatic();
  (function loop() {
    tick();
    setTimeout(loop, !isTimer() && Clock.swRunning() ? 30 : 200);
  })();

  // Digits scale with the window size.
  const fit = () => {
    const chars = display.textContent.length || 5;
    const size = Math.min(window.innerHeight * 0.36, (window.innerWidth - 24) / (chars * 0.62));
    display.style.fontSize = `${Math.max(18, size)}px`;
  };
  window.addEventListener('resize', fit);
  Clock.subscribe(fit);
  fit();

  // Space toggles start/pause.
  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); start.click(); }
  });

  // ---------- Window controls (same as the mini quiz) ----------
  const pin = $('mini-pin');
  const renderPin = (on) => pin.classList.toggle('is-on', on);
  renderPin(app.floatIsPinned());
  pin.addEventListener('click', () => {
    const on = !pin.classList.contains('is-on');
    app.floatPin(on);
    renderPin(on);
  });
  $('mini-min').addEventListener('click', () => app.floatMinimize());
  $('mini-close').addEventListener('click', () => app.floatClose());

  const bg = $('mini-bg');
  const setSolid = (on) => { mini.classList.toggle('solid', on); bg.classList.toggle('is-on', on); localStorage.setItem('timerMiniSolid', on ? '1' : ''); };
  setSolid(!!localStorage.getItem('timerMiniSolid'));
  bg.addEventListener('click', () => setSolid(!mini.classList.contains('solid')));

  const grip = $('mini-grip');
  grip.addEventListener('pointerdown', (e) => {
    const b = app.floatGetBounds();
    const sx = e.screenX, sy = e.screenY;
    grip.setPointerCapture(e.pointerId);
    const move = (ev) => app.floatSetSize(b.width + ev.screenX - sx, b.height + ev.screenY - sy);
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', move), { once: true });
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'theme') document.documentElement.dataset.theme = e.newValue || 'light';
  });
})();
