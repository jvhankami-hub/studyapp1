// Question parser: turns pasted text (e.g. from ChatGPT) into structured questions.
// Pure functions with no DOM access, so the same file runs in the app and in Node tests.
//
// Content rule: the parser only strips *formatting* (Markdown bold markers, bullets,
// heading marks, numbering, labels like "Answer:") and collapses repeated spaces.
// Question, option and explanation text is otherwise kept exactly as written.

(function (root) {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const REQUIRED_OPTIONS = 4;

  const newId = () =>
    globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);

  // Comparison key: case-, accent-form- and punctuation-insensitive. Used only to compare, never stored.
  const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

  // ---------- Line patterns ----------

  // "1." "12)" "(3)" "Q4." "Question 5:" "Question 6" — numbering may start anywhere.
  const RE_NUMBER = /^(?:(?:question|q)\s*\.?\s*(\d{1,4})\s*[).:\-–—]?\s*|\(?(\d{1,4})[).:](?=\s|$)\s*)/i;
  // "A)" "A." "(A)" "a)" "A -" ; text may follow directly ("A)Melanocyte").
  const RE_OPTION = /^[(\[]?([A-Ha-h])(?:[).:\]]|\s+[-–—])\s*(.*)$/;
  const RE_ANSWER = /^(?:correct\s+(?:answer|option|choice)|(?:the\s+)?answer(?:\s+key)?|ans)\s*(?:is\s*)?[:\-–—=]\s*(.*)$/i;
  const RE_ANSWER_BARE = /^answer\s+([A-Ha-h])$/i;
  const RE_EXPLANATION = /^(?:explanation|rationale|reasoning|reason|why)\s*[:\-–—]\s*(.*)$/i;
  const RE_TOPIC = /^(?:topic|subtopic)\s*[:\-–—]\s*(.+)$/i;
  const RE_SEPARATOR = /^([-*_=~]\s*){3,}$/;

  function cleanLine(line) {
    return line
      .replace(/\*\*|__/g, '')          // Markdown bold
      .replace(/^\s*>+\s?/, '')         // block quotes
      .replace(/^\s*#{1,6}\s+/, '')     // headings
      .replace(/^\s*[-•*]\s+/, '')      // bullet points
      .replace(/[ \t ]+/g, ' ')    // repeated / odd spaces
      .trim();
  }

  // ---------- Parsing ----------

  function parse(text) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const items = [];
    const skipped = [];
    let cur = null;
    let state = 'none';       // stem | options | answer | explanation
    let sawBlank = false;
    let awaitingAnswer = false;
    let sectionTopic = '';

    function finish() {
      if (!cur) return;
      const item = build(cur, sectionTopic);
      if (item) items.push(item);
      else skipped.push(cur.raw.join('\n'));
      cur = null;
      state = 'none';
      awaitingAnswer = false;
    }

    function start(lineNo, number) {
      finish();
      cur = { number, line: lineNo, stem: [], options: [], answers: [], explanation: [], topic: '', raw: [] };
      state = 'stem';
    }

    lines.forEach((rawLine, i) => {
      const trimmed = rawLine.trim();
      if (!trimmed || RE_SEPARATOR.test(trimmed)) { sawBlank = true; return; }
      const line = cleanLine(rawLine);
      if (!line) { sawBlank = true; return; }

      const blankBefore = sawBlank;
      sawBlank = false;
      // Labels may be preceded by symbols like "✅" or "→".
      const label = line.replace(/^[^\p{L}\p{N}(\[]+/u, '');
      let m;

      if (awaitingAnswer && cur) {
        cur.raw.push(rawLine);
        cur.answers[cur.answers.length - 1] = line; // fills the empty "Answer:" placeholder
        awaitingAnswer = false;
        return;
      }

      if ((m = line.match(RE_NUMBER))) {
        start(i, Number(m[1] ?? m[2]));
        cur.raw.push(rawLine);
        const rest = line.slice(m[0].length).trim();
        if (rest) cur.stem.push(rest);
        return;
      }

      if ((m = label.match(RE_ANSWER) || label.match(RE_ANSWER_BARE))) {
        if (!cur) start(i, null);
        cur.raw.push(rawLine);
        const value = m[1].trim();
        if (value) cur.answers.push(value);
        else { cur.answers.push(''); awaitingAnswer = true; }
        state = 'answer';
        return;
      }

      if ((m = label.match(RE_EXPLANATION))) {
        if (!cur) start(i, null);
        cur.raw.push(rawLine);
        if (m[1].trim()) cur.explanation.push(m[1].trim());
        state = 'explanation';
        return;
      }

      if ((m = label.match(RE_TOPIC))) {
        // Inside a question → that question's topic; between questions → applies to the ones that follow.
        if (cur && (!cur.answers.length || !blankBefore)) { cur.raw.push(rawLine); cur.topic = m[1].trim(); }
        else { finish(); sectionTopic = m[1].trim(); }
        return;
      }

      const opt = line.match(RE_OPTION);
      if (cur && opt && (state === 'options' || (state === 'stem' && opt[1].toUpperCase() === 'A'))) {
        cur.raw.push(rawLine);
        cur.options.push({ letter: opt[1].toUpperCase(), text: opt[2].trim() });
        state = 'options';
        return;
      }

      // Plain text: continues the current part, or starts a new unnumbered question.
      if (cur && state === 'stem') { cur.raw.push(rawLine); cur.stem.push(line); return; }
      if (cur && state === 'options' && !blankBefore) {
        cur.raw.push(rawLine);
        const last = cur.options[cur.options.length - 1];
        last.text = (last.text + ' ' + line).trim();
        return;
      }
      if (cur && state === 'explanation' && !blankBefore && !/\?$/.test(line)) {
        cur.raw.push(rawLine);
        cur.explanation.push(line);
        return;
      }
      start(i, null);
      cur.raw.push(rawLine);
      cur.stem.push(line);
    });
    finish();

    return { items, skipped };
  }

  // Returns a validated item, or null for text that isn't a question at all (e.g. "Here are your questions:").
  function build(c, sectionTopic) {
    if (c.number == null && !c.options.length && !c.answers.length && !c.explanation.length) return null;
    const raw = c.raw.join('\n');
    return validate({
      key: raw.trim(),
      raw,
      line: c.line + 1,
      number: c.number,
      question: c.stem.join(' ').trim(),
      options: c.options.map((o) => ({ letter: o.letter, text: o.text })),
      answerRaw: (c.answers[0] ?? '').trim(),
      answerCount: c.answers.length,
      explanation: c.explanation.join(' ').trim(),
      topic: c.topic || sectionTopic || '',
    });
  }

  // ---------- Validation ----------

  // (Re)computes issues, warnings and the resolved correct answer. Safe to call after edits.
  function validate(item) {
    const issues = [];
    const warnings = [];
    const opts = item.options;
    const n = opts.length;

    if (!item.question) issues.push('Question text is missing.');

    if (!n) issues.push('No answer options found. Options should look like “A) …” or “A. …”.');
    else if (n !== REQUIRED_OPTIONS) issues.push(`Has ${n} option${n === 1 ? '' : 's'} — every question needs exactly 4 (A–D).`);

    const letters = opts.map((o) => o.letter);
    if (n && letters.join('') !== LETTERS.slice(0, n).join('')) {
      issues.push(`Options should be labelled A, B, C, D in order (found ${letters.join(', ')}).`);
    }
    opts.forEach((o) => { if (!o.text) issues.push(`Option ${o.letter} is empty.`); });

    const seen = new Map();
    opts.forEach((o) => {
      const k = norm(o.text);
      if (!k) return;
      if (seen.has(k)) issues.push(`Options ${seen.get(k)} and ${o.letter} are identical.`);
      else seen.set(k, o.letter);
    });

    let idx = -1;
    const raw = (item.answerRaw || '').trim();
    if (item.answerCount > 1) issues.push('Has more than one “Answer:” line.');

    if (!raw) {
      issues.push('No correct answer given (missing “Answer:” line).');
    } else if (/^[(\[]?[A-H][)\]]?\s*(?:,|\/|&|\band\b|\bor\b)\s*[(\[]?[A-H]\b/i.test(raw)) {
      issues.push(`Gives more than one correct answer (“${raw}”) — needs exactly one.`);
    } else {
      const byText = opts.findIndex((o) => norm(o.text) && norm(o.text) === norm(raw));
      const m = raw.match(/^(?:option\s+|choice\s+)?[(\[]?([A-Ha-h])(?:[).:\]]|\s+[-–—]|$)\s*(.*)$/i);
      if (byText >= 0) {
        idx = byText;
      } else if (m) {
        const L = m[1].toUpperCase();
        const li = opts.findIndex((o) => o.letter === L);
        const extra = m[2].trim().replace(/^[(\[]\s*|\s*[)\]]$/g, '');
        if (li < 0) {
          issues.push(`Answer “${L}” doesn't match any option.`);
        } else if (extra && norm(extra) !== norm(opts[li].text)) {
          const other = opts.findIndex((o) => norm(o.text) === norm(extra));
          issues.push(other >= 0
            ? `Answer says ${L}, but “${extra}” is option ${opts[other].letter}.`
            : `Answer says ${L} (“${extra}”), but option ${L} is “${opts[li].text}”.`);
        } else {
          idx = li;
        }
      } else {
        issues.push(`Answer “${raw}” doesn't match any option.`);
      }
    }

    if (!item.explanation) warnings.push('No explanation.');

    item.answerIndex = idx;
    item.answerLetter = idx >= 0 ? opts[idx].letter : '';
    item.answerText = idx >= 0 ? opts[idx].text : '';
    item.issues = issues;
    item.warnings = warnings;
    item.valid = issues.length === 0;
    return item;
  }

  // ---------- Duplicates ----------

  // Same question text AND same set of options = duplicate. (Two questions that share a stem like
  // "Which of the following is true?" but have different options are not duplicates.)
  const dupKey = (question, optionTexts) => norm(question) + '|' + optionTexts.map(norm).sort().join('|');

  // existing: Map(dupKey -> where it's saved, e.g. chapter name)
  function markDuplicates(items, existing) {
    const first = new Map();
    items.forEach((it) => {
      it.duplicate = null;
      if (!it.question) return;
      const k = dupKey(it.question, it.options.map((o) => o.text));
      if (existing && existing.has(k)) it.duplicate = { kind: 'existing', where: existing.get(k) };
      else if (first.has(k)) it.duplicate = { kind: 'paste', of: first.get(k) };
      else first.set(k, it);
    });
    return items;
  }

  // ---------- Storage shape ----------

  // Options get stable ids, so the correct answer stays right when options are shuffled.
  // Letter and text are stored too, for display and for typed (short-answer) recall.
  function toStored(item, fallbackTopic) {
    const options = item.options.map((o) => ({ id: newId(), text: o.text }));
    const correct = options[item.answerIndex];
    return {
      id: newId(),
      q: item.question,
      options,
      answerId: correct.id,
      answerLetter: LETTERS[item.answerIndex],
      answerText: correct.text,
      explanation: item.explanation,
      topic: item.topic || fallbackTopic || '',
      right: 0,
      wrong: 0,
      createdAt: Date.now(),
    };
  }

  const api = { parse, validate, markDuplicates, dupKey, toStored, norm, LETTERS, REQUIRED_OPTIONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.QuestionParser = api;
})(typeof window !== 'undefined' ? window : globalThis);
