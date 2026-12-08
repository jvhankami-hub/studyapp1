// Flashcards: decks, cards, bulk paste, cards from chapter questions, and spaced-repetition review.
// Scheduling is a light SM-2: "After 3/5/10" repeats a card this session; Next sets its next due day. Saved in cards.json.
const Flashcards = (() => {
  const store = Store.open('cards', { decks: [] });
  const decks = () => store.data.decks;
  const $ = (id) => document.getElementById(id);
  const save = () => store.save();
  const today = () => Day.key();

  const isDue = (c) => !c.due || c.due <= today();
  const dueIn = (d) => d.cards.filter(isDue).length;
  const allDue = () => decks().reduce((n, d) => n + dueIn(d), 0);
  const subjectName = (id) => (subjects.find((s) => s.id === id) || {}).name || '';
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

  const newCard = (front, back, extra = {}) => ({
    id: uid(), front, back, due: null, interval: 0, ease: 2.5, reps: 0, lapses: 0, createdAt: Date.now(), ...extra,
  });

  // ---------- Scheduling ----------
  const RATINGS = [
    { key: 'again', label: 'After 3 cards', k: '1', after: 3 },
    { key: 'again', label: 'After 5 cards', k: '2', after: 5 },
    { key: 'again', label: 'After 10 cards', k: '3', after: 10 },
    { key: 'good', label: 'Next', k: 'Space' },
  ];
  function nextState(c, rating) {
    let { interval = 0, ease = 2.5, reps = 0, lapses = 0 } = c;
    if (rating === 'again') { lapses++; reps = 0; interval = 0; ease = Math.max(1.3, ease - 0.2); }
    else if (rating === 'hard') { interval = Math.max(1, Math.round(interval * 1.2)); ease = Math.max(1.3, ease - 0.15); reps++; }
    else if (rating === 'good') { interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(interval * ease); reps++; }
    else { interval = reps === 0 ? 4 : Math.round(Math.max(interval, 1) * ease * 1.3); ease += 0.15; reps++; }
    return { interval, ease, reps, lapses, due: Day.add(today(), interval) };
  }
  const intervalLabel = (n) => (n === 0 ? 'again today' : n === 1 ? '1 day' : n < 30 ? `${n} days` : n < 365 ? `${Math.round(n / 30)} mo` : `${(n / 365).toFixed(1)} yr`);

  // ---------- Panes ----------
  const panes = { decks: $('fc-decks'), deck: $('fc-deck'), review: $('fc-review') };
  function showPane(name) {
    Object.entries(panes).forEach(([k, p]) => { p.hidden = k !== name; });
    if (name === 'decks') renderDecks();
  }

  // ---------- Deck list ----------
  function renderDecks() {
    const list = $('fc-deck-list');
    list.innerHTML = '';
    decks().forEach((d) => {
      const li = el('li', 'deck deck-click');
      const info = el('div');
      info.append(el('h3', null, d.name || 'Untitled deck'), el('p', null, [subjectName(d.subjectId), plural(d.cards.length, 'card')].filter(Boolean).join(' · ')));
      const n = dueIn(d);
      const study = el('button', 'btn-ghost', 'Study');
      study.disabled = !n;
      study.addEventListener('click', (e) => { e.stopPropagation(); startReview([d]); });
      li.append(info, el('span', 'due' + (n ? '' : ' muted'), `${n} due`), study);
      li.addEventListener('click', () => openDeck(d.id));
      list.appendChild(li);
    });
    $('fc-empty').hidden = decks().length > 0;
    const total = allDue();
    $('fc-summary').textContent = decks().length ? `${plural(total, 'card')} due today` : '';
    $('fc-study-all').disabled = !total;
  }

  $('fc-new-deck').addEventListener('click', () => {
    const d = { id: uid(), name: '', subjectId: '', createdAt: Date.now(), cards: [] };
    decks().push(d);
    save();
    openDeck(d.id);
    $('fc-deck-name').focus();
  });
  $('fc-study-all').addEventListener('click', () => startReview(decks()));

  // ---------- One deck ----------
  let deckId = null;
  const deck = () => decks().find((d) => d.id === deckId);

  function openDeck(id) {
    deckId = id;
    const d = deck();
    $('fc-deck-name').value = d.name;
    fillSubjectSelect($('fc-deck-subject'), [['', 'No subject']], d.subjectId);
    fillChapters();
    $('fc-card-search').value = '';
    $('fc-flash').textContent = '';
    showPane('deck');
    renderDeck();
  }

  function fillSubjectSelect(sel, first, value) {
    sel.innerHTML = '';
    first.forEach(([v, t]) => sel.append(new Option(t, v)));
    subjects.forEach((s) => sel.append(new Option(s.name, s.id)));
    sel.value = value || '';
  }

  function renderDeck() {
    const d = deck();
    if (!d) return;
    const n = dueIn(d);
    $('fc-deck-stats').textContent = `${plural(d.cards.length, 'card')} · ${n} due`;
    $('fc-study').disabled = !n;
    const q = $('fc-card-search').value.trim().toLowerCase();
    const shown = d.cards.filter((c) => !q || (c.front + ' ' + c.back).toLowerCase().includes(q));
    $('fc-card-count').textContent = q ? `${shown.length} of ${plural(d.cards.length, 'card')}` : plural(d.cards.length, 'card');
    const list = $('fc-cards');
    list.innerHTML = '';
    shown.slice().reverse().forEach((c) => list.appendChild(cardRow(c)));
  }

  function cardRow(c) {
    const li = el('li', 'fc-card');
    const front = el('div', 'fc-card-side', c.front);
    const back = el('div', 'fc-card-side fc-card-back', c.back);
    const meta = el('span', 'fc-card-meta', !c.due ? 'new' : isDue(c) ? 'due' : `in ${intervalLabel(Math.round((Day.parse(c.due) - Day.parse(today())) / 864e5))}`);
    const edit = el('button', 'btn-ghost btn-sm', 'Edit');
    const del = el('button', 'btn-ghost btn-sm btn-danger', '×');
    const actions = el('div', 'fc-card-actions');
    actions.append(meta, edit, del);
    li.append(front, back, actions);

    edit.addEventListener('click', () => {
      const f = el('textarea', 'input'); f.value = c.front; f.rows = 2;
      const b = el('textarea', 'input'); b.value = c.back; b.rows = 2;
      const ok = el('button', 'btn btn-sm', 'Save');
      const cancel = el('button', 'btn-ghost btn-sm', 'Cancel');
      li.innerHTML = '';
      li.classList.add('editing');
      const acts = el('div', 'fc-card-actions'); acts.append(cancel, ok);
      li.append(f, b, acts);
      f.focus();
      const commit = () => {
        if (!f.value.trim() || !b.value.trim()) return;
        c.front = f.value.trim(); c.back = b.value.trim();
        save(); renderDeck();
      };
      ok.addEventListener('click', commit);
      cancel.addEventListener('click', renderDeck);
      [f, b].forEach((t) => t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) commit(); if (e.key === 'Escape') renderDeck(); }));
    });
    twoStepDelete(del, '×', () => {
      const d = deck();
      d.cards = d.cards.filter((x) => x.id !== c.id);
      save();
      animateOut(li, renderDeck);
    });
    return li;
  }

  $('fc-back').addEventListener('click', () => showPane('decks'));
  $('fc-deck-name').addEventListener('input', () => { deck().name = $('fc-deck-name').value; save(); });
  $('fc-deck-subject').addEventListener('change', () => { deck().subjectId = $('fc-deck-subject').value; save(); });
  $('fc-card-search').addEventListener('input', renderDeck);
  $('fc-study').addEventListener('click', () => startReview([deck()]));
  twoStepDelete($('fc-deck-delete'), 'Delete deck', () => {
    store.data.decks = decks().filter((d) => d.id !== deckId);
    save();
    $('fc-deck-delete').classList.remove('armed');
    $('fc-deck-delete').textContent = 'Delete deck';
    showPane('decks');
  });

  // Add modes
  const addTabs = document.querySelectorAll('#fc-add-mode .mode');
  addTabs.forEach((t) => t.addEventListener('click', () => {
    addTabs.forEach((x) => x.classList.toggle('is-active', x === t));
    document.querySelectorAll('.fc-add-body').forEach((b) => { b.hidden = b.dataset.mode !== t.dataset.mode; });
    $('fc-flash').textContent = '';
  }));
  const flash = (msg) => { const f = $('fc-flash'); f.textContent = msg; f.classList.remove('entering'); void f.offsetWidth; f.classList.add('entering'); };

  function addOne() {
    const front = $('fc-front').value.trim(), back = $('fc-back').value.trim();
    if (!front || !back) { flash('Fill in both sides.'); return; }
    deck().cards.push(newCard(front, back));
    save();
    $('fc-front').value = ''; $('fc-back').value = '';
    $('fc-front').focus();
    flash('Card added.');
    renderDeck();
  }
  $('fc-add').addEventListener('click', addOne);
  [$('fc-front'), $('fc-back')].forEach((t) => t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); addOne(); } }));

  // "front | back", tab, or " - " per line
  function parseBulk(text) {
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.split(/\t|\s\|\s|\|| - | – | — /);
      if (m.length < 2) return null;
      const front = m[0].trim(), back = m.slice(1).join(' - ').trim();
      return front && back ? [front, back] : null;
    }).filter(Boolean);
  }
  $('fc-bulk').addEventListener('input', () => {
    const n = parseBulk($('fc-bulk').value).length;
    $('fc-bulk-hint').textContent = `${plural(n, 'card')} found`;
    $('fc-bulk-add').disabled = !n;
  });
  $('fc-bulk-add').addEventListener('click', () => {
    const pairs = parseBulk($('fc-bulk').value);
    pairs.forEach(([f, b]) => deck().cards.push(newCard(f, b)));
    save();
    $('fc-bulk').value = '';
    $('fc-bulk').dispatchEvent(new Event('input'));
    flash(`${plural(pairs.length, 'card')} added.`);
    renderDeck();
  });

  // From a chapter's questions
  function fillChapters() {
    const sel = $('fc-chapter');
    sel.innerHTML = '';
    sel.append(new Option('Choose a chapter…', ''));
    const d = deck();
    const own = subjects.filter((s) => !d.subjectId || s.id === d.subjectId);
    own.forEach((s) => (s.blocks || []).forEach((b) => {
      if (b.questions && b.questions.length) sel.append(new Option(`${s.name} › ${b.name || 'Untitled'} (${b.questions.length})`, `${s.id}|${b.id}`));
    }));
    $('fc-chapter-add').disabled = true;
  }
  $('fc-chapter').addEventListener('change', () => { $('fc-chapter-add').disabled = !$('fc-chapter').value; });
  $('fc-chapter-add').addEventListener('click', () => {
    const [sid, bid] = $('fc-chapter').value.split('|');
    const s = subjects.find((x) => x.id === sid);
    const b = s && s.blocks.find((x) => x.id === bid);
    if (!b) return;
    const d = deck();
    const have = new Set(d.cards.map((c) => c.sourceId).filter(Boolean));
    let added = 0;
    b.questions.forEach((q) => {
      if (have.has(q.id)) return;
      const answer = q.answerText || (q.options || []).find((o) => o.id === q.answerId)?.text || q.answer || '';
      if (!q.q || !answer) return;
      const back = q.explanation ? `${answer}\n\n${q.explanation}` : answer;
      d.cards.push(newCard(q.q, back, { sourceId: q.id }));
      added++;
    });
    if (!d.subjectId) { d.subjectId = sid; $('fc-deck-subject').value = sid; }
    if (!d.name.trim()) { d.name = b.name || s.name; $('fc-deck-name').value = d.name; }
    save();
    flash(added ? `${plural(added, 'card')} made from “${b.name}”.` : 'Every question in that chapter is already in this deck.');
    renderDeck();
  });

  // ---------- Review ----------
  let review = null; // { queue: [{deckId, card}], done, total, again, flipped, from }
  function startReview(fromDecks) {
    const queue = [];
    fromDecks.forEach((d) => d.cards.filter(isDue).forEach((c) => queue.push({ deckId: d.id, card: c })));
    if (!queue.length) return;
    // New cards after due reviews, both in a stable shuffled order.
    queue.sort((a, b) => (a.card.due ? 0 : 1) - (b.card.due ? 0 : 1) || Math.random() - 0.5);
    review = { queue, done: 0, total: queue.length, again: 0, flipped: false, from: panes.deck.hidden ? 'decks' : 'deck' };
    Activity.session();
    showPane('review');
    showView('cards');
    renderReview();
  }

  function renderReview() {
    const stage = $('fc-stage');
    stage.innerHTML = '';
    $('fc-review-progress').textContent = review.queue.length ? `${review.done + 1} / ${review.total}` : '';
    $('fc-review-fill').style.width = `${(review.done / review.total) * 100}%`;

    if (!review.queue.length) {
      const box = el('div', 'fc-done entering');
      box.append(el('h2', null, 'All caught up'), el('p', null, `${plural(review.done, 'card')} reviewed${review.again ? ` · ${review.again} repeated` : ''}.`));
      const back = el('button', 'btn', 'Back to decks');
      back.addEventListener('click', endReview);
      box.append(back);
      stage.append(box);
      return;
    }

    const { card, deckId: did } = review.queue[0];
    const d = decks().find((x) => x.id === did);
    const box = el('div', 'fc-card-big entering' + (review.flipped ? ' flipped' : ''));
    box.append(el('p', 'eyebrow', [d && d.name, !card.due ? 'New' : null].filter(Boolean).join(' · ')));
    box.append(el('div', 'fc-big-front', card.front));
    if (review.flipped) {
      box.append(el('hr', 'fc-divider'), el('div', 'fc-big-back', card.back));
      const row = el('div', 'fc-ratings');
      RATINGS.forEach((r) => {
        const b = el('button', `fc-rate fc-${r.key}`);
        b.append(el('span', 'fc-rate-label', r.label), el('span', 'fc-rate-when', r.after ? 'come back' : `back in ${intervalLabel(nextState(card, r.key).interval)}`), el('span', 'kbd', r.k));
        b.addEventListener('click', () => rate(r));
        row.append(b);
      });
      stage.append(box, row);
    } else {
      const show = el('button', 'btn btn-lg fc-show');
      show.append('Show answer', el('span', 'kbd', 'Space'));
      show.addEventListener('click', flip);
      stage.append(box, show);
      show.focus();
    }
  }
  function flip() { review.flipped = true; renderReview(); }

  function rate({ key, after }) {
    const item = review.queue.shift();
    Object.assign(item.card, nextState(item.card, key), { last: Date.now() });
    save();
    Activity.card();
    if (key === 'again') {
      review.again++;
      review.queue.splice(Math.min(after, review.queue.length), 0, item);
    } else {
      review.done++;
    }
    review.flipped = false;
    renderReview();
  }

  function endReview() {
    const from = review && review.from;
    review = null;
    showPane(from === 'deck' && deck() ? 'deck' : 'decks');
    if (deck() && from === 'deck') renderDeck();
  }
  $('fc-review-exit').addEventListener('click', endReview);

  document.addEventListener('keydown', (e) => {
    if (!review || panes.review.hidden || !document.querySelector('.view.is-active[data-view="cards"]')) return;
    if (e.target instanceof Element && e.target.matches('input, textarea, select')) return;
    if (!review.queue.length) { if (e.key === 'Enter') endReview(); return; }
    if (!review.flipped && (e.code === 'Space' || e.key === 'Enter')) { e.preventDefault(); flip(); return; }
    if (review.flipped) {
      const r = RATINGS.find((x) => x.k === e.key) || (e.code === 'Space' || e.key === 'Enter' ? RATINGS[3] : null);
      if (r) { e.preventDefault(); rate(r); }
    }
  });

  // Opening the page from the sidebar always starts on the deck list (unless reviewing).
  document.querySelectorAll('.nav-item[data-view="cards"]').forEach((b) => b.addEventListener('click', () => { if (!review) showPane('decks'); }));

  renderDecks();
  return { allDue, decks, startReview: () => startReview(decks()), onChange: (fn) => store.onChange(fn), open: (id) => { showView('cards'); openDeck(id); } };
})();
