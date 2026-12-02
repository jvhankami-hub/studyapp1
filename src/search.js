// Search everything (Ctrl+K), keyboard shortcuts for pages, and the sliding sidebar indicator.
(() => {
  const $ = (id) => document.getElementById(id);
  const palette = $('palette'), input = $('palette-input'), list = $('palette-list');
  const navButtons = [...document.querySelectorAll('.nav .nav-item[data-view]')];
  const go = (view) => {
    const nav = document.querySelector(`.nav-item[data-view="${view}"]`);
    nav ? nav.click() : showView(view);
  };

  // ---------- Sidebar indicator ----------
  const indicator = document.querySelector('.nav-indicator');
  function moveIndicator() {
    const active = document.querySelector('.nav .nav-item.is-active');
    indicator.classList.toggle('is-hidden', !active);
    if (!active) return;
    indicator.style.transform = `translateY(${active.parentElement.offsetTop}px)`;
    indicator.style.height = `${active.offsetHeight}px`;
  }
  // Watch for any page change (showView toggles .is-active on nav items).
  new MutationObserver(moveIndicator).observe(document.querySelector('.nav'), { attributes: true, subtree: true, attributeFilter: ['class'] });
  window.addEventListener('resize', moveIndicator);
  moveIndicator();
  requestAnimationFrame(() => indicator.classList.add('ready')); // no slide-in on first paint

  // ---------- Index ----------
  const words = (s) => s.toLowerCase().split(/\s+/).filter(Boolean);
  const clip = (s, n = 90) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

  function buildIndex() {
    const items = [];
    navButtons.forEach((b) => items.push({ kind: 'Page', title: b.firstChild.textContent.trim(), sub: '', open: () => go(b.dataset.view) }));
    items.push({ kind: 'Page', title: 'Settings', sub: '', open: () => go('settings') });
    subjects.forEach((s) => {
      items.push({ kind: 'Subject', title: s.name || 'Untitled', sub: [s.year, s.semester].filter(Boolean).join(' · '), open: () => openSubject(s.id) });
      (s.blocks || []).forEach((b) => {
        items.push({ kind: 'Chapter', title: b.name || 'Untitled', sub: `${s.name} · ${b.questions.length} question${b.questions.length === 1 ? "" : "s"}`, open: () => { openSubject(s.id); openBlock(b.id); } });
        b.questions.forEach((q) => items.push({
          kind: 'Question', title: clip(q.q), sub: `${s.name} › ${b.name}`, text: [q.q, q.answerText, q.explanation, q.topic].filter(Boolean).join(' '),
          open: () => { openSubject(s.id); openBlock(b.id); },
        }));
      });
    });
    Notes.all().forEach((n) => items.push({ kind: 'Note', title: n.title.trim() || 'Untitled', sub: clip(n.body.replace(/\s+/g, ' '), 70), text: n.title + ' ' + n.body, open: () => Notes.open(n.id) }));
    Flashcards.decks().forEach((d) => {
      items.push({ kind: 'Deck', title: d.name || 'Untitled deck', sub: `${d.cards.length} card${d.cards.length === 1 ? "" : "s"}`, open: () => Flashcards.open(d.id) });
      d.cards.forEach((c) => items.push({ kind: 'Card', title: clip(c.front), sub: clip(c.back.replace(/\s+/g, ' '), 70), text: c.front + ' ' + c.back, open: () => Flashcards.open(d.id) }));
    });
    return items;
  }

  const ORDER = ['Page', 'Subject', 'Chapter', 'Note', 'Deck', 'Question', 'Card'];
  let index = [], results = [], sel = 0;

  function search(q) {
    const ws = words(q);
    if (!ws.length) return index.filter((i) => i.kind === 'Page');
    const scored = [];
    for (const it of index) {
      const title = it.title.toLowerCase();
      const hay = (it.title + ' ' + (it.text || '') + ' ' + it.sub).toLowerCase();
      if (!ws.every((w) => hay.includes(w))) continue;
      let score = ORDER.indexOf(it.kind);
      if (title.startsWith(ws[0])) score -= 10;
      else if (ws.every((w) => title.includes(w))) score -= 5;
      scored.push([score, it]);
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 40).map((x) => x[1]);
  }

  function mark(text, ws) {
    const frag = document.createDocumentFragment();
    if (!ws.length) { frag.append(text); return frag; }
    const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    text.split(re).forEach((part, i) => frag.append(i % 2 ? el('mark', null, part) : part));
    return frag;
  }

  function render() {
    const ws = words(input.value);
    results = search(input.value);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    list.innerHTML = '';
    results.forEach((it, i) => {
      const li = el('li', 'palette-item' + (i === sel ? ' is-sel' : ''));
      const main = el('div', 'palette-main');
      main.append(el('span', 'palette-title'), it.sub ? el('span', 'palette-sub') : '');
      main.firstChild.append(mark(it.title, ws));
      if (it.sub) main.lastChild.append(mark(it.sub, ws));
      li.append(main, el('span', 'palette-kind', it.kind));
      li.addEventListener('mousemove', () => { if (sel !== i) { sel = i; highlight(); } });
      li.addEventListener('click', () => choose(i));
      list.append(li);
    });
    if (!results.length) list.append(el('li', 'palette-empty', 'Nothing found.'));
  }
  function highlight() {
    [...list.children].forEach((li, i) => li.classList.toggle('is-sel', i === sel));
    list.children[sel]?.scrollIntoView({ block: 'nearest' });
  }
  function choose(i) {
    const it = results[i];
    if (!it) return;
    close();
    it.open();
  }

  function open() {
    if (palette.open) return;
    index = buildIndex();
    input.value = '';
    sel = 0;
    render();
    palette.showModal();
    input.focus();
  }
  function close() {
    if (!palette.open) return;
    palette.classList.add('closing');
    setTimeout(() => { palette.classList.remove('closing'); palette.close(); }, 120);
  }

  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); highlight(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); highlight(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(sel); }
  });
  palette.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  palette.addEventListener('click', (e) => { if (e.target === palette) close(); });
  $('search-open').addEventListener('click', open);

  // ---------- Shortcuts ----------
  // Ctrl+K search · Ctrl+1…9 pages (in sidebar order) · Ctrl+, settings
  document.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'k') { e.preventDefault(); palette.open ? close() : open(); }
    else if (/^[1-9]$/.test(k) && !e.shiftKey) {
      const b = navButtons[Number(k) - 1];
      if (b) { e.preventDefault(); if (palette.open) close(); b.click(); }
    } else if (k === ',') { e.preventDefault(); go('settings'); }
  });
  navButtons.forEach((b, i) => { if (i < 9) b.title = `Ctrl+${i + 1}`; });
})();
