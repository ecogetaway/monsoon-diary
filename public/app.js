// हाथ नहीं, आवाज़ · Voice, not hands
// Core flow: say who to call -> app reads it back -> "haan" -> 5 seconds to undo -> (simulated) call.
// Nothing happens without a "haan". Touch is a tremor-safe backup for every step.

import { CONTACTS, HELP_CONTACT_ID, detectIntent, parseYesNo, parseChoice, bestAlternative } from './nlu.js';
import { steadyPress } from './press.js';

const $ = (id) => document.getElementById(id);
const UNDO_SECONDS = 5;

const ui = {
  status: $('status'), heard: $('heard'), hint: $('hint'), contacts: $('contacts'),
  bolo: $('bolo'), confirmCard: $('confirm-card'), choices: $('choices'),
  callingH: $('calling-h'), count: $('count'), countText: $('count-text'),
  incallH: $('incall-h'), incallCard: $('incall-card'),
};

const state = {
  screen: 'home',
  contact: null,      // who we are about to call
  options: [],        // when two people match
  last: { hi: '', en: '' },
  fails: 0,           // understanding failures in a row
  retries: 0,         // re-asks on the current question
  timer: null,
};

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
    steadyPress(b, () => { stopListening(); confirmCall(c); });
    li.appendChild(b);
    ui.contacts.appendChild(li);
  }
}

function setHeard(text, confidence) {
  // Chrome often reports 0 even when it heard well, so only mention low, non-zero confidence.
  const unsure = confidence > 0 && confidence < 0.6 ? ' (शायद · maybe)' : '';
  ui.heard.textContent = text ? text + unsure : '—';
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

// ---------- Speaking ----------

let hindiVoice = null;
function pickVoice() {
  const voices = window.speechSynthesis?.getVoices() || [];
  hindiVoice = voices.find((v) => v.lang === 'hi-IN') || voices.find((v) => v.lang?.startsWith('hi')) || null;
}
if (window.speechSynthesis) {
  pickVoice();
  window.speechSynthesis.onvoiceschanged = pickVoice;
}

// Show the reply in Hindi and English, say it in Hindi, then run `then`.
function say(hi, en, then) {
  state.last = { hi, en };
  ui.status.innerHTML = `${hi} <span lang="en" class="en">${en}</span>`;
  const synth = window.speechSynthesis;
  if (!synth) { if (then) setTimeout(then, 300); return; }
  synth.cancel();
  const u = new SpeechSynthesisUtterance(hi);
  u.lang = 'hi-IN';
  if (hindiVoice) u.voice = hindiVoice;
  u.rate = 0.9; // slow and clear
  let done = false;
  const finish = () => { if (!done) { done = true; if (then) then(); } };
  u.onend = finish;
  u.onerror = finish;
  // Safety net: some browsers never fire onend.
  setTimeout(finish, Math.max(4000, hi.length * 120));
  synth.speak(u);
}

function repeatLast() {
  if (state.last.hi) say(state.last.hi, state.last.en);
}

// ---------- Listening ----------

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
let mode = null;        // what answer we expect: 'command' | 'yesno' | 'choice' | 'undo'
let gotResult = false;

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
  gotResult = false;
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
    if (m === 'command') ui.status.innerHTML = 'सुन रहा हूँ… <span lang="en" class="en">Listening…</span>';
  } catch (e) { /* already started */ }
}

function stopListening() {
  if (rec) { rec.onend = null; rec.onresult = null; rec.onerror = null; try { rec.abort(); } catch (e) {} rec = null; }
  ui.bolo.setAttribute('aria-pressed', 'false');
}

function onResult(e) {
  gotResult = true;
  const res = e.results[0];
  const alts = Array.from(res).map((a) => a.transcript);
  const m = mode;
  mode = null;
  if (m === 'command') handleCommand(alts, res[0].confidence);
  else if (m === 'yesno') handleYesNo(alts, res[0].confidence);
  else if (m === 'choice') handleChoice(alts, res[0].confidence);
  else if (m === 'undo') handleUndoSpeech(alts, res[0].confidence);
}

function onError(e) {
  const m = mode;
  if (e.error === 'aborted') return;
  if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
    ui.hint.hidden = false;
    say('माइक की अनुमति नहीं है। आप बटन दबाकर फ़ोन कर सकते हैं।',
      'The microphone is blocked. You can use the buttons instead.');
    return;
  }
  if (e.error === 'network') {
    ui.hint.hidden = false;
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
  if (state.retries < 1) {
    state.retries += 1;
    say('मुझे सुनाई नहीं दिया। थोड़ा ज़ोर से बोलिए।', "I didn't hear you. Please speak a little louder.", () => listen(m));
  } else {
    state.retries = 0;
    failed();
    say('कोई बात नहीं। जब तैयार हों, बोलो बटन दबाइए, या नीचे से नाम चुनिए।',
      'No problem. Press Speak when ready, or pick a name below.');
    if (state.screen !== 'home' && m === 'command') show('home');
  }
}

// ---------- The flow ----------

function handleCommand(alts, confidence) {
  const { text, result: r } = bestAlternative(alts, (t) => detectIntent(t));
  setHeard(text, confidence);

  if (r.type === 'repeat') return repeatLast();
  if (r.type === 'cancel') { state.retries = 0; return say('ठीक है।', 'OK.'); }

  if (r.type === 'help') {
    succeeded();
    const c = CONTACTS.find((x) => x.id === HELP_CONTACT_ID);
    return confirmCall(c, true);
  }

  if (r.type === 'call' && r.candidates.length === 1) { succeeded(); return confirmCall(r.candidates[0]); }
  if (r.type === 'call' && r.candidates.length > 1) { succeeded(); return choose(r.candidates); }

  if (r.type === 'call') { // wanted to call, but the name was not understood
    failed();
    return say('किसे फ़ोन करना है? नाम या रिश्ता बोलिए, जैसे "बेटी"।',
      'Who should I call? Say a name or relation, like "daughter".', () => listen('command'));
  }

  // Not understood (noise, TV, another language). Never guess.
  failed();
  if (state.retries < 1) {
    state.retries += 1;
    return say('माफ़ कीजिए, समझ नहीं आया। ऐसे बोलिए: बेटी को फ़ोन लगाओ।',
      "Sorry, I didn't understand. Try: call my daughter.", () => listen('command'));
  }
  state.retries = 0;
  say('समझ नहीं आया। आप नीचे से नाम चुन सकते हैं।', "I didn't understand. You can pick a name below.");
}

function confirmCall(c, isHelp = false) {
  state.contact = c;
  state.retries = 0;
  ui.confirmCard.innerHTML = personHTML(c);
  show('confirm');
  const hi = (isHelp ? 'मदद के लिए ' : '') + `${c.nameHi}, ${c.relation} को फ़ोन करूँ? हाँ या नहीं?`;
  const en = (isHelp ? 'For help: ' : '') + `Call ${c.name} (${c.relationEn})? Say yes or no.`;
  say(hi, en, () => listen('yesno'));
}

function handleYesNo(alts, confidence) {
  const { text, result } = bestAlternative(alts, parseYesNo);
  setHeard(text, confidence);
  if (result === 'yes') return startCall(state.contact);
  if (result === 'no') return cancelled('ठीक है, फ़ोन नहीं किया।', 'OK, no call made.');
  // Unclear (noise, mumbling): ask once more, then wait for a button. Never act on a guess.
  if (state.retries < 1) {
    state.retries += 1;
    return say(`माफ़ कीजिए। ${state.contact.nameHi} को फ़ोन करूँ? सिर्फ़ हाँ या नहीं बोलिए।`,
      `Sorry. Call ${state.contact.name}? Just say yes or no.`, () => listen('yesno'));
  }
  state.retries = 0;
  failed();
  say('हाँ या नहीं बटन दबाइए।', 'Please press Yes or No.');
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
    steadyPress(b, () => { stopListening(); confirmCall(c); });
    ui.choices.appendChild(b);
  });
  show('choose');
  const [a, b] = state.options;
  say(`${a.nameHi} या ${b.nameHi}? पहला या दूसरा?`, `${a.name} or ${b.name}? First or second?`, () => listen('choice'));
}

function handleChoice(alts, confidence) {
  const { text, result: i } = bestAlternative(alts, (t) => parseChoice(t, state.options));
  setHeard(text, confidence);
  if (i >= 0) return confirmCall(state.options[i]);
  if (i === -2) return cancelled('ठीक है।', 'OK.');
  if (state.retries < 1) {
    state.retries += 1;
    const [a, b] = state.options;
    return say(`पहला, ${a.nameHi}। दूसरा, ${b.nameHi}। कौन सा?`, `First, ${a.name}. Second, ${b.name}. Which one?`, () => listen('choice'));
  }
  state.retries = 0;
  failed();
  say('नाम वाला बटन दबाइए।', 'Please press the button with the name.');
}

function startCall(c) {
  succeeded();
  show('calling');
  ui.callingH.innerHTML = `${c.nameHi} को फ़ोन लग रहा है… <span lang="en" class="en">Calling ${c.name}…</span>`;
  let left = UNDO_SECONDS;
  ui.count.textContent = left;
  say(`${c.nameHi} को फ़ोन लगा रहे हैं। रोकना हो तो रुको बोलिए।`, `Calling ${c.name}. Say "ruko" or press Undo to stop.`, () => {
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
  setHeard(text, confidence);
  if (result === 'no') undo();
  else if (state.screen === 'calling') listen('undo'); // keep listening until the countdown ends
}

function undo() {
  clearInterval(state.timer);
  stopListening();
  cancelled('फ़ोन रोक दिया।', 'Call stopped.');
}

function connected(c) {
  stopListening();
  show('incall');
  ui.incallCard.innerHTML = personHTML(c);
  ui.incallH.innerHTML = `${c.nameHi} से बात हो रही है <span lang="en" class="en">· Connected to ${c.name}</span>`;
  say(`${c.nameHi} से फ़ोन जुड़ गया।`, `Connected to ${c.name}.`);
}

function cancelled(hi, en) {
  clearInterval(state.timer);
  state.contact = null;
  show('home');
  say(hi, en);
}

// ---------- Wiring ----------

renderContacts();
steadyPress(ui.bolo, () => { state.retries = 0; window.speechSynthesis?.cancel(); listen('command'); });
steadyPress($('yes'), () => { stopListening(); startCall(state.contact); });
steadyPress($('no'), () => { stopListening(); cancelled('ठीक है, फ़ोन नहीं किया।', 'OK, no call made.'); });
steadyPress($('choose-cancel'), () => { stopListening(); cancelled('ठीक है।', 'OK.'); });
steadyPress($('undo'), undo);
steadyPress($('hangup'), () => cancelled('फ़ोन रख दिया।', 'Call ended.'));
steadyPress($('again'), repeatLast);

if (!SR) {
  ui.bolo.disabled = true;
  ui.hint.hidden = false;
  say('इस ब्राउज़र में आवाज़ पहचान नहीं है। Chrome में खोलिए, या नीचे से नाम चुनिए।',
    'Voice recognition is not available in this browser. Open it in Chrome, or pick a name below.');
} else {
  ui.status.innerHTML = 'बोलो बटन पर उँगली थोड़ी देर रखिए और बोलिए। <span lang="en" class="en">Hold the Speak button for a moment, then speak.</span>';
  state.last = { hi: 'बोलो बटन पर उँगली थोड़ी देर रखिए और बोलिए।', en: 'Hold the Speak button for a moment, then speak.' };
}

// For automated tests: feed a sentence as if it had been heard.
window.HNA = {
  hear(text, expect = 'command') {
    testMode = true;
    stopListening();
    window.speechSynthesis?.cancel();
    ({ command: handleCommand, yesno: handleYesNo, choice: handleChoice, undo: handleUndoSpeech })[expect]([text], 0);
  },
  state,
};
