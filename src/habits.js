// Habits on the Today page: check off daily, see a per-habit streak and the last 7 days.
// Saved in habits.json as { habits: [{id, name}], log: { 'YYYY-MM-DD': [habitId, ...] } }.
(() => {
  const store = Store.open('habits', { habits: [], log: {} });
  const $ = (id) => document.getElementById(id);
  const list = $('habit-list'), form = $('habit-form'), input = $('habit-input'), manage = $('habit-manage');
  let editing = false;

  const doneOn = (k, id) => (store.data.log[k] || []).includes(id);
  function toggle(id) {
    const k = Day.key();
    const day = store.data.log[k] || [];
    store.data.log[k] = day.includes(id) ? day.filter((x) => x !== id) : [...day, id];
    store.save();
  }
  function streak(id) {
    let k = Day.key();
    if (!doneOn(k, id)) k = Day.add(k, -1);
    let n = 0;
    while (doneOn(k, id)) { n++; k = Day.add(k, -1); }
    return n;
  }

  function render() {
    const today = Day.key();
    list.innerHTML = '';
    store.data.habits.forEach((h) => {
      const li = el('li', 'habit task' + (doneOn(today, h.id) ? ' is-done' : ''));
      const check = el('button', 'check');
      check.setAttribute('aria-label', 'Done today');
      check.addEventListener('click', () => { toggle(h.id); render(); });
      const name = el('span', 'task-text', h.name);
      const week = el('span', 'habit-week');
      for (let i = 6; i >= 0; i--) {
        const k = Day.add(today, -i);
        const dot = el('i', doneOn(k, h.id) ? 'on' : '');
        dot.title = Day.parse(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
        week.append(dot);
      }
      const s = streak(h.id);
      li.append(check, name, week, el('span', 'habit-streak', s ? `${s}d` : ''));
      if (editing) {
        const del = el('button', 'task-del', '×');
        del.title = 'Delete habit';
        del.style.opacity = 1;
        del.addEventListener('click', () => {
          store.data.habits = store.data.habits.filter((x) => x.id !== h.id);
          store.save();
          animateOut(li, render);
        });
        li.append(del);
      }
      list.append(li);
    });
    $('habit-empty').hidden = store.data.habits.length > 0 || editing;
    form.hidden = !editing;
    manage.textContent = editing ? 'Done' : store.data.habits.length ? 'Edit' : 'Add';
  }

  manage.addEventListener('click', () => {
    editing = !editing;
    render();
    if (editing) input.focus();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    store.data.habits.push({ id: uid(), name, createdAt: Date.now() });
    store.save();
    input.value = '';
    render();
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { editing = false; render(); } });

  document.querySelectorAll('.nav-item[data-view="today"]').forEach((b) => b.addEventListener('click', render));
  render();
  window.Habits = { doneToday: () => store.data.habits.filter((h) => doneOn(Day.key(), h.id)).length, count: () => store.data.habits.length };
})();
