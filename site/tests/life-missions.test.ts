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
  assert.equal(chooseMission([id], after, { chapterId: ids[1], result: 'done' }), undefined);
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
  const day = createMissionStore(missions)('a', date, storage);
  const first = ids.find(candidate => candidate !== chooseMission(ids, date)?.chapterId)!;
  day.select([first]);
  assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), { chapterId: first });
  const result = { chapterId: first, result: 'done' as const };
  day.save(result);
  assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), result);
  assert.deepEqual(createMissionStore(missions)('b', date, storage).select(ids), chooseMission(ids, date));
  assert.deepEqual(createMissionStore(missions)('a', '2026-12-20', storage).select([id]), { chapterId: id });
});

test('Старый снимок во второй вкладке скрывает первую миссию и сохраняет ответ', () => {
  const storage = fakeStorage();
  const first = createMissionStore(missions)('a', date, storage);
  const second = createMissionStore(missions)('a', date, storage);
  assert.deepEqual(first.select(ids), { chapterId: id });
  const answer = first.save({ chapterId: id, result: 'done' });
  assert.equal(second.select([ids[1]]), undefined);
  assert.deepEqual(second.select(ids), answer);
  assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), answer);
});

test('Неизвестный ID не блокирует выбор из каталога', () => {
  const day = createMissionStore(missions)('a', date, fakeStorage());
  day.save({ chapterId: 'toString', result: 'done' });
  assert.deepEqual(day.select(ids), { chapterId: id });
});

test('Временная потеря доступа сохраняет отметку, после восстановления виден ответ другой вкладки', () => {
  const storage = fakeStorage();
  const store = createMissionStore(missions);
  const day = store('a', date, storage);
  const answer = day.save({ chapterId: id, result: 'failed' });
  assert.deepEqual(store('a', date, null).select(ids), answer);
  assert.deepEqual(day.select(ids), answer);
  const other = createMissionStore(missions)('a', date, storage);
  const updated = other.save({ chapterId: id, result: 'done' });
  assert.deepEqual(day.select(ids), updated);
  assert.deepEqual(store('a', date, null).select(ids), updated);
});

test('Пустой выбор при отказе чтения не затирает ответ на диске', () => {
  const storage = fakeStorage();
  const answer = createMissionStore(missions)('a', date, storage).save({ chapterId: ids[1], result: 'failed' });
  for (const unavailable of [null, { ...storage, getItem() { throw Error('blocked'); } }]) {
    const store = createMissionStore(missions);
    assert.deepEqual(store('a', date, unavailable).select(ids), { chapterId: id });
    assert.deepEqual(store('a', date, storage).select(ids), answer);
  }
});

test('Если чтение вернулось к нажатию, карточка восстанавливает первую миссию без переноса ответа', () => {
  const storage = fakeStorage();
  const first = createMissionStore(missions)('a', date, storage);
  first.select([ids[1]]);
  const original = first.save({ chapterId: ids[1], result: 'done' });
  const second = createMissionStore(missions);
  const blocked = { ...storage, getItem() { throw Error('blocked'); } };
  assert.deepEqual(second('a', date, blocked).select(ids), { chapterId: id });

  const restored = second('a', date, storage).save({ chapterId: id, result: 'failed' });
  assert.deepEqual(restored, original);
  assert.deepEqual(second('a', date, null).select(ids), original);
  assert.equal(second('a', date, storage).select([id]), undefined);
  assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), original);
});

test('При отказе чтения во время ответа отложенная отметка действует только для той же миссии', () => {
  for (const chapterId of ids) {
    const storage = fakeStorage();
    const original = createMissionStore(missions)('a', date, storage).save({ chapterId, result: 'done' });
    const second = createMissionStore(missions);
    const blocked = { ...storage, getItem() { throw Error('blocked'); } };
    const day = second('a', date, blocked);
    assert.deepEqual(day.select(ids), { chapterId: id });
    const answer = { chapterId: id, result: 'failed' as const };
    assert.deepEqual(day.save(answer), answer);
    assert.deepEqual(day.select(ids), answer);
    assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), original);

    const expected = chapterId === id ? answer : original;
    assert.deepEqual(second('a', date, storage).select(ids), expected);
    assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), expected);
  }
});

test('После отказа записи новый ответ сохраняется при восстановлении доступа', () => {
  const storage = fakeStorage();
  const store = createMissionStore(missions);
  const day = store('a', date, storage);
  day.save({ chapterId: id, result: 'done' });
  const blocked = { ...storage, setItem() { throw Error('blocked'); } };
  const answer = store('a', date, blocked).save({ chapterId: id, result: 'failed' });
  assert.deepEqual(store('a', date, null).select(ids), answer);
  assert.deepEqual(day.select(ids), answer);
  assert.deepEqual(createMissionStore(missions)('a', date, storage).select(ids), answer);
});

test('Гость не обращается к диску, отказ записи сохраняет новый ответ в памяти', () => {
  const store = createMissionStore(missions);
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
  const render = (chapterId: string) => renderToStaticMarkup(createElement(LessonMission, { mission: missions[chapterId as keyof typeof missions] }));
  assert.equal(render('G.A0.01'), '');
  const html = render(id);
  assert.match(html, /lang="ro"/);
  assert.match(html, /Послушать/);
  for (const text of Object.values(missions['G.A0.09'])) assert.ok(html.includes(text));
});
