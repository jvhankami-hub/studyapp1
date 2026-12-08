// Launches the app twice with a temporary data folder:
//   1) import 130 questions, fix one, append duplicates, study
//   2) restart and check everything is still there
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const electron = require('electron');
const { generate } = require('./fixtures');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-e2e-'));
const run = (phase) => {
  const r = spawnSync(electron, [path.join(__dirname, 'e2e.js')], {
    env: { ...process.env, STUDY_E2E_DIR: dir, STUDY_E2E_PHASE: phase },
    timeout: 60000,
    encoding: 'utf8',
  });
  const file = path.join(dir, `result-${phase}.json`);
  if (!fs.existsSync(file)) throw new Error(`phase ${phase} produced no result\n${r.stderr}`);
  const res = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (res.error) throw new Error(`phase ${phase}: ${res.error}`);
  return res;
};

const { expected } = generate(130, { start: 37 });
const p1 = run('1');
console.log('Phase 1 (import + study):', JSON.stringify(p1, null, 2));

assert.deepEqual(
  { total: p1.stats.total, valid: p1.stats.valid, invalid: p1.stats.invalid, duplicates: p1.stats.duplicates, noExplanation: p1.stats.noExplanation },
  expected,
);
assert.equal(p1.saved, expected.valid, 'all valid, non-duplicate questions saved');
assert.match(p1.result, new RegExp(`Saved ${expected.valid} questions`));
assert.deepEqual(p1.course, { year: '2026–2027', semester: 'Semester 1' });
assert.equal(p1.leftInPasteBox.total, expected.invalid, 'only invalid questions remain for fixing');
assert.equal(p1.afterFix.invalid, expected.invalid - 1, 'inline fix makes a question valid');
assert.equal(p1.repaste.duplicates, expected.valid + expected.duplicates, 're-pasted questions all flagged as already saved');
assert.equal(p1.savedAfterAppend, expected.valid + 1, 'append adds only the fixed question; nothing overwritten');
assert.ok(p1.fixedSaved, 'fixed question saved with the edited answer');
assert.equal(p1.mcCorrect, 5, 'shuffled options: picking the stored answer text is always marked correct');
assert.ok(p1.saExact, 'short answer: exact match (case-insensitive) is correct');
assert.ok(p1.saDiff.del > 0 && p1.saDiff.ins > 0, 'short answer: diff highlights wrong and missing words');
assert.equal(p1.progress, 7);

assert.ok(p1.srsCameBackAfter3, 'missed question returns exactly after 3 questions');
assert.equal(p1.srsReviewLabel, 'Repeat', 'repeated question shows the red Repeat tag');
assert.ok(p1.srsAsksAfterRight, 'repeat options also offered after a right answer');
assert.ok(p1.srsNextDropsIt, 'plain Next does not bring the question back');
assert.ok(p1.srsBankUnchanged, 'no duplicate questions created in the bank');
assert.deepEqual(p1.srsAttempts.slice(-2), ['wrong', 'right(review)'], 'each attempt tracked separately');
assert.ok(p1.srsTimed, 'time-based scheduling');
assert.ok(p1.resumeBarShown, 'resume offered after leaving mid-quiz');

const p2 = run('2');
console.log('Phase 2 (after restart):', JSON.stringify(p2, null, 2));
assert.ok(p2.found, 'course and chapter still exist after restart');
assert.equal(p2.saved, p1.savedAfterAppend, 'all questions still saved after restart');
assert.ok(p2.progress >= 7, 'study progress still saved after restart');
assert.match(p2.resumeText, /Unfinished multiple choice quiz/);
assert.deepEqual(p2.resumed, { remaining: p1.srsLeftAt.remaining, timed: 1 }, 'quiz + scheduled reviews resume after restart');
assert.deepEqual(p2.course, p1.course);
assert.ok(p2.sample.answerMatchesId);
assert.equal(p2.sample.optionCount, 4);
assert.equal(p2.sample.topic, 'Integumentary');

const files = fs.readdirSync(path.join(dir, 'data'));
console.log('Data folder:', files.join(', '));
assert.ok(files.includes('subjects.json'));
console.log('\nE2E passed');
