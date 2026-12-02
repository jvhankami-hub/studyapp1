// Import page: paste → automatic parsing → choose course & chapter → preview / fix → import.
// Uses: QuestionParser (parser.js); subjects, saveSubjects, flushSubjects, uid, el, COLORS,
// renderGrid, openSubject (subjects.js); openBlock, plural (blocks.js); showView (renderer.js).

(() => {
  const P = QuestionParser;
  const $ = (id) => document.getElementById(id);

  const textEl = $('imp-text');
  const listEl = $('imp-list');
  const listBox = $('imp-listbox');
  const emptyEl = $('imp-empty');
  const counterEl = $('imp-counter');
  const filtersEl = $('imp-filters');
  const searchEl = $('imp-search');
  const importBtn = $('imp-import');
  const resultEl = $('imp-result');
  const clearBtn = $('imp-clear');
  const yearIn = $('imp-year');
  const semIn = $('imp-sem');
  const courseSel = $('imp-course');
  const courseNew = $('imp-course-new');
  const chapterSel = $('imp-chapter');
  const chapterNew = $('imp-chapter-new');
  const topicIn = $('imp-topic');

  const NEW = '__new';
  const DRAFT_KEY = 'importDraft';
  const DEST_KEY = 'importDest';

  // ---------- State ----------
  let items = [];            // parsed (and possibly edited) questions, in paste order
  let skipped = [];          // text blocks that weren't questions (intro/outro chatter)
  let overrides = new Map(); // uiKey -> edited fields, or null if deleted from the preview
  let openKeys = new Set();  // expanded previews
  let editingKey = null;
  let filter = 'all';
  let lastResult = null;     // { node } shown after an import

  const isReady = (it) => it.valid && (!it.duplicate || it.includeDuplicate);

  // =====================================================================
  // Parsing
  // =====================================================================
  function existingKeys() {
    const course = subjects.find((s) => s.id === courseSel.value);
    const map = new Map();
    course?.blocks.forEach((b) => b.questions.forEach((q) => {
      if (q.options.length) map.set(P.dupKey(q.q, q.options.map((o) => o.text)), b.name);
    }));
    return map;
  }

  function reparse() {
    const res = P.parse(textEl.value);
    const seen = new Map();
    items = [];
    for (const it of res.items) {
      // Stable key per question block, so edits survive further typing in the paste box.
      const n = (seen.get(it.key) || 0) + 1;
      seen.set(it.key, n);
      it.uiKey = `${it.key}\u0000${n}`;
      if (overrides.has(it.uiKey)) {
        const o = overrides.get(it.uiKey);
        if (o === null) continue; // deleted from preview
        Object.assign(it, structuredClone(o));
        P.validate(it);
      }
      items.push(it);
    }
    skipped = res.skipped;
    remarkDuplicates();
    saveDraft();
  }

  function remarkDuplicates() {
    P.markDuplicates(items, existingKeys());
    render();
  }

  let parseTimer = null;
  textEl.addEventListener('input', () => {
    lastResult = null;
    clearTimeout(parseTimer);
    parseTimer = setTimeout(reparse, 120);
  });

  // =====================================================================
  // Rendering
  // =====================================================================
  const FILTERS = [
    ['all', 'All', () => true],
    ['valid', 'Valid', (it) => it.valid && !it.duplicate],
    ['invalid', 'Invalid', (it) => !it.valid],
    ['duplicate', 'Duplicates', (it) => it.valid && !!it.duplicate],
    ['noexpl', 'No explanation', (it) => !it.explanation],
  ];

  function render() {
    renderCounter();
    renderFilters();
    renderList();
    renderImportButton();
  }

  function renderCounter() {
    const n = items.length;
    let text = n ? `${plural(n, 'question')} detected` : textEl.value.trim() ? 'No questions detected yet' : 'No questions yet';
    if (skipped.length) text += ` · ${plural(skipped.length, 'block')} of other text ignored`;
    counterEl.textContent = text;
  }

  function renderFilters() {
    filtersEl.innerHTML = '';
    FILTERS.forEach(([key, label, pred]) => {
      const count = items.filter(pred).length;
      const chip = el('button', 'chip' + (filter === key ? ' is-active' : '') + (key === 'invalid' && count ? ' bad' : '') + (key === 'duplicate' && count ? ' warn' : ''));
      chip.append(label, el('b', null, String(count)));
      chip.addEventListener('click', () => { filter = key; render(); });
      filtersEl.appendChild(chip);
    });
  }

  function matchesSearch(it, q) {
    if (!q) return true;
    return [it.question, it.explanation, it.topic, ...it.options.map((o) => o.text)].join('\n').toLowerCase().includes(q);
  }

  function renderList() {
    const pred = FILTERS.find((f) => f[0] === filter)[2];
    const q = searchEl.value.trim().toLowerCase();
    const shown = items.filter((it) => pred(it) && matchesSearch(it, q));

    listEl.innerHTML = '';
    const frag = document.createDocumentFragment();

    if (filter === 'all' && !q && skipped.length) {
      const note = el('div', 'imp-skipped');
      note.append(el('b', null, 'Ignored (not questions): '));
      note.append(skipped.map((s) => `“${s.length > 70 ? s.slice(0, 70) + '…' : s}”`).join('  ·  '));
      frag.appendChild(note);
    }
    shown.forEach((it) => frag.appendChild(itemEl(it)));
    listEl.appendChild(frag);

    listBox.hidden = !items.length && !skipped.length;
    emptyEl.hidden = !listBox.hidden;
    if (items.length && !shown.length) {
      listEl.appendChild(el('p', 'imp-none', 'Nothing matches this filter.'));
    }
  }

  function displayNumber(it) {
    return it.number != null ? String(it.number) : '·';
  }

  function itemEl(it) {
    const open = openKeys.has(it.uiKey);
    const wrap = el('div', 'imp-item' + (!it.valid ? ' is-invalid' : it.duplicate ? ' is-dup' : '') + (open ? ' is-open' : ''));

    const row = el('button', 'imp-row');
    row.append(el('span', 'imp-num', displayNumber(it)), el('span', 'imp-q', it.question || '(no question text)'));
    if (it.edited) row.append(el('span', 'imp-badge ok', 'Edited'));
    if (!it.valid) row.append(el('span', 'imp-badge bad', 'Invalid'));
    else if (it.duplicate) row.append(el('span', 'imp-badge warn', it.includeDuplicate ? 'Duplicate · importing' : 'Duplicate'));
    if (!it.explanation) row.append(el('span', 'imp-badge muted', 'No explanation'));
    row.append(el('span', 'chev', '›'));
    row.addEventListener('click', () => {
      open ? openKeys.delete(it.uiKey) : openKeys.add(it.uiKey);
      if (editingKey === it.uiKey && open) editingKey = null;
      renderList();
    });
    wrap.appendChild(row);

    if (!open) {
      if (!it.valid) wrap.appendChild(el('p', 'imp-issue', it.issues[0] + (it.issues.length > 1 ? ` (+${it.issues.length - 1} more)` : '')));
      else if (it.duplicate) wrap.appendChild(el('p', 'imp-issue warn', dupText(it)));
      return wrap;
    }

    wrap.appendChild(editingKey === it.uiKey ? editForm(it) : detailEl(it));
    return wrap;
  }

  function dupText(it) {
    if (it.duplicate.kind === 'existing') return `Already saved in “${it.duplicate.where}”. It won't be imported again.`;
    const n = it.duplicate.of.number;
    return `Same as question ${n != null ? n : ''} earlier in this paste. Only the first copy is imported.`.replace('  ', ' ');
  }

  function detailEl(it) {
    const d = el('div', 'imp-detail');

    if (it.options.length) {
      const ol = el('ol', 'imp-options');
      it.options.forEach((o, i) => {
        const li = el('li', i === it.answerIndex ? 'is-correct' : '');
        li.append(el('span', 'imp-letter', o.letter), el('span', null, o.text || '(empty)'));
        if (i === it.answerIndex) li.append(el('span', 'imp-tick', '✓ correct'));
        ol.appendChild(li);
      });
      d.appendChild(ol);
    }

    if (it.answerRaw && it.answerIndex < 0) d.appendChild(meta('Answer line', it.answerRaw));
    d.appendChild(it.explanation ? meta('Explanation', it.explanation) : el('p', 'imp-meta muted', 'No explanation'));
    if (it.topic) d.appendChild(meta('Topic', it.topic));

    if (it.issues.length) {
      const ul = el('ul', 'imp-issues');
      it.issues.forEach((s) => ul.appendChild(el('li', null, s)));
      d.appendChild(ul);
    }
    if (it.duplicate) d.appendChild(el('p', 'imp-issue warn flush', dupText(it)));

    const actions = el('div', 'imp-actions');
    const edit = el('button', 'btn-ghost btn-sm', it.valid ? 'Edit' : 'Fix');
    edit.addEventListener('click', () => { editingKey = it.uiKey; renderList(); });
    const del = el('button', 'btn-ghost btn-sm', 'Remove');
    del.addEventListener('click', () => removeItem(it));
    actions.append(edit, del);

    if (it.duplicate && it.valid) {
      const lab = el('label', 'imp-check');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.checked = !!it.includeDuplicate;
      cb.addEventListener('change', () => {
        setOverride(it, { includeDuplicate: cb.checked });
        reparse();
      });
      lab.append(cb, 'Import anyway');
      actions.appendChild(lab);
    }
    d.appendChild(actions);
    return d;
  }

  function meta(label, text) {
    const p = el('p', 'imp-meta');
    p.append(el('b', null, label), text);
    return p;
  }

  // ---------- Inline editing ----------
  function currentFields(it) {
    return {
      question: it.question,
      options: it.options.map((o) => ({ ...o })),
      answerRaw: it.answerRaw,
      answerCount: it.answerCount,
      explanation: it.explanation,
      topic: it.topic,
      includeDuplicate: it.includeDuplicate,
      edited: it.edited,
    };
  }

  function setOverride(it, patch) {
    const base = overrides.get(it.uiKey) || currentFields(it);
    overrides.set(it.uiKey, { ...base, ...patch });
  }

  function removeItem(it) {
    const prev = overrides.has(it.uiKey) ? overrides.get(it.uiKey) : undefined;
    overrides.set(it.uiKey, null);
    reparse();
    showNote(`Removed question ${displayNumber(it)}.`, 'Undo', () => {
      if (prev === undefined) overrides.delete(it.uiKey); else overrides.set(it.uiKey, prev);
      reparse();
    });
  }

  function editForm(it) {
    const f = el('form', 'imp-edit');

    const qLabel = el('label', 'imp-edit-label', 'Question');
    const q = el('textarea', 'input');
    q.rows = 2;
    q.value = it.question;

    const optWrap = el('div', 'imp-edit-opts');
    optWrap.appendChild(el('span', 'imp-edit-label', 'Options (select the correct one)'));
    const group = 'ans-' + uid();
    let correct = it.answerIndex;
    if (correct < 0) {
      const m = (it.answerRaw || '').match(/^[(\[]?([A-Ha-h])(?:[).:\]]|\s|$)/);
      if (m) correct = P.LETTERS.indexOf(m[1].toUpperCase());
    }
    const rows = [];
    const addRow = (text, checked) => {
      const row = el('div', 'imp-edit-opt');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = group;
      radio.checked = checked;
      const letter = el('span', 'imp-letter');
      const input = el('input', 'input');
      input.value = text;
      input.spellcheck = false;
      const rm = el('button', 'block-delete', '×');
      rm.type = 'button';
      rm.title = 'Remove option';
      rm.addEventListener('click', () => { rows.splice(rows.indexOf(r), 1); row.remove(); relabel(); });
      row.append(radio, letter, input, rm);
      const r = { row, radio, input, letter, rm };
      rows.push(r);
      optWrap.appendChild(row);
    };
    const relabel = () => rows.forEach((r, i) => {
      r.letter.textContent = P.LETTERS[i] || '?';
      r.rm.hidden = rows.length <= P.REQUIRED_OPTIONS;
    });
    const count = Math.max(P.REQUIRED_OPTIONS, it.options.length);
    for (let i = 0; i < count; i++) addRow(it.options[i]?.text || '', i === correct);
    relabel();

    const exLabel = el('label', 'imp-edit-label', 'Explanation');
    const ex = el('textarea', 'input');
    ex.rows = 2;
    ex.value = it.explanation;

    const tLabel = el('label', 'imp-edit-label', 'Topic (optional)');
    const topic = el('input', 'input');
    topic.value = it.topic;

    const actions = el('div', 'imp-actions');
    const save = el('button', 'btn btn-sm', 'Save');
    save.type = 'submit';
    const cancel = el('button', 'btn-ghost btn-sm', 'Cancel');
    cancel.type = 'button';
    cancel.addEventListener('click', () => { editingKey = null; renderList(); });
    actions.append(save, cancel);

    f.append(qLabel, q, optWrap, exLabel, ex, tLabel, topic, actions);

    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const ci = rows.findIndex((r) => r.radio.checked);
      setOverride(it, {
        question: q.value.replace(/\s+/g, ' ').trim(),
        options: rows.map((r, i) => ({ letter: P.LETTERS[i], text: r.input.value.trim() })),
        answerRaw: ci >= 0 ? P.LETTERS[ci] : '',
        answerCount: ci >= 0 ? 1 : 0,
        explanation: ex.value.replace(/\s+/g, ' ').trim(),
        topic: topic.value.trim(),
        edited: true,
      });
      editingKey = null;
      reparse();
    });

    // Ctrl/Cmd+Enter saves; Escape cancels.
    f.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); f.requestSubmit(); }
      if (e.key === 'Escape') { e.stopPropagation(); editingKey = null; renderList(); }
    });
    setTimeout(() => q.focus(), 0);
    return f;
  }

  searchEl.addEventListener('input', renderList);

  // =====================================================================
  // Destination: year / semester / course / chapter / topic
  // =====================================================================
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const opt = (value, label) => { const o = el('option', null, label); o.value = value; return o; };

  function fillDatalist(id, values) {
    const dl = $(id);
    dl.innerHTML = '';
    [...new Set(values.filter(Boolean))].sort().forEach((v) => dl.appendChild(opt(v, v)));
  }

  function refreshCourses(keepId = courseSel.value) {
    fillDatalist('imp-years', subjects.map((s) => s.year));
    fillDatalist('imp-sems', subjects.map((s) => s.semester));

    const y = yearIn.value, s = semIn.value;
    const matches = subjects.filter((c) => (!y.trim() || same(c.year, y)) && (!s.trim() || same(c.semester, s)));

    courseSel.innerHTML = '';
    courseSel.appendChild(opt('', matches.length ? 'Choose a course' : 'No courses match'));
    const groups = new Map();
    matches.forEach((c) => {
      const label = [c.year, c.semester].filter(Boolean).join(' · ') || 'No year or semester set';
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(c);
    });
    [...groups.keys()].sort().forEach((label) => {
      const g = el('optgroup');
      g.label = label;
      groups.get(label).forEach((c) => g.appendChild(opt(c.id, c.name)));
      courseSel.appendChild(g);
    });
    courseSel.appendChild(opt(NEW, '+ New course…'));

    courseSel.value = [...courseSel.options].some((o) => o.value === keepId) ? keepId : '';
    courseNew.hidden = courseSel.value !== NEW;
  }

  function refreshChapters(keepId = chapterSel.value) {
    const course = subjects.find((s) => s.id === courseSel.value);
    chapterSel.innerHTML = '';
    if (courseSel.value === NEW) {
      chapterSel.appendChild(opt(NEW, '+ New chapter…'));
    } else {
      chapterSel.appendChild(opt('', course ? 'Choose a chapter' : 'Choose a course first'));
      course?.blocks.forEach((b) => chapterSel.appendChild(opt(b.id, `${b.name}  (${b.questions.length})`)));
      if (course) chapterSel.appendChild(opt(NEW, '+ New chapter…'));
    }
    chapterSel.disabled = !course && courseSel.value !== NEW;
    chapterSel.value = [...chapterSel.options].some((o) => o.value === keepId) ? keepId : chapterSel.options[0].value;
    chapterNew.hidden = chapterSel.value !== NEW;
  }

  function onCourseChange() {
    const course = subjects.find((s) => s.id === courseSel.value);
    if (course) {
      if (course.year) yearIn.value = course.year;
      if (course.semester) semIn.value = course.semester;
    }
    courseNew.hidden = courseSel.value !== NEW;
    if (!courseNew.hidden) courseNew.focus();
    refreshChapters();
    saveDest();
    remarkDuplicates();
  }

  courseSel.addEventListener('change', onCourseChange);
  chapterSel.addEventListener('change', () => {
    chapterNew.hidden = chapterSel.value !== NEW;
    if (!chapterNew.hidden) chapterNew.focus();
    saveDest();
    renderImportButton();
  });
  [yearIn, semIn].forEach((inp) => inp.addEventListener('input', () => {
    const before = courseSel.value;
    refreshCourses();
    if (courseSel.value !== before) onCourseChange();
    renderImportButton();
  }));
  [courseNew, chapterNew].forEach((inp) => inp.addEventListener('input', renderImportButton));

  function destError() {
    if (!courseSel.value) return 'Choose a course';
    if (courseSel.value === NEW && !courseNew.value.trim()) return 'Name the new course';
    if (!chapterSel.value) return 'Choose a chapter';
    if (chapterSel.value === NEW && !chapterNew.value.trim()) return 'Name the new chapter';
    return '';
  }

  function saveDest() {
    localStorage.setItem(DEST_KEY, JSON.stringify({ courseId: courseSel.value, chapterId: chapterSel.value }));
  }

  // =====================================================================
  // Import
  // =====================================================================
  function renderImportButton() {
    const ready = items.filter(isReady).length;
    const err = destError();
    importBtn.disabled = !ready || !!err;
    importBtn.textContent = ready ? `Import ${plural(ready, 'question')}` : 'Import questions';
    importBtn.title = ready && err ? err : '';
    if (!lastResult) {
      resultEl.className = 'imp-result';
      resultEl.textContent = ready && err ? `${err} to import.` : '';
    }
  }

  function doImport() {
    const ready = items.filter(isReady);
    if (!ready.length || destError()) return;

    let course;
    if (courseSel.value === NEW) {
      course = {
        id: uid(),
        name: courseNew.value.trim(),
        color: COLORS[subjects.length % COLORS.length],
        year: yearIn.value.trim(),
        semester: semIn.value.trim(),
        blocks: [],
      };
      subjects.push(course);
    } else {
      course = subjects.find((s) => s.id === courseSel.value);
      // Fill in year/semester if the course didn't have them yet (never overwrite).
      if (!course.year && yearIn.value.trim()) course.year = yearIn.value.trim();
      if (!course.semester && semIn.value.trim()) course.semester = semIn.value.trim();
    }

    let chapter;
    if (chapterSel.value === NEW) {
      chapter = { id: uid(), name: chapterNew.value.trim(), questions: [] };
      course.blocks.push(chapter);
    } else {
      chapter = course.blocks.find((b) => b.id === chapterSel.value);
    }

    // Append — existing questions in the chapter are never touched.
    const topic = topicIn.value.trim();
    chapter.questions.push(...ready.map((it) => P.toStored(it, topic)));
    flushSubjects();
    renderGrid();

    // Keep only the questions that still need fixing (with their edits).
    const keep = items.filter((it) => !it.valid);
    const newOverrides = new Map();
    const seen = new Map();
    keep.forEach((it) => {
      const n = (seen.get(it.key) || 0) + 1;
      seen.set(it.key, n);
      if (overrides.has(it.uiKey)) newOverrides.set(`${it.key}\u0000${n}`, overrides.get(it.uiKey));
    });
    overrides = newOverrides;
    openKeys = new Set();
    editingKey = null;
    filter = 'all';
    textEl.value = keep.map((it) => it.raw).join('\n\n');
    courseNew.value = '';
    chapterNew.value = '';

    refreshCourses(course.id);
    refreshChapters(chapter.id);
    saveDest();
    reparse();

    const msg = el('div', 'imp-result-msg');
    msg.append(el('strong', null, `Saved ${plural(ready.length, 'question')}`), ` to ${course.name} › ${chapter.name}.`);
    if (keep.length) msg.append(` ${plural(keep.length, 'question')} still need${keep.length === 1 ? 's' : ''} fixing and ${keep.length === 1 ? 'is' : 'are'} kept below.`);
    const study = el('button', 'btn-ghost btn-sm', 'Start studying');
    study.addEventListener('click', () => { openSubject(course.id); openBlock(chapter.id); });
    showResult(msg, study);
  }

  function showResult(...nodes) {
    lastResult = true;
    resultEl.className = 'imp-result good';
    resultEl.innerHTML = '';
    resultEl.append(...nodes);
  }

  // Small inline note with an action (e.g. Undo). Doesn't replace an import result for long.
  let noteTimer = null;
  function showNote(text, actionLabel, action) {
    lastResult = true;
    resultEl.className = 'imp-result';
    resultEl.innerHTML = '';
    const b = el('button', 'btn-text', actionLabel);
    b.addEventListener('click', () => { clearTimeout(noteTimer); lastResult = null; action(); renderImportButton(); });
    resultEl.append(text, ' ', b);
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { lastResult = null; renderImportButton(); }, 6000);
  }

  importBtn.addEventListener('click', doImport);

  // Ctrl+Enter anywhere on the page imports.
  document.addEventListener('keydown', (e) => {
    if (!document.querySelector('.view[data-view="import"].is-active')) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !editingKey) { e.preventDefault(); doImport(); }
  });

  // =====================================================================
  // Paste / clear / prompt
  // =====================================================================
  $('imp-paste').addEventListener('click', async () => {
    const clip = await window.studyApp.readClipboard();
    if (!clip.trim()) return;
    textEl.value = textEl.value.trim() ? `${textEl.value.trimEnd()}\n\n${clip}` : clip;
    lastResult = null;
    reparse();
    textEl.focus();
  });

  let undoClear = null;
  let clearTimer = null;
  clearBtn.addEventListener('click', () => {
    if (undoClear) {
      textEl.value = undoClear.text;
      overrides = undoClear.overrides;
      undoClear = null;
      clearBtn.textContent = 'Clear text';
      reparse();
      return;
    }
    if (!textEl.value) return;
    undoClear = { text: textEl.value, overrides: new Map(overrides) };
    textEl.value = '';
    overrides = new Map();
    openKeys = new Set();
    editingKey = null;
    lastResult = null;
    reparse();
    clearBtn.textContent = 'Undo clear';
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => { undoClear = null; clearBtn.textContent = 'Clear text'; }, 8000);
  });

  const CHATGPT_PROMPT = `Turn the attached slides into multiple-choice study questions.

Use EXACTLY this format, with a blank line between questions and no other text before or after:

1. Question text
A) option
B) option
C) option
D) option
Answer: B
Explanation: one or two sentences explaining why.

Rules:
- Exactly 4 options (A–D) per question and exactly one correct answer.
- The "Answer:" line contains only the letter.
- Keep the correct option short (a few words) so it also works as a typed answer.
- No "All of the above" or "None of the above" options.
- Number the questions 1, 2, 3, … and don't use bold or other formatting.`;

  const promptBtn = $('imp-copy-prompt');
  promptBtn.addEventListener('click', async () => {
    await window.studyApp.copyText(CHATGPT_PROMPT);
    promptBtn.textContent = 'Copied';
    setTimeout(() => (promptBtn.textContent = 'Copy ChatGPT prompt'), 1800);
  });

  // =====================================================================
  // Draft (paste text + edits survive restarts until imported)
  // =====================================================================
  let draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ text: textEl.value, overrides: [...overrides] }));
      } catch { /* draft is a convenience; the saved questions live in the data file */ }
    }, 400);
  }

  function loadDraft() {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY));
      if (d && typeof d.text === 'string') {
        textEl.value = d.text;
        overrides = new Map(d.overrides || []);
      }
    } catch {}
  }

  // =====================================================================
  // Entry points
  // =====================================================================
  function openImport(dest) {
    const saved = (() => { try { return JSON.parse(localStorage.getItem(DEST_KEY)) || {}; } catch { return {}; } })();
    const target = dest || saved;
    const course = subjects.find((s) => s.id === target.courseId);
    if (dest && course) {
      yearIn.value = course.year;
      semIn.value = course.semester;
    }
    refreshCourses(target.courseId);
    refreshChapters(target.chapterId);
    if (course && courseSel.value === course.id) onCourseChange();
    if (target.chapterId && [...chapterSel.options].some((o) => o.value === target.chapterId)) {
      chapterSel.value = target.chapterId;
      chapterNew.hidden = true;
    }
    lastResult = null;
    showView('import');
    renderImportButton();
    if (!textEl.value.trim()) setTimeout(() => textEl.focus(), 60);
  }

  document.querySelector('.nav-item[data-view="import"]').addEventListener('click', () => openImport());

  window.openImport = openImport;
  // For automated tests: summary of the current preview.
  window.importerStats = () => ({
    total: items.length,
    valid: items.filter(FILTERS[1][2]).length,
    invalid: items.filter(FILTERS[2][2]).length,
    duplicates: items.filter(FILTERS[3][2]).length,
    noExplanation: items.filter(FILTERS[4][2]).length,
    ready: items.filter(isReady).length,
    skipped: skipped.length,
  });

  loadDraft();
  refreshCourses();
  refreshChapters();
  reparse();
})();
