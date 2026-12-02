// Generates realistic pasted question banks with known expected counts.

const TERMS = [
  ['Keratinocyte', 'Melanocyte', 'Merkel cell', 'Langerhans cell'],
  ['Na⁺/K⁺-ATPase', 'Ca²⁺ channel', 'H⁺/K⁺ pump', 'Cl⁻ transporter'],
  ['β-oxidation', 'α-helix formation', 'γ-carboxylation', 'δ-aminolevulinate synthesis'],
  ['≥ 140/90 mmHg', '< 120/80 mmHg', '130–139 mmHg', '≤ 90/60 mmHg'],
  ['TNF-α', 'IL-1β', 'IFN-γ', 'TGF-β'],
  ['5 µm', '10 µm', '0.5 mm', '2 nm'],
  ['Stratum corneum', 'Stratum basale', 'Stratum spinosum', 'Stratum granulosum'],
  ["Wernicke's area", "Broca's area", 'Angular gyrus', 'Insular cortex'],
];
const STYLES = ['paren', 'dot', 'markdown', 'tight', 'multiline', 'bullets', 'messy'];

function questionText(n, style, { options, answerLetter, explanation }) {
  const stem = `Which option is linked to case #${n} (${options[0].slice(0, 3)})?`;
  const L = ['A', 'B', 'C', 'D', 'E'];
  const lines = [];
  switch (style) {
    case 'dot':
      lines.push(`${n}. ${stem}`);
      options.forEach((o, i) => lines.push(`${L[i]}. ${o}`));
      break;
    case 'markdown':
      lines.push(`**${n}. ${stem}**`);
      options.forEach((o, i) => lines.push(`**${L[i]})** ${o}`));
      break;
    case 'multiline':
      lines.push(`${n}. A patient presents with findings for case #${n}.`);
      lines.push(`Which option is linked to it (${options[0].slice(0, 3)})?`);
      options.forEach((o, i) => lines.push(`${L[i]}) ${o}`));
      break;
    case 'bullets':
      lines.push(`Question ${n}: ${stem}`);
      options.forEach((o, i) => lines.push(`- ${L[i]}) ${o}`));
      break;
    case 'messy':
      lines.push(`  ${n})   ${stem}   `);
      options.forEach((o, i) => lines.push(`\t${L[i]})  ${o}  `));
      break;
    default:
      lines.push(`${n}. ${stem}`);
      options.forEach((o, i) => lines.push(`${L[i]}) ${o}`));
  }
  if (answerLetter !== null) lines.push(style === 'markdown' ? `**Answer:** ${answerLetter}` : `Answer: ${answerLetter}`);
  if (explanation) lines.push(style === 'markdown' ? `**Explanation:** ${explanation}` : `Explanation: ${explanation}`);
  return { text: lines.join('\n'), stem: style === 'multiline' ? null : stem };
}

// Malformed variants, each producing exactly one invalid question.
const MALFORMED = ['threeOptions', 'noAnswer', 'answerE', 'mismatch', 'twoAnswers', 'fiveOptions'];

function generate(count, { start = 1, withProblems = true } = {}) {
  const blocks = [];
  const expected = { total: 0, valid: 0, invalid: 0, duplicates: 0, noExplanation: 0 };
  const validBlocks = [];
  let n = start;

  for (let i = 0; i < count; i++, n++) {
    const terms = TERMS[i % TERMS.length].map((t) => `${t} ${n}`);
    const answerIndex = i % 4;
    const style = STYLES[i % STYLES.length];
    const letter = 'ABCD'[answerIndex];
    const explanation = `${terms[answerIndex]} is correct for case #${n}.`;
    expected.total++;

    const isDup = withProblems && i > 0 && i % 9 === 0 && validBlocks.length;
    const malformed = withProblems && !isDup && i % 11 === 5 ? MALFORMED[Math.floor(i / 11) % MALFORMED.length] : null;
    const noExpl = withProblems && !isDup && !malformed && i % 7 === 3;

    if (isDup) {
      // Exact copy of an earlier valid question (renumbered, as ChatGPT would).
      const src = validBlocks[i % validBlocks.length];
      blocks.push(src.replace(/^\s*(?:\*\*)?(?:Question\s+)?\d+/, (m) => m.replace(/\d+/, String(n))));
      expected.duplicates++;
      if (!/Explanation/.test(src)) expected.noExplanation++;
      continue;
    }

    let opts = terms.slice();
    let ans = letter;
    if (malformed === 'threeOptions') opts = opts.slice(0, 3), ans = 'A';
    if (malformed === 'fiveOptions') opts = [...opts, `Extra ${n}`];
    if (malformed === 'noAnswer') ans = null;
    if (malformed === 'answerE') ans = 'E';
    if (malformed === 'mismatch') ans = `${letter}) ${terms[(answerIndex + 1) % 4]}`;
    if (malformed === 'twoAnswers') ans = 'B, C';

    const { text } = questionText(n, style, { options: opts, answerLetter: ans, explanation: noExpl ? '' : explanation });
    blocks.push(text);

    if (malformed) expected.invalid++;
    else { expected.valid++; validBlocks.push(text); }
    if (noExpl) expected.noExplanation++;
  }

  // 'tight' style questions are joined without a blank line before them.
  let out = '';
  blocks.forEach((b, i) => {
    if (i === 0) out = b;
    else out += (STYLES[(i) % STYLES.length] === 'tight' ? '\n' : '\n\n') + b;
  });
  return { text: out, expected };
}

module.exports = { generate };
