// Nutrition: log food per day and meal, track calories + protein/carbs/fat against daily targets.
// Entries and remembered foods are in food.json; targets in profile.json (Profile.data.macros).
const Nutrition = (() => {
  const store = Store.open('food', { entries: [], foods: [] });
  const $ = (id) => document.getElementById(id);
  const MEALS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };
  const MACROS = [
    { key: 'protein', label: 'Protein', kcal: 4 },
    { key: 'carbs', label: 'Carbs', kcal: 4 },
    { key: 'fat', label: 'Fat', kcal: 9 },
  ];
  const round = (n) => Math.round(n);
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 ? n : 0; };

  let day = Day.key();
  let editingId = null;

  const targets = () => {
    const m = Profile.data.macros;
    const kcal = m.kcal || round(m.protein * 4 + m.carbs * 4 + m.fat * 9);
    return { ...m, kcal };
  };
  const entriesOn = (k) => store.data.entries.filter((e) => e.date === k);
  function totals(k) {
    const t = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    entriesOn(k).forEach((e) => { t.kcal += e.kcal; t.protein += e.protein; t.carbs += e.carbs; t.fat += e.fat; });
    return t;
  }

  // ---------- Date nav ----------
  function setDay(k) {
    day = k;
    cancelEdit();
    render();
  }
  $('nu-prev').addEventListener('click', () => setDay(Day.add(day, -1)));
  $('nu-next').addEventListener('click', () => setDay(Day.add(day, 1)));
  $('nu-today').addEventListener('click', () => setDay(Day.key()));

  function dayLabel(k) {
    const t = Day.key();
    if (k === t) return 'Today';
    if (k === Day.add(t, -1)) return 'Yesterday';
    if (k === Day.add(t, 1)) return 'Tomorrow';
    return '';
  }

  // ---------- Targets ----------
  const tIn = { kcal: $('nu-t-kcal'), protein: $('nu-t-protein'), carbs: $('nu-t-carbs'), fat: $('nu-t-fat') };
  $('nu-targets-btn').addEventListener('click', () => {
    const p = $('nu-targets');
    p.hidden = !p.hidden;
    $('nu-targets-btn').classList.toggle('is-on', !p.hidden);
    if (!p.hidden) { p.classList.remove('entering'); void p.offsetWidth; p.classList.add('entering'); }
  });
  Object.entries(tIn).forEach(([k, input]) => {
    input.value = Profile.data.macros[k];
    input.addEventListener('change', () => {
      Profile.data.macros[k] = Math.round(num(input.value));
      input.value = Profile.data.macros[k];
      Profile.save();
      render();
    });
  });

  // ---------- Summary ----------
  const RING = 2 * Math.PI * 52;
  function renderSummary() {
    const t = totals(day), g = targets();
    const left = g.kcal - t.kcal;
    $('nu-kcal-left').textContent = Math.abs(round(left)).toLocaleString();
    $('nu-kcal-label').textContent = left >= 0 ? 'kcal left' : 'kcal over';
    $('nu-ring').classList.toggle('over', left < 0);
    const frac = g.kcal ? Math.min(1, t.kcal / g.kcal) : 0;
    const fill = $('nu-ring-fill');
    fill.style.strokeDasharray = `${RING}`;
    fill.style.strokeDashoffset = `${RING * (1 - frac)}`;
    $('nu-kcal-line').innerHTML = '';
    $('nu-kcal-line').append(el('strong', null, round(t.kcal).toLocaleString()), ` of ${g.kcal.toLocaleString()} kcal eaten`);

    MACROS.forEach((m) => {
      const box = document.querySelector(`.nu-macro[data-m="${m.key}"]`);
      const eaten = t[m.key], goal = g[m.key];
      const rest = goal - eaten;
      box.innerHTML = '';
      const head = el('div', 'nu-macro-head');
      head.append(el('span', 'nu-macro-name', m.label), el('span', 'nu-macro-nums', `${round(eaten)} / ${goal} g`));
      const bar = el('div', 'nu-bar');
      const span = el('span');
      bar.append(span);
      const note = el('span', 'nu-macro-left' + (rest < 0 ? ' over' : ''), goal ? (rest >= 0 ? `${round(rest)} g left` : `${round(-rest)} g over`) : '');
      box.append(head, bar, note);
      box.classList.toggle('over', rest < 0);
      requestAnimationFrame(() => { span.style.width = `${goal ? Math.min(100, (eaten / goal) * 100) : 0}%`; });
    });
  }

  // ---------- Log form ----------
  const f = { meal: $('nu-meal'), name: $('nu-name'), kcal: $('nu-kcal'), protein: $('nu-protein'), carbs: $('nu-carbs'), fat: $('nu-fat') };
  const defaultMeal = () => { const h = new Date().getHours(); return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 21 ? 'dinner' : 'snack'; };
  const findFood = (name) => store.data.foods.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());

  function fillFrom(food) {
    ['kcal', 'protein', 'carbs', 'fat'].forEach((k) => { f[k].value = food[k] || ''; });
  }
  f.name.addEventListener('input', () => { const food = findFood(f.name.value); if (food && !editingId) fillFrom(food); });

  function readForm() {
    const protein = num(f.protein.value), carbs = num(f.carbs.value), fat = num(f.fat.value);
    const kcal = f.kcal.value === '' ? round(protein * 4 + carbs * 4 + fat * 9) : num(f.kcal.value);
    return { meal: f.meal.value, name: f.name.value.trim(), kcal, protein, carbs, fat, autoKcal: f.kcal.value === '' };
  }

  function remember(e) {
    const food = findFood(e.name);
    const data = { name: e.name, kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat };
    if (food) Object.assign(food, data, { uses: (food.uses || 0) + 1, last: Date.now() });
    else store.data.foods.push({ id: uid(), ...data, uses: 1, last: Date.now() });
    // Keep the 200 most recently used foods.
    store.data.foods.sort((a, b) => b.last - a.last);
    store.data.foods.length = Math.min(store.data.foods.length, 200);
  }

  $('nu-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const v = readForm();
    if (!v.name) { f.name.focus(); return; }
    if (!v.kcal && !v.protein && !v.carbs && !v.fat) { $('nu-hint').textContent = 'Enter calories or at least one macro.'; $('nu-hint').classList.add('warn'); return; }
    $('nu-hint').classList.remove('warn');
    if (editingId) {
      const e = store.data.entries.find((x) => x.id === editingId);
      if (e) Object.assign(e, v);
    } else {
      store.data.entries.push({ id: uid(), date: day, ...v, createdAt: Date.now() });
    }
    remember(v);
    store.save();
    cancelEdit();
    render();
    f.name.focus();
  });

  function startEdit(e) {
    editingId = e.id;
    f.meal.value = e.meal;
    f.name.value = e.name;
    fillFrom(e);
    if (e.autoKcal) f.kcal.value = ''; // keep calories worked out from macros
    $('nu-form-title').textContent = 'Edit food';
    $('nu-submit').textContent = 'Save';
    $('nu-cancel-edit').hidden = false;
    $('nu-form').classList.add('is-editing');
    f.name.focus();
  }
  function cancelEdit() {
    editingId = null;
    ['name', 'kcal', 'protein', 'carbs', 'fat'].forEach((k) => { f[k].value = ''; });
    f.meal.value = defaultMeal();
    $('nu-form-title').textContent = 'Log food';
    $('nu-submit').textContent = 'Add';
    $('nu-cancel-edit').hidden = true;
    $('nu-form').classList.remove('is-editing');
  }
  $('nu-cancel-edit').addEventListener('click', cancelEdit);

  // Quick add: most used foods as chips.
  function renderRecent() {
    const box = $('nu-recent');
    box.innerHTML = '';
    const top = store.data.foods.slice().sort((a, b) => (b.uses || 0) - (a.uses || 0) || b.last - a.last).slice(0, 8);
    top.forEach((food) => {
      const chip = el('button', 'nu-chip');
      chip.type = 'button';
      chip.title = `${round(food.kcal)} kcal · P ${round(food.protein)} · C ${round(food.carbs)} · F ${round(food.fat)} — click to log again`;
      chip.append(el('span', null, food.name), el('span', 'nu-chip-kcal', `${round(food.kcal)}`));
      chip.addEventListener('click', () => {
        const v = { meal: f.meal.value, name: food.name, kcal: food.kcal, protein: food.protein, carbs: food.carbs, fat: food.fat };
        store.data.entries.push({ id: uid(), date: day, ...v, createdAt: Date.now() });
        remember(v);
        store.save();
        render();
      });
      box.append(chip);
    });
    const dl = $('nu-foods');
    dl.innerHTML = '';
    store.data.foods.forEach((food) => dl.append(new Option(`${round(food.kcal)} kcal`, food.name)));
  }

  // ---------- Meals list ----------
  function renderMeals() {
    const box = $('nu-meals');
    box.innerHTML = '';
    const list = entriesOn(day);
    Object.entries(MEALS).forEach(([key, label]) => {
      const items = list.filter((e) => e.meal === key).sort((a, b) => a.createdAt - b.createdAt);
      if (!items.length) return;
      const kcal = items.reduce((n, e) => n + e.kcal, 0);
      const group = el('div', 'nu-meal-group');
      const head = el('div', 'nu-meal-head');
      head.append(el('span', null, label), el('span', 'nu-meal-kcal', `${round(kcal)} kcal`));
      group.append(head);
      items.forEach((e) => {
        const row = el('div', 'nu-entry' + (e.id === editingId ? ' is-editing' : ''));
        row.append(el('span', 'nu-entry-name', e.name), el('span', 'nu-entry-macros', `P ${round(e.protein)} · C ${round(e.carbs)} · F ${round(e.fat)}`), el('span', 'nu-entry-kcal', round(e.kcal)));
        const edit = el('button', 'task-del nu-edit', '✎');
        edit.title = 'Edit';
        edit.addEventListener('click', () => { startEdit(e); renderMeals(); });
        const del = el('button', 'task-del', '×');
        del.title = 'Delete';
        del.addEventListener('click', () => {
          store.data.entries = store.data.entries.filter((x) => x.id !== e.id);
          if (editingId === e.id) cancelEdit();
          store.save();
          animateOut(row, render);
        });
        row.append(edit, del);
        group.append(row);
      });
      box.append(group);
    });
    $('nu-empty').hidden = list.length > 0;
    $('nu-count').textContent = list.length ? `${list.length} item${list.length === 1 ? '' : 's'}` : '';
  }

  // ---------- Week chart ----------
  function renderWeek() {
    const box = $('nu-week');
    box.innerHTML = '';
    const g = targets();
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(Day.add(day, -i));
    const data = days.map((k) => ({ k, ...totals(k) }));
    const max = Math.max(g.kcal, ...data.map((d) => d.kcal)) || 1;
    const chart = el('div', 'nu-chart');
    const goalLine = el('div', 'nu-goal-line');
    goalLine.style.bottom = `${(g.kcal / max) * 100}%`;
    goalLine.title = `Target ${g.kcal} kcal`;
    chart.append(goalLine);
    data.forEach((d) => {
      const col = el('button', 'nu-col' + (d.k === day ? ' is-current' : ''));
      col.title = `${Day.parse(d.k).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}: ${round(d.kcal)} kcal, ${round(d.protein)} g protein`;
      const bar = el('span', 'nu-col-bar' + (d.kcal > g.kcal ? ' over' : ''));
      col.append(bar);
      col.addEventListener('click', () => setDay(d.k));
      chart.append(col);
      requestAnimationFrame(() => { bar.style.height = `${(d.kcal / max) * 100}%`; });
    });
    const labels = el('div', 'nu-chart-labels');
    data.forEach((d) => labels.append(el('span', d.k === day ? 'is-current' : '', Day.parse(d.k).toLocaleDateString(undefined, { weekday: 'narrow' }))));
    box.append(chart, labels);

    const logged = data.filter((d) => d.kcal > 0);
    const avg = (k) => round(logged.reduce((n, d) => n + d[k], 0) / (logged.length || 1));
    $('nu-week-avg').textContent = logged.length ? `avg ${avg('kcal').toLocaleString()} kcal · ${avg('protein')} g protein` : '';
    const stats = el('div', 'nu-week-stats');
    const hit = logged.filter((d) => d.protein >= g.protein).length;
    stats.append(el('span', null, `${logged.length} of 7 days logged`), el('span', null, `protein target hit ${hit}×`));
    box.append(stats);
  }

  function render() {
    const label = dayLabel(day);
    const d = Day.parse(day);
    $('nu-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    $('nu-date-sub').textContent = label || d.getFullYear();
    $('nu-today').disabled = day === Day.key();
    renderSummary();
    renderMeals();
    renderRecent();
    renderWeek();
  }

  document.querySelectorAll('.nav-item[data-view="nutrition"]').forEach((b) => b.addEventListener('click', () => {
    if (!editingId && day !== Day.key() && !$('nu-name').value) day = Day.key();
    render();
  }));
  cancelEdit();
  render();

  return { today: () => ({ eaten: totals(Day.key()), targets: targets() }), onChange: (fn) => store.onChange(fn) };
})();
