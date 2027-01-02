const $ = (selector) => document.querySelector(selector);
const rupees = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const thisMonth = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7);

// Builds elements with textContent, so a payee name can never run as HTML.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, attrs);
  node.append(...children);
  return node;
}

const api = store.api;

let toastTimer;
function toast(message) {
  $('#toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('#toast').textContent = ''), 3500);
}

// ---------- icons ----------
const CATEGORY_ICONS = {
  'Food & dining': 'utensils', 'Eating out': 'coffee', 'Treats': 'pizza', 'Groceries': 'shopping-cart', 'Travel': 'car',
  'Bills & recharge': 'receipt', 'Rent & hostel': 'bed', 'Health': 'heart-pulse', 'Education': 'graduation-cap',
  'Books': 'book-open', 'Shopping': 'shopping-bag', 'Entertainment': 'clapperboard', 'Sent to a person': 'user',
};
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const use = document.createElementNS(NS, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
const badge = (name) => el('span', { className: 'badge' }, icon(name));

// ---------- tabs ----------
const TITLES = {
  pay: ['Baat Pisa Ki', 'Your money, your control.'],
  bill: ['Insights', 'Where your money goes.'],
  book: ['History', 'Every payment, by date.'],
  set: ['Settings', 'Budget, backup and choices.'],
};
function openTab(name) {
  for (const id of Object.keys(TITLES)) $('#tab-' + id).hidden = id !== name;
  document.querySelectorAll('[data-tab]').forEach((b) => {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  [$('#title').textContent, $('#subtitle').textContent] = TITLES[name];
  closeMenu();
  scrollTo({ top: 0, behavior: 'instant' });
  if (name === 'pay') loadHome().catch((e) => toast(e.message));
  if (name === 'book') loadEntries().catch((e) => toast(e.message));
  if (name === 'bill') loadBill().catch((e) => toast(e.message));
  if (name === 'set') showBackupStatus();
}
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => openTab(b.dataset.tab)));
$('#to-settings').addEventListener('click', () => openTab('set'));
$('#see-all').addEventListener('click', () => openTab('book'));

// ---------- pay ----------
let needChoice = null;   // null until the person overrides the guess
let checkTimer;
let checkCount = 0;
let guess = null;      // latest answer from the server

const formData = () => ({
  amount: $('#amount').value,
  payee: $('#payee').value,
  upiId: $('#upi').value,
  note: $('#note').value,
  category: $('#category').value,
  ...(needChoice === null ? {} : { needed: needChoice }),
});

async function runCheck() {
  const mine = ++checkCount;
  const data = formData();
  guess = null;
  if (!(Number(data.amount) > 0) || !data.payee.trim()) {
    return ($('#slip').hidden = true);
  }
  try {
    const result = await api('/check', 'POST', data);
    if (mine !== checkCount) return;
    guess = result;
    const words = { go: 'Go ahead', think: 'Think twice', skip: 'Skip it' };
    const stamp = $('#stamp');
    if (stamp.textContent !== (words[result.verdict] || 'Your call') || $('#slip').hidden) {
      stamp.className = 'stamp ' + (result.verdict || 'think');
      stamp.textContent = words[result.verdict] || 'Your call';
      void stamp.offsetWidth; // restart the stamp animation
      stamp.classList.add('thump');
    }
    $('#sorted').textContent = !result.category ? 'I can\'t tell what this is.'
      : result.needed === null ? result.category
      : `${result.category}, ${result.needed ? 'needed' : 'not needed'}`;
    $('#reasons').replaceChildren(...result.reasons.map((r) => el('li', { textContent: r })));
    paintNeed(result.needed);
    // Unknown type: offer it as one-tap choices.
    $('#chips').hidden = Boolean(result.category);
    $('#slip').hidden = false;
    $('#pay-error').textContent = '';
  } catch (err) {
    $('#pay-error').textContent = err.message;
  }
}

function scheduleCheck() {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(runCheck, 350);
}

$('#pay-form').addEventListener('input', (e) => {
  // A tapped Need or Want stays until the payment is saved or a new QR is scanned.
  updatePayButton();
  scheduleCheck();
});

document.querySelectorAll('[data-need]').forEach((b) =>
  b.addEventListener('click', () => { needChoice = b.dataset.need === 'true'; paintNeed(needChoice); runCheck(); }));

function paintNeed(needed) {
  document.querySelectorAll('[data-need]').forEach((b) =>
    b.setAttribute('aria-pressed', String(needed !== null && (b.dataset.need === 'true') === needed)));
}

// Saves a payment, checking first if it looks like the same one twice.
async function addPayment(data) {
  try {
    await api('/payments', 'POST', data);
  } catch (err) {
    if (!err.duplicate) throw err;
    if (!confirm(err.message + ' Save it again?')) return false;
    await api('/payments', 'POST', { ...data, again: true });
  }
  return true;
}
function resetForm() {
  $('#pay-form').reset();
  $('#slip').hidden = true;
  $('#guessed').textContent = '';
  needChoice = guess = null;
  checkCount++;
  paintNeed(null);
  showUpi(false);
  updatePayButton();
}

// ---------- one payment button ----------
const validUpi = () => /^[\w.-]+@[\w.-]+$/.test($('#upi').value.trim());
function updatePayButton() {
  if ($('#upi').value) showUpi(true);
  const amount = Number($('#amount').value);
  $('#amount-words').textContent = amount >= 1000 ? rupees(amount * 100) : '';
  $('#pay-label').textContent = !validUpi() ? 'Scan & Pay' : amount > 0 ? `Pay ${rupees(amount * 100)}` : 'Pay';
}
// The UPI ID box stays out of the way until it has something in it or is asked for.
function showUpi(show) {
  $('#upi-field').hidden = !show;
  $('#type-upi').hidden = show;
}
$('#type-upi').addEventListener('click', () => { showUpi(true); $('#upi').focus(); });
function closeMenu() {
  $('#pay-menu').classList.remove('open');
  $('#pay-open').setAttribute('aria-expanded', 'false');
}
// Without a UPI ID the button scans; with one it offers the ways to pay.
$('#pay-open').addEventListener('click', () => {
  if (!validUpi()) return openScanner();
  $('#pay-open').setAttribute('aria-expanded', String($('#pay-menu').classList.toggle('open')));
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#pay-open') && (!e.target.closest('#pay-menu') || e.target.closest('#pay-menu button'))) closeMenu();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });

async function record() {
  if (!$('#pay-form').reportValidity()) return;
  const button = $('#pay-form .record');
  if (button.disabled) return;
  button.disabled = true;
  try {
    clearTimeout(checkTimer);
    await runCheck();
    if (guess && (!guess.category || guess.needed === null)) {
      $('#slip').scrollIntoView({ block: 'center' });
      throw new Error(guess.category ? 'Tap "Need" or "Want".' : 'Pick a category, then tap Need or Want.');
    }
    clearPending();
    const saved = await addPayment({
      ...formData(),
      ...(guess && { category: guess.category, needed: guess.needed, why: guess.why }),
    });
    if (!saved) return;
    toast(`Saved ${rupees(Number($('#amount').value) * 100)} to ${$('#payee').value}`);
    resetForm();
    loadHome().catch(() => {});
  } catch (err) {
    $('#pay-error').textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

$('#pay-form').addEventListener('submit', (e) => { e.preventDefault(); record(); });

// Shows the guessed type right under the note, as you type.
async function showGuess() {
  const note = $('#note').value.trim();
  const picked = $('#category').value;
  const { category } = picked || !note ? { category: picked } : await api('/guess', 'POST', formData());
  $('#guessed').textContent = !note ? '' : category ? `Category: ${category}` : 'New word to me. Pick a category and I will remember it.';
}
$('#note').addEventListener('input', showGuess);
$('#category').addEventListener('change', showGuess);

// ---------- direct pay: hand the details to a UPI app ----------
let scanned = null; // the last QR read, kept whole so a shop's own codes travel with it

function payLink(upiId, amount) {
  const am = amount.toFixed(2);
  if (scanned?.upiId === upiId) {
    // Change only the amount. Rebuilding a shop's link can make the UPI app reject it.
    const raw = scanned.raw.replace(/ /g, '%20');
    const old = /([?&]am=)([^&]*)/i.exec(raw);
    if (!old) return `${raw}&am=${am}`;
    return Number(old[2]) === amount ? raw : raw.replace(old[0], old[1] + am);
  }
  const name = encodeURIComponent($('#payee').value.trim() || upiId.split('@')[0]);
  const note = encodeURIComponent($('#note').value.trim());
  return `upi://pay?pa=${upiId}&pn=${name}&am=${am}&cu=INR&tn=${note}`;
}
function openUpi(link) {
  location.href = link;
  setTimeout(() => { if (!document.hidden) toast('No UPI app opened. Try this on your phone.'); }, 2000);
}
async function directPay() {
  const upiId = $('#upi').value.trim();
  const amount = Number($('#amount').value);
  const problem = !/^[\w.-]+@[\w.-]+$/.test(upiId) ? 'Scan a QR code or type a UPI ID like name@bank.'
    : !(amount >= 1) ? 'Enter an amount of at least ₹1.'
    : !$('#note').value.trim() ? 'Write a note first: what is it for?'
    : '';
  $('#pay-error').textContent = problem;
  if (problem) return toast(problem);
  if (!(await detailsReady(directPay))) return;
  setPending();
  openUpi(payLink(upiId, amount));
}
$('#direct-pay').addEventListener('click', () => directPay().catch((e) => toast(e.message)));

// A QR picked from the gallery can pay a person at most this much.
const GALLERY_LIMIT = 2000;

// Draws a payment QR as a picture, with a white border so scanners can read it.
function qrPicture(text, title, when) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const cells = qr.getModuleCount();
  const size = 12;
  const side = (cells + 8) * size;
  const canvas = el('canvas', { width: side, height: side + 90 });
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      if (qr.isDark(y, x)) ctx.fillRect((x + 4) * size, (y + 4) * size, size, size);
    }
  }
  ctx.textAlign = 'center';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(title, side / 2, side + 24, side - 30);
  ctx.font = '22px sans-serif';
  ctx.fillText(when, side / 2, side + 60, side - 30);
  return canvas.toDataURL('image/png');
}

async function saveQr() {
  const upiId = $('#upi').value.trim();
  const amount = Number($('#amount').value);
  const problem = !/^[\w.-]+@[\w.-]+$/.test(upiId) ? 'Scan a QR code or type a UPI ID like name@bank.'
    : !(amount >= 1) ? 'Enter an amount of at least ₹1.'
    : !$('#note').value.trim() ? 'Write a note first: what is it for?'
    : amount > GALLERY_LIMIT ? 'A saved QR works up to ₹2,000. Scan the shop\'s QR with your camera instead.'
    : '';
  $('#pay-error').textContent = problem;
  if (problem) return toast(problem);
  if (!(await detailsReady(saveQr))) return;
  // encodeURIComponent keeps spaces as %20, which UPI apps expect.
  const name = encodeURIComponent($('#payee').value.trim() || upiId.split('@')[0]);
  const when = new Date().toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const picture = qrPicture(`upi://pay?pa=${upiId}&pn=${name}&am=${amount.toFixed(2)}&cu=INR`,
    `${rupees(amount * 100)}  |  ${when}`, `to ${$('#payee').value.trim() || upiId}`);
  setPending();
  $('#payqr-img').src = picture;
  $('#payqr-text').textContent = `${rupees(amount * 100)} to ${upiId}`;
  el('a', { href: picture, download: `pay-${Date.now()}.png` }).click();
  $('#payqr').showModal();
}
$('#make-qr').addEventListener('click', async () => {
  try {
    await saveQr();
  } catch (err) {
    toast('Could not make the QR: ' + err.message);
  }
});
$('#payqr-close').addEventListener('click', () => $('#payqr').close());

// ---------- "Did you pay?" after coming back from the UPI app ----------
const PENDING = 'baat-pisa-ki-pending';
let leftApp = false;

function getPending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING));
    return p && Date.now() - p.time < 86400000 && Number(p.data.amount) > 0 ? p : null;
  } catch { return null; }
}
function setPending() {
  // Remember the whole form, so it survives the phone reloading the page.
  const data = {
    ...formData(),
    payee: $('#payee').value.trim() || $('#upi').value.split('@')[0],
    ...(guess?.category && { category: guess.category }),
    ...(typeof guess?.needed === 'boolean' && { needed: guess.needed, why: guess.why }),
  };
  try { localStorage.setItem(PENDING, JSON.stringify({ time: Date.now(), data })); } catch { /* prompt is optional */ }
}
function clearPending() {
  try { localStorage.removeItem(PENDING); } catch { /* nothing to clear */ }
}
function askPaid() {
  const p = getPending();
  if (!p || $('#paid').open || $('#quiz').open) return;
  if ($('#payqr').open) $('#payqr').close();
  $('#paid-text').textContent = `Did you pay ${rupees(Number(p.data.amount) * 100)} to ${p.data.payee}?`;
  $('#paid').showModal();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leftApp = Boolean(getPending());
  else if (leftApp) { leftApp = false; askPaid(); }
});

// A payment that did not go through is kept in History, but not counted.
async function notPaid(status) {
  const p = getPending();
  clearPending();
  $('#paid').close();
  try {
    if (p) await api('/payments', 'POST', { ...p.data, status });
    toast(status === 'failed' ? 'Noted as failed. It is not counted.' : 'Noted as cancelled. It is not counted.');
  } catch { /* details were incomplete, so there is nothing to keep */ }
}
$('#paid-failed').addEventListener('click', () => notPaid('failed'));
$('#paid-no').addEventListener('click', () => notPaid('cancelled'));
$('#paid-yes').addEventListener('click', async () => {
  const p = getPending();
  $('#paid').close();
  if (!p) return;
  try {
    const saved = await addPayment(p.data);
    clearPending();
    resetForm();
    openTab('pay');
    if (saved) toast('Saved');
  } catch (err) {
    // Something is still unanswered: put the details back and ask for it.
    openTab('pay');
    for (const [id, key] of [['amount', 'amount'], ['payee', 'payee'], ['upi', 'upiId'], ['note', 'note'], ['category', 'category']]) {
      $('#' + id).value = p.data[key] || '';
    }
    clearPending();
    await runCheck();
    updatePayButton();
    toast(err.message + ' Then tap "Record a payment already made".');
  }
});

// Type shortcuts shown when the name and note do not say what it was.
$('#chips').addEventListener('click', (e) => {
  if (!e.target.dataset.type) return;
  $('#category').value = e.target.dataset.type;
  showGuess();
  runCheck();
});

// ---------- your own answers ----------
const QUESTIONS = {
  'Food & dining': 'Canteen, mess and daily meals',
  'Groceries': 'Groceries',
  'Travel': 'Auto, cab and bus',
  'Bills & recharge': 'Bills and recharge',
  'Rent & hostel': 'Rent and hostel',
  'Health': 'Medicines and doctor',
  'Education': 'College and courses',
  'Books': 'Books',
  'Eating out': 'Cafes and restaurants',
  'Treats': 'Swiggy, pizza, sweets and snacks',
  'Entertainment': 'Movies, games and Netflix',
  'Shopping': 'Shopping and clothes',
  'Sent to a person': 'Money sent to friends',
};
async function openQuiz() {
  const prefs = (await api('/prefs')) || {};
  const categories = await api('/categories');
  $('#quiz-list').replaceChildren(...Object.entries(QUESTIONS).map(([type, label]) => {
    const select = el('select', { name: type },
      new Option('Needed', 'need'), new Option('Not needed', 'want'), new Option('Ask me each time', 'ask'));
    const usual = categories[type].needed;
    select.value = prefs[type] || (usual === null ? 'ask' : usual ? 'need' : 'want');
    return el('label', { className: 'field' }, label, select);
  }));
  $('#quiz').showModal();
}
$('#quiz-open').addEventListener('click', () => openQuiz().catch((e) => toast(e.message)));
$('#quiz-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/prefs', 'PUT', Object.fromEntries(new FormData(e.target)));
    $('#quiz').close();
    toast('Your answers are saved');
    scheduleCheck();
    askPaid();
  } catch (err) {
    toast(err.message);
  }
});

// ---------- ask type and need before making a QR or copying ----------
let afterDetails = null;

// True when type and need are known. Otherwise asks, then carries on by itself.
async function detailsReady(next) {
  if (!$('#payee').value.trim()) $('#payee').value = $('#upi').value.trim().split('@')[0];
  clearTimeout(checkTimer);
  await runCheck();
  if (!guess) return false;
  if (guess.category && guess.needed !== null) return true;
  afterDetails = next;
  showQuestion();
  return false;
}
function showQuestion() {
  const needType = !guess.category;
  $('#details-title').textContent = needType ? 'What is this for?' : `${guess.category}: do you need it?`;
  $('#details-types').hidden = !needType;
  $('#details-need').hidden = needType;
  if (!$('#details').open) $('#details').showModal();
}
async function answered() {
  await runCheck();
  if (!guess) return $('#details').close();
  if (!guess.category || guess.needed === null) return showQuestion();
  $('#details').close();
  await afterDetails?.();
}
$('#details-types').addEventListener('click', (e) => {
  if (!e.target.dataset.type) return;
  $('#category').value = e.target.dataset.type;
  answered().catch((err) => toast(err.message));
});
document.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', () => {
  needChoice = b.dataset.answer === 'true';
  answered().catch((err) => toast(err.message));
}));
$('#details-cancel').addEventListener('click', () => $('#details').close());

// ---------- QR scanner ----------
let stream = null;
let frame = 0;

function parseUpi(raw) {
  if (!/^upi:\/\/pay\?/i.test(raw)) return null;
  const p = new URLSearchParams(raw.slice(raw.indexOf('?') + 1));
  const pa = p.get('pa');
  if (!pa || !/^[\w.-]+@[\w.-]+$/.test(pa)) return null;
  return { upiId: pa, name: p.get('pn') || pa.split('@')[0], amount: p.get('am'), note: p.get('tn') };
}

function readQr(source, width, height) {
  if (!window.jsQR) return null;
  const scale = Math.min(1, 1000 / Math.max(width, height));
  const canvas = el('canvas', { width: width * scale, height: height * scale });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return window.jsQR(image.data, image.width, image.height)?.data;
}

function useQr(raw) {
  const upi = parseUpi(raw);
  if (!upi) {
    $('#scan-status').textContent = 'That QR code is not a UPI payment code.';
    return false;
  }
  closeScanner();
  scanned = { upiId: upi.upiId, raw };
  $('#guessed').textContent = '';
  $('#payee').value = upi.name.slice(0, 80);
  $('#upi').value = upi.upiId;
  $('#amount').value = Number(upi.amount) > 0 ? upi.amount : '';
  $('#note').value = '';
  $('#category').value = '';
  needChoice = null;
  const phone = /^(\d{10})@/.exec(upi.upiId);
  paintNeed(null);
  updatePayButton();
  // Say plainly that scanning is not paying.
  toast(`QR read for ${upi.name}${phone ? ', ' + phone[1] : ''}. Not paid yet.`);
  if (!$('#amount').value) $('#amount').focus();
  runCheck();
  return true;
}

async function openScanner() {
  $('#scan-status').textContent = 'Point the camera at a UPI QR code.';
  $('#scanner').showModal();
  if (!window.jsQR) return ($('#scan-status').textContent = 'The scanner did not load. Check your internet and reload.');
  try {
    const camera = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    if (!$('#scanner').open || stream) return camera.getTracks().forEach((t) => t.stop());
    stream = camera;
    const video = $('#video');
    video.srcObject = stream;
    await video.play();
    $('.viewfinder').classList.add('live'); // the skeleton hands over to the camera
    let last = 0;
    const tick = (time) => {
      if (!stream) return;
      if (time - last > 150 && video.videoWidth) {
        last = time;
        const raw = readQr(video, video.videoWidth, video.videoHeight);
        if (raw && useQr(raw)) return;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  } catch {
    $('#scan-status').textContent = 'No camera access. Allow the camera (needs https or localhost), or choose a photo.';
  }
}

function stopCamera() {
  cancelAnimationFrame(frame);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $('.viewfinder').classList.remove('live');
}
function closeScanner() {
  stopCamera();
  $('#scanner').close();
}

$('#scan-open').addEventListener('click', openScanner);
$('#scan-close').addEventListener('click', closeScanner);
$('#scanner').addEventListener('close', stopCamera);
$('#qr-file').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const image = await createImageBitmap(file);
    const raw = readQr(image, image.width, image.height);
    if (raw) useQr(raw);
    else $('#scan-status').textContent = 'No QR code found in that photo. Try a closer, sharper one.';
  } catch {
    $('#scan-status').textContent = 'That file could not be opened as a picture.';
  }
});

// ---------- entries ----------
let month = thisMonth();
document.querySelectorAll('.month').forEach((input) => {
  input.value = month;
  input.addEventListener('change', () => {
    month = input.value || thisMonth();
    $('#f-day').value = '';
    document.querySelectorAll('.month').forEach((i) => (i.value = month));
    openTab($('#tab-book').hidden ? 'bill' : 'book');
  });
});

const IST_MS = 5.5 * 3600000;
const dayKey = (time) => new Date(time + IST_MS).toISOString().slice(0, 10);
function dayName(key) {
  if (key === dayKey(Date.now())) return 'Today';
  if (key === dayKey(Date.now() - 86400000)) return 'Yesterday';
  return new Date(key + 'T12:00:00+05:30').toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
}
const spent = (rows) => rows.reduce((sum, r) => sum + ((r.status || 'paid') === 'paid' ? r.amount_paise : 0), 0);

async function loadEntries() {
  const all = await api('/payments?month=' + month);
  const day = $('#f-day').value;
  const need = $('#f-need').value;
  const who = $('#f-who').value.trim().toLowerCase();
  const rows = all.filter((r) => (!day || dayKey(r.paid_at) === day)
    && (!need || (need === 'need') === Boolean(r.needed))
    && (!who || r.payee.toLowerCase().includes(who)));
  const filtered = Boolean(day || need || who);
  $('#f-clear').hidden = !filtered;
  $('#f-total').textContent = !all.length ? '' : filtered
    ? `${rupees(spent(rows))} shown, ${rupees(spent(all))} this month`
    : `${rupees(spent(all))} spent this month`;
  if (!rows.length) {
    $('#ledger').replaceChildren(empty(filtered ? 'Nothing matches these filters.' : 'No payments in this month.', filtered ? 'Clear filters' : 'Add an expense',
      filtered ? () => $('#f-clear').click() : () => openTab('pay')));
    return;
  }
  const items = [];
  let heading = '';
  for (const r of rows) {
    const key = dayKey(r.paid_at);
    if (key !== heading) {
      heading = key;
      items.push(el('li', { className: 'day' }, el('h3', { textContent: dayName(key) }),
        el('span', { textContent: rupees(spent(rows.filter((x) => dayKey(x.paid_at) === key))) })));
    }
    items.push(entry(r, all));
  }
  $('#ledger').replaceChildren(...items);
}

// A friendly empty state with one thing to do next.
const empty = (message, action, run) => el('li', { className: 'empty' }, badge('wallet'),
  el('p', { textContent: message }), el('button', { type: 'button', className: 'link', textContent: action, onclick: run }));

function entry(r, all) {
  const status = r.status || 'paid';
  const time = new Date(r.paid_at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
  const copy = status === 'paid' && all.some((x) => x.id !== r.id && (x.status || 'paid') === 'paid'
    && x.amount_paise === r.amount_paise && x.payee.toLowerCase() === r.payee.toLowerCase() && Math.abs(x.paid_at - r.paid_at) < 600000);
  const label = { failed: 'Failed, not counted', cancelled: 'Cancelled, not counted' }[status];
  const button = el('button', { type: 'button', onclick: () => openEdit(r).catch((e) => toast(e.message)) },
    badge(CATEGORY_ICONS[r.category] || 'ellipsis'),
    el('span', { className: 'what' },
      el('strong', { textContent: r.payee }),
      el('small', { textContent: [time, r.note, r.needed ? 'Need' : 'Want', label].filter(Boolean).join(', ') }),
      ...(copy ? [el('small', { className: 'copy', textContent: 'Possible duplicate' })] : []),
    ),
    el('span', { className: 'sum', textContent: rupees(r.amount_paise) }),
  );
  return el('li', { className: status === 'paid' ? 'item' : 'item off' }, button);
}

// ---------- filters ----------
const reload = () => loadEntries().catch((e) => toast(e.message));
function setNeed(value) {
  $('#f-need').value = value;
  document.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === value)));
}
document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { setNeed(b.dataset.filter); reload(); }));
$('#f-who').addEventListener('input', reload);
$('#f-day').addEventListener('change', () => {
  const day = $('#f-day').value;
  if (day) {
    month = day.slice(0, 7);
    document.querySelectorAll('.month').forEach((i) => (i.value = month));
  }
  reload();
});
$('#f-clear').addEventListener('click', () => {
  $('#f-day').value = $('#f-who').value = '';
  setNeed('');
  reload();
});

// ---------- edit a payment ----------
let editing = null;
async function openEdit(r) {
  editing = r.id;
  $('#e-why').textContent = r.why ? 'Why it was marked this way: ' + r.why : '';
  $('#e-amount').value = r.amount_paise / 100;
  $('#e-payee').value = r.payee;
  $('#e-note').value = r.note;
  $('#e-category').value = r.category;
  $('#e-need').value = String(Boolean(r.needed));
  $('#e-status').value = r.status || 'paid';
  $('#e-when').value = new Date(r.paid_at + IST_MS).toISOString().slice(0, 16);
  $('#e-error').textContent = '';
  $('#edit').showModal();
}
$('#e-cancel').addEventListener('click', () => $('#edit').close());
$('#e-delete').addEventListener('click', async () => {
  if (!confirm(`Delete ${rupees(Number($('#e-amount').value) * 100)} to ${$('#e-payee').value}?`)) return;
  try {
    await api('/payments/' + editing, 'DELETE');
    $('#edit').close();
    toast('Payment deleted');
    await loadEntries();
  } catch (err) {
    $('#e-error').textContent = err.message;
  }
});
$('#edit-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/payments/' + editing, 'PUT', {
      amount: $('#e-amount').value, payee: $('#e-payee').value, note: $('#e-note').value,
      category: $('#e-category').value, needed: $('#e-need').value === 'true', status: $('#e-status').value,
      paidAt: Date.parse($('#e-when').value + ':00+05:30'),
    });
    $('#edit').close();
    toast('Changes saved');
    await loadEntries();
  } catch (err) {
    $('#e-error').textContent = err.message;
  }
});

// ---------- monthly bill and graphs ----------
function bars(values, labels, titles) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text) node.textContent = text;
    return node;
  };
  const W = 320, H = 110, step = W / values.length, max = Math.max(...values, 1);
  const chart = svg('svg', { viewBox: `0 0 ${W} ${H + 18}`, class: 'chart', role: 'img', 'aria-label': titles.filter((_, i) => values[i]).join(', ') || 'No spending yet' });
  values.forEach((v, i) => {
    const h = v ? Math.max((v / max) * H, 3) : 1;
    const bar = svg('rect', { x: i * step + 1, y: H - h, width: step - 2, height: h });
    bar.append(svg('title', {}, titles[i]));
    chart.append(bar);
    if (labels[i]) chart.append(svg('text', { x: i * step + step / 2, y: H + 14 }, labels[i]));
  });
  return chart;
}

const row = (left, right) => el('div', { className: 'row' }, el('span', { textContent: left }), el('span', { textContent: right }));
const meter = (percent) => {
  const fill = el('i');
  fill.style.width = Math.min(percent, 100) + '%';
  return el('div', { className: 'meter' }, fill);
};
const monthName = (key, style = 'long') =>
  new Date(key + '-15').toLocaleString('en-IN', { month: style, ...(style === 'long' && { year: 'numeric' }) });

// The summary card at the top of Insights.
function summaryCard(s) {
  const parts = [
    el('small', { textContent: `Spent in ${monthName(s.month)}` }),
    el('div', { className: 'total', textContent: rupees(s.total) }),
    el('small', { textContent: `${s.count} ${s.count === 1 ? 'payment' : 'payments'}` }),
  ];
  if (s.budget) {
    const left = s.budget - s.total;
    parts.push(el('span', {
      className: 'pill ' + (left >= 0 ? 'good' : 'over'),
      textContent: left >= 0 ? `${rupees(left)} left of ${rupees(s.budget)}` : `${rupees(-left)} over budget`,
    }));
  }
  return parts;
}

// Home: what is spent, what is left, and the last three payments.
async function loadHome() {
  const s = await api('/summary?month=' + thisMonth());
  const stat = (name, label, value) => el('div', { className: 'stat' }, badge(name),
    el('span', {}, el('small', { textContent: label }), value));
  const left = s.budget - s.total;
  const parts = [el('div', { className: 'stats' },
    stat('wallet', 'Spent this month', el('strong', { textContent: rupees(s.total) })),
    stat('piggy-bank', left < 0 && s.budget ? 'Over budget' : 'Budget left', s.budget
      ? el('strong', { textContent: rupees(Math.abs(left)) })
      : el('button', { type: 'button', className: 'link', textContent: 'Set budget', onclick: () => openTab('set') })))];
  if (s.budget) {
    const used = Math.round((s.total / s.budget) * 100);
    parts.push(row(`Monthly budget: ${rupees(s.budget)}`, `${used}% used`), meter(used));
  }
  $('#home').replaceChildren(...parts);

  const rows = (await api('/payments?month=' + thisMonth())).filter((r) => (r.status || 'paid') === 'paid').slice(0, 3);
  $('#recent').replaceChildren(...(rows.length ? rows.map((r) => el('li', {}, badge(CATEGORY_ICONS[r.category] || 'ellipsis'),
    el('span', { className: 'what' }, el('strong', { textContent: r.note || r.payee }), el('small', { textContent: dayName(dayKey(r.paid_at)) })),
    el('span', { className: 'sum', textContent: rupees(r.amount_paise) })))
    : [empty('No payments this month yet.', 'Scan a QR code', () => openScanner())]));
}

const card = (title, ...children) => el('div', { className: 'card' }, el('h3', { textContent: title }), ...children);

// The things the totals alone do not tell you.
function insights(s) {
  const lines = [];
  const add = (label, value) => lines.push(row(label, value));
  if (s.budget) {
    add('Spent of budget', `${rupees(s.total)} of ${rupees(s.budget)}`);
    lines.push(meter((s.total / s.budget) * 100));
    add(s.total > s.budget ? 'Over budget by' : 'Left to spend', rupees(Math.abs(s.budget - s.total)));
  }
  add('Average per day', rupees(s.average));
  if (s.categories.length) add('Top category', `${s.categories[0][0]} (${Math.round((s.categories[0][1] / s.total) * 100)}%)`);
  if (s.projected !== null && s.total && s.elapsed >= 5) add('Month-end estimate', rupees(s.projected));

  const notes = [];
  const before = s.current ? s.prevByNow : s.prevTotal;
  if (before) {
    const diff = s.total - before;
    notes.push(`${rupees(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than ${s.current ? 'by this day last month' : 'the month before'}.`);
  } else notes.push('No spending last month to compare with yet.');
  if (s.budget && s.current && s.total) {
    const gap = s.projected - s.budget;
    if (s.elapsed >= 5) notes.push(gap > 0 ? `At this pace you will end ${rupees(gap)} over budget.` : `At this pace you will end ${rupees(-gap)} under budget.`);
    const left = s.budget - s.total;
    const daysLeft = s.days - s.elapsed + 1;
    if (left > 0) notes.push(`To stay inside it, spend at most ${rupees(Math.floor(left / daysLeft))} a day.`);
  }
  if (s.current && s.elapsed < 5) notes.push('The month-end estimate starts on the 5th, when there is enough to go on.');
  return card('What it means', ...lines, ...notes.map((t) => el('p', { className: 'note', textContent: t })));
}

async function loadBill() {
  const s = await api('/summary?month=' + month);
  const parts = [el('div', { className: 'hero' }, ...summaryCard(s))];

  parts.push(insights(s));

  if (s.total) {
    const needShare = Math.round((s.needed / s.total) * 100);
    const need = el('i'), want = el('i');
    need.style.flexGrow = s.needed;
    want.style.flexGrow = s.wants;
    need.hidden = !s.needed;
    want.hidden = !s.wants;
    const needRow = row(`Needed (${needShare}%)`, rupees(s.needed));
    const wantRow = row(`Not needed (${100 - needShare}%)`, rupees(s.wants));
    needRow.firstChild.className = 'key';
    wantRow.firstChild.className = 'key want';
    parts.push(
      card('Did you need it?', el('div', { className: 'split' }, need, want), needRow, wantRow),
      card('Where your money went', ...s.categories.flatMap(([name, sum]) => [row(name, rupees(sum)), meter((sum / s.total) * 100)])),
      card('Each day', bars(s.daily, s.daily.map((_, i) => ((i + 1) % 5 === 0 ? String(i + 1) : '')), s.daily.map((v, i) => `Day ${i + 1}: ${rupees(v)}`))),
    );
  }

  parts.push(card('Last 6 months',
    bars(s.trend.map((t) => t.total), s.trend.map((t) => monthName(t.month, 'short')), s.trend.map((t) => `${monthName(t.month)}: ${rupees(t.total)}`))));
  $('#receipt').replaceChildren(...parts);
}

$('#budget-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    await api('/budget', 'PUT', { budget: $('#budget').value || 0 });
    toast('Budget saved');
  } catch (err) {
    toast(err.message);
  }
});

// ---------- backup, restore and CSV ----------
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function attempt(action) {
  try { action(); } catch { toast('Saved data could not be read.'); }
}
const LAST_BACKUP = 'baat-pisa-ki-last-backup';
function showBackupStatus() {
  let at = 0;
  try { at = Number(localStorage.getItem(LAST_BACKUP)); } catch { /* treated as never */ }
  $('#backup-status').textContent = at
    ? `Last backup: ${new Date(at).toLocaleString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })}`
    : 'Not backed up yet. Do it once a month.';
}
$('#backup').addEventListener('click', () => attempt(() => {
  download(`baat-pisa-ki-backup-${thisMonth()}.json`, store.backup(), 'application/json');
  try { localStorage.setItem(LAST_BACKUP, String(Date.now())); } catch { /* status is optional */ }
  showBackupStatus();
  toast('Backup downloaded. Keep a copy in Drive or email.');
}));
$('#csv').addEventListener('click', () => attempt(() => download('baat-pisa-ki.csv', store.csv(), 'text/csv;charset=utf-8')));
$('#restore').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const added = store.restore(await file.text());
    toast(`Restored ${added} ${added === 1 ? 'payment' : 'payments'}`);
    await loadHome();
  } catch {
    toast('That file is not a Baat Pisa Ki backup.');
  }
});

// ---------- start ----------
async function start() {
  const categories = await api('/categories');
  $('#category').replaceChildren(
    new Option('Choose for me', ''),
    ...Object.keys(categories).map((c) => new Option(c, c)),
  );
  $('#e-category').replaceChildren(...Object.keys(categories).map((c) => new Option(c, c)));
  const s = await api('/summary');
  $('#budget').value = s.budget ? s.budget / 100 : '';
  $('#chips').replaceChildren(...Object.keys(categories).filter((c) => c !== 'Other')
    .concat('Other').map((c) => {
      const chip = el('button', { type: 'button', textContent: c });
      chip.dataset.type = c;
      return chip;
    }));
  $('#details-types').replaceChildren(...[...$('#chips').children].map((c) => c.cloneNode(true)));
  openTab('pay');
  if (await api('/prefs')) askPaid();
  else await openQuiz();
}
start().catch(() => toast('Saved data could not be read. Do not clear your browser; restore from a backup.'));

navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear the records
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
