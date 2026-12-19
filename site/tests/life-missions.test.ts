import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import missions from '../content/phrase-missions.json' with { type: 'json' };
import { bucharestDay } from '../lib/course/daily-event.ts';
import type { StudyEvidence } from '../lib/course/deep-types.ts';
import { chooseMission, completedMissionIds, createMissionStore } from '../lib/course/life-missions.ts';

const id = 'G.A0.09';
const date = '2026-12-19';
const ids = [id, 'G.A0.10'];
const chapter = {
  id, exercises: ['a', 'b'].map(id => ({ id, mode: 'practice' as const })),
};
const attempt: StudyEvidence = {
  id: '1', chapterId: id, chapterVersion: 'v', action: 'attempt', mode: 'practice',
  exerciseId: 'a', at: date, assisted: false, skill: 'grammar',
};

test('Только завершённая практика главы с заданием в жизни', () => {
  const chapters = [chapter, { ...chapter, id: 'G.A0.01' }];
  const select = (...events: StudyEvidence[]) => completedMissionIds(missions, chapters, events, 'v');
  const last = { ...attempt, id: '2', exerciseId: 'b' };
  assert.deepEqual(select(attempt, attempt, { ...last, action: 'read' },
    { ...last, chapterVersion: 'old' }, { ...last, mode: 'control' }), []);
  assert.deepEqual(select(attempt, last, ...[attempt, last].map(e => ({ ...e, chapterId: 'G.A0.01' }))), [id]);
});

test('Выбор меняется в полночь Бухареста, пустой список не фиксируется', () => {
  const before = bucharestDay('2026-12-19T21:59:59Z')!;
  const after = bucharestDay('2026-12-19T22:00:00Z')!;
  assert.equal(chooseMission([], before), undefined);
  assert.notDeepEqual(chooseMission(ids, before), chooseMission(ids, after));
  assert.deepEqual(chooseMission([id], after, { chapterId: ids[1], result: 'done' }), { chapterId: id });
});

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

test('Первый выбор и ответ переживают перезагрузку только в своём аккаунте и дне', () => {
  const storage = fakeStorage();
  const day = createMissionStore()('a', date, storage);
  const first = ids.find(candidate => candidate !== chooseMission(ids, date)?.chapterId)!;
  day.select([first]);
  assert.deepEqual(createMissionStore()('a', date, storage).select(ids), { chapterId: first });
  const result = { chapterId: first, result: 'done' as const };
  day.save(result);
  assert.deepEqual(createMissionStore()('a', date, storage).select(ids), result);
  assert.deepEqual(createMissionStore()('b', date, storage).select(ids), chooseMission(ids, date));
  assert.deepEqual(createMissionStore()('a', '2026-12-20', storage).select([id]), { chapterId: id });
});

test('Гость не обращается к диску, отказ записи сохраняет новый ответ в памяти', () => {
  const store = createMissionStore();
  const storage = fakeStorage();
  const result = { chapterId: id, result: 'failed' as const };
  let calls = 0;
  const blocked = () => { calls++; throw Error('blocked'); };
  store(null, date, { getItem: blocked, setItem: blocked }).save(result);
  assert.deepEqual(store(null, date, null).select([id]), result);
  assert.equal(calls, 0);
  store('a', date, storage).select([id]);
  storage.setItem = blocked;
  store('a', date, storage).save(result);
  assert.deepEqual(store('a', date, storage).select([id]), result);
  assert.deepEqual(store('b', date, { ...storage, getItem: blocked }).select([id]), { chapterId: id });
});

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { LessonMission } = await import('../app/screens/today/MissionCard.tsx');

test('Итог урока показывает действие, реплику со звуком и перевод только по ID', () => {
  const render = (chapterId: string) => renderToStaticMarkup(createElement(LessonMission, { chapterId }));
  assert.equal(render('G.A0.01'), '');
  const html = render(id);
  assert.match(html, /lang="ro"/);
  assert.match(html, /Послушать/);
  for (const text of Object.values(missions['G.A0.09'])) assert.ok(html.includes(text));
});
