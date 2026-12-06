import assert from 'node:assert/strict';
import test from 'node:test';
import { lessonReturnLabel, navPage, pageHref, readLocation, showPathBack, writeLocation } from '../app/shell/routing.ts';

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

test('removed duplicate screens redirect to the screens that replaced them', () => {
  assert.deepEqual(readLocation('?page=words'), { page: 'cards' });
  assert.deepEqual(readLocation('?page=legacy-training'), { page: 'training' });
  assert.equal(navPage(readLocation('?page=words').page), 'dictionary');
  assert.equal(navPage(readLocation('?page=legacy-training').page), 'review');
});

test('the legacy review address stays distinct and highlights Review', () => {
  assert.equal(readLocation(pageHref('legacy-review')).page, 'legacy-review');
  assert.equal(navPage('legacy-review'), 'review');
  const route = 'G.A0.01~retention~OBJ.1';
  assert.deepEqual(readLocation(pageHref('deep-practice', route)), { page: 'deep-practice', id: route });
});

test('listening, speaking and writing screens highlight the path and offer a way back only when opened from it', () => {
  for (const page of ['listening', 'speaking', 'portfolio']) {
    assert.equal(navPage(page), 'course');
    assert.equal(showPathBack(page, 'course'), true);
    assert.equal(showPathBack(page, 'today'), false);
    assert.equal(showPathBack(page, undefined), false);
  }
  assert.equal(showPathBack('learn', 'course'), false);
});

test('legacy screens and the lesson route retain their parameters', () => {
  for (const page of [
    'session', 'contexts', 'deep', 'grammar-guide', 'deep-practice', 'listening', 'speaking',
    'portfolio', 'diagnostic', 'legacy-route', 'academy', 'readings', 'writing', 'cards',
    'endings', 'theory', 'lesson', 'training', 'legacy-reference',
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

test('the lesson summary names the previous screen when it is Today or Path', () => {
  assert.equal(lessonReturnLabel('today'), 'Вернуться к Сегодня');
  assert.equal(lessonReturnLabel('course'), 'Вернуться к пути');
  assert.equal(lessonReturnLabel('reference'), 'Закрыть урок');
  assert.equal(lessonReturnLabel(), 'Закрыть урок');
});

test('switching Path levels replaces the history entry and retains the Back destination', () => {
  const state = { from: { page: 'today' } };
  const history = {
    state,
    replaceState: test.mock.fn(),
    pushState: test.mock.fn(),
  };
  const from = readLocation('?page=course&id=A0');
  const to = { page: 'course', id: 'A1' };
  writeLocation(history, from, to, 'v1', true);
  assert.deepEqual(history.replaceState.mock.calls[0].arguments, [state, '', '?page=course&id=A1&sync=v1']);
  assert.equal(history.pushState.mock.callCount(), 0);

  const lesson = { page: 'learn', id: 'G.A1.01' };
  writeLocation(history, to, lesson, 'v1');
  assert.deepEqual(history.pushState.mock.calls[0].arguments, [{ from: to }, '', '?page=learn&id=G.A1.01&sync=v1']);
});
