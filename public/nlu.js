// Understanding what the user said. Pure functions, no browser APIs,
// so they can be tested with `node --test`.

export const CONTACTS = [
  {
    id: 'priya', name: 'Priya', nameHi: 'प्रिया', relation: 'बेटी', relationEn: 'daughter',
    aliases: ['प्रिया', 'priya', 'बेटी', 'बिटिया', 'beti', 'bitiya', 'daughter'],
  },
  {
    id: 'ramesh', name: 'Ramesh', nameHi: 'रमेश', relation: 'बड़ा बेटा', relationEn: 'elder son',
    aliases: ['रमेश', 'ramesh', 'बेटा', 'बेटे', 'beta', 'bete', 'son'],
  },
  {
    id: 'rakesh', name: 'Rakesh', nameHi: 'राकेश', relation: 'छोटा बेटा', relationEn: 'younger son',
    aliases: ['राकेश', 'rakesh', 'बेटा', 'बेटे', 'beta', 'bete', 'son'],
  },
  {
    id: 'sharma', name: 'Dr. Sharma', nameHi: 'डॉ. शर्मा', relation: 'डॉक्टर', relationEn: 'doctor',
    aliases: ['शर्मा', 'sharma', 'डॉक्टर', 'डाक्टर', 'doctor', 'daktar'],
  },
  {
    id: 'sunita', name: 'Sunita', nameHi: 'सुनीता', relation: 'पड़ोसी', relationEn: 'neighbour',
    aliases: ['सुनीता', 'सुनिता', 'sunita', 'पड़ोसी', 'पड़ोसन', 'padosi', 'neighbour', 'neighbor'],
  },
];

// The first family contact is called for "help".
export const HELP_CONTACT_ID = 'priya';

const CALL_WORDS = ['फोन', 'कॉल', 'काल', 'call', 'phone', 'fon', 'लगाओ', 'लगा', 'मिलाओ', 'मिला', 'lagao', 'laga', 'milao', 'बात', 'baat', 'ring'];
const HELP_WORDS = ['मदद', 'madad', 'help', 'बचाओ', 'bachao', 'emergency', 'इमरजेंसी'];
const REPEAT_PHRASES = ['फिर से', 'phir se', 'fir se', 'दोबारा', 'dobara', 'repeat', 'again', 'say again'];
const YES_WORDS = ['हां', 'हा', 'हान', 'जी', 'haan', 'han', 'ha', 'haa', 'ji', 'yes', 'yeah', 'yep', 'ok', 'okay', 'ओके', 'ठीक', 'theek', 'thik', 'करो', 'कर', 'लगाओ', 'हम्म'];
const NO_WORDS = ['नहीं', 'नही', 'ना', 'मत', 'nahi', 'nahin', 'nai', 'na', 'no', 'nope', 'mat', 'रुको', 'रुकिए', 'ruko', 'stop', 'cancel', 'रहने'];
const FIRST_WORDS = ['पहला', 'पहले', 'पहली', 'pehla', 'pahla', 'pehle', 'first', 'एक', 'ek', 'one', '1'];
const SECOND_WORDS = ['दूसरा', 'दूसरे', 'दूसरी', 'doosra', 'dusra', 'doosre', 'second', 'दो', 'do', 'two', '2'];

// Lower-case, drop punctuation, and smooth over spelling differences that
// speech recognisers produce for the same Hindi word.
export function normalize(text) {
  return (text || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/़/g, '')          // nukta: फ़ -> फ, ड़ -> ड
    .replace(/ँ/g, 'ं')    // chandrabindu -> anusvara: हाँ -> हां
    .replace(/[।॥.,!?;:"'“”‘’()\-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normWord(w) { return normalize(w); }

export function tokenize(text) {
  const n = normalize(text);
  return n ? n.split(' ') : [];
}

// Edit distance over Unicode code points.
export function levenshtein(a, b) {
  const s = Array.from(a), t = Array.from(b);
  const prev = Array(t.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= s.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (s[i - 1] === t[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[t.length];
}

// 2 = exact match, 1 = close match (one letter off, for words of 4+ letters), 0 = none.
function wordScore(token, alias) {
  const a = normWord(alias);
  if (token === a) return 2;
  if (Array.from(a).length >= 4 && Array.from(token).length >= 3 && levenshtein(token, a) <= 1) return 1;
  return 0;
}

function hasAny(tokens, words) {
  const set = words.map(normWord);
  return tokens.some((t) => set.includes(t));
}

function hasPhrase(text, phrases) {
  const n = normalize(text);
  return phrases.some((p) => n.includes(normWord(p)));
}

// Contacts the sentence could refer to, best first.
export function matchContacts(text, contacts = CONTACTS) {
  const tokens = tokenize(text);
  const scored = contacts.map((c) => {
    let best = 0;
    for (const t of tokens) for (const a of c.aliases) best = Math.max(best, wordScore(t, a));
    return { contact: c, score: best };
  }).filter((x) => x.score > 0);
  if (!scored.length) return [];
  const top = Math.max(...scored.map((x) => x.score));
  return scored.filter((x) => x.score === top).map((x) => x.contact);
}

// What does the user want, when nothing is waiting for an answer?
export function detectIntent(text, contacts = CONTACTS) {
  const tokens = tokenize(text);
  if (!tokens.length) return { type: 'empty' };
  if (hasPhrase(text, REPEAT_PHRASES)) return { type: 'repeat' };
  if (hasAny(tokens, HELP_WORDS)) return { type: 'help' };
  const candidates = matchContacts(text, contacts);
  if (candidates.length) return { type: 'call', candidates };
  if (hasAny(tokens, NO_WORDS)) return { type: 'cancel' };
  if (hasAny(tokens, CALL_WORDS)) return { type: 'call', candidates: [] }; // wants to call, name not understood
  return { type: 'unknown' };
}

// Answer to a "haan ya nahi?" question: 'yes', 'no' or 'unclear'.
// "No" wins when both appear ("nahi, ruko"), because acting by mistake is worse.
export function parseYesNo(text) {
  const tokens = tokenize(text);
  if (!tokens.length) return 'unclear';
  if (hasAny(tokens, NO_WORDS)) return 'no';
  if (hasAny(tokens, YES_WORDS)) return 'yes';
  return 'unclear';
}

// Answer to "pehla ya doosra?": index of the chosen option, or -1.
export function parseChoice(text, options) {
  const tokens = tokenize(text);
  if (hasAny(tokens, NO_WORDS)) return -2; // cancel
  // A name beats a number word, because "do" is also a common Hindi word.
  for (let i = 0; i < options.length; i++) {
    const nameAliases = options[i].aliases.slice(0, 2);
    if (tokens.some((t) => nameAliases.some((a) => wordScore(t, a) > 0))) return i;
  }
  if (hasAny(tokens, FIRST_WORDS)) return 0;
  if (hasAny(tokens, SECOND_WORDS) && options.length > 1) return 1;
  return -1;
}

// Speech recognisers offer several guesses. Use the first one we can understand.
export function bestAlternative(alternatives, understand) {
  for (const alt of alternatives) {
    const r = understand(alt);
    if (r && r.type !== 'unknown' && r.type !== 'empty' && r !== 'unclear' && r !== -1) return { text: alt, result: r };
  }
  return { text: alternatives[0] || '', result: understand(alternatives[0] || '') };
}
