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
// "हम्म" (hmm) is deliberately not here: it is a thinking sound, not a yes.
const YES_WORDS = ['हां', 'हा', 'हान', 'जी', 'haan', 'han', 'ha', 'haa', 'ji', 'yes', 'yeah', 'yep', 'ok', 'okay', 'ओके', 'ठीक', 'theek', 'thik', 'करो', 'कर', 'लगाओ'];
const NO_WORDS = ['नहीं', 'नही', 'ना', 'मत', 'nahi', 'nahin', 'nai', 'na', 'no', 'nope', 'mat', 'रुको', 'रुकिए', 'ruko', 'stop', 'cancel', 'रहने'];
const FIRST_WORDS = ['पहला', 'पहले', 'पहली', 'pehla', 'pahla', 'pehle', 'first', 'एक', 'ek', 'one', '1'];
const SECOND_WORDS = ['दूसरा', 'दूसरे', 'दूसरी', 'doosra', 'dusra', 'doosre', 'second', 'दो', 'do', 'two', '2'];

// Why the app could not act. The app maps each code to a short, specific prompt.
export const REASONS = Object.freeze({
  NO_CONTACT_MATCH: 'NO_CONTACT_MATCH',         // wants to call, but no name or relation recognised
  MULTIPLE_CONTACTS: 'MULTIPLE_CONTACTS',       // two people match ("beta": two sons)
  UNCLEAR_CONFIRMATION: 'UNCLEAR_CONFIRMATION', // neither yes nor no
  UNCLEAR_CHOICE: 'UNCLEAR_CHOICE',             // neither first nor second nor a name
  NO_SPEECH: 'NO_SPEECH',                       // silence, or nothing usable was heard
  NOISE_OR_OFFTOPIC: 'NOISE_OR_OFFTOPIC',       // TV, other talk, another request
  LOW_CONFIDENCE: 'LOW_CONFIDENCE',             // understood, but the recogniser was unsure
});

// Asking the app to reply in another language: "Hindi mein bolo", "अंग्रेज़ी में बोलो", "दोनों में बोलो".
const LANG_WORDS = {
  hi: ['हिंदी', 'हिन्दी', 'hindi'],
  en: ['अंग्रेजी', 'अंगरेजी', 'इंग्लिश', 'english', 'angrezi', 'angreji', 'inglish'],
  both: ['दोनों', 'दोनो', 'dono', 'donon', 'both'],
};
const IN_WORDS = ['में', 'मे', 'mein', 'me', 'main', 'men', 'in'];
const SPEAK_WORDS = ['बोलो', 'बोलिए', 'बोलिये', 'बोलना', 'bolo', 'boliye', 'speak', 'talk', 'reply', 'बात', 'baat', 'भाषा', 'भाषाओं', 'bhasha', 'language', 'languages'];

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
  if (!tokens.length) return { type: 'empty', reason: REASONS.NO_SPEECH };
  if (hasPhrase(text, REPEAT_PHRASES)) return { type: 'repeat' };
  if (hasAny(tokens, HELP_WORDS)) return { type: 'help' };
  const candidates = matchContacts(text, contacts);
  if (candidates.length > 1) return { type: 'call', candidates, reason: REASONS.MULTIPLE_CONTACTS };
  if (candidates.length) return { type: 'call', candidates };
  if (hasAny(tokens, NO_WORDS)) return { type: 'cancel' };
  // Wants to call, but the name was not understood.
  if (hasAny(tokens, CALL_WORDS)) return { type: 'call', candidates: [], reason: REASONS.NO_CONTACT_MATCH };
  return { type: 'unknown', reason: REASONS.NOISE_OR_OFFTOPIC };
}

// 'hi', 'en', 'both', or null when the sentence is not a language request.
// A language word alone is not enough: it must come with "में / mein / in" or a
// word like "बोलो / speak". For "both", only a speaking word counts, so that
// "दोनों में से पहला" (the first of the two) is not taken as a language switch.
export function parseLanguageSwitch(text) {
  const tokens = tokenize(text);
  if (!tokens.length) return null;
  const speak = hasAny(tokens, SPEAK_WORDS);
  const inWord = hasAny(tokens, IN_WORDS);
  if (hasAny(tokens, LANG_WORDS.both) && speak) return 'both';
  if (!speak && !inWord) return null;
  const hi = hasAny(tokens, LANG_WORDS.hi);
  const en = hasAny(tokens, LANG_WORDS.en);
  if (hi && en) return 'both';
  if (hi) return 'hi';
  if (en) return 'en';
  return null;
}

// Why an answer could not be used, as a REASONS code, or null when it is clear.
// mode: 'command' (detectIntent result), 'yesno' (parseYesNo), 'choice' (parseChoice).
export function reasonFor(mode, result, text = '') {
  const empty = !tokenize(text).length;
  if (mode === 'command') return result?.reason || null;
  if (mode === 'yesno') return result === 'unclear' ? (empty ? REASONS.NO_SPEECH : REASONS.UNCLEAR_CONFIRMATION) : null;
  if (mode === 'choice') return result === -1 ? (empty ? REASONS.NO_SPEECH : REASONS.UNCLEAR_CHOICE) : null;
  return null;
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
