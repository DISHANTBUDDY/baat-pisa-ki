// Guessing and advice rules. Runs entirely in the browser.
const Rules = (() => {
const CATEGORIES = {
  // Needed: you would struggle without it
  'Food & dining':    { needed: true,  note: 'Food', words: ['canteen', 'mess', 'tiffin', 'darshini', 'dhaba', 'dabha', 'idli', 'dosa', 'dosai', 'vada', 'poha', 'upma', 'pongal', 'uttapam', 'parotta', 'poori', 'puri', 'bhature', 'chole', 'rajma', 'sambar', 'roti', 'chapati', 'rice', 'dal', 'paneer', 'curry', 'khichdi', 'maggi', 'noodles', 'vada pav', 'pav bhaji', 'sandwich', 'curd', 'meals', 'thali', 'food', 'lunch', 'breakfast', 'dinner', 'meal'] },
  'Groceries':        { needed: true,  note: 'Groceries', words: ['kirana', 'grocery', 'groceries', 'mart', 'supermarket', 'provision', 'vegetable', 'sabzi', 'fruit', 'milk', 'dairy', 'ration', 'bigbasket', 'blinkit', 'zepto', 'instamart', 'dmart', 'general store'] },
  'Travel':           { needed: true,  note: 'Travel', words: ['uber', 'ola', 'rapido', 'auto', 'cab', 'taxi', 'metro', 'bmtc', 'ksrtc', 'bus', 'irctc', 'train', 'railway', 'petrol', 'diesel', 'fuel', 'parking', 'toll', 'fastag', 'redbus'] },
  'Bills & recharge': { needed: true,  note: 'Bill or recharge', words: ['electricity', 'bescom', 'water', 'gas', 'recharge', 'airtel', 'jio', 'bsnl', 'vodafone', 'broadband', 'wifi', 'dth', 'bill', 'insurance'] },
  'Rent & hostel':    { needed: true,  note: 'Rent', words: ['rent', 'hostel', 'landlord', 'pg fee', 'maintenance', 'deposit'] },
  'Health':           { needed: true,  note: 'Medical', words: ['pharmacy', 'pharma', 'medical', 'medicine', 'chemist', 'clinic', 'hospital', 'doctor', 'apollo', 'medplus', 'diagnostic', 'dental', 'netmeds', 'tablet', 'checkup'] },
  'Education':        { needed: true,  note: 'Education', words: ['college', 'school', 'university', 'tuition', 'coaching', 'course', 'exam', 'stationery', 'xerox', 'print', 'library', 'udemy', 'coursera', 'fees', 'fee', 'assignment'] },
  'Books':            { needed: true,  note: 'Books', words: ['book', 'textbook', 'book house', 'book store', 'bookstore', 'book depot'] },

  // Not needed: nice to have
  'Treats':           { needed: false, note: 'Treat', words: ['swiggy', 'zomato', 'pizza', 'burger', 'sweets', 'snack', 'bakery', 'juice', 'icecream', 'treat', 'dessert', 'craving', 'ice cream', 'dominos', 'kfc', 'mcdonald', 'starbucks', 'momos', 'chaat', 'samosa', 'pakora', 'bhaji', 'bajji', 'jalebi', 'ladoo', 'mithai', 'pani puri', 'golgappa', 'chips', 'coke', 'pepsi', 'cold drink', 'kulfi', 'lassi', 'milkshake'] },
  'Shopping':         { needed: false, note: 'Shopping', words: ['amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'fashion', 'clothing', 'footwear', 'clothes', 'shoes', 'dress', 'shirt', 'shopping', 'electronics', 'mall', 'boutique', 'salon', 'gift'] },
  'Entertainment':    { needed: false, note: 'Entertainment', words: ['movie', 'cinema', 'pvr', 'inox', 'bookmyshow', 'book my show', 'netflix', 'spotify', 'hotstar', 'prime video', 'game', 'gaming', 'steam', 'party', 'club', 'novel', 'comic'] },

  // Could be either, so ask every time
  'Eating out':       { needed: null,  note: 'Eating out', words: ['cafe', 'restaurant', 'hotel', 'coffee', 'chai', 'tea', 'biryani', 'paratha', 'eatery', 'kitchen'] },
  'Sent to a person': { needed: null,  note: '', words: ['friend', 'split', 'lent', 'borrowed', 'family'] },
  'Other':            { needed: null,  note: '', words: [] },
};

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Small slips are forgiven: a missing, extra or swapped letter (swigy, dhabba, moive).
// A wrong letter is only forgiven in long words, because in short ones it usually
// makes a different word (paint is not print). The first letter must match.
function isTypo(typed, word) {
  if (word.length < 5 || typed.length < 4 || typed[0] !== word[0]) return false;
  if (Math.abs(typed.length - word.length) > 1) return false;
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  if (typed.length > word.length) return typed.slice(i + 1) === word.slice(i);
  if (typed.length < word.length) return typed.slice(i) === word.slice(i + 1);
  if (i === typed.length) return true;
  const swapped = typed[i] === word[i + 1] && typed[i + 1] === word[i] && typed.slice(i + 2) === word.slice(i + 2);
  return swapped || (word.length >= 7 && typed.slice(i + 1) === word.slice(i + 1));
}

const hasExact = (text, word) => new RegExp(`(^|[^a-z])${escapeRegex(word)}s?($|[^a-z])`).test(text);

// The category with the most matching words, or null. The note counts double
// because the person typed it on purpose.
function best(who, why, matches) {
  let winner = null;
  let top = 0;
  for (const [name, { words }] of Object.entries(CATEGORIES)) {
    const s = words.filter((w) => matches(who, w)).length + 2 * words.filter((w) => matches(why, w)).length;
    if (s > top) { winner = name; top = s; }
  }
  return winner;
}

// Exact words first. Only if none match, look for typos and joined names (BilluDhaba).
function guessCategory(payee, upiId, note) {
  const raw = [`${payee} ${upiId.split('@')[0]}`, note];
  const [who, why] = raw.map((t) => t.toLowerCase());
  const exact = best(who, why, hasExact);
  if (exact) return exact;

  const split = (t) => t.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const loose = (text, word) =>
    hasExact(text, word) || text.split(/[^a-z]+/).some((t) => isTypo(t, word) || isTypo(t.replace(/s$/, ''), word));
  return best(split(raw[0]), split(raw[1]), loose); // null: the app asks
}

const rupees = (paise) => '₹' + Math.round(paise / 100).toLocaleString('en-IN');

// verdict is one of: go, think, skip
function advise({ amount, needed, budget, spent, daysLeft, sameCategoryCount, category }) {
  const reasons = [];
  let verdict = 'go';

  if (!needed && sameCategoryCount >= 3) {
    reasons.push(`You have already paid for ${category.toLowerCase()} ${sameCategoryCount} times this month.`);
    verdict = 'think';
  }

  if (!budget) {
    reasons.push(needed ? 'This looks like a need.' : 'This looks like a want, not a need.');
    reasons.push('Set a monthly budget on the Report screen for better advice.');
    return { verdict, reasons };
  }

  const left = budget - spent;
  const after = left - amount;

  if (after < 0) {
    verdict = needed ? 'think' : 'skip';
    reasons.push(`This takes you ${rupees(-after)} over your monthly budget.`);
  } else {
    const perDay = left / daysLeft;
    if (!needed && amount > perDay * 2) {
      verdict = 'think';
      reasons.push(`It is more than two days of spending (about ${rupees(perDay)} a day is left).`);
    }
    if (!needed && after < budget * 0.2) {
      verdict = 'think';
      reasons.push('Less than a fifth of your budget would remain.');
    }
    reasons.push(`${rupees(after)} would be left for ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}.`);
  }
  return { verdict, reasons };
}

const NEED_WORDS = ['medicine', 'medical', 'emergency', 'urgent', 'fees', 'fee', 'exam', 'rent', 'bill', 'recharge', 'repair', 'ration', 'textbook', 'assignment', 'breakfast', 'lunch', 'dinner', 'meal', 'class', 'office', 'college'];
const WANT_WORDS = ['party', 'treat', 'craving', 'bored', 'fun', 'movie', 'game', 'dessert', 'outing', 'hangout', 'gift', 'snack', 'celebration'];

// What the note says about need: true, false, or null when it says nothing or both.
function needFromNote(note) {
  const t = note.toLowerCase();
  const need = NEED_WORDS.some((w) => hasExact(t, w));
  const want = WANT_WORDS.some((w) => hasExact(t, w));
  return need === want ? null : need;
}

return { CATEGORIES, guessCategory, advise, needFromNote };
})();
