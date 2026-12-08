// Block page and study sessions.
// Uses globals from subjects.js: subjects, saveSubjects, current, currentId,
// openSubject, el, twoStepDelete, animateOut, bindNameInput.
// Questions are added through the Import page (importer.js → openImport).

let currentBlockId = null;
const currentBlock = () => current()?.blocks.find((b) => b.id === currentBlockId);
const LETTERS = QuestionParser.LETTERS;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Multiple choice needs options and a known correct option id.
const isMC = (q) => q.options.length >= 2 && q.options.some((o) => o.id === q.answerId);

// =====================================================================
// Block page
// =====================================================================
const blockName = document.getElementById('block-name');
const blockBack = document.getElementById('block-back');
const qList = document.getElementById('q-list');
const qEmpty = document.getElementById('q-empty');
const qCount = document.getElementById('q-count');
const startMC = document.getElementById('start-mc');
const startSA = document.getElementById('start-sa');
const shuffleToggle = document.getElementById('shuffle-options');

shuffleToggle.checked = localStorage.getItem('shuffleOptions') !== 'false';
shuffleToggle.addEventListener('change', () => localStorage.setItem('shuffleOptions', String(shuffleToggle.checked)));
const shuffleQuestionsToggle = document.getElementById('shuffle-questions');
shuffleQuestionsToggle.checked = localStorage.getItem('shuffleQuestions') !== 'false';
shuffleQuestionsToggle.addEventListener('change', () => localStorage.setItem('shuffleQuestions', String(shuffleQuestionsToggle.checked)));

bindNameInput(blockName, currentBlock, 'Untitled');

blockBack.addEventListener('click', () => openSubject(currentId));

document.getElementById('add-questions').addEventListener('click', () =>
  openImport({ courseId: currentId, chapterId: currentBlockId }));

function openBlock(id) {
  currentBlockId = id;
  blockBack.textContent = `‹ ${current().name}`;
  blockName.value = currentBlock().name;
  renderQuestions();
  showView('block', 'subjects');
}

function renderQuestions() {
  const blk = currentBlock();
  const qs = blk.questions;
  qList.innerHTML = '';
  qEmpty.hidden = qs.length > 0;
  qCount.textContent = qs.length ? plural(qs.length, 'question') : 'Questions';

  startMC.disabled = !qs.some(isMC);
  startSA.disabled = qs.length === 0;

  const frag = document.createDocumentFragment();
  qs.forEach((q, i) => {
    const li = el('li', 'q-item');
    const body = el('div', 'q-body');
    const answer = q.answerLetter ? `${q.answerLetter} · ${q.answerText}` : q.answerText;
    body.append(el('p', 'q-text', q.q), el('p', 'q-answer', answer));
    if (q.topic) body.append(el('span', 'q-topic', q.topic));

    const stats = el('span', 'q-stats');
    if (q.right || q.wrong) stats.textContent = `${q.right} right · ${q.wrong} wrong${q.mastered ? " · mastered" : ""}`;

    const del = el('button', 'block-delete', '×');
    del.title = 'Delete question';
    twoStepDelete(del, '×', () => {
      animateOut(li, () => {
        blk.questions = blk.questions.filter((x) => x.id !== q.id);
        saveSubjects();
        renderQuestions();
      });
    });

    li.append(el('span', 'q-num', String(i + 1)), body, stats, del);
    frag.appendChild(li);
  });
  qList.appendChild(frag);
  renderResumeBar();
}

// =====================================================================
// Short-answer comparison (word-level diff)
// =====================================================================
// NFKC folds look-alikes (µ micro sign vs μ Greek mu, full-width letters, ligatures) before comparing.
const fold = (s) => s.normalize('NFKC').toLowerCase().normalize('NFKC');
const normWord = (w) => fold(w).replace(/[^\p{L}\p{N}]+/gu, '') || fold(w);
const normAll = (s) => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Returns [{type: 'same'|'wrong'|'missing', text}] comparing the user's words to the correct ones.
function diffWords(given, correct) {
  const a = given.trim().split(/\s+/).filter(Boolean);
  const b = correct.trim().split(/\s+/).filter(Boolean);
  const A = a.map(normWord), B = b.map(normWord);

  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);

  const ops = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && A[i] === B[j]) {
      ops.push({ type: 'same', text: b[j] }); i++; j++;
    } else if (i < a.length && (j >= b.length || dp[i + 1][j] >= dp[i][j + 1])) {
      ops.push({ type: 'wrong', text: a[i] }); i++;
    } else {
      ops.push({ type: 'missing', text: b[j] }); j++;
    }
  }
  return ops;
}

function renderDiff(ops) {
  const p = el('p', 'diff');
  ops.forEach((op, k) => {
    if (k) p.append(' ');
    const tag = op.type === 'wrong' ? 'del' : op.type === 'missing' ? 'ins' : 'span';
    p.append(el(tag, null, op.text));
  });
  return p;
}

// =====================================================================
// Spaced repetition settings
// =====================================================================
const safeJSON = (s) => { try { return JSON.parse(s) || {}; } catch { return {}; } };
const SRS_KEY = 'srsSettings';
const srs = { enabled: true, mode: 'questions', questions: 5, minutes: 10, auto: false, mastery: 2, ...safeJSON(localStorage.getItem(SRS_KEY)) };
const saveSrs = () => localStorage.setItem(SRS_KEY, JSON.stringify(srs));

// A "choice" says when a question comes back: { kind: 'q'|'min'|'end', n }
const defaultChoice = () => (srs.mode === 'time' ? { kind: 'min', n: srs.minutes } : { kind: 'q', n: srs.questions });
const choiceLabel = (c) => (c.kind === 'end' ? 'at the end' : c.kind === 'min' ? `in ${c.n} min` : `after ${plural(c.n, 'question')}`);
const sameChoice = (a, b) => a.kind === b.kind && a.n === b.n;

(() => {
  const $ = (id) => document.getElementById(id);
  const box = $('srs-settings');
  const enabled = $('srs-enabled'), auto = $('srs-auto'), def = $('srs-default'), unit = $('srs-unit'), mastery = $('srs-mastery');
  const modeBtns = box.querySelectorAll('#srs-mode .mode');
  const int = (v, lo, hi, fallback) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback; };

  function render() {
    enabled.checked = srs.enabled;
    auto.checked = srs.auto;
    modeBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.mode === srs.mode));
    def.value = srs.mode === 'time' ? srs.minutes : srs.questions;
    unit.textContent = srs.mode === 'time' ? 'minutes' : 'questions';
    mastery.value = srs.mastery;
    box.classList.toggle('is-off', !srs.enabled);
  }
  const update = (patch) => { Object.assign(srs, patch); saveSrs(); render(); };

  enabled.addEventListener('change', () => update({ enabled: enabled.checked }));
  auto.addEventListener('change', () => update({ auto: auto.checked }));
  modeBtns.forEach((b) => b.addEventListener('click', () => update({ mode: b.dataset.mode })));
  def.addEventListener('change', () => update(srs.mode === 'time'
    ? { minutes: int(def.value, 1, 600, srs.minutes) }
    : { questions: int(def.value, 1, 500, srs.questions) }));
  mastery.addEventListener('change', () => update({ mastery: int(mastery.value, 1, 10, srs.mastery) }));
  render();
})();

// =====================================================================
// Study session
// =====================================================================
const stage = document.getElementById('study-stage');
const progressText = document.getElementById('study-progress');
const progressFill = document.getElementById('progress-fill');
const SESSION_KEY = 'activeSession';
const MAX_ATTEMPTS_KEPT = 30;

let session = null;
// session = {
//   mode: 'mc'|'sa', queue: [question], index,
//   timed: [{ id, due }],        questions waiting on a timer
//   pending: { id: streak },     missed questions not yet mastered this session
//   seen: Set(id), firstRight, missed: Set(id), reviews,
//   answered, onKey, judge
// }
let waitTimer = null;

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const byId = (id) => currentBlock()?.questions.find((q) => q.id === id);

function newSession(mode, queue) {
  return { mode, queue, index: 0, timed: [], pending: {}, seen: new Set(), firstRight: 0, missed: new Set(), reviews: 0, answered: false };
}

function startSession(mode, questions) {
  const pool = mode === 'mc' ? questions.filter(isMC) : questions;
  if (!pool.length) return;
  session = newSession(mode, shuffleQuestionsToggle.checked ? shuffle(pool) : pool.slice());
  Activity.session();
  showView('study', 'subjects');
  renderStep();
}

startMC.addEventListener('click', () => startSession('mc', currentBlock().questions));
startSA.addEventListener('click', () => startSession('sa', currentBlock().questions));
document.getElementById('study-exit').addEventListener('click', endSession);

// Leaving mid-quiz keeps it saved; the block page offers "Resume".
function endSession() {
  setTimeout(pushMini, 0);
  clearInterval(waitTimer);
  session = null;
  renderQuestions();
  showView('block', 'subjects');
}

// ---------- Saving / resuming ----------
function persist() {
  if (!session) return;
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    courseId: currentId,
    blockId: currentBlockId,
    mode: session.mode,
    queue: session.queue.map((q) => q.id),
    index: session.index,
    answeredIndex: session.answered ? session.index : -1,
    timed: session.timed,
    pending: session.pending,
    seen: [...session.seen],
    missed: [...session.missed],
    firstRight: session.firstRight,
    reviews: session.reviews,
    savedAt: Date.now(),
  }));
}
const clearSaved = () => localStorage.removeItem(SESSION_KEY);
function savedSession(blockId) {
  const s = safeJSON(localStorage.getItem(SESSION_KEY));
  return s.blockId === blockId ? s : null;
}
const remaining = (s) => Math.max(0, s.queue.length - s.index) + s.timed.length;

function resumeSession() {
  const s = savedSession(currentBlockId);
  if (!s) return;
  const exists = (id) => !!byId(id);
  session = newSession(s.mode, s.queue.filter(exists).map(byId));
  // Index shifts if questions before it were deleted meanwhile.
  session.index = s.queue.slice(0, s.index).filter(exists).length;
  if (s.answeredIndex === s.index && exists(s.queue[s.index])) session.index++; // answered just before closing
  session.timed = s.timed.filter((t) => exists(t.id));
  session.pending = Object.fromEntries(Object.entries(s.pending).filter(([id]) => exists(id)));
  session.seen = new Set(s.seen);
  session.missed = new Set(s.missed.filter(exists));
  session.firstRight = s.firstRight;
  session.reviews = s.reviews;
  showView('study', 'subjects');
  pullDue();
  renderStep();
}

const resumeBar = document.getElementById('resume-bar');
document.getElementById('resume-btn').addEventListener('click', resumeSession);
document.getElementById('resume-discard').addEventListener('click', () => { clearSaved(); renderResumeBar(); });

function renderResumeBar() {
  const s = savedSession(currentBlockId);
  resumeBar.hidden = !s;
  if (s) {
    const kind = s.mode === 'mc' ? 'multiple choice' : 'short answer';
    document.getElementById('resume-text').textContent = `Unfinished ${kind} quiz · ${plural(remaining(s), 'question')} left`;
  }
}

// ---------- Scheduling ----------
// The same question object goes back into the queue; nothing is copied in the question bank.
function unschedule(id) {
  session.queue = session.queue.filter((q, i) => i <= session.index || q.id !== id);
  session.timed = session.timed.filter((t) => t.id !== id);
}

function schedule(q, c) {
  unschedule(q.id);
  if (c.kind === 'min') session.timed.push({ id: q.id, due: Date.now() + c.n * 60000 });
  else if (c.kind === 'end') session.queue.push(q);
  else session.queue.splice(Math.min(session.index + 1 + c.n, session.queue.length), 0, q);
  persist();
}

// Timed questions whose time has come go next.
function pullDue() {
  const now = Date.now();
  const due = session.timed.filter((t) => t.due <= now).sort((a, b) => a.due - b.due);
  if (!due.length) return;
  session.timed = session.timed.filter((t) => t.due > now);
  session.queue.splice(session.index, 0, ...due.map((t) => byId(t.id)).filter(Boolean));
}

// ---------- Flow ----------
function updateProgress() {
  const total = session.queue.length + session.timed.length;
  progressText.textContent = `${Math.min(session.index + 1, total)} / ${total}`;
  progressFill.style.width = `${(Math.min(session.index, total) / total) * 100}%`;
}

function setStage(node) {
  stage.classList.remove('stage-in');
  void stage.offsetWidth; // restart animation
  stage.innerHTML = '';
  stage.appendChild(node);
  stage.classList.add('stage-in');
  pushMini();
}

// Records one attempt. Returns a short note for review questions, if any.
function record(q, correct, { noSchedule = false } = {}) {
  session.answered = true;
  const first = !session.seen.has(q.id);
  if (first) {
    session.seen.add(q.id);
    if (correct) session.firstRight++;
    else session.missed.add(q.id);
  } else {
    session.reviews++;
  }

  if (correct) q.right = (q.right || 0) + 1;
  else q.wrong = (q.wrong || 0) + 1;
  q.streak = correct ? (q.streak || 0) + 1 : 0;
  q.mastered = q.streak >= srs.mastery;
  q.attempts = [...(q.attempts || []), { t: Date.now(), ok: correct, mode: session.mode, review: !first }].slice(-MAX_ATTEMPTS_KEPT);
  saveSubjects();
  Activity.answer(correct);

  let note = null;
  if (noSchedule || manualRepeat()) delete session.pending[q.id];
  else if (srs.enabled) {
    if (!correct) {
      session.pending[q.id] = 0;
      schedule(q, defaultChoice()); // provisional; the prompt can change it
    } else if (q.id in session.pending) {
      const streak = ++session.pending[q.id];
      if (streak < srs.mastery) {
        schedule(q, defaultChoice());
        note = `${srs.mastery - streak} more in a row to master · back ${choiceLabel(defaultChoice())}`;
      } else {
        delete session.pending[q.id];
        note = 'Mastered · removed from review';
      }
    }
  }
  persist();
  return note;
}

function next() {
  session.index++;
  pullDue();
  renderStep();
}

function renderStep() {
  popoutBtn.hidden = session.mode !== 'mc';
  session.mc = null;
  clearInterval(waitTimer);
  session.answered = false;
  if (session.index >= session.queue.length) {
    if (session.timed.length) return renderWaiting();
    clearSaved();
    return renderSummary();
  }
  updateProgress();
  persist();
  const q = session.queue[session.index];
  session.mode === 'mc' ? renderMC(q) : renderSA(q);
}

function nextButton() {
  const b = el('button', 'btn btn-lg', 'Next');
  b.append(el('span', 'kbd', 'Enter'));
  b.addEventListener('click', next);
  return b;
}

// Repeated questions get a red "Repeat" tag instead of a question number.
function eyebrowEl(review) {
  const p = el('p', 'eyebrow');
  if (review) p.append(el('span', 'repeat-tag', 'Repeat'));
  else p.textContent = `Question ${session.seen.size + 1}`;
  return p;
}

const explanationNode = (q) => (q.explanation ? el('p', 'explanation', q.explanation) : null);

// Manual mode: after every answer, pick when the question comes back, or just press Next.
const manualRepeat = () => srs.enabled && !srs.auto;
function repeatAfter(q, c) { schedule(q, c); next(); }

function repeatBox(q, more) {
  const box = el('div', 'srs');
  box.append(el('p', 'sa-label', 'See this again after how many questions? Or just press Next.'));
  const chip = (c, label) => {
    const b = el('button', 'chip', label);
    b.addEventListener('click', () => repeatAfter(q, c));
    return b;
  };
  const rowQ = el('div', 'srs-row');
  [3, 5, 10].forEach((n) => rowQ.append(chip({ kind: 'q', n }, `After ${n}`)));
  box.append(rowQ);
  if (more) {
    const custom = el('button', 'chip', 'Custom');
    custom.addEventListener('click', () => {
      const input = el('input', 'input srs-custom');
      input.type = 'number';
      input.min = '1';
      input.placeholder = '#';
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.stopPropagation();
        e.preventDefault();
        const n = Math.round(Number(input.value));
        if (n >= 1) repeatAfter(q, { kind: 'q', n });
      });
      custom.replaceWith(input);
      input.focus();
    });
    rowQ.append(custom, chip({ kind: 'end' }, 'At the end'));
    const rowT = el('div', 'srs-row');
    rowT.append(el('span', 'srs-or', 'or in'));
    [5, 10, 30].forEach((n) => rowT.append(chip({ kind: 'min', n }, `${n} min`)));
    box.append(rowT);
  }
  return box;
}

function afterWrong(q) {
  const frag = document.createDocumentFragment();
  if (manualRepeat()) frag.append(repeatBox(q, true));
  else if (srs.enabled) frag.append(el('p', 'srs-note', `Coming back ${choiceLabel(defaultChoice())}.`));
  frag.append(nextButton());
  return frag;
}

function afterRight(q, note) {
  const frag = document.createDocumentFragment();
  if (note) frag.append(el('p', 'srs-note', note));
  if (manualRepeat()) frag.append(repeatBox(q, false));
  frag.append(nextButton());
  return frag;
}

// ---------- Multiple choice ----------
function renderMC(q) {
  const wrap = el('div', 'study-card');
  const review = session.seen.has(q.id);
  wrap.append(eyebrowEl(review), el('h2', 'study-q', q.q));

  // Correctness is tracked by option id, so shuffling can't break it.
  const order = shuffleToggle.checked ? shuffle(q.options) : q.options.slice();
  session.mc = { q, order, eyebrow: review ? '' : `Question ${session.seen.size + 1}`, repeat: review, chosen: -1, correct: null, note: null };
  const opts = el('div', 'options');
  const feedback = el('div', 'feedback');
  const buttons = order.map((o, i) => {
    const b = el('button', 'option');
    b.append(el('span', 'option-key', String(i + 1)), el('span', null, o.text));
    b.addEventListener('click', () => choose(i));
    opts.appendChild(b);
    return b;
  });

  // "I don't know": shows the answer and explanation, then just moves on (no rescheduling).
  const idk = el('button', 'option option-idk');
  idk.append(el('span', 'option-key', '?'), el('span', null, "I don't know"));
  idk.addEventListener('click', () => choose(-1));
  opts.appendChild(idk);

  function choose(i) {
    if (session.answered) return;
    const dontKnow = i === -1;
    const correct = !dontKnow && order[i].id === q.answerId;
    const note = record(q, correct, { noSchedule: dontKnow });
    Object.assign(session.mc, {
      chosen: i,
      correct,
      idk: dontKnow,
      note: correct ? note : !dontKnow && srs.enabled && srs.auto ? `Back ${choiceLabel(defaultChoice())}` : null,
    });
    buttons.forEach((b, k) => {
      b.disabled = true;
      if (order[k].id === q.answerId) b.classList.add('right');
      else if (k === i) b.classList.add('wrong');
      else b.classList.add('dim');
    });
    idk.disabled = true;
    idk.classList.add(dontKnow ? 'chosen' : 'dim');
    const verdict = correct ? ['verdict right', 'Correct'] : dontKnow ? ['verdict', 'Here’s the answer'] : ['verdict wrong', 'Not quite'];
    feedback.append(el('p', verdict[0], verdict[1]));
    const ex = explanationNode(q);
    if (ex) feedback.append(ex);
    feedback.append(correct ? afterRight(q, note) : dontKnow && !manualRepeat() ? nextButton() : afterWrong(q));
    pushMini();
  }

  session.onKey = (e) => {
    if (!session.answered) {
      const k = e.key.toUpperCase();
      if (k === '?' || k === '0') return choose(-1);
      const idx = /^[1-8]$/.test(k) ? Number(k) - 1 : LETTERS.indexOf(k);
      if (idx >= 0 && idx < order.length) choose(idx);
    } else if (e.key === 'Enter') next();
  };

  wrap.append(opts, feedback);
  setStage(wrap);
}

// ---------- Short answer ----------
function renderSA(q) {
  const wrap = el('div', 'study-card');
  const review = session.seen.has(q.id);
  wrap.append(eyebrowEl(review), el('h2', 'study-q', q.q));

  const form = el('form', 'answer-form');
  const input = el('input', 'answer-input');
  input.type = 'text';
  input.placeholder = 'Type your answer';
  input.spellcheck = false;
  const submit = el('button', 'btn', 'Submit');
  submit.type = 'submit';
  form.append(input, submit);

  const feedback = el('div', 'feedback');

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (session.answered || feedback.childNodes.length) return;
    const given = input.value.trim();
    input.disabled = true;
    submit.remove();
    showResult(given);
  });

  function showResult(given) {
    const exact = given && normAll(given) === normAll(q.answerText);
    const result = el('div', 'sa-result');

    if (given) result.append(el('p', 'sa-label', 'Your answer'), renderDiff(diffWords(given, q.answerText)));
    result.append(el('p', 'sa-label', 'Correct answer'), el('p', 'sa-correct', q.answerText));
    feedback.append(result);

    const ex = explanationNode(q);
    if (ex) feedback.append(ex);

    if (exact || !given) {
      const note = record(q, !!exact);
      feedback.prepend(el('p', exact ? 'verdict right' : 'verdict wrong', exact ? 'Correct' : 'Skipped'));
      feedback.append(exact ? afterRight(q, note) : afterWrong(q));
      return;
    }

    const judge = el('div', 'judge');
    const wrongBtn = el('button', 'btn-ghost btn-judge wrong', 'I got it wrong');
    wrongBtn.append(el('span', 'kbd', 'W'));
    const rightBtn = el('button', 'btn-ghost btn-judge right', 'I got it right');
    rightBtn.append(el('span', 'kbd', 'R'));
    judge.append(el('p', 'sa-label', 'How did you do?'), wrongBtn, rightBtn);
    feedback.append(judge);

    const decide = (ok) => {
      if (session.answered) return;
      const note = record(q, ok);
      judge.remove();
      feedback.prepend(el('p', ok ? 'verdict right' : 'verdict wrong', ok ? 'Marked right' : 'Marked wrong'));
      feedback.append(ok ? afterRight(q, note) : afterWrong(q));
    };
    wrongBtn.addEventListener('click', () => decide(false));
    rightBtn.addEventListener('click', () => decide(true));
    session.judge = decide;
  }

  session.judge = null;
  session.onKey = (e) => {
    if (document.activeElement === input) return;
    if (!session.answered && session.judge) {
      if (e.key.toLowerCase() === 'r') session.judge(true);
      if (e.key.toLowerCase() === 'w') session.judge(false);
    } else if (session.answered && e.key === 'Enter') next();
  };

  wrap.append(form, feedback);
  setStage(wrap);
  setTimeout(() => input.focus(), 60);
}

// ---------- Waiting for a timed review ----------
function renderWaiting() {
  updateProgress();
  persist();
  const wrap = el('div', 'study-card summary');
  const soonest = () => Math.min(...session.timed.map((t) => t.due));
  const clock = el('p', 'score');
  const sub = el('p', 'score-sub');
  const tick = () => {
    const ms = soonest() - Date.now();
    if (ms <= 0) { pullDue(); return renderStep(); }
    const s = Math.ceil(ms / 1000);
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    sub.textContent = `until the next review · ${plural(session.timed.length, 'question')} waiting`;
  };
  const now = () => { session.timed.forEach((t) => { if (t.due === soonest()) t.due = Date.now(); }); pullDue(); renderStep(); };

  const actions = el('div', 'summary-actions');
  const btn = el('button', 'btn', 'Review now');
  btn.append(el('span', 'kbd', 'Enter'));
  btn.addEventListener('click', now);
  const leave = el('button', 'btn-ghost', 'Come back later');
  leave.addEventListener('click', endSession);
  actions.append(btn, leave);

  wrap.append(el('p', 'eyebrow', 'Waiting for review'), clock, sub, actions);
  session.onKey = (e) => { if (e.key === 'Enter') now(); };
  setStage(wrap);
  tick();
  waitTimer = setInterval(tick, 1000);
}

// ---------- Summary ----------
function renderSummary() {
  const { firstRight, seen, missed, reviews, mode } = session;
  const total = seen.size;
  const wrap = el('div', 'study-card summary');

  wrap.append(
    el('p', 'eyebrow', 'Quiz complete'),
    el('p', 'score', `${firstRight} / ${total}`),
    el('p', 'score-sub', `${Math.round((firstRight / Math.max(total, 1)) * 100)}% right on the first try` + (reviews ? ` · ${plural(reviews, 'review')}` : '')),
  );

  const missedQs = [...missed].map(byId).filter(Boolean);
  if (missedQs.length) {
    wrap.append(el('p', 'sa-label', 'Missed on the first try'));
    const list = el('ul', 'missed');
    missedQs.forEach((q) => {
      const li = el('li');
      li.append(el('p', 'q-text', q.q), el('p', 'q-answer', q.answerText));
      list.appendChild(li);
    });
    wrap.append(list);
  }

  const actions = el('div', 'summary-actions');
  if (missedQs.length) {
    const retry = el('button', 'btn', `Retry missed (${missedQs.length})`);
    retry.addEventListener('click', () => startSession(mode, missedQs));
    actions.append(retry);
  }
  const again = el('button', 'btn-ghost', 'Study all again');
  again.addEventListener('click', () => startSession(mode, currentBlock().questions));
  const done = el('button', 'btn-ghost', 'Done');
  done.addEventListener('click', endSession);
  actions.append(again, done);
  wrap.append(actions);

  progressFill.style.width = '100%';
  session.onKey = null;
  setStage(wrap);
}

// ---------- Keyboard ----------
document.addEventListener('keydown', (e) => {
  if (!session) return;
  if (!document.querySelector('.view[data-view="study"].is-active')) return;
  if (e.key === 'Escape') return endSession();
  session.onKey?.(e);
});

// =====================================================================
// Mini quiz window (pop-out). The quiz keeps running here; the mini window mirrors it.
// =====================================================================
function pushMini() {
  const send = window.studyApp.sendQuizState;
  if (!session) return send({ kind: 'none' });
  const progress = progressText.textContent;
  if (session.index >= session.queue.length) {
    if (session.timed.length) return send({ kind: 'waiting', progress, text: `Waiting for review · ${plural(session.timed.length, 'question')} scheduled` });
    return send({ kind: 'done', progress, text: `Quiz complete · ${session.firstRight} / ${session.seen.size} right on the first try` });
  }
  if (session.mode !== 'mc' || !session.mc) return send({ kind: 'other', progress });
  const { q, order, eyebrow, chosen, correct, note, idk, repeat } = session.mc;
  send({
    kind: 'mc',
    progress,
    eyebrow,
    repeat: !!repeat,
    question: q.q,
    answered: session.answered,
    correct,
    idk: !!idk,
    canRepeat: session.answered && manualRepeat(),
    note,
    explanation: session.answered ? q.explanation : '',
    options: order.map((o, i) => ({
      label: String(i + 1),
      text: o.text,
      state: !session.answered ? '' : o.id === q.answerId ? 'right' : i === chosen ? 'wrong' : 'dim',
    })),
  });
}

// Answers from the mini window go through the same keyboard handlers as the main window.
window.studyApp.onQuizAction((a) => {
  if (!session?.onKey) return;
  if (a.type === 'choose') session.onKey({ key: String(a.index + 1) });
  if (a.type === 'idk') session.onKey({ key: '?' });
  if (a.type === 'repeat' && session.mc && session.answered && [3, 5, 10].includes(a.n)) repeatAfter(session.mc.q, { kind: 'q', n: a.n });
  if (a.type === 'next') session.onKey({ key: 'Enter' });
});

const popoutBtn = document.getElementById('study-popout');
popoutBtn.addEventListener('click', () => window.studyApp.openFloat('quiz'));
window.studyApp.onFloatOpen((name, open) => { if (name === 'quiz') popoutBtn.classList.toggle('is-on', open); });
