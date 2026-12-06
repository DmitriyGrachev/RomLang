import assert from 'node:assert/strict';
import test from 'node:test';
import {explainCoverage, explainKeyTerms} from '../lib/course/explain-check.ts';

test('key terms are Romanian words present in both prompt and explanation', () => {
  const terms = explainKeyTerms({
    prompt: 'Объясните пару «Ana este aici.» — «Ана здесь» / «Ana este aici?». Что меняет знак?',
    explanation: 'В обеих строках участник — Ana, глагол — este, место — aici. Точка завершает сообщение.',
  });
  assert.deepEqual(terms, ['Ana', 'este', 'aici']);
});

test('key terms keep explanation spelling and ignore case and diacritics', () => {
  const terms = explainKeyTerms({
    prompt: 'Объясните: sunt / SUNTEM / ŞI mereu',
    explanation: 'Формы Sunt и suntem; și — союз. Mereu не меняется.',
  });
  assert.deepEqual(terms, ['Sunt', 'suntem', 'și', 'Mereu']);
});

test('key terms are deduplicated, skip single letters and cap at six', () => {
  assert.deepEqual(explainKeyTerms({prompt: 'a ă a ana ana', explanation: 'A ă ana, Ana'}), ['ana']);
  const prompt = 'unu doi trei patru cinci sase sapte opt';
  const terms = explainKeyTerms({prompt, explanation: prompt});
  assert.equal(terms.length, 6);
});

test('key terms keep hyphens and apostrophes inside words', () => {
  assert.deepEqual(explainKeyTerms({prompt: 'ne-a spus, n’am văzut', explanation: 'ne-a и n’am'}), ['ne-a', 'n’am']);
});

test('key terms are empty without overlap', () => {
  assert.deepEqual(explainKeyTerms({prompt: 'Объясните различие', explanation: 'Конечная буква — ă.'}), []);
  assert.deepEqual(explainKeyTerms({prompt: '', explanation: ''}), []);
});

test('coverage matches whole words ignoring case, diacritics and cedillas', () => {
  const coverage = explainCoverage('Глагол ESTE стоит; Aşa и şi не путаем. Anaconda не в счёт.', ['este', 'și', 'Ana', 'aici']);
  assert.deepEqual(coverage, [
    {term: 'este', found: true},
    {term: 'și', found: true},
    {term: 'Ana', found: false},
    {term: 'aici', found: false},
  ]);
});

test('coverage handles diacritic-less answers and hyphenated terms', () => {
  const coverage = explainCoverage('Форма masina и ne-a', ['mașina', 'ne-a', 'ne']);
  assert.deepEqual(coverage.map(entry => entry.found), [true, true, false]);
});

test('coverage of no terms is empty', () => {
  assert.deepEqual(explainCoverage('что угодно', []), []);
});
