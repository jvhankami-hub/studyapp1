// Today dashboard: greeting, study stats + daily goal, tasks, day streak.
// Profile (name, goal) lives in profile.json, tasks in tasks.json.
const Profile = Store.open('profile', { name: '', goalHours: 3, macros: { kcal: 2200, protein: 150, carbs: 220, fat: 70 } });

(() => {
  const $ = (id) => document.getElementById(id);
  const tasks = Store.open('tasks', { tasks: [] });

  // ---------- Greeting + settings ----------
  function renderGreeting() {
    const h = new Date().getHours();
    const part = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
    const name = Profile.data.name.trim();
    $('greeting').textContent = name ? `${part}, ${name}` : part;
    $('today-date').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  }
  const nameIn = $('set-name'), goalIn = $('set-goal');
  nameIn.value = Profile.data.name;
  goalIn.value = Profile.data.goalHours;
  nameIn.addEventListener('input', () => { Profile.data.name = nameIn.value; Profile.save(); renderGreeting(); });
  goalIn.addEventListener('change', () => {
    const v = Math.min(16, Math.max(0.5, Number(goalIn.value) || 3));
    goalIn.value = v;
    Profile.data.goalHours = v;
    Profile.save();
    renderStats();
  });

  // ---------- Stats ----------
  const fmtDur = (ms) => {
    const m = Math.round(ms / 60000);
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
  };
  function renderStats() {
    const a = Activity.get();
    const goal = Profile.data.goalHours * 3600000;
    $('st-time').textContent = fmtDur(a.ms);
    $('st-time-label').textContent = `Studied today · goal ${Profile.data.goalHours}h`;
    $('st-goal-bar').style.width = `${Math.min(100, (a.ms / goal) * 100)}%`;
    $('st-goal-bar').classList.toggle('done', a.ms >= goal);
    $('st-sessions').textContent = a.sessions;
    $('st-questions').textContent = a.questions;
    $('st-questions-label').textContent = a.questions ? `Questions · ${Math.round((a.correct / a.questions) * 100)}% right` : 'Questions answered';
    const due = Flashcards.allDue();
    $('st-due').textContent = due;
    $('st-cards').classList.toggle('has-due', due > 0);
    document.querySelector('.streak-num').textContent = Activity.streak();
  }
  $('st-cards').addEventListener('click', () => (Flashcards.allDue() ? Flashcards.startReview() : showView('cards')));

  // ---------- Tasks ----------
  // Today's tasks plus anything unfinished from earlier days (carried over).
  const list = $('task-list');
  const subjectSel = $('task-subject');
  const subjectName = (id) => (subjects.find((s) => s.id === id) || {}).name || '';

  function fillTaskSubjects() {
    const keep = subjectSel.value;
    subjectSel.innerHTML = '';
    subjectSel.append(new Option('No subject', ''));
    subjects.forEach((s) => subjectSel.append(new Option(s.name, s.id)));
    subjectSel.value = [...subjectSel.options].some((o) => o.value === keep) ? keep : '';
  }

  function visibleTasks() {
    const t = Day.key();
    return tasks.data.tasks.filter((x) => (x.done ? x.doneDay === t : x.date <= t));
  }

  function renderTasks() {
    const t = Day.key();
    const shown = visibleTasks().sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || a.createdAt - b.createdAt);
    list.innerHTML = '';
    shown.forEach((x) => {
      const li = el('li', 'task' + (x.done ? ' is-done' : ''));
      const check = el('button', 'check');
      check.setAttribute('aria-label', x.done ? 'Mark as not done' : 'Mark as done');
      check.addEventListener('click', () => {
        x.done = !x.done;
        x.doneDay = x.done ? t : null;
        tasks.save();
        li.classList.toggle('is-done', x.done);
        setTimeout(renderTasks, 260);
      });
      const text = el('span', 'task-text', x.text);
      li.append(check, text);
      if (x.date < t && !x.done) li.append(el('span', 'tag tag-late', 'from ' + Day.parse(x.date).toLocaleDateString(undefined, { weekday: 'short' })));
      const sub = subjectName(x.subjectId);
      if (sub) li.append(el('span', 'tag', sub));
      const del = el('button', 'task-del', '×');
      del.title = 'Delete';
      del.addEventListener('click', () => {
        tasks.data.tasks = tasks.data.tasks.filter((y) => y.id !== x.id);
        tasks.save();
        animateOut(li, renderTasks);
      });
      li.append(del);
      list.appendChild(li);
    });
    const open = shown.filter((x) => !x.done).length;
    $('task-empty').hidden = shown.length > 0;
    $('task-count').textContent = shown.length ? `${shown.length - open} of ${shown.length} done` : '';
  }

  $('task-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('task-input').value.trim();
    if (!text) return;
    tasks.data.tasks.push({ id: uid(), text, subjectId: subjectSel.value, date: Day.key(), done: false, doneDay: null, createdAt: Date.now() });
    // Keep history small: drop finished tasks older than 60 days.
    const cutoff = Day.add(Day.key(), -60);
    tasks.data.tasks = tasks.data.tasks.filter((x) => !x.done || x.doneDay >= cutoff);
    tasks.save();
    $('task-input').value = '';
    renderTasks();
  });

  // ---------- Refresh ----------
  function renderAll() {
    renderGreeting();
    fillTaskSubjects();
    renderStats();
    renderTasks();
  }
  Activity.onChange(renderStats);
  Flashcards.onChange(renderStats);
  document.querySelectorAll('.nav-item[data-view="today"]').forEach((b) => b.addEventListener('click', renderAll));
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    const nav = document.querySelector(`.nav-item[data-view="${b.dataset.go}"]`);
    if (nav) nav.click(); else showView(b.dataset.go);
  }));
  // Roll over at midnight if the app stays open.
  let lastDay = Day.key();
  setInterval(() => { if (Day.key() !== lastDay) { lastDay = Day.key(); renderAll(); } }, 60000);

  renderAll();
})();
