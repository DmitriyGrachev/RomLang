import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { navPage, pageHref, readLocation } from '../app/shell/routing.ts';
import { studyDays } from '../app/shell/study-days.ts';

test('direct links keep topic, dialogue, chapter and legacy check identifiers', () => {
  for (const [page, id] of [
    ['talk', 'D.T.FAMILY.1'], ['talk', 'T.FAMILY'], ['talk', 'G.A0.09'], ['talk', 'D.A0.09.2'],
    ['topic', 'T.FAMILY'], ['extra', 'G.A2.02'], ['check', 'G.A0.09'],
  ] as const) {
    const href = pageHref(page, id, 'v1');
    assert.equal(new URLSearchParams(href).get('sync'), 'v1');
    assert.deepEqual(readLocation(href), {page, id});
    assert.equal(navPage(page), page === 'talk' ? 'talk' : 'course');
    assert.equal(readLocation(pageHref(page)).id, undefined);
  }
  for (const mode of ['practice', 'control', 'retention']) {
    const id = 'G.A0.09~' + mode + '~G.A0.09.o2';
    for (const page of ['deep-practice', 'check', 'learn', 'deep']) {
      assert.deepEqual(readLocation(pageHref(page, id)), {
        page: page === 'deep-practice' ? page : 'check', id,
      });
    }
  }
  assert.equal(readLocation(pageHref('learn', 'G.A0.09~textbook-practice')).page, 'learn');
});

test('star uses separate Bucharest dates, including compact dialogue history without counting duplicates', () => {
  const snapshot = { study: [], events: [], attempts: {}, wordAttempts: {} };
  assert.deepEqual(studyDays(snapshot, '2026-12-20'), {count: 0, minimum: false});
  const item = (at: string) => ({dialogueId: 'D.A0.09.1', chapterId: 'G.A0.09', at, step: 1 as const, ok: true});
  const dialogues = {
    a: item('2026-12-16T21:59:00Z'), b: item('2026-12-16T22:00:00Z'),
    c: item('2026-12-17T10:00:00Z'), d: item('2026-12-20T08:00:00Z'),
    e: item('2026-12-21T10:00:00Z'), f: item('invalid'), g: {...item('2026-12-19T10:00:00Z'), step: 0 as 1},
  };
  assert.equal(studyDays({...snapshot, dialogues}, '2026-12-20').count, 3);
});

test('navigation reserves a phone row and keeps five primary actions', () => {
  const read = (file: string) => readFileSync(new URL('../app/' + file, import.meta.url), 'utf8');
  const shell = read('shell/AppShell.tsx');
  assert.deepEqual([...shell.matchAll(/label: '([^']+)'/g)].map(m => m[1]),
    ['Сегодня', 'Путь', 'Говорить', 'Повторить', 'Слова']);
  const css = read('shell/navigation.css');
  assert.match(css, /grid-template-rows: auto minmax\(0, 1fr\) auto/);
  assert.match(css, /grid-area: 3 \/ 1 \/ 4 \/ -1/);
  assert.doesNotMatch(css, /position:\s*fixed/);
  assert.match(read('ds/tokens.css'), /width >= 720px\) and \(hover: hover\) and \(pointer: fine/);
});

test('shell renders real counts, preserves sync in links and removes navigation for a lesson', async () => {
  const {register} = await import('node:module');
  const {renderToStaticMarkup} = await import('react-dom/server');
  const {mount} = await import('./fixtures/lesson-hook-harness.mjs');
  register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
  const {AppShell} = await import('../app/shell/AppShell.tsx');
  const render = (page: string, count: number) => renderToStaticMarkup(mount().render(AppShell, {
    page, modalLesson: page === 'learn', sync: 'v1', reviewCount: count, days: {count, minimum: false},
    navigate() {}, onExitLesson() {}, children: null, saveStatus: null, signInHref: null, legacyFocus: false,
  }));
  const html = render('talk', 22);
  assert.match(html, /22 дня/);
  assert.match(html, /href="\?page=talk&amp;sync=v1" aria-current="page"/);
  assert.match(html, /href="\?page=progress&amp;sync=v1"/);
  assert.match(html, /href="\?page=reference&amp;sync=v1"/);
  assert.match(html, /rl-review-badge">22</);
  assert.doesNotMatch(render('today', 0), /rl-review-badge/);
  assert.doesNotMatch(render('learn', 0), /<nav|rl-shell-tools/);
});
