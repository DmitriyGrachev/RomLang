import assert from 'node:assert/strict';
import test from 'node:test';
import { navPage, pageHref, readLocation } from '../app/shell/routing.ts';

test('shell links retain existing page values and the v1 sync opt-in', () => {
  assert.equal(readLocation('').page, 'today');
  for (const page of ['today', 'course', 'review', 'dictionary', 'progress', 'reference']) {
    const href = pageHref(page, undefined, 'v1');
    assert.equal(new URLSearchParams(href).get('sync'), 'v1');
    assert.equal(readLocation(href).page, page);
    assert.equal(navPage(page), page);
  }
});

test('old aliases resolve to the same screens without changing their content', () => {
  assert.deepEqual(readLocation('?page=route&id=B2'), { page: 'course', id: 'B2' });
  for (const page of ['textbook', 'deep-reference']) {
    assert.deepEqual(readLocation(`?page=${page}&id=unused`), { page: 'reference' });
  }
});

test('legacy screens and the lesson route retain their parameters', () => {
  for (const page of [
    'session', 'contexts', 'deep', 'grammar-guide', 'deep-practice', 'listening', 'speaking',
    'portfolio', 'diagnostic', 'legacy-route', 'academy', 'readings', 'writing', 'cards',
    'endings', 'theory', 'lesson', 'training', 'legacy-training', 'words', 'legacy-reference',
    'mission', 'exam-lab', 'life', 'examB2', 'clinic', 'learn',
  ]) {
    const id = 'G.A0.01~study';
    assert.deepEqual(readLocation(pageHref(page, id)), { page, id }, page);
  }
});

test('learn addresses open the step-by-step lesson unless they point at a textbook anchor', async () => {
  const {lessonChapterId} = await import('../app/shell/routing.ts');
  assert.equal(lessonChapterId('G.A0.01'), 'G.A0.01');
  assert.equal(lessonChapterId('G.A0.01~study'), 'G.A0.01');
  assert.equal(lessonChapterId('G.A0.01~section-2'), undefined);
  assert.equal(lessonChapterId('G.A0.01~study~x'), undefined);
  assert.equal(lessonChapterId(''), undefined);
  assert.equal(lessonChapterId(undefined), undefined);
});
