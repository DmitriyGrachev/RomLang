import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chatGPTSignInPath} from '../lib/auth-paths.ts';
import {pageHref, readLocation} from '../app/shell/routing.ts';
import {
  assembled, matchPair, recognition, topicDone, topicParts, topicPlan, written, type Topic,
} from '../lib/course/topics.ts';
import {scheduleWordPractice} from '../lib/course/word-memory.ts';
import type {Snapshot, WordRecallItem} from '../lib/course/types.ts';

test('P8: гость видит вход до ожидания прогресса и возвращается к своей теме', () => {
  const screen = readFileSync(new URL('../app/screens/TopicLesson.tsx', import.meta.url), 'utf8');
  const beforeLoading = screen.split('if (!learning.hasSnapshot)')[0];
  assert.match(beforeLoading, /learning.status === 'signin'/);
  assert.match(beforeLoading, /chatGPTSignInPath\('\/' \+ pageHref\('topic', id\)\)/);
  for (const id of ['T.HOME', undefined]) {
    const href = chatGPTSignInPath('/' + pageHref('topic', id));
    const back = new URLSearchParams(href.split('?')[1]).get('return_to');
    assert.ok(back?.startsWith('/?'));
    assert.deepEqual(readLocation(back!.slice(1)), {page: 'topic', id});
  }
});

function fixture(n: number) {
  const words = Array.from({length: n}, (_, i) => 'w' + i);
  const topic: Topic = {
    words, id: 'T.TEST', title: 'Тема', after: 'G.A1.02', dialogue: 'D.T.TEST.1',
    cards: Object.fromEntries(words.map((id, i) => [id, {
      ro: 'cuvânt ' + i, ru: 'слово ' + i, example: {ro: 'Da, da, ' + i + '.', ru: 'Да, да, ' + i + '.'},
    }])),
  };
  const recall = new Map<string, WordRecallItem>(words.map(id => [id, {
    wordId: id, answers: [topic.cards[id].ro], prompt: topic.cards[id].ru, note: '',
  }]));
  return {topic, recall};
}

test('P8: every size from five to 24 has four activities per part and covers every word', () => {
  for (let n = 5; n <= 24; n++) {
    const {topic, recall} = fixture(n);
    const parts = topicParts(topic);
    assert.deepEqual(parts.flat(), topic.words);
    assert.equal(parts.length, n > 12 ? 2 : 1);
    for (const words of parts) {
      assert.ok(words.length <= 12);
      const {tasks, phrases} = topicPlan(topic, words, recall, () => 0.99);
      assert.equal(phrases.length, 3);
      assert.ok(tasks.length <= 12);
      assert.deepEqual(new Set(tasks.map(t => t.kind)), new Set(['pairs', 'listen', 'tiles', 'write']));
      const reviewed = new Set<string>();
      for (const t of tasks) {
        if (t.kind === 'pairs') {
          assert.ok([4, 5].includes(t.left.length));
          assert.deepEqual(new Set(t.left), new Set(t.right));
          assert.notDeepEqual(t.left, t.right);
          t.left.forEach(id => reviewed.add(id));
        } else if (t.kind === 'tiles') {
          assert.ok(!assembled(t, [0, 1, 2]));
          assert.ok(assembled(t, t.phrase.ro.split(' ').map(word => t.tokens.indexOf(word))));
        } else {
          reviewed.add(t.id);
          if (t.kind === 'listen') {
            assert.equal(new Set(t.options).size, 3);
            assert.ok(t.options.includes(t.id));
          }
        }
      }
      assert.deepEqual(reviewed, new Set(words));
    }
  }
});

test('P8: first attempt only, even after correcting a pair', () => {
  assert.deepEqual(matchPair([], 'a', 'b'), {correct: false, review: recognition('a', false)});
  assert.deepEqual(matchPair(['a'], 'a', 'a'), {correct: true, review: null});
  assert.deepEqual(matchPair(['a'], 'b', 'b').review,
    {wordId: 'b', mode: 'recognition', recalled: true, assisted: true});
  const now = '2026-01-01T10:00:00.000Z';
  assert.equal(scheduleWordPractice(undefined, true, recognition('b', true).assisted, now).due,
    '2026-01-02T10:00:00.000Z');
});

test('P8: dictionary form for writing, no duplicate translation choices', () => {
  const {topic, recall} = fixture(7);
  topic.cards.w0.ru = topic.cards.w1.ru;
  for (const item of recall.values()) {
    item.answers = ['ușă'];
    item.prompt = 'дверь · Введите форму карточки';
  }
  const {tasks} = topicPlan(topic, topic.words, recall);
  for (const t of tasks) {
    const ids = t.kind === 'pairs' ? t.right : t.kind === 'listen' ? t.options : [];
    assert.equal(new Set(ids.map(id => topic.cards[id].ru)).size, ids.length);
  }
  assert.deepEqual(tasks.at(-1), {kind: 'write', id: 'w0', prompt: 'дверь', form: 'ușă'});
  assert.deepEqual(written('w0', ' ușă '), {wordId: 'w0', mode: 'recall', answer: 'ușă', assisted: true});
});

test('P8: completion needs an answer for each word, regardless of correctness or mode', () => {
  const {topic} = fixture(2);
  const snapshot = {wordAttempts: {}, wordReviews: {}} as Snapshot;
  assert.equal(topicDone(snapshot, topic), false);
  snapshot.wordReviews['w0:recall'] = scheduleWordPractice(undefined, false, true, '2026-01-01');
  assert.equal(topicDone(snapshot, topic), false);
  snapshot.wordReviews['w1:recognition'] = scheduleWordPractice(undefined, true, true, '2026-01-01');
  assert.equal(topicDone(snapshot, topic), true);
  assert.equal(topicDone(snapshot, fixture(0).topic), false);
})
