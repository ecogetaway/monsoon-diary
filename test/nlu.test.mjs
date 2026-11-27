import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectIntent, parseYesNo, parseChoice, matchContacts, normalize, CONTACTS, bestAlternative } from '../public/nlu.js';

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
