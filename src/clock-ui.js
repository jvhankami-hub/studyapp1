// Timer page (main window): timer, stopwatch, alarm, sidebar readout and pop-out.
// State and actions live in clock.js (shared with the mini timer window).
(() => {
  const $ = (id) => document.getElementById(id);
  const modeBtns = document.querySelectorAll('#clock-mode .mode');
  const presetBtns = document.querySelectorAll('#timer-presets .mode');
  const timerPane = $('timer-pane'), swPane = $('sw-pane');
  const tDisplay = $('timer-display'), tBar = $('timer-bar'), tSub = $('timer-sub');
  const tStart = $('timer-start'), customRow = $('timer-custom-row'), customIn = $('timer-custom');
  const swDisplay = $('sw-display'), swStart = $('sw-start'), swLaps = $('sw-laps');
  const navClock = $('nav-clock');
  const popout = $('clock-popout');

  modeBtns.forEach((b) => b.addEventListener('click', () => Clock.setMode(b.dataset.mode)));
  presetBtns.forEach((b) => b.addEventListener('click', () => Clock.setPreset(b.dataset.preset)));
  customIn.addEventListener('change', () => Clock.setCustom(customIn.value));
  tStart.addEventListener('click', () => Clock.timerToggle());
  $('timer-reset').addEventListener('click', () => Clock.timerReset());
  $('timer-plus').addEventListener('click', () => Clock.addMinute());
  swStart.addEventListener('click', () => Clock.swToggle());
  $('sw-lap').addEventListener('click', () => Clock.swLap());
  $('sw-reset').addEventListener('click', () => Clock.swReset());

  popout.addEventListener('click', () => window.studyApp.openFloat('timer'));
  window.studyApp.onFloatOpen((name, open) => { if (name === 'timer') popout.classList.toggle('is-on', open); });

  // Things that only change when the state changes.
  function renderStatic() {
    const s = Clock.state;
    modeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === s.mode));
    timerPane.hidden = s.mode !== 'timer';
    swPane.hidden = s.mode !== 'stopwatch';

    presetBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.preset === s.timer.preset));
    customRow.hidden = s.timer.preset !== 'custom';
    if (document.activeElement !== customIn) customIn.value = s.timer.custom;
    tStart.textContent = Clock.timerRunning() ? 'Pause' : Clock.remaining() <= 0 ? 'Restart' : Clock.state.timer.elapsed ? 'Resume' : 'Start';

    const n = Clock.focusCount();
    const done = s.timer.doneAt && s.timer.lastDone;
    tSub.textContent = !done ? `${n} focus session${n === 1 ? '' : 's'} today`
      : done === 'focus' ? `Focus session done · ${Clock.LABELS[s.timer.preset].toLowerCase()} is up next`
      : done === 'custom' ? "Time's up"
      : 'Break over. Ready to focus?';

    swStart.textContent = Clock.swRunning() ? 'Pause' : s.stopwatch.elapsed ? 'Resume' : 'Start';
    swLaps.innerHTML = '';
    const laps = s.stopwatch.laps;
    laps.forEach((t, i) => {
      const li = document.createElement('li');
      const prev = laps[i + 1] || 0;
      li.innerHTML = '';
      const a = document.createElement('span'); a.textContent = `Lap ${laps.length - i}`;
      const b = document.createElement('span'); b.className = 'lap-split'; b.textContent = '+' + Clock.fmt(t - prev, { hundredths: true });
      const c = document.createElement('span'); c.textContent = Clock.fmt(t, { hundredths: true });
      li.append(a, b, c);
      swLaps.appendChild(li);
    });
    tick();
  }

  // Things that change every frame.
  function tick() {
    tDisplay.textContent = Clock.fmt(Clock.remaining(), { ceil: true });
    tBar.style.width = `${Clock.progress() * 100}%`;
    swDisplay.textContent = Clock.fmt(Clock.swElapsed(), { hundredths: true });

    // Sidebar readout while something is running.
    navClock.textContent = Clock.timerRunning()
      ? Clock.fmt(Clock.remaining(), { ceil: true })
      : Clock.swRunning() ? Clock.fmt(Clock.swElapsed()) : '';

    const finished = Clock.checkDone();
    if (finished) {
      alarm(finished);
      if (finished === 'focus') Activity.focus(Clock.PRESETS.focus * 60000);
    }
    document.title = Clock.timerRunning() ? `${Clock.fmt(Clock.remaining(), { ceil: true })} · Study` : 'Study';
  }

  // Three soft beeps + a Windows notification.
  function alarm(finished) {
    try {
      const ctx = new AudioContext();
      [0, 0.35, 0.7].forEach((t) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.25);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + t);
        o.stop(ctx.currentTime + t + 0.3);
      });
      setTimeout(() => ctx.close(), 1500);
    } catch {}
    const body = finished === 'focus' ? 'Focus session done. Time for a break.' : `${Clock.LABELS[finished]} is over.`;
    try { new Notification('Timer finished', { body, silent: true }); } catch {}
  }

  Clock.subscribe(renderStatic);
  renderStatic();
  // Smooth enough for hundredths, cheap when idle.
  // setTimeout (not requestAnimationFrame) so the alarm still fires while the app is minimized.
  (function loop() {
    tick();
    setTimeout(loop, document.hidden ? 1000 : Clock.swRunning() ? 30 : 200);
  })();
})();
