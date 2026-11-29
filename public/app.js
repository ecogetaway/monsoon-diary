// हाथ नहीं, आवाज़ · Voice, not hands
// Core flow: say who to call -> app reads it back -> "haan" -> 5 seconds to undo -> (simulated) call.
// Nothing happens without a clear "haan". Touch is a tremor-safe backup for every step.

import {
  CONTACTS, HELP_CONTACT_ID, REASONS,
  detectIntent, parseYesNo, parseChoice, parseLanguageSwitch, reasonFor, bestAlternative,
} from './nlu.js';
import { steadyPress } from './press.js';

const $ = (id) => document.getElementById(id);
const UNDO_SECONDS = 5;

// Recogniser confidence below these values is "unsure" for that step.
// Chrome often reports 0 even when it heard well, so 0 means "not available":
// it is never treated as sure or unsure on its own, and a call still needs a "haan".
const CONFIDENCE = { commandMin: 0.45, confirmMin: 0.6, choiceMin: 0.5 };
const isUnsure = (confidence, min) => confidence > 0 && confidence < min;

const ui = {
  status: $('status'), heard: $('heard'), hint: $('hint'), contacts: $('contacts'),
  bolo: $('bolo'), confirmCard: $('confirm-card'), choices: $('choices'),
  callingH: $('calling-h'), count: $('count'), countText: $('count-text'),
  incallH: $('incall-h'), incallCard: $('incall-card'),
  logToggle: $('log-toggle'), logPanel: $('log-panel'), logList: $('log-list'),
};

const state = {
  screen: 'home',
  contact: null,      // who we are about to call
  options: [],        // when two people match
  last: { hi: '', en: '' },
  fails: 0,           // understanding failures in a row
  retries: 0,         // re-asks on the current question
  timer: null,
  replyLang: 'both',  // 'hi' | 'en' | 'both': how the app replies (see say())
};

// ---------- Session log (stays on this device) ----------

const LOG_KEY = 'hna-session-log';
const LOG_MAX = 200;
let sessionLog = [];
try { sessionLog = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch (e) { sessionLog = []; }

function log(entry) {
  sessionLog.push({ at: Date.now(), ...entry });
  if (sessionLog.length > LOG_MAX) sessionLog = sessionLog.slice(-LOG_MAX);
  try { localStorage.setItem(LOG_KEY, JSON.stringify(sessionLog)); } catch (e) { /* storage full or blocked: keep in memory */ }
  if (!ui.logPanel.hidden) renderLog();
}

function clearLog() {
  sessionLog = [];
  try { localStorage.removeItem(LOG_KEY); } catch (e) {}
  renderLog();
}

function renderLog() {
  ui.logList.replaceChildren();
  if (!sessionLog.length) {
    const li = document.createElement('li');
    li.textContent = 'अभी कुछ नहीं · Nothing yet';
    ui.logList.appendChild(li);
    return;
  }
  for (const e of sessionLog.slice().reverse()) {
    const li = document.createElement('li');
    const time = new Date(e.at).toLocaleTimeString('en-IN', { hour12: false });
    const parts = [time, e.mode];
    if (e.heard !== undefined) parts.push(`“${e.heard}”`);
    if (e.result !== undefined) parts.push('→ ' + e.result);
    if (e.reason) parts.push(e.reason);
    if (e.action) parts.push(e.action);
    if (e.contact) parts.push(e.contact);
    if (e.confidence) parts.push(Math.round(e.confidence * 100) + '%');
    li.textContent = parts.join(' · ');
    ui.logList.appendChild(li);
  }
}

function toggleLog() {
  const open = ui.logPanel.hidden;
  ui.logPanel.hidden = !open;
  ui.logToggle.setAttribute('aria-expanded', String(open));
  ui.logToggle.innerHTML = open
    ? 'लॉग छिपाएँ <span lang="en" class="en">· Hide session log</span>'
    : 'सत्र लॉग देखें <span lang="en" class="en">· View session log</span>';
  if (open) { renderLog(); $('log-h').focus({ preventScroll: false }); }
}

// ---------- Screens ----------

function show(name) {
  state.screen = name;
  for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== 'screen-' + name;
  const h = document.querySelector('#screen-' + name + ' h2');
  if (h) h.focus({ preventScroll: true }); // move screen-reader focus to the new screen
}

function personHTML(c) {
  return `<span class="avatar" aria-hidden="true">${Array.from(c.nameHi)[0]}</span>
    <span class="who"><span>${c.nameHi} <span lang="en">· ${c.name}</span></span>
    <span class="rel">${c.relation} <span lang="en">· ${c.relationEn}</span></span></span>`;
}

function renderContacts() {
  ui.contacts.innerHTML = '';
  for (const c of CONTACTS) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.innerHTML = personHTML(c);
    b.setAttribute('aria-label', `${c.nameHi}, ${c.relation} को फ़ोन करें · Call ${c.name}, ${c.relationEn}`);
    steadyPress(b, () => { stopListening(); log({ mode: 'button', action: 'pick_contact', contact: c.id }); confirmCall(c); });
    li.appendChild(b);
    ui.contacts.appendChild(li);
  }
}

function failed() {
  state.fails += 1;
  if (state.fails >= 2) {
    ui.hint.hidden = false;
    ui.contacts.classList.add('highlight');
  }
}

function succeeded() {
  state.fails = 0;
  ui.hint.hidden = true;
  ui.contacts.classList.remove('highlight');
}

// ---------- Heard-back ----------

const short = (text) => (text.length > 40 ? text.slice(0, 40) + '…' : text);

// Every voice turn shows what was heard. Returns a short spoken echo
// ("सुना: …") for the risky steps (yes/no and choice), so the person knows
// what the app is about to act on. Also writes the turn to the session log.
function heardBack(mode, text, confidence, min, result, reason) {
  const unsure = isUnsure(confidence, min) ? ' (शायद · maybe)' : '';
  ui.heard.textContent = text ? text + unsure : '—';
  log({ mode, heard: text, result, reason: reason || undefined, confidence: confidence || undefined });
  if (!text || (mode !== 'yesno' && mode !== 'choice')) return null;
  return { hi: `सुना: “${short(text)}”। `, en: `I heard “${short(text)}”. ` };
}

const withEcho = (echo, p) => (echo ? { hi: echo.hi + p.hi, en: echo.en + p.en } : p);

// ---------- Speaking ----------

let hindiVoice = null;
let englishVoice = null;
function pickVoices() {
  const voices = window.speechSynthesis?.getVoices() || [];
  hindiVoice = voices.find((v) => v.lang === 'hi-IN') || voices.find((v) => v.lang?.startsWith('hi')) || null;
  englishVoice = voices.find((v) => v.lang === 'en-IN') || voices.find((v) => v.lang?.startsWith('en')) || null;
}
if (window.speechSynthesis) {
  pickVoices();
  window.speechSynthesis.onvoiceschanged = pickVoices;
}

// Show a message, honouring the reply language:
// 'both' (default): Hindi and English on screen; 'hi': Hindi only; 'en': English only.
function setStatus(hi, en) {
  const lang = state.replyLang;
  ui.status.replaceChildren();
  if (lang !== 'en') ui.status.append(hi);
  if (lang !== 'hi') {
    const span = document.createElement('span');
    span.lang = 'en';
    span.className = 'en';
    span.textContent = (lang === 'both' ? ' ' : '') + en;
    ui.status.append(span);
  }
}

// Show the reply, say it (in Hindi, or in English when the person asked for English), then run `then`.
function say(hi, en, then) {
  state.last = { hi, en };
  setStatus(hi, en);
  const english = state.replyLang === 'en';
  const text = english ? en : hi;
  const synth = window.speechSynthesis;
  if (!synth) { if (then) setTimeout(then, 300); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = english ? 'en-IN' : 'hi-IN';
  const voice = english ? englishVoice : hindiVoice;
  if (voice) u.voice = voice;
  u.rate = 0.9; // slow and clear
  let done = false;
  const finish = () => { if (!done) { done = true; if (then) then(); } };
  u.onend = finish;
  u.onerror = finish;
  // Safety net: some browsers never fire onend.
  setTimeout(finish, Math.max(4000, text.length * 120));
  synth.speak(u);
}

// Say something and then listen for the answer.
function ask(p, m) { say(p.hi, p.en, () => listen(m)); }

function repeatLast() {
  if (state.last.hi) say(state.last.hi, state.last.en);
}

// ---------- Prompts for each reason (short, one thing at a time) ----------

const BUTTON_FALLBACK = {
  command: { hi: 'कोई बात नहीं। जब तैयार हों, बोलो बटन दबाइए, या नीचे से नाम चुनिए।', en: 'No problem. Press Speak when ready, or pick a name below.' },
  yesno: { hi: 'हाँ या नहीं बटन दबाइए।', en: 'Please press Yes or No.' },
  choice: { hi: 'नाम वाला बटन दबाइए।', en: 'Please press the button with the name.' },
};

const PROMPTS = {
  [REASONS.NO_CONTACT_MATCH]: {
    retry: () => ({ hi: 'किसे फ़ोन करना है? नाम या रिश्ता बोलिए, जैसे “बेटी”।', en: 'Who should I call? Say a name or relation, like “daughter”.' }),
    fallback: () => ({ hi: 'नाम समझ नहीं आया। नीचे से नाम चुनिए।', en: "I didn't catch the name. Please pick a name below." }),
  },
  [REASONS.MULTIPLE_CONTACTS]: {
    retry: ({ options: [a, b] }) => ({ hi: `${a.nameHi} या ${b.nameHi}? पहला या दूसरा?`, en: `${a.name} or ${b.name}? First or second?` }),
  },
  [REASONS.UNCLEAR_CONFIRMATION]: {
    retry: ({ contact: c }) => ({ hi: `${c.nameHi} को फ़ोन करूँ? सिर्फ़ हाँ या नहीं बोलिए।`, en: `Call ${c.name}? Just say yes or no.` }),
    fallback: () => BUTTON_FALLBACK.yesno,
  },
  [REASONS.UNCLEAR_CHOICE]: {
    retry: ({ options: [a, b] }) => ({ hi: `पहला, ${a.nameHi}। दूसरा, ${b.nameHi}। पहला या दूसरा?`, en: `First, ${a.name}. Second, ${b.name}. First or second?` }),
    fallback: () => BUTTON_FALLBACK.choice,
  },
  [REASONS.NO_SPEECH]: {
    retry: () => ({ hi: 'मुझे सुनाई नहीं दिया। थोड़ा ज़ोर से बोलिए।', en: "I didn't hear you. Please speak a little louder." }),
    fallback: (ctx, m) => BUTTON_FALLBACK[m] || BUTTON_FALLBACK.command,
  },
  [REASONS.NOISE_OR_OFFTOPIC]: {
    retry: () => ({ hi: 'माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: बेटी को फ़ोन लगाओ।', en: "Sorry, I didn't understand. Try: call my daughter." }),
    fallback: () => ({ hi: 'समझ नहीं आया। आप नीचे से नाम चुन सकते हैं।', en: "I didn't understand. You can pick a name below." }),
  },
  [REASONS.LOW_CONFIDENCE]: {
    retry: () => ({ hi: 'ठीक से सुनाई नहीं दिया। एक बार फिर बोलिए।', en: "I'm not sure I heard that right. Please say it once more." }),
    fallback: () => BUTTON_FALLBACK.command,
  },
};

// The question that is open on each step, used after a language switch.
function currentPrompt(m) {
  if (m === 'yesno' && state.contact) {
    const c = state.contact;
    return { hi: `${c.nameHi}, ${c.relation} को फ़ोन करूँ? हाँ या नहीं?`, en: `Call ${c.name} (${c.relationEn})? Say yes or no.` };
  }
  if (m === 'choice' && state.options.length > 1) return PROMPTS[REASONS.MULTIPLE_CONTACTS].retry({ options: state.options });
  if (m === 'undo') return { hi: 'रोकना हो तो रुको बोलिए।', en: 'Say “ruko” or press Undo to stop.' };
  return { hi: 'किसे फ़ोन करना है? जैसे बोलिए: बेटी को फ़ोन लगाओ।', en: 'Who should I call? For example: call my daughter.' };
}

// Ask once more with a prompt made for this reason; the second time, point to the buttons.
// Never acts on a guess.
function recover(reason, m, ctx = {}) {
  const p = PROMPTS[reason];
  if (state.retries < 1) {
    state.retries += 1;
    log({ mode: m, reason, action: 'reprompt' });
    return ask(withEcho(ctx.echo, p.retry(ctx)), m);
  }
  state.retries = 0;
  failed();
  log({ mode: m, reason, action: 'fallback_buttons' });
  const f = withEcho(ctx.echo, p.fallback(ctx, m));
  say(f.hi, f.en);
}

// ---------- Listening ----------

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let mode = null;        // what answer we expect: 'command' | 'yesno' | 'choice' | 'undo'

let testMode = false; // automated tests feed text instead of using the microphone

function listen(m) {
  if (!SR || testMode) return;
  if (!navigator.onLine) {
    failed();
    ui.hint.hidden = false;
    say('इंटरनेट नहीं है। आवाज़ पहचान के लिए इंटरनेट चाहिए। आप बटन दबा सकते हैं।',
      'No internet. Voice needs internet; you can use the buttons.');
    return;
  }
  stopListening();
  mode = m;
  rec = new SR();
  rec.lang = 'hi-IN';           // Chrome's Hindi model also understands English words and mixed speech
  rec.interimResults = false;
  rec.maxAlternatives = 5;      // several guesses help with accents
  rec.onresult = onResult;
  rec.onerror = onError;
  rec.onend = () => { ui.bolo.setAttribute('aria-pressed', 'false'); rec = null; };
  try {
    rec.start();
    ui.bolo.setAttribute('aria-pressed', 'true');
    if (m === 'command') setStatus('सुन रहा हूँ…', 'Listening…');
  } catch (e) { /* already started */ }
}

function stopListening() {
  if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch (e) {} rec = null; }
  ui.bolo.setAttribute('aria-pressed', 'false');
}

function onResult(e) {
  const res = e.results[0];
  const alts = Array.from(res).map((a) => a.transcript);
  const m = mode;
  mode = null;
  onHeard(m, alts, res[0].confidence);
}

// Every voice turn comes through here. A language request is handled first,
// on every step, except that "no / stop" always wins on the risky steps.
function onHeard(m, alts, confidence) {
  const stopFirst = m !== 'command' && parseYesNo(alts[0] || '') === 'no';
  const lang = stopFirst ? null : alts.map(parseLanguageSwitch).find(Boolean);
  if (lang) return switchLanguage(lang, m, alts.find(parseLanguageSwitch));
  if (m === 'command') return handleCommand(alts, confidence);
  if (m === 'yesno') return handleYesNo(alts, confidence);
  if (m === 'choice') return handleChoice(alts, confidence);
  if (m === 'undo') return handleUndoSpeech(alts, confidence);
}

const LANG_ACK = {
  hi: { hi: 'ठीक है, अब हिंदी में बोलूँगा।', en: 'OK, I will speak Hindi now.' },
  en: { hi: 'ठीक है, अब अंग्रेज़ी में बोलूँगा।', en: 'OK, I will speak English now.' },
  both: { hi: 'ठीक है, हिंदी और अंग्रेज़ी दोनों।', en: 'OK, Hindi and English both.' },
};

// Change the reply language without changing the step: acknowledge, then ask the same question again.
function switchLanguage(lang, m, text) {
  state.replyLang = lang;
  ui.heard.textContent = text;
  log({ mode: m, heard: text, result: 'lang:' + lang, action: 'language_switch' });
  const ack = LANG_ACK[lang];
  const q = currentPrompt(m);
  const p = { hi: ack.hi + ' ' + q.hi, en: ack.en + ' ' + q.en };
  if (m === 'undo') return say(p.hi, p.en, () => { if (state.screen === 'calling') listen('undo'); });
  ask(p, m);
}

function onError(e) {
  const m = mode;
  if (e.error === 'aborted') return;
  if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
    ui.hint.hidden = false;
    log({ mode: m, action: 'mic_blocked' });
    say('माइक की अनुमति नहीं है। आप बटन दबाकर फ़ोन कर सकते हैं।',
      'The microphone is blocked. You can use the buttons instead.');
    return;
  }
  if (e.error === 'network') {
    ui.hint.hidden = false;
    log({ mode: m, action: 'network_error' });
    say('इंटरनेट में दिक्कत है। आप बटन दबा सकते हैं।', 'Network problem. You can use the buttons.');
    return;
  }
  if (e.error === 'no-speech' || e.error === 'audio-capture') {
    if (m === 'undo') return; // silence during the undo window just means "go ahead"
    noSpeech(m);
  }
}

// Silence, or a voice too soft to hear: ask once to speak louder, then leave it to the buttons.
function noSpeech(m) {
  ui.heard.textContent = '—';
  recover(REASONS.NO_SPEECH, m, { contact: state.contact, options: state.options });
}

// ---------- The flow ----------

function handleCommand(alts, confidence) {
  const { text, result: r } = bestAlternative(alts, (t) => detectIntent(t));
  const reason = reasonFor('command', r, text);
  const result = r.type + (r.candidates?.length ? ':' + r.candidates.map((c) => c.id).join('/') : '');
  heardBack('command', text, confidence, CONFIDENCE.commandMin, result, reason === REASONS.MULTIPLE_CONTACTS ? null : reason);

  if (r.type === 'repeat') return repeatLast();
  if (r.type === 'cancel') { state.retries = 0; return say('ठीक है।', 'OK.'); }

  const wantsAction = r.type === 'help' || (r.type === 'call' && r.candidates.length);
  // Understood, but the recogniser was unsure: ask once more before going on.
  // (The next step still asks "haan ya nahi?", so a call can never start from this alone.)
  if (wantsAction && isUnsure(confidence, CONFIDENCE.commandMin) && state.retries < 1) {
    return recover(REASONS.LOW_CONFIDENCE, 'command');
  }

  if (r.type === 'help') {
    succeeded();
    return confirmCall(CONTACTS.find((x) => x.id === HELP_CONTACT_ID), true);
  }
  if (r.type === 'call' && r.candidates.length === 1) { succeeded(); return confirmCall(r.candidates[0]); }
  if (r.type === 'call' && r.candidates.length > 1) { succeeded(); return choose(r.candidates); }

  // Wanted to call but no name (NO_CONTACT_MATCH), silence (NO_SPEECH),
  // or noise / another request (NOISE_OR_OFFTOPIC). Never guess.
  failed();
  recover(reason || REASONS.NOISE_OR_OFFTOPIC, 'command');
}

function confirmCall(c, isHelp = false, echo = null) {
  state.contact = c;
  state.retries = 0;
  ui.confirmCard.innerHTML = personHTML(c);
  show('confirm');
  log({ mode: 'confirm', action: 'confirm_prompt', contact: c.id });
  const q = currentPrompt('yesno');
  const p = isHelp ? { hi: 'मदद के लिए ' + q.hi, en: 'For help: ' + q.en } : q;
  ask(withEcho(echo, p), 'yesno');
}

function handleYesNo(alts, confidence) {
  const { text, result } = bestAlternative(alts, parseYesNo);
  const unsureYes = result === 'yes' && isUnsure(confidence, CONFIDENCE.confirmMin);
  const reason = unsureYes ? REASONS.UNCLEAR_CONFIRMATION : reasonFor('yesno', result, text);
  const echo = heardBack('yesno', text, confidence, CONFIDENCE.confirmMin, result, reason);
  // A clear "haan" is the only way a call starts by voice.
  if (result === 'yes' && !unsureYes) return startCall(state.contact, echo);
  if (result === 'no') return cancelled('ठीक है, फ़ोन नहीं किया।', 'OK, no call made.');
  // Unclear, or a "haan" the recogniser was unsure of: ask once more, then wait for a button.
  recover(reason, 'yesno', { contact: state.contact, echo });
}

function choose(options) {
  state.options = options.slice(0, 2);
  state.retries = 0;
  ui.choices.innerHTML = '';
  state.options.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.innerHTML = `<span class="num" aria-hidden="true">${i + 1}</span>` + personHTML(c);
    b.setAttribute('aria-label', `${i + 1}: ${c.nameHi}, ${c.relation} · ${c.name}, ${c.relationEn}`);
    steadyPress(b, () => { stopListening(); log({ mode: 'button', action: 'pick_choice', contact: c.id }); confirmCall(c); });
    ui.choices.appendChild(b);
  });
  show('choose');
  log({ mode: 'choose', reason: REASONS.MULTIPLE_CONTACTS, action: 'choose_prompt', contact: state.options.map((c) => c.id).join('/') });
  ask(currentPrompt('choice'), 'choice');
}

function handleChoice(alts, confidence) {
  const { text, result: i } = bestAlternative(alts, (t) => parseChoice(t, state.options));
  const unsurePick = i >= 0 && isUnsure(confidence, CONFIDENCE.choiceMin);
  const reason = unsurePick ? REASONS.UNCLEAR_CHOICE : reasonFor('choice', i, text);
  const result = i >= 0 ? state.options[i].id : i === -2 ? 'cancel' : 'unclear';
  const echo = heardBack('choice', text, confidence, CONFIDENCE.choiceMin, result, reason);
  if (i >= 0 && !unsurePick) return confirmCall(state.options[i], false, echo);
  if (i === -2) return cancelled('ठीक है।', 'OK.');
  recover(reason, 'choice', { options: state.options, echo });
}

function startCall(c, echo = null) {
  succeeded();
  show('calling');
  log({ mode: 'calling', action: 'start_call', contact: c.id });
  ui.callingH.innerHTML = `${c.nameHi} को फ़ोन लग रहा है… <span lang="en" class="en">Calling ${c.name}…</span>`;
  let left = UNDO_SECONDS;
  ui.count.textContent = left;
  ui.countText.textContent = '';
  const p = withEcho(echo, { hi: `${c.nameHi} को फ़ोन लगा रहे हैं। रोकना हो तो रुको बोलिए।`, en: `Calling ${c.name}. Say "ruko" or press Undo to stop.` });
  say(p.hi, p.en, () => {
    if (state.screen !== 'calling') return;
    listen('undo');
    clearInterval(state.timer);
    state.timer = setInterval(() => {
      left -= 1;
      ui.count.textContent = Math.max(left, 0);
      if (left === 2) ui.countText.textContent = '2 सेकंड बाकी · 2 seconds left';
      if (left <= 0) { clearInterval(state.timer); connected(c); }
    }, 1000);
  });
}

function handleUndoSpeech(alts, confidence) {
  const { text, result } = bestAlternative(alts, parseYesNo);
  heardBack('undo', text, confidence, 0, result, null);
  // Stopping is always safe, so "ruko" is obeyed at any confidence.
  if (result === 'no') undo();
  else if (state.screen === 'calling') listen('undo'); // keep listening until the countdown ends
}

function undo() {
  clearInterval(state.timer);
  stopListening();
  cancelled('फ़ोन रोक दिया।', 'Call stopped.', 'undo');
}

function connected(c) {
  stopListening();
  show('incall');
  log({ mode: 'incall', action: 'connected', contact: c.id });
  ui.incallCard.innerHTML = personHTML(c);
  ui.incallH.innerHTML = `${c.nameHi} से बात हो रही है <span lang="en" class="en">· Connected to ${c.name}</span>`;
  say(`${c.nameHi} से फ़ोन जुड़ गया।`, `Connected to ${c.name}.`);
}

function cancelled(hi, en, action = 'cancelled') {
  clearInterval(state.timer);
  log({ mode: state.screen, action, contact: state.contact?.id });
  state.contact = null;
  show('home');
  say(hi, en);
}

// ---------- Wiring ----------

renderContacts();
steadyPress(ui.bolo, () => { state.retries = 0; window.speechSynthesis?.cancel(); listen('command'); });
steadyPress($('yes'), () => { stopListening(); log({ mode: 'button', action: 'yes' }); startCall(state.contact); });
steadyPress($('no'), () => { stopListening(); cancelled('ठीक है, फ़ोन नहीं किया।', 'OK, no call made.'); });
steadyPress($('choose-cancel'), () => { stopListening(); cancelled('ठीक है।', 'OK.'); });
steadyPress($('undo'), undo);
steadyPress($('hangup'), () => cancelled('फ़ोन रख दिया।', 'Call ended.', 'hang_up'));
steadyPress($('again'), repeatLast);
steadyPress(ui.logToggle, toggleLog);
steadyPress($('log-clear'), () => { clearLog(); say('लॉग मिटा दिया।', 'Log cleared.'); });

if (!SR) {
  ui.bolo.disabled = true;
  ui.hint.hidden = false;
  say('इस ब्राउज़र में आवाज़ पहचान नहीं है। Chrome में खोलिए, या नीचे से नाम चुनिए।',
    'Voice recognition is not available in this browser. Open it in Chrome, or pick a name below.');
} else {
  state.last = { hi: 'बोलो बटन पर उँगली थोड़ी देर रखिए और बोलिए।', en: 'Hold the Speak button for a moment, then speak.' };
  setStatus(state.last.hi, state.last.en);
}

// For automated tests: feed a sentence as if it had been heard.
// expect: 'command' | 'yesno' | 'choice' | 'undo'; confidence 0 means "not reported" (as Chrome often does).
window.HNA = {
  hear(text, expect = 'command', confidence = 0) {
    testMode = true;
    stopListening();
    window.speechSynthesis?.cancel();
    onHeard(expect, [text], confidence);
  },
  silence(expect = 'command') { testMode = true; noSpeech(expect); },
  log: () => sessionLog.slice(),
  state,
};
