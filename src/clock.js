// Shared timer + stopwatch state, used by the Timer page and the mini timer window.
// Everything is stored as timestamps in localStorage, so the time stays right across
// page switches, windows and restarts. Windows stay in sync through 'storage' events.
const Clock = (() => {
  const KEY = 'clock';
  const PRESETS = { focus: 25, short: 5, long: 15 };
  const today = () => new Date().toISOString().slice(0, 10);

  const fresh = () => ({
    mode: 'timer',
    timer: { preset: 'focus', custom: 30, duration: PRESETS.focus * 60000, startedAt: null, elapsed: 0, doneAt: null },
    stopwatch: { startedAt: null, elapsed: 0, laps: [] },
    focusDone: { day: today(), count: 0 },
  });

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.timer && s.stopwatch) return s;
    } catch {}
    return fresh();
  }

  let state = load();
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(state));
  function save() {
    localStorage.setItem(KEY, JSON.stringify(state));
    emit();
  }
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) { state = load(); emit(); }
  });

  // ---------- Timer ----------
  const tElapsed = (t = state.timer) => t.elapsed + (t.startedAt ? Date.now() - t.startedAt : 0);
  const remaining = () => Math.max(0, state.timer.duration - tElapsed());
  const timerRunning = () => !!state.timer.startedAt;

  function setDuration(preset, minutes) {
    const t = state.timer;
    Object.assign(t, { preset, duration: Math.round(minutes * 60000), startedAt: null, elapsed: 0, doneAt: null });
  }

  const actions = {
    setMode(mode) { state.mode = mode; save(); },

    setPreset(preset) {
      setDuration(preset, preset === 'custom' ? state.timer.custom : PRESETS[preset]);
      save();
    },
    setCustom(minutes) {
      const m = Math.min(600, Math.max(1, Number(minutes) || state.timer.custom));
      state.timer.custom = m;
      setDuration('custom', m);
      save();
    },
    timerToggle() {
      const t = state.timer;
      if (t.startedAt) { t.elapsed = tElapsed(); t.startedAt = null; }
      else {
        if (remaining() <= 0) { t.elapsed = 0; t.doneAt = null; }
        t.startedAt = Date.now();
      }
      save();
    },
    timerReset() {
      Object.assign(state.timer, { startedAt: null, elapsed: 0, doneAt: null });
      save();
    },
    addMinute() {
      state.timer.duration += 60000;
      state.timer.doneAt = null;
      save();
    },

    // Called by the main window when the countdown reaches zero.
    // Returns what finished, or null if nothing did (or another window already handled it).
    checkDone() {
      const t = state.timer;
      if (!t.startedAt || remaining() > 0) return null;
      const finished = t.preset;
      t.elapsed = t.duration;
      t.startedAt = null;
      t.doneAt = Date.now();
      if (finished === 'focus') {
        if (state.focusDone.day !== today()) state.focusDone = { day: today(), count: 0 };
        state.focusDone.count++;
        // Line up the break: a long one after every 4th focus session.
        const next = state.focusDone.count % 4 === 0 ? 'long' : 'short';
        setDuration(next, PRESETS[next]);
      } else if (finished !== 'custom') {
        setDuration('focus', PRESETS.focus); // break over, focus is next
      }
      t.doneAt = Date.now();
      t.lastDone = finished;
      save();
      return finished;
    },

    // ---------- Stopwatch ----------
    swToggle() {
      const s = state.stopwatch;
      if (s.startedAt) { s.elapsed = swElapsed(); s.startedAt = null; }
      else s.startedAt = Date.now();
      save();
    },
    swLap() {
      if (!state.stopwatch.startedAt) return;
      state.stopwatch.laps.unshift(swElapsed());
      save();
    },
    swReset() {
      state.stopwatch = { startedAt: null, elapsed: 0, laps: [] };
      save();
    },
  };

  const swElapsed = () => state.stopwatch.elapsed + (state.stopwatch.startedAt ? Date.now() - state.stopwatch.startedAt : 0);

  // mm:ss (or h:mm:ss); stopwatch adds hundredths.
  function fmt(ms, { hundredths = false, ceil = false } = {}) {
    const totalS = ceil ? Math.ceil(ms / 1000) : Math.floor(ms / 1000);
    const h = Math.floor(totalS / 3600), m = Math.floor((totalS % 3600) / 60), s = totalS % 60;
    const pad = (n) => String(n).padStart(2, '0');
    let out = h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
    if (hundredths) out += '.' + pad(Math.floor((ms % 1000) / 10));
    return out;
  }

  const LABELS = { focus: 'Focus', short: 'Short break', long: 'Long break', custom: 'Custom' };

  return {
    ...actions,
    get state() { return state; },
    subscribe: (fn) => listeners.add(fn),
    remaining,
    timerRunning,
    swElapsed,
    swRunning: () => !!state.stopwatch.startedAt,
    progress: () => (state.timer.duration ? 1 - remaining() / state.timer.duration : 0),
    focusCount: () => (state.focusDone.day === today() ? state.focusDone.count : 0),
    fmt,
    LABELS,
    PRESETS,
  };
})();
