// Trading page.
//  - Analyzer tab: the Co-Atlas Analyzer (src/trading/) in an iframe. Loaded the first time the
//    page is opened, then kept alive so live prices and the chart keep running in the background.
//  - Journal tab: manually logged trades (paper or real trades placed elsewhere), P&L, R multiples,
//    and a position-size calculator. Nothing here talks to an exchange or places orders.
(() => {
  const $ = (id) => document.getElementById(id);
  const frame = $('trading-frame');
  const load = () => { if (!frame.src) frame.src = 'trading/index.html'; };

  // ---------- Tabs ----------
  const tabs = document.querySelectorAll('#tr-tabs .mode');
  let tab = localStorage.getItem('trading.tab') || 'analyzer';
  function setTab(t) {
    tab = t;
    localStorage.setItem('trading.tab', t);
    tabs.forEach((b) => b.classList.toggle('is-active', b.dataset.tab === t));
    document.querySelectorAll('.tr-pane').forEach((p) => { p.hidden = p.dataset.tab !== t; });
    $('tr-note').textContent = t === 'analyzer'
      ? 'Live data from Coinbase · paper trading only · no exchange connection'
      : 'Your own records · not connected to any exchange';
    if (t === 'analyzer') load();
    else renderJournal();
  }
  tabs.forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  document.querySelectorAll('.nav-item[data-view="trading"]').forEach((b) => b.addEventListener('click', () => setTab(tab)));

  // ---------- Journal ----------
  const store = Store.open('journal', { trades: [], calc: { account: 1000, risk: 1 } });
  const trades = () => store.data.trades;
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const money = (n) => `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const px = (n) => (n == null ? '—' : n.toLocaleString(undefined, { maximumFractionDigits: n < 10 ? 4 : 2 }));
  let editingId = null;
  let filter = 'all';

  // P&L after fees, and R = P&L / initial risk (needs a stop).
  function result(t) {
    if (t.exit == null) return { pnl: null, r: null };
    const dir = t.side === 'long' ? 1 : -1;
    const pnl = (t.exit - t.entry) * t.size * dir - (t.fees || 0);
    const risk = t.stop != null ? Math.abs(t.entry - t.stop) * t.size : null;
    return { pnl, r: risk ? pnl / risk : null };
  }

  const f = {
    symbol: $('tr-symbol'), side: $('tr-side'), account: $('tr-account'), date: $('tr-date'),
    entry: $('tr-entry'), stop: $('tr-stop'), exit: $('tr-exit'), size: $('tr-size'), fees: $('tr-fees'), notes: $('tr-notes'),
  };

  function resetForm() {
    editingId = null;
    ['entry', 'stop', 'exit', 'size', 'fees', 'notes'].forEach((k) => { f[k].value = ''; });
    f.date.value = Day.key();
    $('tr-form-title').textContent = 'Log a trade';
    $('tr-submit').textContent = 'Add trade';
    $('tr-cancel').hidden = true;
    $('tr-form').classList.remove('is-editing');
  }
  $('tr-cancel').addEventListener('click', resetForm);

  $('tr-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const t = {
      symbol: f.symbol.value, side: f.side.value, account: f.account.value, date: f.date.value || Day.key(),
      entry: num(f.entry.value), stop: num(f.stop.value), exit: num(f.exit.value), size: num(f.size.value),
      fees: num(f.fees.value) || 0, notes: f.notes.value.trim(),
    };
    if (!(t.entry > 0) || !(t.size > 0)) return;
    if (editingId) Object.assign(trades().find((x) => x.id === editingId), t);
    else trades().push({ id: uid(), createdAt: Date.now(), ...t });
    store.save();
    resetForm();
    renderJournal();
  });

  function edit(t) {
    editingId = t.id;
    Object.keys(f).forEach((k) => { f[k].value = t[k] ?? ''; });
    $('tr-form-title').textContent = 'Edit trade';
    $('tr-submit').textContent = 'Save';
    $('tr-cancel').hidden = false;
    $('tr-form').classList.add('is-editing');
    f.entry.focus();
  }

  document.querySelectorAll('#tr-filter .mode').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f;
    document.querySelectorAll('#tr-filter .mode').forEach((x) => x.classList.toggle('is-active', x === b));
    renderJournal();
  }));

  function renderStats(list) {
    const closed = list.filter((t) => t.exit != null).map((t) => ({ t, ...result(t) }));
    const wins = closed.filter((x) => x.pnl > 0);
    const total = closed.reduce((n, x) => n + x.pnl, 0);
    const rs = closed.filter((x) => x.r != null);
    const avgR = rs.length ? rs.reduce((n, x) => n + x.r, 0) / rs.length : null;
    const grossWin = wins.reduce((n, x) => n + x.pnl, 0);
    const grossLoss = -closed.filter((x) => x.pnl < 0).reduce((n, x) => n + x.pnl, 0);
    const box = $('tr-stats');
    box.innerHTML = '';
    const stat = (value, label, cls = '') => {
      const d = el('div', 'stat');
      d.append(el('span', 'stat-value ' + cls, value), el('span', 'stat-label', label));
      box.append(d);
    };
    stat(closed.length ? money(total) : '—', `Net P&L · ${filter === 'all' ? 'all accounts' : filter}`, total > 0 ? 'pos' : total < 0 ? 'neg' : '');
    stat(closed.length ? `${Math.round((wins.length / closed.length) * 100)}%` : '—', `Win rate · ${closed.length} closed`);
    stat(avgR == null ? '—' : `${avgR >= 0 ? '+' : ''}${avgR.toFixed(2)}R`, 'Average R');
    stat(grossLoss ? (grossWin / grossLoss).toFixed(2) : wins.length ? '∞' : '—', 'Profit factor');
    stat(String(list.filter((t) => t.exit == null).length), 'Open trades');
  }

  function renderJournal() {
    const all = trades();
    const list = all.filter((t) => filter === 'all' || (filter === 'open' ? t.exit == null : t.account === filter));
    renderStats(filter === 'open' ? all : list);
    const body = $('tr-rows');
    body.innerHTML = '';
    list.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.createdAt - a.createdAt).forEach((t) => {
      const { pnl, r } = result(t);
      const tr = el('tr', editingId === t.id ? 'is-editing' : '');
      const cells = [
        Day.parse(t.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
        t.symbol.replace('-USD', ''),
        null, px(t.entry), t.exit == null ? 'open' : px(t.exit), px(t.size),
        pnl == null ? '—' : money(pnl), r == null ? '—' : `${r >= 0 ? '+' : ''}${r.toFixed(2)}`,
      ];
      cells.forEach((c, i) => {
        const td = el('td', i >= 3 ? 'num' : '');
        if (i === 2) {
          td.append(el('span', `tr-side ${t.side}`, t.side === 'long' ? 'Long' : 'Short'));
          if (t.account === 'paper') td.append(el('span', 'tr-paper', 'paper'));
        } else td.textContent = c;
        if (i === 6 && pnl != null) td.classList.add(pnl >= 0 ? 'pos' : 'neg');
        if (i === 7 && r != null) td.classList.add(r >= 0 ? 'pos' : 'neg');
        tr.append(td);
      });
      const notes = el('td', 'tr-notes', t.notes);
      notes.title = t.notes;
      const act = el('td', 'tr-act');
      const e = el('button', 'task-del nu-edit', '✎'); e.title = 'Edit';
      e.addEventListener('click', () => { edit(t); renderJournal(); });
      const d = el('button', 'task-del', '×'); d.title = 'Delete';
      d.addEventListener('click', () => {
        store.data.trades = trades().filter((x) => x.id !== t.id);
        if (editingId === t.id) resetForm();
        store.save();
        renderJournal();
      });
      act.append(e, d);
      tr.append(notes, act);
      body.append(tr);
    });
    $('tr-empty').hidden = list.length > 0;
    $('tr-empty').textContent = all.length ? 'No trades match this filter.' : 'No trades logged yet.';
  }

  // ---------- Position size calculator ----------
  const pc = { account: $('pc-account'), risk: $('pc-risk'), entry: $('pc-entry'), stop: $('pc-stop'), target: $('pc-target') };
  pc.account.value = store.data.calc.account;
  pc.risk.value = store.data.calc.risk;
  function calc() {
    const a = num(pc.account.value), rk = num(pc.risk.value), en = num(pc.entry.value), st = num(pc.stop.value), tg = num(pc.target.value);
    store.data.calc = { account: a ?? '', risk: rk ?? '' };
    store.save();
    const out = $('pc-out');
    out.innerHTML = '';
    if (!(a > 0) || !(rk > 0) || !(en > 0) || !(st > 0) || en === st) {
      out.append(el('p', 'hint', 'Enter account size, risk %, entry and stop.'));
      return;
    }
    const riskUsd = a * (rk / 100);
    const perUnit = Math.abs(en - st);
    const size = riskUsd / perUnit;
    const notional = size * en;
    const side = st < en ? 'long' : 'short';
    const row = (label, value, cls = '') => { const d = el('div', 'pc-line'); d.append(el('span', null, label), el('b', cls, value)); out.append(d); };
    row('Direction', side === 'long' ? 'Long (stop below entry)' : 'Short (stop above entry)');
    row('Max loss', money(riskUsd), 'neg');
    row('Position size', `${size.toLocaleString(undefined, { maximumFractionDigits: 6 })} coins`);
    row('Position value', money(notional));
    row('Stop distance', `${((perUnit / en) * 100).toFixed(2)}%`);
    if (notional > a) row('Leverage needed', `${(notional / a).toFixed(2)}×`, 'warn');
    if (tg > 0 && (side === 'long' ? tg > en : tg < en)) {
      const rr = Math.abs(tg - en) / perUnit;
      row('Reward : risk', `${rr.toFixed(2)} : 1`, rr >= 2 ? 'pos' : '');
      row('Profit at target', money(Math.abs(tg - en) * size), 'pos');
    }
    const use = el('button', 'btn-ghost btn-sm', 'Use in trade log');
    use.addEventListener('click', () => {
      f.side.value = side; f.entry.value = en; f.stop.value = st; f.size.value = +size.toFixed(6);
      f.entry.focus();
    });
    out.append(use);
  }
  Object.values(pc).forEach((i) => i.addEventListener('input', calc));

  resetForm();
  calc();
  if (tab !== 'analyzer') setTab(tab);
})();
