// End-to-end test inside the real app (Electron), using a throwaway data folder.
// Run with: node test/run-e2e.js   (it launches this file twice: import, then "restart" + verify)
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { generate } = require('./fixtures');

const dir = process.env.STUDY_E2E_DIR;
const phase = process.env.STUDY_E2E_PHASE;
app.setPath('userData', dir);
require('../main.js');

// ---- Runs inside the page ----
async function phase1({ text, expected }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (id) => document.getElementById(id);
  const set = (id, value, ev = 'input') => { $(id).value = value; $(id).dispatchEvent(new Event(ev)); };
  const out = {};

  document.querySelector('.nav-item[data-view="import"]').click();
  set('imp-text', text);
  await wait(400);
  out.stats = importerStats();

  // New course with year + semester, new chapter.
  set('imp-year', '2026–2027');
  set('imp-sem', 'Semester 1');
  set('imp-course', '__new', 'change');
  set('imp-course-new', 'Histology-131');
  set('imp-chapter', '__new', 'change');
  set('imp-chapter-new', 'Chapter 3 — Skin');
  set('imp-topic', 'Integumentary');
  out.buttonLabel = $('imp-import').textContent;
  $('imp-import').click();
  await wait(300);
  out.result = $('imp-result').textContent;

  const course = subjects.find((s) => s.name === 'Histology-131');
  const chapter = course.blocks.find((b) => b.name === 'Chapter 3 — Skin');
  out.saved = chapter.questions.length;
  out.course = { year: course.year, semester: course.semester };
  out.leftInPasteBox = importerStats();

  // Fix one invalid question inline: open it, edit, save.
  document.querySelector('.imp-item.is-invalid .imp-row').click();
  await wait(50);
  [...document.querySelectorAll('.imp-actions .btn-ghost')].find((b) => b.textContent === 'Fix').click();
  await wait(50);
  const form = document.querySelector('.imp-edit');
  const inputs = form.querySelectorAll('.imp-edit-opt .input');
  ['Fixed A', 'Fixed B', 'Fixed C', 'Fixed D'].forEach((t, i) => { if (inputs[i]) inputs[i].value = t; });
  // remove extra option rows if any
  form.querySelectorAll('.imp-edit-opt .block-delete:not([hidden])').forEach((b) => b.click());
  form.querySelectorAll('.imp-edit-opt input[type=radio]')[1].checked = true;
  form.querySelector('textarea').value = 'A question fixed in the preview?';
  form.requestSubmit();
  await wait(300);
  out.afterFix = importerStats();

  // Append to the SAME chapter: the fixed one + a re-paste of everything (duplicates must be caught).
  set('imp-chapter', chapter.id, 'change');
  $('imp-text').value += '\n\n' + text;
  $('imp-text').dispatchEvent(new Event('input'));
  await wait(400);
  out.repaste = importerStats();
  $('imp-import').click();
  await wait(300);
  out.savedAfterAppend = chapter.questions.length;
  out.fixedSaved = chapter.questions.some((q) => q.q === 'A question fixed in the preview?' && q.answerText === 'Fixed B');

  // Study: multiple choice with shuffled options — click the option whose text is the stored answer.
  openSubject(course.id);
  openBlock(chapter.id);
  $('shuffle-options').checked = true;
  $('start-mc').click();
  await wait(100);
  let correctClicks = 0;
  for (let i = 0; i < 5; i++) {
    const q = session.queue[session.index];
    const btn = [...document.querySelectorAll('.option')].find((b) => b.lastChild.textContent === q.answerText);
    btn.click();
    if (btn.classList.contains('right') && document.querySelector('.verdict.right')) correctClicks++;
    document.querySelector('.feedback .btn').click();
    await wait(30);
  }
  out.mcCorrect = correctClicks;

  // Short answer: one exact, one wrong.
  $('study-exit').click();
  $('start-sa').click();
  await wait(100);
  const q1 = session.queue[0];
  document.querySelector('.answer-input').value = q1.answerText.toUpperCase();
  document.querySelector('.answer-form').requestSubmit();
  out.saExact = !!document.querySelector('.verdict.right');
  document.querySelector('.feedback .btn').click();
  await wait(30);
  document.querySelector('.answer-input').value = 'completely wrong words';
  document.querySelector('.answer-form').requestSubmit();
  out.saDiff = { del: document.querySelectorAll('.diff del').length, ins: document.querySelectorAll('.diff ins').length };
  document.querySelector('.btn-judge.wrong').click();
  out.progress = chapter.questions.reduce((n, q) => n + q.right + q.wrong, 0);
  out.chapterId = chapter.id;

  // ---- Spaced repetition ----
  Object.assign(srs, { enabled: true, mode: 'questions', questions: 5, auto: false, mastery: 2 });
  $('study-exit').click();
  const bankSize = chapter.questions.length;
  $('start-mc').click();
  await wait(50);
  const clickOption = (wantRight) => {
    const q = session.queue[session.index];
    const btn = [...document.querySelectorAll('.option')].find((b) => (b.lastChild.textContent === q.answerText) === wantRight);
    btn.click();
    return q;
  };
  const missedQ = clickOption(false);
  [...document.querySelectorAll('.srs .chip')].find((c) => c.textContent === 'After 3').click();
  await wait(20);
  const between = [];
  for (let i = 0; i < 3; i++) { between.push(clickOption(true).id); document.querySelector('.feedback .btn').click(); await wait(10); }
  out.srsCameBackAfter3 = session.queue[session.index] === missedQ && !between.includes(missedQ.id);
  out.srsReviewLabel = document.querySelector('.study-card .eyebrow .repeat-tag')?.textContent;
  clickOption(true); // 1 of 2 in a row
  out.srsAsksAfterRight = document.querySelectorAll(".srs .chip").length === 3;
  out.srsNextDropsIt = !session.queue.slice(session.index + 1).includes(missedQ);
  document.querySelector('.feedback .btn').click();
  await wait(10);
  out.srsBankUnchanged = chapter.questions.length === bankSize;
  out.srsAttempts = missedQ.attempts.map((a) => (a.ok ? 'right' : 'wrong') + (a.review ? '(review)' : ''));

  // Time-based: miss one and schedule for 5 minutes.
  const timedQ = clickOption(false);
  [...document.querySelectorAll('.srs .chip')].find((c) => c.textContent === '5 min').click();
  await wait(20);
  out.srsTimed = session.timed.length === 1 && session.timed[0].id === timedQ.id && !session.queue.slice(session.index).includes(timedQ);

  // Leave mid-quiz; phase 2 resumes after the restart.
  out.srsLeftAt = { index: session.index, remaining: session.queue.length - session.index + session.timed.length };
  $('study-exit').click();
  out.resumeBarShown = !$('resume-bar').hidden;
  return out;
}

async function phase2() {
  const course = subjects.find((s) => s.name === 'Histology-131');
  const chapter = course?.blocks.find((b) => b.name === 'Chapter 3 — Skin');
  openSubject(course.id);
  openBlock(chapter.id);
  const resumeText = document.getElementById('resume-text').textContent;
  document.getElementById('resume-btn').click();
  const resumed = session && { remaining: session.queue.length - session.index + session.timed.length, timed: session.timed.length };
  return {
    resumeText,
    resumed,
    found: !!chapter,
    saved: chapter?.questions.length,
    progress: chapter?.questions.reduce((n, q) => n + q.right + q.wrong, 0),
    course: course && { year: course.year, semester: course.semester },
    sample: chapter && (({ q, options, answerId, answerLetter, answerText, explanation, topic }) =>
      ({ q, optionCount: options.length, answerMatchesId: options.find((o) => o.id === answerId)?.text === answerText, answerLetter, explanation: !!explanation, topic }))(chapter.questions[0]),
  };
}

app.on('browser-window-created', (_e, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      const fn = phase === '1' ? phase1 : phase2;
      const arg = phase === '1' ? generate(130, { start: 37 }) : null;
      const result = await win.webContents.executeJavaScript(`(${fn.toString()})(${JSON.stringify(arg)})`);
      fs.writeFileSync(path.join(dir, `result-${phase}.json`), JSON.stringify(result, null, 2));
    } catch (err) {
      fs.writeFileSync(path.join(dir, `result-${phase}.json`), JSON.stringify({ error: String(err) }));
    }
    win.close(); // real close path: triggers the final save
  });
});
