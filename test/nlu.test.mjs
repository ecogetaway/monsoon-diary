import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, parseYesNo, parseChoice, matchContacts, normalize, CONTACTS, bestAlternative, parseLanguageSwitch, reasonFor, REASONS } from '../public/nlu.js';

const ids = (r) => r.candidates.map((c) => c.id);

test('normalize smooths nukta and chandrabindu', () => {
  assert.equal(normalize('हाँ, फ़ोन!'), 'हां फोन');
});

test('call by relationship in Hindi script', () => {
  const r = detectIntent('बेटी को फ़ोन लगाओ');
  assert.equal(r.type, 'call');
  assert.deepEqual(ids(r), ['priya']);
});

test('call without nukta, as Chrome often writes it', () => {
  assert.deepEqual(ids(detectIntent('बेटी को फोन लगाओ')), ['priya']);
});

test('Romanised and mixed Hindi-English', () => {
  assert.deepEqual(ids(detectIntent('Beti ko call karo')), ['priya']);
  assert.deepEqual(ids(detectIntent('call my daughter')), ['priya']);
  assert.deepEqual(ids(detectIntent('doctor ko phone lagao')), ['sharma']);
});

test('name alone is enough', () => {
  assert.deepEqual(ids(detectIntent('सुनीता')), ['sunita']);
});

test('one letter off still matches (accent or mishearing)', () => {
  assert.deepEqual(ids(detectIntent('रमेस को फोन करो')), ['ramesh']);
  assert.deepEqual(ids(detectIntent('priyaa ko call')), ['priya']);
});

test('two sons: ambiguous, both offered', () => {
  const r = detectIntent('बेटे को फोन लगाओ');
  assert.deepEqual(ids(r).sort(), ['rakesh', 'ramesh']);
});

test('exact name beats a close match', () => {
  assert.deepEqual(ids(detectIntent('राकेश को फोन लगाओ')), ['rakesh']);
});

test('wants to call but name not understood', () => {
  const r = detectIntent('फोन लगाओ');
  assert.equal(r.type, 'call');
  assert.equal(r.candidates.length, 0);
});

test('help, repeat, unknown, empty', () => {
  assert.equal(detectIntent('मदद चाहिए').type, 'help');
  assert.equal(detectIntent('फिर से बोलो').type, 'repeat');
  assert.equal(detectIntent('आज मौसम कैसा है').type, 'unknown');
  assert.equal(detectIntent('').type, 'empty');
});

test('yes / no / unclear', () => {
  assert.equal(parseYesNo('हाँ'), 'yes');
  assert.equal(parseYesNo('हां जी'), 'yes');
  assert.equal(parseYesNo('haan'), 'yes');
  assert.equal(parseYesNo('नहीं'), 'no');
  assert.equal(parseYesNo('रुको'), 'no');
  assert.equal(parseYesNo('nahi ruko'), 'no');
  assert.equal(parseYesNo('हाँ नहीं'), 'no');
  assert.equal(parseYesNo('टीवी चल रहा है'), 'unclear');
});

test('choosing between two people', () => {
  const opts = matchContacts('बेटे को फोन');
  const ramesh = opts.findIndex((c) => c.id === 'ramesh');
  assert.equal(parseChoice('पहला', opts), 0);
  assert.equal(parseChoice('दूसरा', opts), 1);
  assert.equal(parseChoice('रमेश', opts), ramesh);
  assert.equal(parseChoice('नहीं', opts), -2);
  assert.equal(parseChoice('पता नहीं क्या', opts), -2);
  assert.equal(parseChoice('कुछ और', opts), -1);
});

test('best alternative picks the first understandable guess', () => {
  const r = bestAlternative(['बेटी को फूल लगाओ', 'बेटी को फोन लगाओ'], (t) => detectIntent(t));
  assert.equal(r.result.type, 'call');
});

test('every contact has Hindi and English names', () => {
  for (const c of CONTACTS) { assert.ok(c.nameHi && c.name && c.relation && c.relationEn); }
});

test('language switch: Hindi, English, both', () => {
  assert.equal(parseLanguageSwitch('हिंदी में बोलो'), 'hi');
  assert.equal(parseLanguageSwitch('Hindi mein bolo'), 'hi');
  assert.equal(parseLanguageSwitch('English mein bolo'), 'en');
  assert.equal(parseLanguageSwitch('इंग्लिश में बोलो'), 'en');
  assert.equal(parseLanguageSwitch('अंग्रेज़ी में बोलो'), 'en');
  assert.equal(parseLanguageSwitch('speak in English'), 'en');
  assert.equal(parseLanguageSwitch('दोनों में बोलो'), 'both');
  assert.equal(parseLanguageSwitch('Dono mein bolo'), 'both');
});

test('language switch is not triggered by ordinary sentences', () => {
  assert.equal(parseLanguageSwitch('बेटी को फ़ोन लगाओ'), null);
  assert.equal(parseLanguageSwitch('हाँ'), null);
  assert.equal(parseLanguageSwitch('हिंदी'), null);            // a language word alone
  assert.equal(parseLanguageSwitch('दोनों में से पहला'), null); // "the first of the two"
  assert.equal(parseLanguageSwitch(''), null);
});

test('uncertain commands carry a reason code', () => {
  assert.equal(detectIntent('फोन लगाओ').reason, REASONS.NO_CONTACT_MATCH);
  assert.equal(detectIntent('बेटे को फोन लगाओ').reason, REASONS.MULTIPLE_CONTACTS);
  assert.equal(detectIntent('आज मौसम कैसा है').reason, REASONS.NOISE_OR_OFFTOPIC);
  assert.equal(detectIntent('').reason, REASONS.NO_SPEECH);
  assert.equal(detectIntent('बेटी को फोन लगाओ').reason, undefined);
});

test('reasonFor maps unclear answers to codes', () => {
  assert.equal(reasonFor('yesno', 'unclear', 'टीवी चल रहा है'), REASONS.UNCLEAR_CONFIRMATION);
  assert.equal(reasonFor('yesno', 'unclear', ''), REASONS.NO_SPEECH);
  assert.equal(reasonFor('yesno', 'yes', 'हाँ'), null);
  assert.equal(reasonFor('choice', -1, 'कुछ और'), REASONS.UNCLEAR_CHOICE);
  assert.equal(reasonFor('choice', 0, 'पहला'), null);
  assert.equal(reasonFor('command', detectIntent('फोन लगाओ'), 'फोन लगाओ'), REASONS.NO_CONTACT_MATCH);
});

test('two sons: the choice prompt options are both sons, and names or numbers pick one', () => {
  const r = detectIntent('बेटे को फोन लगाओ');
  assert.equal(r.candidates.length, 2);
  const rakesh = r.candidates.findIndex((c) => c.id === 'rakesh');
  assert.equal(parseChoice('राकेश', r.candidates), rakesh);
  assert.equal(parseChoice('दूसरा वाला', r.candidates), 1);
  assert.equal(parseChoice('रहने दो', r.candidates), -2);
});

test('yes / no edge phrases', () => {
  assert.equal(parseYesNo('हम्म'), 'unclear');          // thinking sound is not a yes
  assert.equal(parseYesNo('मत करो'), 'no');             // "don't" wins over "do"
  assert.equal(parseYesNo('नहीं नहीं'), 'no');
  assert.equal(parseYesNo('हाँ जी लगाओ'), 'yes');
  assert.equal(parseYesNo('ठीक है'), 'yes');
  assert.equal(parseYesNo('पता नहीं'), 'no');           // unsure -> safe side
});
