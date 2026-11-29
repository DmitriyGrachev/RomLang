import test from 'node:test';
import assert from 'node:assert/strict';
import {findRomanianPhraseMatches, lookupRomanianWord, romanianTextSegments, visibleLanguageSupport} from '../lib/course/romanian-glossary.ts';

test('course dictionary vocabulary is available beyond the A0 starter pack', () => {
  assert.match(lookupRomanianWord('amintire')?.ru ?? '', /воспоминание/);
  assert.match(lookupRomanianWord('posibilitate')?.ru ?? '', /возможность/);
});

test('explicit inflected forms from an existing dictionary retain their lemma', () => {
  assert.match(lookupRomanianWord('obiceiuri')?.ru ?? '', /привычк/);
  assert.equal(lookupRomanianWord('obiceiuri')?.lemma, 'obicei');
});

test('word help keeps a translated sentence as context instead of assigning it to one word', () => {
  const segments = romanianTextSegments('Sunt în România.', {chapterId:'G.A0.01'});
  const word = segments.find(segment => segment.text === 'România');
  assert.equal(word?.entry?.ru, 'Румыния');
  assert.equal(word?.entry?.context?.ro, 'Sunt în România.');
  assert.match(word?.entry?.context?.ru ?? '', /Румынии/);
});

test('translation help does not reconstruct a hidden gap or silently repair a wrong form', () => {
  assert.equal(findRomanianPhraseMatches('Sunt în _____.').some(row=>row.ro==='Sunt în România.'),false);
  assert.equal(findRomanianPhraseMatches('Sunt în Romînia.').some(row=>row.ro==='Sunt în România.'),false);
  assert.equal(lookupRomanianWord('Romînia'),undefined);
  assert.equal(lookupRomanianWord('obiceiurizzz'),undefined);
});

test('visible support keeps full phrases separate from word meanings and deduplicates words', () => {
  const support=visibleLanguageSupport(['Sunt în România.','Sunt în România.']);
  assert.equal(support.words.filter(row=>row.entry.word==='România').length,1);
  assert.equal(support.phrases.filter(row=>row.ro==='Sunt în România.').length,1);
  assert.equal(support.words.find(row=>row.entry.word==='România')?.entry.ru,'Румыния');
  assert.equal(support.words.some(row=>row.surface.includes(' ')),false);
});

test('a question never receives a statement translation just because the words match', () => {
  const matches=findRomanianPhraseMatches('Sunt în România?');
  assert.equal(matches.some(row=>row.ro==='Sunt în România.'),false);
});

test('endings and unfinished stems do not masquerade as standalone dictionary words', () => {
  const text='Окончания -a, -e, -i; основа lucr-. Слова: a lucra, lucrează.';
  const segments=romanianTextSegments(text);
  assert.equal(segments.map(segment=>segment.text).join(''),text);
  assert.deepEqual(segments.filter(segment=>segment.entry).map(segment=>segment.text),['a','lucra','lucrează']);
});

test('Roman numerals naming conjugation classes are not Romanian clitics', () => {
  const text='I на -a, II на -ea, III на -e, IV на -i и -î.';
  assert.deepEqual(romanianTextSegments(text).filter(segment=>segment.entry),[]);
});

test('an isolated letter is not silently changed to a different Romanian letter', () => {
  assert.notEqual(lookupRomanianWord('i')?.word,'î');
});
