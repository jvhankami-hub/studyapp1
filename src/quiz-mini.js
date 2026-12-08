// Mini multiple-choice window. The quiz itself runs in the main window (blocks.js);
// this window only shows the current state and sends answers back.
const $ = (id) => document.getElementById(id);
const content = $('mini-content');
const progress = $('mini-progress');
const mini = $('mini');
const app = window.studyApp;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const act = (a) => app.sendQuizAction(a);

let state = { kind: 'none' };

function render() {
  content.innerHTML = '';
  progress.textContent = state.progress || '';

  if (state.kind === 'mc') {
    const eyebrow = el('p', 'mini-eyebrow', state.repeat ? null : state.eyebrow || '');
    if (state.repeat) eyebrow.append(el('span', 'repeat-tag', 'Repeat'));
    content.append(eyebrow, el('p', 'mini-q', state.question));
    const list = el('div', 'mini-options');
    state.options.forEach((o, i) => {
      const b = el('button', 'mini-option' + (o.state ? ' ' + o.state : ''));
      b.disabled = state.answered;
      b.append(el('span', 'mini-key', o.label), el('span', 'mini-opt-text', o.text));
      b.addEventListener('click', () => act({ type: 'choose', index: i }));
      list.appendChild(b);
    });
    const idk = el('button', 'mini-option mini-idk' + (state.answered ? (state.idk ? ' chosen' : ' dim') : ''));
    idk.disabled = state.answered;
    idk.append(el('span', 'mini-key', '?'), el('span', 'mini-opt-text', "I don't know"));
    idk.addEventListener('click', () => act({ type: 'idk' }));
    list.appendChild(idk);
    content.appendChild(list);
    if (state.answered) {
      const f = el('div', 'mini-feedback');
      const v = state.correct ? ['right', 'Correct'] : state.idk ? ['', 'Here’s the answer'] : ['wrong', 'Not quite'];
      f.append(el('span', 'mini-verdict ' + v[0], v[1]));
      if (state.note) f.append(el('span', 'mini-note', state.note));
      if (state.canRepeat) [3, 5, 10].forEach((n) => {
        const r = el('button', 'mini-next', `+${n}`);
        r.title = `See this again after ${n} questions`;
        r.addEventListener('click', () => act({ type: 'repeat', n }));
        f.append(r);
      });
      const next = el('button', 'mini-next', 'Next');
      next.addEventListener('click', () => act({ type: 'next' }));
      f.append(next);
      content.appendChild(f);
      if (state.explanation) content.appendChild(el('p', 'mini-expl', state.explanation));
    }
    return;
  }

  const msg = {
    none: 'No quiz running. Start a multiple choice quiz in the app.',
    other: 'The mini window works with multiple choice quizzes.',
    waiting: state.text,
    done: state.text,
  }[state.kind] || '';
  content.appendChild(el('p', 'mini-msg', msg));
  if (state.kind === 'waiting') {
    const b = el('button', 'mini-next', 'Review now');
    b.addEventListener('click', () => act({ type: 'next' }));
    content.appendChild(b);
  }
}

app.onQuizState((s) => { state = s; render(); });
state = app.getQuizState();
render();

// Keyboard: A–D / 1–4 to answer, Enter for next.
document.addEventListener('keydown', (e) => {
  if (state.kind === 'mc' && !state.answered) {
    const k = e.key.toUpperCase();
    if (k === '?' || k === '0') return act({ type: 'idk' });
    const i = /^[1-8]$/.test(k) ? Number(k) - 1 : 'ABCDEFGH'.indexOf(k);
    if (i >= 0 && i < state.options.length) act({ type: 'choose', index: i });
  } else if (e.key === 'Enter') {
    act({ type: 'next' });
  }
});

// ---------- Window controls ----------
const pin = $('mini-pin');
const renderPin = (on) => pin.classList.toggle('is-on', on);
renderPin(app.floatIsPinned());
pin.addEventListener('click', () => {
  const on = !pin.classList.contains('is-on');
  app.floatPin(on);
  renderPin(on);
});
$('mini-min').addEventListener('click', () => app.floatMinimize());
$('mini-close').addEventListener('click', () => app.floatClose());

// Optional solid background for busy backdrops (remembered).
const bg = $('mini-bg');
const setSolid = (on) => { mini.classList.toggle('solid', on); bg.classList.toggle('is-on', on); localStorage.setItem('quizMiniSolid', on ? '1' : ''); };
setSolid(!!localStorage.getItem('quizMiniSolid'));
bg.addEventListener('click', () => setSolid(!mini.classList.contains('solid')));

// Resize from the bottom-right grip.
const grip = $('mini-grip');
grip.addEventListener('pointerdown', (e) => {
  const start = app.floatGetBounds();
  const sx = e.screenX, sy = e.screenY;
  grip.setPointerCapture(e.pointerId);
  const move = (ev) => app.floatSetSize(start.width + ev.screenX - sx, start.height + ev.screenY - sy);
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', () => grip.removeEventListener('pointermove', move), { once: true });
});

window.addEventListener('storage', (e) => {
  if (e.key === 'theme') document.documentElement.dataset.theme = e.newValue || 'light';
});
