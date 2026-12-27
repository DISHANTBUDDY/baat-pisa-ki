// Takes the place of the server: everything is kept in this browser (localStorage).
const store = (() => {
  const KEY = 'baat-pisa-ki';
  const IST = 5.5 * 3600000;
  const { CATEGORIES, guessCategory, advise, needFromNote } = Rules;
  const text = (v, max) => String(v ?? '').trim().slice(0, max);
  const total = (rows) => rows.reduce((sum, r) => sum + r.amount_paise, 0);

  function load() {
    const raw = localStorage.getItem(KEY);
    // If saved data is damaged this throws, so it is never overwritten with nothing.
    return raw ? JSON.parse(raw) : { budget: 0, payments: [] };
  }
  function save(data) {
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch { throw new Error('Could not save. Your phone storage may be full, or private browsing is on.'); }
  }

  function monthRange(month) {
    const now = new Date(Date.now() + IST);
    let y = now.getUTCFullYear();
    let m = now.getUTCMonth();
    const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month || '');
    if (match) { y = Number(match[1]); m = Number(match[2]) - 1; }
    return {
      key: new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7),
      start: Date.UTC(y, m, 1) - IST,
      end: Date.UTC(y, m + 1, 1) - IST,
      days: new Date(Date.UTC(y, m + 1, 0)).getUTCDate(),
    };
  }
  const rowsIn = (data, { start, end }) => data.payments
    .filter((r) => r.paid_at >= start && r.paid_at < end)
    .sort((a, b) => b.paid_at - a.paid_at || b.id - a.id);

  function readPayment(data, body) {
    const amount = Math.round(Number(body.amount) * 100);
    if (!(amount > 0 && amount <= 1e9)) throw new Error('Enter an amount between ₹0.01 and ₹1,00,00,000.');
    const payee = text(body.payee, 80);
    if (!payee) throw new Error('Enter who you are paying.');
    const upiId = text(body.upiId, 100);
    const note = text(body.note, 140);
    const picked = Object.hasOwn(CATEGORIES, body.category) ? body.category : null;
    const guessed = guessCategory(payee, upiId, note);
    // The most recent time this person paid the same name or UPI ID.
    const last = data.payments
      .filter((r) => r.payee.toLowerCase() === payee.toLowerCase() || (upiId && r.upi_id === upiId))
      .sort((a, b) => b.paid_at - a.paid_at || b.id - a.id)[0];
    // Your earlier choice for this payee holds unless the note points to a type.
    const category = picked || (guessed && !guessCategory('', '', note) && last?.category) || guessed;

    // Need, in order: your tap, your note, your past choice, your answers, the usual rule.
    let needed = null;
    let why = '';
    if (typeof body.needed === 'boolean') {
      needed = body.needed;
      why = 'You chose this.';
    } else if (category) {
      const fromNote = needFromNote(note);
      const answer = data.prefs?.[category];
      if (fromNote !== null) {
        needed = fromNote;
        why = `Your note suggests you ${fromNote ? 'need' : 'only want'} it.`;
      } else if (answer === 'ask' || !guessed) {
        needed = null; // asked every time
      } else if (last && last.category === category && CATEGORIES[category]?.needed !== null) {
        needed = Boolean(last.needed);
        why = 'Same as last time you paid them.';
      } else if (answer) {
        needed = answer === 'need';
        why = `You told me ${category.toLowerCase()} is ${needed ? 'needed' : 'not needed'}.`;
      } else {
        needed = CATEGORIES[category]?.needed ?? null;
      }
    }
    const before = last ? `Last time: ${last.category}, ${last.needed ? 'needed' : 'not needed'}.` : '';
    return { amount, payee, upiId, note, category, needed, why, before };
  }

  function check(data, body) {
    const p = readPayment(data, body);
    const answer = { category: p.category, needed: p.needed, note: CATEGORIES[p.category]?.note || '' };
    if (!p.category || p.needed === null) {
      return { ...answer, verdict: null, reasons: [!p.category ? 'What was this for? Pick one below.' : 'Could you skip this? Say if you need it.', p.before].filter(Boolean) };
    }
    const month = monthRange();
    const rows = rowsIn(data, month);
    const advice = advise({
      ...p,
      budget: data.budget,
      spent: total(rows),
      daysLeft: month.days - new Date(Date.now() + IST).getUTCDate() + 1,
      sameCategoryCount: rows.filter((r) => r.category === p.category).length,
    });
    if (p.why) advice.reasons.unshift(p.why);
    return { ...answer, ...advice };
  }

  function summary(data, monthKey) {
    const month = monthRange(monthKey);
    const rows = rowsIn(data, month);
    const byCategory = {};
    const daily = Array(month.days).fill(0);
    let needed = 0;
    for (const r of rows) {
      byCategory[r.category] = (byCategory[r.category] || 0) + r.amount_paise;
      daily[new Date(r.paid_at + IST).getUTCDate() - 1] += r.amount_paise;
      if (r.needed) needed += r.amount_paise;
    }
    const [y, m] = month.key.split('-').map(Number);
    const trend = [5, 4, 3, 2, 1, 0].map((back) => {
      const key = new Date(Date.UTC(y, m - 1 - back, 1)).toISOString().slice(0, 7);
      return { month: key, total: total(rowsIn(data, monthRange(key))) };
    });
    return {
      month: month.key, budget: data.budget, total: total(rows), needed, wants: total(rows) - needed,
      count: rows.length, categories: Object.entries(byCategory).sort((a, b) => b[1] - a[1]), daily, trend,
    };
  }

  // Same addresses the server used, so the screens did not have to change.
  async function api(path, method = 'GET', body) {
    const url = new URL(path, 'http://local');
    const route = `${method} ${url.pathname}`;
    const data = load();
    if (route === 'GET /categories') return CATEGORIES;
    if (route === 'GET /prefs') return data.prefs || null;
    if (route === 'PUT /prefs') {
      save({ ...data, prefs: cleanPrefs(body) });
      return {};
    }
    if (route === 'POST /check') return check(data, body);
    if (route === 'GET /summary') return summary(data, url.searchParams.get('month'));
    if (route === 'GET /payments') return rowsIn(data, monthRange(url.searchParams.get('month')));
    if (route === 'PUT /budget') {
      const budget = Math.round(Number(body.budget) * 100);
      if (!(budget >= 0 && budget <= 1e11)) throw new Error('Enter a budget of 0 or more.');
      save({ ...data, budget });
      return { budget };
    }
    if (route === 'POST /payments') {
      const p = readPayment(data, body);
      if (!p.note) throw new Error('Write a note first: what is it for?');
      if (!p.category) throw new Error('Pick a type first.');
      if (p.needed === null) throw new Error('Say if you need it or just want it.');
      data.payments.push({
        id: data.payments.reduce((max, r) => Math.max(max, r.id), 0) + 1,
        amount_paise: p.amount, payee: p.payee, upi_id: p.upiId, note: p.note,
        category: p.category, needed: p.needed ? 1 : 0, paid_at: Date.now(),
      });
      save(data);
      return {};
    }
    const one = /^\/payments\/(\d+)$/.exec(url.pathname);
    if (one) {
      const index = data.payments.findIndex((r) => r.id === Number(one[1]));
      if (index < 0) throw new Error('That payment was not found.');
      if (method === 'DELETE') data.payments.splice(index, 1);
      else data.payments[index].needed = body.needed ? 1 : 0;
      save(data);
      return {};
    }
    throw new Error('Something went wrong. Try again.');
  }

  const cleanPrefs = (prefs) => Object.fromEntries(Object.entries(prefs || {})
    .filter(([k, v]) => Object.hasOwn(CATEGORIES, k) && ['need', 'want', 'ask'].includes(v)));

  // Adds the payments in a backup file without removing or doubling any.
  function restore(json) {
    const backup = JSON.parse(json);
    if (backup?.app !== KEY || !Array.isArray(backup.payments)) throw new Error('not a backup');
    const data = load();
    const sign = (r) => [r.paid_at, r.amount_paise, r.payee].join('|');
    const have = new Set(data.payments.map(sign));
    let id = data.payments.reduce((max, r) => Math.max(max, r.id), 0);
    let added = 0;
    for (const r of backup.payments) {
      if (!(Number.isInteger(r?.amount_paise) && r.amount_paise > 0 && Number.isFinite(r.paid_at) && text(r.payee, 80))) continue;
      const clean = {
        id: ++id, amount_paise: r.amount_paise, payee: text(r.payee, 80), upi_id: text(r.upi_id, 100),
        note: text(r.note, 140), category: text(r.category, 40) || 'Other', needed: r.needed ? 1 : 0, paid_at: r.paid_at,
      };
      if (have.has(sign(clean))) continue;
      have.add(sign(clean));
      data.payments.push(clean);
      added++;
    }
    if (!data.budget && Number.isInteger(backup.budget) && backup.budget > 0) data.budget = backup.budget;
    if (!data.prefs && backup.prefs) data.prefs = cleanPrefs(backup.prefs);
    save(data);
    return added;
  }

  function csv() {
    const cell = (v) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
    const lines = load().payments.sort((a, b) => a.paid_at - b.paid_at).map((r) => [
      new Date(r.paid_at + IST).toISOString().slice(0, 16).replace('T', ' '),
      r.payee, r.upi_id, r.amount_paise / 100, r.category, r.needed ? 'Needed' : 'Not needed', r.note,
    ].map(cell).join(','));
    return '\ufeff' + ['"Date (IST)","Paid to","UPI ID","Amount","Type","Need","Note"', ...lines].join('\n');
  }

  const backup = () => JSON.stringify({ app: KEY, ...load() });

  return { api, restore, backup, csv };
})();
