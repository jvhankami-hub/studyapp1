// Run with: node test/parser.test.js
const assert = require('assert/strict');
const P = require('../src/parser.js');
const { generate } = require('./fixtures');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok  ', name); }
  catch (e) { console.error('  FAIL', name, '\n      ', e.message); process.exitCode = 1; }
}
function summarize(text, existing) {
  const { items, skipped } = P.parse(text);
  P.markDuplicates(items, existing);
  return {
    items, skipped,
    total: items.length,
    valid: items.filter((i) => i.valid && !i.duplicate).length,
    invalid: items.filter((i) => !i.valid).length,
    duplicates: items.filter((i) => i.valid && i.duplicate).length,
    noExplanation: items.filter((i) => !i.explanation).length,
  };
}

console.log('Spec example');
const SPEC = `1. Which cell produces keratin?
A) Melanocyte
B) Keratinocyte
C) Merkel cell
D) Dendritic cell
Answer: B
Explanation: Keratinocytes produce keratin to protect the skin.

2. What is the outermost layer of the skin?
A) Dermis
B) Hypodermis
C) Epidermis
D) Adipose tissue
Answer: C
Explanation: The epidermis is the outermost layer of the skin.`;

test('parses both questions with letter, text and explanation', () => {
  const s = summarize(SPEC);
  assert.equal(s.total, 2);
  assert.equal(s.valid, 2);
  const [a, b] = s.items;
  assert.equal(a.question, 'Which cell produces keratin?');
  assert.deepEqual(a.options.map((o) => o.text), ['Melanocyte', 'Keratinocyte', 'Merkel cell', 'Dendritic cell']);
  assert.equal(a.answerLetter, 'B');
  assert.equal(a.answerText, 'Keratinocyte');
  assert.equal(a.explanation, 'Keratinocytes produce keratin to protect the skin.');
  assert.equal(b.answerLetter, 'C');
  assert.equal(b.answerText, 'Epidermis');
});

test('stored form keeps stable option id + letter + text', () => {
  const [a] = P.parse(SPEC).items;
  const q = P.toStored(a, 'Epidermis');
  const correct = q.options.find((o) => o.id === q.answerId);
  assert.equal(correct.text, 'Keratinocyte');
  assert.equal(q.answerLetter, 'B');
  assert.equal(q.answerText, 'Keratinocyte');
  assert.equal(q.topic, 'Epidermis');
  // Shuffling options never changes which one is correct.
  for (let i = 0; i < 20; i++) {
    const shuffled = q.options.slice().sort(() => Math.random() - 0.5);
    assert.equal(shuffled.find((o) => o.id === q.answerId).text, 'Keratinocyte');
  }
});

console.log('Bulk sizes');
for (const n of [1, 10, 50, 130, 500]) {
  test(`${n} questions (mixed formats, malformed, duplicates, missing explanations)`, () => {
    const { text, expected } = generate(n, { start: n === 130 ? 37 : 1 });
    const t0 = performance.now();
    const s = summarize(text);
    const ms = performance.now() - t0;
    assert.deepEqual(
      { total: s.total, valid: s.valid, invalid: s.invalid, duplicates: s.duplicates, noExplanation: s.noExplanation },
      expected,
    );
    assert.equal(s.skipped.length, 0);
    assert.ok(ms < 500, `took ${ms.toFixed(0)}ms`);
    console.log(`        ${JSON.stringify(expected)} in ${ms.toFixed(1)}ms`);
  });
}

test('500 clean questions all valid', () => {
  const { text } = generate(500, { withProblems: false });
  const s = summarize(text);
  assert.equal(s.valid, 500);
  // every answer text matches its letter
  s.items.forEach((it) => assert.equal(it.options[it.answerIndex].text, it.answerText));
});

console.log('Formatting edge cases');
test('ignores ChatGPT intro/outro text but reports it', () => {
  const s = summarize(`Sure! Here are your questions:\n\n${SPEC}\n\nLet me know if you want more!`);
  assert.equal(s.total, 2);
  assert.equal(s.skipped.length, 2);
});

test('no blank lines between questions', () => {
  const s = summarize(SPEC.replace(/\n\n/g, '\n'));
  assert.equal(s.valid, 2);
});

test('numbering starting at 37 and "Question 38:" style', () => {
  const s = summarize(SPEC.replace('1.', '37.').replace('2.', 'Question 38:'));
  assert.deepEqual(s.items.map((i) => i.number), [37, 38]);
  assert.equal(s.valid, 2);
});

test('A. format, lowercase letters, (A) format, no space after letter', () => {
  const t = `1. Q one?\nA. w\nB. x\nC. y\nD. z\nAnswer: D\n\n2. Q two?\na) w\nb) x\nc) y\nd) z\nAnswer: a\n\n3. Q three?\n(A) w\n(B) x\n(C) y\n(D) z\nAnswer: (C)\n\n4. Q four?\nA)w\nB)x\nC)y\nD)z\nAnswer: B`;
  const s = summarize(t);
  assert.equal(s.valid, 4);
  assert.deepEqual(s.items.map((i) => i.answerLetter), ['D', 'A', 'C', 'B']);
  assert.equal(s.items[3].options[0].text, 'w');
});

test('Markdown bold, headings, bullets, emoji labels', () => {
  const t = `### **Question 1:** Which cell produces keratin?\n- **A)** Melanocyte\n- **B)** Keratinocyte\n- **C)** Merkel cell\n- **D)** Dendritic cell\n\n✅ **Correct answer:** B) Keratinocyte\n**Explanation:** Keratinocytes make keratin.`;
  const s = summarize(t);
  assert.equal(s.valid, 1);
  assert.equal(s.items[0].question, 'Which cell produces keratin?');
  assert.equal(s.items[0].answerText, 'Keratinocyte');
  assert.equal(s.items[0].explanation, 'Keratinocytes make keratin.');
});

test('multi-line question, multi-line explanation, answer on next line', () => {
  const t = `1. A 45-year-old man presents with fatigue.\nLabs show low ferritin.\nWhat is the most likely diagnosis?\nA) Iron deficiency anemia\nB) B12 deficiency\nC) Thalassemia\nD) Anemia of chronic disease\nAnswer:\nA\nExplanation: Low ferritin is specific\nfor iron deficiency.`;
  const s = summarize(t);
  assert.equal(s.valid, 1);
  assert.equal(s.items[0].question, 'A 45-year-old man presents with fatigue. Labs show low ferritin. What is the most likely diagnosis?');
  assert.equal(s.items[0].answerText, 'Iron deficiency anemia');
  assert.equal(s.items[0].explanation, 'Low ferritin is specific for iron deficiency.');
});

test('stem lines starting like "E. coli" are not mistaken for options', () => {
  const t = `1. Which antibiotic treats\nE. coli urinary infections first-line?\nA) Nitrofurantoin\nB) Vancomycin\nC) Clindamycin\nD) Metronidazole\nAnswer: A`;
  const s = summarize(t);
  assert.equal(s.valid, 1);
  assert.match(s.items[0].question, /E\. coli urinary/);
});

test('answer given as text only', () => {
  const s = summarize(SPEC.replace('Answer: B', 'Correct answer: Keratinocyte'));
  assert.equal(s.items[0].answerLetter, 'B');
});

test('special characters and medical terms preserved exactly', () => {
  const opts = ['Na⁺/K⁺-ATPase', 'β₂-adrenergic receptor', '≥ 140/90 mmHg', "Wernicke's area (BA 22)"];
  const t = `1. Pick one — “µ-opioid” vs κ?\n${opts.map((o, i) => `${'ABCD'[i]}) ${o}`).join('\n')}\nAnswer: B\nExplanation: 5 µg/kg → ↑HR; p < 0.05.`;
  const it = summarize(t).items[0];
  assert.equal(it.question, 'Pick one — “µ-opioid” vs κ?');
  assert.deepEqual(it.options.map((o) => o.text), opts);
  assert.equal(it.explanation, '5 µg/kg → ↑HR; p < 0.05.');
});

test('Windows line endings, tabs, non-breaking spaces', () => {
  const s = summarize(SPEC.replace(/\n/g, '\r\n').replace(/A\) /g, 'A) \t'));
  assert.equal(s.valid, 2);
  assert.equal(s.items[0].options[0].text, 'Melanocyte');
});

test('topic lines (per question and as section header)', () => {
  const t = `Topic: Integumentary\n\n${SPEC}`;
  const s = summarize(t);
  assert.deepEqual(s.items.map((i) => i.topic), ['Integumentary', 'Integumentary']);
});

console.log('Validation messages');
const one = (answer, options = ['w', 'x', 'y', 'z']) =>
  summarize(`1. Question?\n${options.map((o, i) => `${'ABCDEF'[i]}) ${o}`).join('\n')}${answer === null ? '' : `\nAnswer: ${answer}`}`).items[0];

test('3 options', () => assert.match(one('A', ['w', 'x', 'y']).issues.join(), /Has 3 options/));
test('5 options', () => assert.match(one('A', ['v', 'w', 'x', 'y', 'z']).issues.join(), /Has 5 options/));
test('missing answer', () => assert.match(one(null).issues.join(), /missing “Answer:”/));
test('answer letter out of range', () => assert.match(one('E').issues.join(), /“E” doesn't match/));
test('letter/text mismatch is reported, not "fixed"', () => {
  const it = one('B) y');
  assert.equal(it.valid, false);
  assert.match(it.issues.join(), /Answer says B, but “y” is option C/);
});
test('two answers', () => assert.match(one('B, C').issues.join(), /more than one correct answer/));
test('identical options', () => assert.match(one('A', ['w', 'w', 'y', 'z']).issues.join(), /A and B are identical/));
test('missing explanation is a warning only', () => {
  const it = one('A');
  assert.equal(it.valid, true);
  assert.deepEqual(it.warnings, ['No explanation.']);
});
test('one bad question does not affect the others', () => {
  const s = summarize(SPEC + '\n\n3. Broken?\nA) x\nB) y\nAnswer: A\n\n' + SPEC.replace(/1\./, '4.').replace('2.', '5.').replace('keratin?', 'keratin (v2)?').replace('skin?', 'skin (v2)?'));
  assert.equal(s.total, 5);
  assert.equal(s.invalid, 1);
  assert.equal(s.valid, 4);
});

console.log('Duplicates');
test('duplicate within the paste', () => {
  const s = summarize(SPEC + '\n\n' + SPEC.replace('1.', '3.').replace('2.', '4.'));
  assert.equal(s.duplicates, 2);
  assert.equal(s.items[2].duplicate.of, s.items[0]);
});
test('same stem with different options is NOT a duplicate', () => {
  const s = summarize(`1. Which is true?\nA) a\nB) b\nC) c\nD) d\nAnswer: A\n\n2. Which is true?\nA) e\nB) f\nC) g\nD) h\nAnswer: A`);
  assert.equal(s.duplicates, 0);
});
test('duplicate of an already-saved question (case/punctuation-insensitive)', () => {
  const existing = new Map([[P.dupKey('which cell produces KERATIN', ['melanocyte', 'Keratinocyte', 'Merkel cell', 'Dendritic cell.']), 'Chapter 1']]);
  const s = summarize(SPEC, existing);
  assert.equal(s.items[0].duplicate.kind, 'existing');
  assert.equal(s.items[0].duplicate.where, 'Chapter 1');
  assert.equal(s.items[1].duplicate, null);
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
