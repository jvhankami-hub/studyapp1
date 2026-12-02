// ---------- Subjects (courses) → blocks (chapters) → questions ----------
const LEGACY_KEY = 'subjects'; // where older versions kept data (localStorage)
const COLORS = ['#2f5d50', '#8a5a3b', '#4a5f86', '#8c7a3e', '#7a4a63', '#4f6b3a'];
const uid = () => crypto.randomUUID();

function seedSubjects() {
  const make = (name, color, blocks) => ({
    id: uid(), name, color, year: '', semester: '',
    blocks: blocks.map((b) => ({ id: uid(), name: b, questions: [] })),
  });
  return [
    make('Biology', COLORS[0], ['Chapter 1', 'Chapter 2', 'Chapter 3']),
    make('Calculus', COLORS[1], ['Limits', 'Derivatives']),
    make('Spanish', COLORS[2], ['Vocabulary', 'Grammar']),
    make('History', COLORS[3], ['Unit 1', 'Unit 2']),
  ];
}

// Older questions stored options as plain strings + an index. Give options stable ids
// and store the correct answer's id, letter and text.
function migrateQuestion(q) {
  if (Array.isArray(q.options) && typeof q.options[0] === 'string') {
    const options = q.options.map((text) => ({ id: uid(), text }));
    const correct = options[q.answer];
    q.options = options;
    q.answerId = correct ? correct.id : null;
    q.answerLetter = correct ? QuestionParser.LETTERS[q.answer] : '';
    q.answerText = correct ? correct.text : q.answerText || '';
  }
  delete q.answer;
  q.options = Array.isArray(q.options) ? q.options : [];
  q.answerId ??= null;
  q.answerLetter ??= '';
  q.explanation ??= '';
  q.topic ??= '';
  q.right ??= 0;
  q.wrong ??= 0;
  return q;
}

// Older saves used "columns" and had no year/semester; upgrade so nothing is lost.
function migrate(s) {
  if (!s.blocks) s.blocks = (s.columns || []).map((c) => ({ ...c, questions: [] }));
  delete s.columns;
  s.year ??= '';
  s.semester ??= '';
  s.blocks.forEach((b) => {
    b.questions = (Array.isArray(b.questions) ? b.questions : []).map(migrateQuestion);
  });
  return s;
}

function loadSubjects() {
  const tryParse = (t) => { try { const v = JSON.parse(t); return Array.isArray(v) ? v : null; } catch { return null; } };
  const data =
    tryParse(window.studyApp.loadData()) ??   // data file (current storage)
    tryParse(localStorage.getItem(LEGACY_KEY)) ?? // one-time move from older versions
    seedSubjects();
  return data.map(migrate);
}

let subjects = loadSubjects();

// Saving: changes are batched for 300ms, then written to the data file by the main
// process (see storage.js). Closing the window always does a final synchronous save.
const saveStatus = document.getElementById('save-status');
let saveTimer = null;

function saveSubjects() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSubjects, 300);
}

function flushSubjects() {
  clearTimeout(saveTimer);
  saveTimer = null;
  window.studyApp.saveData(JSON.stringify(subjects)).then(
    (ok) => { saveStatus.hidden = ok; },
    () => { saveStatus.hidden = false; },
  );
}

window.addEventListener('beforeunload', () => {
  clearTimeout(saveTimer);
  window.studyApp.saveDataSync(JSON.stringify(subjects));
});

flushSubjects();

let currentId = null;
const current = () => subjects.find((s) => s.id === currentId);

// ---------- Helpers ----------
const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// First click arms the button ("Delete?"), second click within 2.5s confirms.
function twoStepDelete(btn, idleLabel, onConfirm) {
  let timer;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (btn.classList.contains('armed')) {
      clearTimeout(timer);
      onConfirm();
      return;
    }
    btn.classList.add('armed');
    btn.textContent = 'Delete?';
    timer = setTimeout(() => {
      btn.classList.remove('armed');
      btn.textContent = idleLabel;
    }, 2500);
  });
}

// Play the leave animation, then run the callback.
function animateOut(node, done) {
  node.classList.add('leaving');
  node.addEventListener('animationend', done, { once: true });
}

// Inline-editable name: saves while typing, Enter/Escape finishes, empty falls back.
function bindNameInput(input, getObj, fallback, onChange) {
  input.addEventListener('input', () => {
    getObj().name = input.value;
    saveSubjects();
    onChange?.();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') input.blur();
  });
  input.addEventListener('blur', () => {
    if (!input.value.trim()) {
      input.value = fallback;
      getObj().name = fallback;
      saveSubjects();
      onChange?.();
    }
  });
}

// ---------- Subjects grid ----------
const grid = document.getElementById('subject-grid');
const emptyMsg = document.getElementById('subjects-empty');

// Study progress for a list of questions. "Learned" = answered right the last time.
function progressOf(questions) {
  let learned = 0, tried = 0, right = 0, wrong = 0;
  questions.forEach((q) => {
    if (q.right || q.wrong) tried++;
    if ((q.streak || 0) > 0 || q.mastered) learned++;
    right += q.right || 0;
    wrong += q.wrong || 0;
  });
  return { total: questions.length, learned, tried, accuracy: right + wrong ? Math.round((right / (right + wrong)) * 100) : 0 };
}
function progressBar(p) {
  const bar = el('div', 'learn-bar');
  const fill = el('span');
  fill.style.width = `${p.total ? (p.learned / p.total) * 100 : 0}%`;
  bar.append(fill);
  return bar;
}

function renderGrid() {
  grid.innerHTML = '';
  emptyMsg.hidden = subjects.length > 0;

  subjects.forEach((s) => {
    const card = el('article', 'subject');
    const swatch = el('span', 'swatch');
    swatch.style.background = s.color;
    const n = s.blocks.length;

    const del = el('button', 'card-delete', 'Delete');
    twoStepDelete(del, 'Delete', () => {
      animateOut(card, () => {
        subjects = subjects.filter((x) => x.id !== s.id);
        saveSubjects();
        renderGrid();
      });
    });

    const meta = [s.year, s.semester, `${n} ${n === 1 ? 'block' : 'blocks'}`].filter(Boolean).join(' · ');
    const p = progressOf(s.blocks.flatMap((b) => b.questions));
    card.append(swatch, el('h3', null, s.name), el('p', null, meta), del);
    if (p.total) {
      card.append(el('p', 'subject-progress', `${p.learned} of ${p.total} questions learned${p.tried ? ` · ${p.accuracy}% right` : ''}`), progressBar(p));
    }
    card.addEventListener('click', () => openSubject(s.id));
    grid.appendChild(card);
  });
}

document.getElementById('add-subject').addEventListener('click', () => {
  const s = {
    id: uid(),
    name: 'Untitled subject',
    color: COLORS[subjects.length % COLORS.length],
    year: '',
    semester: '',
    blocks: [],
  };
  subjects.push(s);
  saveSubjects();
  renderGrid();
  openSubject(s.id, { focusTitle: true });
});

// ---------- Subject detail ----------
const titleInput = document.getElementById('subject-name');
const board = document.getElementById('board');

bindNameInput(titleInput, current, 'Untitled subject');

// Academic year / semester for the open subject.
const yearInput = document.getElementById('subject-year');
const semInput = document.getElementById('subject-semester');
yearInput.addEventListener('input', () => { current().year = yearInput.value.trim(); saveSubjects(); });
semInput.addEventListener('input', () => { current().semester = semInput.value.trim(); saveSubjects(); });

document.getElementById('subject-back').addEventListener('click', () => {
  renderGrid();
  showView('subjects');
});

twoStepDelete(document.getElementById('subject-delete'), 'Delete subject', () => {
  subjects = subjects.filter((x) => x.id !== currentId);
  saveSubjects();
  renderGrid();
  showView('subjects');
  resetSubjectDelete();
});

function resetSubjectDelete() {
  const b = document.getElementById('subject-delete');
  b.classList.remove('armed');
  b.textContent = 'Delete subject';
}

function openSubject(id, { focusTitle = false } = {}) {
  currentId = id;
  resetSubjectDelete();
  titleInput.value = current().name;
  yearInput.value = current().year;
  semInput.value = current().semester;
  renderBoard();
  showView('subject', 'subjects');
  if (focusTitle) setTimeout(() => { titleInput.focus(); titleInput.select(); }, 60);
}

function renderBlock(blk, { isNew = false } = {}) {
  const block = el('div', 'block' + (isNew ? ' entering' : ''));

  const name = el('input', 'block-name');
  name.type = 'text';
  name.spellcheck = false;
  name.value = blk.name;
  bindNameInput(name, () => blk, 'Untitled');

  const del = el('button', 'block-delete', '×');
  del.title = 'Delete block';
  twoStepDelete(del, '×', () => {
    animateOut(block, () => {
      const s = current();
      s.blocks = s.blocks.filter((b) => b.id !== blk.id);
      saveSubjects();
      block.remove();
    });
  });

  const n = blk.questions.length;
  const p = progressOf(blk.questions);
  const meta = el('p', 'block-meta', [`${n} ${n === 1 ? 'question' : 'questions'}`, p.tried ? `${p.learned} learned` : '', p.tried ? `${p.accuracy}% right` : ''].filter(Boolean).join(' · '));

  block.append(name, del, meta);
  if (n) block.append(progressBar(p));
  // Clicking the card opens the block; clicking the name renames it instead.
  name.addEventListener('click', (e) => e.stopPropagation());
  block.addEventListener('click', () => openBlock(blk.id));
  return { block, name };
}

function renderBoard() {
  board.innerHTML = '';
  current().blocks.forEach((blk) => board.appendChild(renderBlock(blk).block));

  const add = el('button', 'add-block');
  add.append(el('span', 'plus', '+'), el('span', null, 'Add block'));
  add.addEventListener('click', () => {
    const blk = { id: uid(), name: 'New block', questions: [] };
    current().blocks.push(blk);
    saveSubjects();
    const { block, name } = renderBlock(blk, { isNew: true });
    board.insertBefore(block, add);
    block.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    name.focus();
    name.select();
  });
  board.appendChild(add);
}

// Keep progress on the cards current when coming back to Subjects from the sidebar.
document.querySelectorAll('.nav-item[data-view="subjects"]').forEach((b) => b.addEventListener('click', renderGrid));

renderGrid();
