// Today page cards that pull from other sections: nutrition summary and a BTC/SOL market overview.
(() => {
  const $ = (id) => document.getElementById(id);
  const onToday = () => !!document.querySelector('.view.is-active[data-view="today"]');

  // ---------- Nutrition ----------
  function renderFood() {
    const { eaten, targets } = Nutrition.today();
    const box = $('today-macros');
    box.innerHTML = '';
    [['kcal', 'Calories', ''], ['protein', 'Protein', ' g'], ['carbs', 'Carbs', ' g'], ['fat', 'Fat', ' g']].forEach(([k, label, unit]) => {
      const goal = targets[k], val = Math.round(eaten[k]);
      const row = el('div', 'mini-macro' + (goal && val > goal ? ' over' : ''));
      row.dataset.m = k;
      const left = goal - val;
      row.append(el('b', null, label), el('em', null, goal ? `${val} / ${goal}${unit} · ${left >= 0 ? `${left}${unit} left` : `${-left}${unit} over`}` : `${val}${unit}`));
      const bar = el('div', 'nu-bar'), span = el('span');
      bar.append(span);
      row.append(bar);
      box.append(row);
      requestAnimationFrame(() => { span.style.width = `${goal ? Math.min(100, (val / goal) * 100) : 0}%`; });
    });
  }

  // ---------- Markets (Coinbase public data, read-only) ----------
  const PRODUCTS = [['BTC-USD', 'Bitcoin', 'BTC'], ['SOL-USD', 'Solana', 'SOL']];
  const API = 'https://api.exchange.coinbase.com/products';
  let last = null; // { at, rows }: only real fetched data is ever shown
  let failed = false;

  async function fetchMarkets() {
    try {
      const rows = await Promise.all(PRODUCTS.map(async ([id, name, sym]) => {
        const r = await fetch(`${API}/${id}/stats`, { cache: 'no-store' });
        if (!r.ok) throw new Error(String(r.status));
        const s = await r.json();
        const lastPx = parseFloat(s.last), open = parseFloat(s.open);
        if (!Number.isFinite(lastPx)) throw new Error('bad data');
        return { id, name, sym, price: lastPx, change: open ? (lastPx - open) / open : null };
      }));
      last = { at: new Date(), rows };
      failed = false;
    } catch {
      failed = true;
    }
    renderMarkets();
  }

  const fmtPx = (n) => n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function renderMarkets() {
    const list = $('market-list');
    list.innerHTML = '';
    if (!last) {
      list.append(el('li', 'market-msg', failed ? 'Prices unavailable right now (offline?).' : 'Loading prices…'));
      return;
    }
    last.rows.forEach((r) => {
      const li = el('li', 'market-row');
      const name = el('span', 'market-name');
      name.append(el('b', null, r.sym), el('span', null, r.name));
      const ch = r.change == null ? '' : `${r.change >= 0 ? '+' : '-'}${Math.abs(r.change * 100).toFixed(2)}%`;
      li.append(name, el('span', 'market-px', `$${fmtPx(r.price)}`), el('span', 'market-ch ' + (r.change >= 0 ? 'up' : 'down'), ch));
      list.append(li);
    });
    const t = last.at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    list.append(el('li', 'market-msg', `Coinbase · 24h change · ${failed ? 'last updated' : 'updated'} ${t}`));
  }

  // Refresh while the Today page is open (every 30 s), and whenever it's opened.
  setInterval(() => { if (onToday() && !document.hidden) fetchMarkets(); }, 30000);
  document.querySelectorAll('.nav-item[data-view="today"]').forEach((b) => b.addEventListener('click', () => { renderFood(); fetchMarkets(); }));
  Nutrition.onChange(renderFood);
  Profile.onChange(renderFood);

  // ---------- Reminders ----------
  // Calendar events with a time get a Windows notification 15 minutes before they start.
  const LEAD = 15 * 60000;
  const remindedKey = 'reminders.sent';
  function checkReminders() {
    let sent;
    try { sent = JSON.parse(localStorage.getItem(remindedKey)) || {}; } catch { sent = {}; }
    const now = Date.now();
    Calendar.events().forEach((e) => {
      if (!e.time) return;
      const [h, m] = e.time.split(':').map(Number);
      const at = Day.parse(e.date).setHours(h, m, 0, 0);
      const id = `${e.id}@${e.date}T${e.time}`; // re-remind if the event is moved
      if (sent[id] || at - now > LEAD || at < now) return;
      sent[id] = now;
      const mins = Math.max(0, Math.round((at - now) / 60000));
      try { new Notification(e.title, { body: mins ? `Starts in ${mins} min (${e.time})` : `Starting now (${e.time})` }); } catch {}
    });
    // Forget reminders older than two days.
    Object.keys(sent).forEach((k) => { if (now - sent[k] > 2 * 864e5) delete sent[k]; });
    localStorage.setItem(remindedKey, JSON.stringify(sent));
  }
  setInterval(checkReminders, 30000);
  checkReminders();

  renderFood();
  renderMarkets();
  fetchMarkets();
})();
