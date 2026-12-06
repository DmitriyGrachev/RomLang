import assert from 'node:assert/strict';
import test from 'node:test';
import languageIndex from '../content/course-language-index.json' with {type: 'json'};
import {createGlossaryRuntime, clientGlossary} from '../lib/course/glossary-runtime.ts';
import {createGlossaryMatcher} from '../lib/course/glossary-match.ts';
import {romanianTextSegments, romanianGlossary} from '../lib/course/romanian-glossary.ts';

const samples = [
  'Eu mă spăşesc și țin cartea în mână.',
  'Ea s-a dus acasă, iar el nu știe unde-i cheia.',
  'Dă-mi-o, te rog! Îți place să înveți româna?',
  'Я говорю: Bună ziua, ce mai faceți?',
];

test('runtime matcher gives the same segments as the static glossary module', async () => {
  const runtime = createGlossaryRuntime(async () => languageIndex);
  assert.equal(runtime.get(), null);
  const matcher = await runtime.load();
  assert.equal(runtime.get(), matcher);
  assert.equal(clientGlossary.length, romanianGlossary.length);
  for (const text of samples) {
    assert.deepEqual(matcher.romanianTextSegments(text), romanianTextSegments(text), text);
    assert.equal(matcher.romanianTextSegments(text).map(s => s.text).join(''), text);
  }
  assert.ok(samples.some(text => matcher.romanianTextSegments(text).some(s => s.entry)), 'samples exercise lookups');
});

test('runtime loads once, notifies subscribers, and retries after a failure', async () => {
  let calls = 0;
  let fail = true;
  const runtime = createGlossaryRuntime(async () => {
    calls++;
    if (fail) throw new Error('offline');
    return {words: [], phrases: []};
  });
  let notified = 0;
  runtime.subscribe(() => notified++);
  await assert.rejects(runtime.load(), /offline/);
  assert.equal(runtime.get(), null);
  fail = false;
  const [a, b] = await Promise.all([runtime.load(), runtime.load()]);
  assert.equal(a, b);
  await runtime.load();
  assert.equal(calls, 2);
  assert.equal(notified, 1);
  const empty = createGlossaryMatcher(clientGlossary, {words: [], phrases: []});
  assert.equal(empty.romanianTextSegments('a b').map(s => s.text).join(''), 'a b');
});
