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
  // Decks are grouped by class (subject), in the same order as the Subjects page; "No class" last.
  const collapsed = new Set(JSON.parse(localStorage.getItem('fc.collapsed') || '[]'));
  const saveCollapsed = () => localStorage.setItem('fc.collapsed', JSON.stringify([...collapsed]));

  function newDeck(subjectId = '') {
    const d = { id: uid(), name: '', subjectId, createdAt: Date.now(), cards: [] };
    decks().push(d);
    save();
    openDeck(d.id);
    $('fc-deck-name').focus();
  }

  function renderDecks() {
    const box = $('fc-deck-list');
    box.innerHTML = '';
    const known = new Set(subjects.map((s) => s.id));
    const groups = subjects.map((s) => ({ id: s.id, name: s.name || 'Untitled class', list: decks().filter((d) => d.subjectId === s.id) }));
    groups.push({ id: '', name: 'No class', list: decks().filter((d) => !known.has(d.subjectId)) });
    groups.filter((g) => g.list.length).forEach((g) => {
      const sec = el('section', 'fc-group' + (collapsed.has(g.id) ? ' is-collapsed' : ''));
      const head = el('div', 'fc-group-head');
      const toggle = el('button', 'fc-group-toggle');
      const due = g.list.reduce((n, d) => n + dueIn(d), 0);
      const cards = g.list.reduce((n, d) => n + d.cards.length, 0);
      toggle.append(el('span', 'fc-caret', '›'), el('h2', null, g.name), el('span', 'fc-group-meta', `${plural(g.list.length, 'deck')} · ${plural(cards, 'card')}`));
      toggle.addEventListener('click', () => {
        collapsed.has(g.id) ? collapsed.delete(g.id) : collapsed.add(g.id);
        saveCollapsed();
        sec.classList.toggle('is-collapsed');
      });
      const dueEl = el('span', 'due' + (due ? '' : ' muted'), `${due} due`);
      const study = el('button', 'btn-ghost btn-sm', 'Study class');
      study.disabled = !g.list.some((x) => x.cards.length);
      study.addEventListener('click', () => startReview(g.list));
      const add = el('button', 'btn-ghost btn-sm', '+ Deck');
      add.title = g.id ? `New deck in ${g.name}` : 'New deck';
      add.addEventListener('click', () => newDeck(g.id));
      head.append(toggle, dueEl, study, add);
      const list = el('ul', 'deck-list');
      g.list.forEach((d) => list.appendChild(deckRow(d)));
      sec.append(head, list);
      box.appendChild(sec);
    });
    $('fc-empty').hidden = decks().length > 0;
    const total = allDue();
    $('fc-summary').textContent = decks().length ? `${plural(total, 'card')} due today` : '';
    $('fc-study-all').disabled = !decks().some((x) => x.cards.length);
  }

  function deckRow(d) {
      const li = el('li', 'deck deck-click');
      const info = el('div');
      info.append(el('h3', null, d.name || 'Untitled deck'), el('p', null, plural(d.cards.length, 'card')));
      const n = dueIn(d);
      const study = el('button', 'btn-ghost', 'Study');
      study.disabled = !d.cards.length;
      study.addEventListener('click', (e) => { e.stopPropagation(); startReview([d]); });
      li.append(info, el('span', 'due' + (n ? '' : ' muted'), `${n} due`), study);
      li.addEventListener('click', () => openDeck(d.id));
      return li;
  }

  $('fc-new-deck').addEventListener('click', () => newDeck());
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
    $('fc-study').disabled = !d.cards.length;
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
    const back = renderRich(el('div', 'fc-card-side fc-card-back fc-rich'), c.back);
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

  // Two formats:
  //  1. Q:/A: blocks (from the ChatGPT prompt): answers can span many lines,
  //     with lists and | tables |. Blocks end at "---" or the next Q:.
  //  2. One card per line: "front | back", tab, or " - ".
  function parseBulk(text) {
    if (/^\s*(?:\*\*)?Q\s*\d*\s*[:.]/im.test(text)) return parseBlocks(text);
    return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.split(/\t|\s\|\s|\|| - | – | — /);
      if (m.length < 2) return null;
      const front = m[0].trim(), back = m.slice(1).join(' - ').trim();
      return front && back ? [front, back] : null;
    }).filter(Boolean);
  }
  function parseBlocks(text) {
    const out = [];
    let cur = null, side = 'f';
    const push = () => {
      if (!cur) return;
      const f = cur.f.join('\n').trim(), b = cur.b.join('\n').trim();
      if (f && b) out.push([f, b]);
      cur = null;
    };
    text.replace(/```[a-z]*/gi, '').split(/\r?\n/).forEach((raw) => {
      const line = raw.replace(/\s+$/, '');
      let m;
      if ((m = line.match(/^\s*(?:\*\*)?Q\s*\d*\s*[:.](?:\*\*)?\s*(.*)$/i))) { push(); cur = { f: [m[1]], b: [] }; side = 'f'; return; }
      if (cur && (m = line.match(/^\s*(?:\*\*)?A\s*[:.](?:\*\*)?\s*(.*)$/i))) { side = 'b'; cur.b.push(m[1]); return; }
      if (/^\s*(-{3,}|={3,})\s*$/.test(line)) { push(); return; }
      if (cur) cur[side].push(line);
    });
    push();
    return out;
  }

  // Shows a card side with light formatting: "- " bullets, "1. " lists,
  // | markdown | tables | (for compare/contrast) and **bold**.
  // Shows a card side with light formatting: "- " bullets, "1. " lists,
  // | markdown | tables |, **bold**, and compare/contrast boxes:
  //   [Positive feedback]      <- a line in square brackets starts a box
  //   - ...
  //   [Negative feedback]
  //   - ...
  // Consecutive boxes sit side by side, however many there are. A line
  // starting with "Key difference", "Similarit", "Summary" or "In short"
  // (or "[end]") closes the boxes.
  const BOX_HEAD = /^\s*\[([^\[\]]{1,80})\]\s*:?\s*$/;
  const BOX_END = /^\s*(\*\*)?(key difference|key differences|similarit|summary|in short|overall)\b/i;
  function renderRich(target, text) {
    const lines = String(text).split('\n');
    let html = '', i = 0;
    while (i < lines.length) {
      if (BOX_HEAD.test(lines[i]) && !/^\s*\[end\]\s*$/i.test(lines[i])) {
        const boxes = [];
        while (i < lines.length && !BOX_END.test(lines[i]) && !/^\s*\[end\]\s*$/i.test(lines[i])) {
          const m = lines[i].match(BOX_HEAD);
          if (m) boxes.push({ title: m[1].trim(), lines: [] });
          else boxes[boxes.length - 1].lines.push(lines[i]);
          i++;
        }
        if (i < lines.length && /^\s*\[end\]\s*$/i.test(lines[i])) i++;
        html += '<div class="fc-boxes">' + boxes.map((b) =>
          '<div class="fc-box"><div class="fc-box-title">' + richInline(b.title) + '</div>' + richLines(b.lines) + '</div>').join('') + '</div>';
        continue;
      }
      const start = i;
      while (i < lines.length && !(BOX_HEAD.test(lines[i]) && !/^\s*\[end\]\s*$/i.test(lines[i]))) i++;
      html += richLines(lines.slice(start, i).filter((l) => !/^\s*\[end\]\s*$/i.test(l)));
    }
    target.innerHTML = html;
    return target;
  }
  function richInline(t) {
    return t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }
  function richLines(lines) {
    const isRow = (l) => /^\s*\|.*\|\s*$/.test(l), isSep = (l) => /^\s*\|[\s:|-]+\|\s*$/.test(l);
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const ul = /^\s*[-*•]\s+/, ol = /^\s*\d+[.)]\s+/;
    while (lines.length && !lines[0].trim()) lines = lines.slice(1);
    while (lines.length && !lines[lines.length - 1].trim()) lines = lines.slice(0, -1);
    let html = '', i = 0;
    while (i < lines.length) {
      const l = lines[i];
      if (isRow(l)) {
        const rows = [];
        while (i < lines.length && isRow(lines[i])) rows.push(lines[i++]);
        const hasHead = rows.length > 1 && isSep(rows[1]);
        const body = rows.filter((r) => !isSep(r)).map(cells);
        html += '<table class="fc-table">' + body.map((r, k) => '<tr>' + r.map((c) => (hasHead && k === 0 ? '<th>' + richInline(c) + '</th>' : '<td>' + richInline(c) + '</td>')).join('') + '</tr>').join('') + '</table>';
        continue;
      }
      if (ul.test(l) || ol.test(l)) {
        const re = ul.test(l) ? ul : ol, tag = re === ul ? 'ul' : 'ol';
        html += '<' + tag + ' class="fc-list">';
        while (i < lines.length && re.test(lines[i])) html += '<li>' + richInline(lines[i++].replace(re, '')) + '</li>';
        html += '</' + tag + '>';
        continue;
      }
      html += l.trim() ? '<div>' + richInline(l) + '</div>' : '<div class="fc-gap"></div>';
      i++;
    }
    return html;
  }

  const CHATGPT_PROMPT = `Turn the questions and answers I paste at the end into flashcards for my study app. The app reads your reply with a strict parser, so follow this format exactly.

OUTPUT
- Put ALL the cards inside ONE single code block (so I can press its Copy button). Nothing before or after the code block.
- Inside the code block, plain text only: no headings (#), no emojis.

CARD FORMAT
Q: <question, short and clear>
A: <answer, can span several lines>
---

- Every card starts with "Q:" and its answer starts with "A:".
- Put "---" on its own line between cards.
- Lists: one item per line starting with "- " (use "1. ", "2. " only when order matters).
- Use **double asterisks** for key terms only.

COMPARE / CONTRAST CARDS
When a question compares, contrasts, or asks for the difference/similarities between two or more things (any number), split the answer into boxes. Each box starts with the thing's name in square brackets on its own line, followed by its points as a "- " list. After the last box, add one line starting with "Key difference:". Example:

Q: Compare positive and negative feedback.
A:
[Positive feedback]
- Amplifies the change away from the set point
- Example: blood clotting, childbirth contractions
[Negative feedback]
- Reverses the change back toward the set point
- Example: body temperature, blood glucose
Key difference: positive feedback increases the change, negative feedback cancels it.
---

- Use one box per thing being compared (3 things = 3 boxes).
- Keep the points in each box parallel (same aspects, same order) so they line up.
- If similarities matter, add them as their own box: [Similarities].
- Never put square brackets anywhere else in the cards.

CONTENT RULES
- Keep my wording and facts; do not add information I did not give.
- If one answer covers several separate ideas, split it into separate cards.

My questions and answers:
`;
  $('fc-copy-prompt').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(CHATGPT_PROMPT); }
    catch { const t = document.createElement('textarea'); t.value = CHATGPT_PROMPT; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    flash('Prompt copied. Paste it into ChatGPT, add your Q&A after it, then paste the reply here.');
  });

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
  // ---------- Saved sessions ----------
  // The session in progress is saved after every card, so leaving and coming
  // back offers to pick up where you stopped. One saved session per deck set.
  const sessKey = (ds) => 'fc.session.' + ds.map((d) => d.id).sort().join(',');
  const shuffleOn = () => localStorage.getItem('fc.shuffle') !== '0';
  function saveSession() {
    if (!review) return;
    const ids = (arr) => arr.map((x) => x.card.id);
    if (!review.queue.length && !review.pool.length) { localStorage.removeItem(review.key); return; }
    localStorage.setItem(review.key, JSON.stringify({
      queue: ids(review.queue), pool: ids(review.pool), round: review.round, roundDone: review.roundDone,
      roundTotal: review.roundTotal, done: review.done, total: review.total, again: review.again,
    }));
  }
  function loadSession(fromDecks) {
    let s;
    try { s = JSON.parse(localStorage.getItem(sessKey(fromDecks)) || 'null'); } catch { s = null; }
    if (!s) return null;
    const byId = new Map();
    fromDecks.forEach((d) => d.cards.forEach((c) => byId.set(c.id, { deckId: d.id, card: c })));
    const map = (ids) => ids.map((id) => byId.get(id)).filter(Boolean);
    const queue = map(s.queue), pool = map(s.pool);
    return queue.length || pool.length ? { ...s, queue, pool } : null;
  }
  function orderCards(list) {
    if (shuffleOn()) {
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    } else {
      const pos = new Map();
      decks().forEach((d, di) => d.cards.forEach((c, ci) => pos.set(c.id, di * 1e6 + ci)));
      list.sort((x, y) => pos.get(x.card.id) - pos.get(y.card.id));
    }
    return list;
  }

  function startReview(fromDecks) {
    const saved = loadSession(fromDecks);
    const dueCount = fromDecks.reduce((n, d) => n + d.cards.filter(isDue).length, 0);
    const allCount = fromDecks.reduce((n, d) => n + d.cards.length, 0);
    if (!saved && !allCount) return;
    review = { key: sessKey(fromDecks), decks: fromDecks, pool: [], queue: [], round: 0, roundDone: 0, done: 0, total: 0, again: 0, flipped: false, from: panes.deck.hidden ? 'decks' : 'deck' };
    $('fc-round-size').value = roundSize();
    $('fc-shuffle').checked = shuffleOn();
    showPane('review');
    showView('cards');
    if (!saved) { beginFresh(!dueCount); return; } // nothing due: study them all

    // Ask: resume, or start over.
    review.choosing = true;
    const stage = $('fc-stage');
    stage.innerHTML = '';
    $('fc-review-progress').textContent = '';
    $('fc-review-fill').style.width = `${(saved.done / saved.total) * 100}%`;
    const box = el('div', 'fc-done entering');
    box.append(el('h2', null, 'Continue where you left off?'),
      el('p', null, `Round ${saved.round} · ${saved.done} of ${saved.total} cards cleared · ${saved.queue.length + saved.pool.length} left`));
    const row = el('div', 'fc-resume-row');
    const resume = el('button', 'btn', 'Resume');
    resume.append(el('span', 'kbd', 'Enter'));
    resume.addEventListener('click', () => {
      Object.assign(review, saved, { choosing: false, flipped: false });
      Activity.session();
      renderReview();
    });
    const restart = el('button', 'btn-ghost', `Start over (${dueCount} due)`);
    restart.disabled = !dueCount;
    restart.addEventListener('click', () => beginFresh(false));
    const all = el('button', 'btn-ghost', `Start over (all ${allCount})`);
    all.addEventListener('click', () => beginFresh(true));
    row.append(resume, restart, all);
    box.append(row);
    stage.append(box);
    resume.focus();
  }

  function beginFresh(allCards) {
    const list = [];
    review.decks.forEach((d) => d.cards.filter((c) => allCards || isDue(c)).forEach((c) => list.push({ deckId: d.id, card: c })));
    if (!list.length) { localStorage.removeItem(review.key); endReview(); return; }
    Object.assign(review, { pool: orderCards(list), queue: [], round: 0, done: 0, total: list.length, again: 0, choosing: false });
    nextRound();
    saveSession();
    Activity.session();
    renderReview();
  }

  $('fc-shuffle').addEventListener('change', () => {
    localStorage.setItem('fc.shuffle', $('fc-shuffle').checked ? '1' : '0');
    if (!review || review.choosing) return;
    // Re-order everything not yet seen in this round; keep the current card first.
    const cur = review.queue.shift();
    const rest = orderCards(review.queue.concat(review.pool));
    const inRound = Math.max(0, review.roundTotal - review.roundDone - (cur ? 1 : 0));
    review.queue = (cur ? [cur] : []).concat(rest.splice(0, inRound));
    review.pool = rest;
    saveSession();
    renderReview();
  });

  // Rounds: study N cards at a time; "again" cards repeat inside the round
  // until it is cleared, then the next N come up. 0 = everything at once.
  const roundSize = () => Math.max(0, parseInt(localStorage.getItem('fc.round') ?? '15', 10) || 0);
  function nextRound() {
    const n = roundSize() || review.pool.length;
    review.queue = review.pool.splice(0, n);
    review.round++;
    review.roundDone = 0;
    review.roundTotal = review.queue.length;
    review.flipped = false;
  }
  $('fc-round-size').addEventListener('change', () => {
    const n = Math.max(0, parseInt($('fc-round-size').value, 10) || 0);
    $('fc-round-size').value = n;
    localStorage.setItem('fc.round', String(n));
    if (!review || !review.queue.length) return;
    // Resize the current round now: put extra cards back, or pull more in.
    const want = (n || Infinity) - review.roundDone;
    if (review.queue.length > want) review.pool.unshift(...review.queue.splice(Math.max(1, want)));
    else review.queue.push(...review.pool.splice(0, want - review.queue.length));
    review.roundTotal = review.roundDone + review.queue.length;
    saveSession();
    renderReview();
  });

  function renderReview() {
    const stage = $('fc-stage');
    stage.innerHTML = '';
    const multi = review.round > 1 || review.pool.length;
    $('fc-review-progress').textContent = review.queue.length
      ? (multi ? `Round ${review.round} · ${review.roundDone + 1}/${review.roundTotal} · ${review.done}/${review.total} total` : `${review.done + 1} / ${review.total}`)
      : '';

    if (!review.queue.length && review.pool.length) {
      const box = el('div', 'fc-done entering');
      box.append(el('h2', null, `Round ${review.round} done`), el('p', null, `${review.done} of ${review.total} cards cleared · ${review.pool.length} left`));
      const go = el('button', 'btn', 'Next round');
      go.append(el('span', 'kbd', 'Enter'));
      go.addEventListener('click', () => { nextRound(); saveSession(); renderReview(); });
      box.append(go);
      stage.append(box);
      go.focus();
      $('fc-review-fill').style.width = `${(review.done / review.total) * 100}%`;
      return;
    }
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
      box.append(el('hr', 'fc-divider'), renderRich(el('div', 'fc-big-back fc-rich'), card.back));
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
      review.roundDone++;
    }
    review.flipped = false;
    saveSession();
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
    if (review.choosing) return;
    if (!review.queue.length) {
      if (e.key === 'Enter') { e.preventDefault(); if (review.pool.length) { nextRound(); saveSession(); renderReview(); } else endReview(); }
      return;
    }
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
