// Notes page: create, edit, search, filter by subject, pin, delete. Saved in notes.json.
(() => {
  const store = Store.open('notes', { notes: [] });
  const notes = () => store.data.notes;
  const $ = (id) => document.getElementById(id);
  const list = $('note-list'), listEmpty = $('note-list-empty');
  const search = $('note-search'), filter = $('note-filter');
  const editor = $('note-editor'), none = $('note-none');
  const titleIn = $('note-title'), bodyIn = $('note-body');
  const subjectSel = $('note-subject'), meta = $('note-meta'), pinBtn = $('note-pin');

  let currentId = localStorage.getItem('notes.current');
  const current = () => notes().find((n) => n.id === currentId) || null;
  const subjectName = (id) => (subjects.find((s) => s.id === id) || {}).name || '';

  const fmtDate = (t) => {
    const d = new Date(t), now = new Date();
    if (Day.key(d) === Day.key(now)) return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  };
  const snippet = (n) => n.body.replace(/\s+/g, ' ').trim().slice(0, 90);

  function fillSubjects() {
    const opts = (sel, first) => {
      const keep = sel.value;
      sel.innerHTML = '';
      first.forEach(([v, t]) => sel.append(new Option(t, v)));
      subjects.forEach((s) => sel.append(new Option(s.name, s.id)));
      sel.value = [...sel.options].some((o) => o.value === keep) ? keep : first[0][0];
    };
    opts(filter, [['', 'All subjects'], ['none', 'No subject']]);
    opts(subjectSel, [['', 'No subject']]);
  }

  function matches(n, q) {
    if (filter.value === 'none' ? n.subjectId : filter.value && n.subjectId !== filter.value) return false;
    if (!q) return true;
    const hay = (n.title + '\n' + n.body + '\n' + subjectName(n.subjectId)).toLowerCase();
    return q.split(/\s+/).every((w) => hay.includes(w));
  }

  function renderList() {
    const q = search.value.trim().toLowerCase();
    const shown = notes()
      .filter((n) => matches(n, q))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.updatedAt - a.updatedAt);
    list.innerHTML = '';
    shown.forEach((n) => {
      const li = el('li', 'note-item' + (n.id === currentId ? ' is-active' : ''));
      const title = el('strong', null, n.title.trim() || 'Untitled');
      if (n.pinned) title.prepend(el('span', 'note-pin-dot', '● '));
      const sub = subjectName(n.subjectId);
      li.append(title, el('span', null, [sub, fmtDate(n.updatedAt)].filter(Boolean).join(' · ')));
      const snip = snippet(n);
      if (snip) li.append(el('span', 'note-snippet', snip));
      li.addEventListener('click', () => select(n.id));
      list.appendChild(li);
    });
    listEmpty.hidden = shown.length > 0;
    listEmpty.textContent = notes().length ? 'No notes match.' : 'No notes yet.';
  }

  function renderEditor() {
    const n = current();
    editor.hidden = !n;
    none.hidden = !!n;
    if (!n) return;
    if (titleIn.value !== n.title) titleIn.value = n.title;
    if (bodyIn.value !== n.body) bodyIn.value = n.body;
    subjectSel.value = n.subjectId || '';
    pinBtn.textContent = n.pinned ? 'Unpin' : 'Pin';
    meta.textContent = `Edited ${fmtDate(n.updatedAt)}`;
  }

  function select(id) {
    currentId = id;
    localStorage.setItem('notes.current', id || '');
    renderList();
    renderEditor();
  }

  function create() {
    const subjectId = filter.value && filter.value !== 'none' ? filter.value : '';
    const n = { id: uid(), title: '', body: '', subjectId, pinned: false, createdAt: Date.now(), updatedAt: Date.now() };
    notes().push(n);
    store.save();
    search.value = '';
    select(n.id);
    titleIn.focus();
  }

  const touch = (fn) => {
    const n = current();
    if (!n) return;
    fn(n);
    n.updatedAt = Date.now();
    store.save();
    renderList();
    meta.textContent = 'Saved';
  };

  titleIn.addEventListener('input', () => touch((n) => { n.title = titleIn.value; }));
  bodyIn.addEventListener('input', () => touch((n) => { n.body = bodyIn.value; }));
  titleIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); bodyIn.focus(); } });
  subjectSel.addEventListener('change', () => touch((n) => { n.subjectId = subjectSel.value; }));
  pinBtn.addEventListener('click', () => { touch((n) => { n.pinned = !n.pinned; }); renderEditor(); });
  twoStepDelete($('note-delete'), 'Delete', () => {
    store.data.notes = notes().filter((n) => n.id !== currentId);
    store.save();
    $('note-delete').classList.remove('armed');
    $('note-delete').textContent = 'Delete';
    const next = notes().filter((n) => matches(n, search.value.trim().toLowerCase())).sort((a, b) => b.updatedAt - a.updatedAt)[0];
    select(next ? next.id : null);
  });
  // Tab inserts an indent instead of leaving the editor.
  bodyIn.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    e.preventDefault();
    document.execCommand('insertText', false, '  ');
  });

  $('note-new').addEventListener('click', create);
  $('note-new-2').addEventListener('click', create);
  search.addEventListener('input', renderList);
  filter.addEventListener('change', renderList);

  // Ctrl+N on the Notes page makes a new note.
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'n' && document.querySelector('.view.is-active[data-view="notes"]')) {
      e.preventDefault();
      create();
    }
  });

  // Refresh subject names when the Notes page is opened.
  document.querySelectorAll('.nav-item[data-view="notes"]').forEach((b) => b.addEventListener('click', () => { fillSubjects(); renderList(); renderEditor(); }));

  if (!current()) currentId = null;
  fillSubjects();
  renderList();
  renderEditor();

  // For search across the app.
  window.Notes = { all: notes, open: (id) => { showView('notes'); fillSubjects(); select(id); } };
})();
