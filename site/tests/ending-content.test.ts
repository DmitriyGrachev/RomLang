import assert from 'node:assert/strict';
import test from 'node:test';
import { endingCards } from '../lib/course/ending-cards.ts';

test('each ending exercise has a unique prompt, stable ID and one whole-word cloze', () => {
  assert.equal(new Set(endingCards.map(card => card.id)).size, endingCards.length);
  assert.equal(new Set(endingCards.map(card => card.prompt)).size, endingCards.length);
  for (const card of endingCards) {
    assert.match(card.id, /^ending\.(verb|article|indefinite)\.[a-z]+\.(1s|2s|3s|1p|2p|3p|sg|pl|mass)$/);
    assert.equal(card.prompt.match(/___/g)?.length, 1, card.id);
    assert.doesNotMatch(card.prompt, /[А-Яа-яЁё]/);
    assert.match(card.cue, /[А-Яа-яЁё]/);
    assert.match(card.ru, /[А-Яа-яЁё].+[.?!]$/);
    assert.match(card.explanation, /[А-Яа-яЁё]/);
    assert.ok(card.answers.length, card.id);
    for (const answer of card.answers) assert.match(answer, /^[a-zăâîșț]+$/, card.id);
  }
});

test('each verb covers six persons and each definite noun has both numbers', () => {
  const paradigms = new Map<string, Set<string>>();
  assert.deepEqual(new Set(endingCards.map(card => card.group)), new Set(['a', 'ea', 'e', 'i', 'î', 'articles']));
  for (const card of endingCards) {
    const [prefix, kind, lemma, slot] = card.id.split('.');
    if (kind === 'indefinite') continue;
    const key = [prefix, kind, lemma].join('.');
    if (!paradigms.has(key)) paradigms.set(key, new Set());
    paradigms.get(key)!.add(slot);
  }
  for (const [key, slots] of paradigms) {
    const expected = key.startsWith('ending.verb.') ? ['1s', '2s', '3s', '1p', '2p', '3p'] : ['sg', 'pl'];
    assert.deepEqual(slots, new Set(expected), key);
  }
});

test('clozes preserve alternations, doubled letters and person-specific translations', () => {
  const byId = new Map(endingCards.map(card => [card.id, card]));
  for (const [id, form] of Object.entries({
    'verb.pleca.3s': 'pleacă', 'verb.vedea.2s': 'vezi', 'verb.scrie.2s': 'scrii',
    'verb.veni.2s': 'vii', 'verb.cobori.3p': 'coboară', 'verb.hotari.3p': 'hotărăsc',
    'article.copil.pl': 'copiii', 'article.stea.sg': 'steaua', 'article.ou.pl': 'ouăle',
    'indefinite.orez.mass': 'niște', 'indefinite.copil.pl': 'niște',
    'indefinite.cheie.sg': 'o', 'indefinite.bilet.sg': 'un',
  })) {
    assert.deepEqual(byId.get(`ending.${id}`)?.answers, [form], id);
  }
  assert.equal(byId.get('ending.verb.avea.3p')?.ru, 'Они имеют доступ к интернету.');
  assert.equal(byId.get('ending.verb.auzi.2s')?.ru, 'Ты слышишь музыку на улице.');
});

test('verb feedback explains the rule without spelling out other persons in the same paradigm', () => {
  for (const card of endingCards.filter(card => card.group !== 'articles')) {
    assert.ok(card.lemma, card.id);
    const note = card.explanation.slice(card.explanation.indexOf('.') + 1);
    const words = new Set(note.toLowerCase().split(/[^a-zăâîșț]+/));
    for (const other of endingCards.filter(other => other.lemma === card.lemma)) {
      const form = other.answers[0];
      if (!card.answers.includes(form)) assert.ok(!words.has(form), `${card.id} reveals ${form}`);
    }
  }
});
