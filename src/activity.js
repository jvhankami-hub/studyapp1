// Daily study activity: active study time, sessions, questions and cards answered.
// Powers the Today stats and the day streak. Stored in activity.json.
const Activity = (() => {
  const store = Store.open('activity', { days: {} });
  const blank = () => ({ ms: 0, sessions: 0, questions: 0, correct: 0, cards: 0, focus: 0 });
  const day = (k = Day.key()) => (store.data.days[k] ??= blank());
  const IDLE = 3 * 60000; // gaps longer than this don't count as study time
  let last = 0;

  // Time between answers counts as study time (capped), plus a little for the first one.
  function addTime() {
    const now = Date.now();
    day().ms += last && now - last < IDLE ? now - last : 20000;
    last = now;
  }

  const active = (d) => !!d && (d.questions || d.cards || d.focus);

  return {
    answer(ok) { addTime(); const d = day(); d.questions++; if (ok) d.correct++; store.save(); },
    card() { addTime(); day().cards++; store.save(); },
    session() { day().sessions++; last = 0; store.save(); },
    focus(ms) { const d = day(); d.focus++; d.sessions++; d.ms += ms; store.save(); },
    get: (k = Day.key()) => store.data.days[k] || blank(),
    streak() {
      let k = Day.key();
      if (!active(store.data.days[k])) k = Day.add(k, -1); // today not started yet doesn't break it
      let n = 0;
      while (active(store.data.days[k])) { n++; k = Day.add(k, -1); }
      return n;
    },
    onChange: (fn) => store.onChange(fn),
  };
})();
