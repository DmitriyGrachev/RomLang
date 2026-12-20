import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence, StudyLevel} from '../lib/course/deep-types.ts';
import {lessonCompletions} from '../lib/course/lesson-words.ts';
import members from '../lib/course/lesson-members.json' with {type: 'json'};
import {chapterRows, hasExtraPractice, lessonLabel, pathCaption, pathGroups, pathLesson, taskCount,
  type PathChapter, type PathSection} from '../lib/course/view-data/path.ts';
import {productiveLabels, productiveWork} from '../lib/course/view-data/productive-work.ts';
import {speakingRoutePlan} from '../lib/course/next-action.ts';

const sounds = Array.from({length: 8}, (_, i) => "G.A0.0" + (i + 1));
const items = [...new Set([...Object.keys(members).filter(id => id.startsWith('G.')), ...sounds])].map(id => ({id, level: id.split('.')[1] as StudyLevel}));
test('P5c — пропуск разговора меняет выбранный урок, пропуск темы сам по себе нет', () => {
  const ids = ['G.A1.02', 'G.A1.03'];
  const completed = new Map([[ids[0], 1]]);
  const next = (...skip: string[]) => speakingRoutePlan(emptySnapshot(), ids, {
    now: 2, completed, skipped: new Set(skip),
  }).chapterId;
  assert.equal(next('T.FAMILY'), ids[0]);
  assert.equal(next(ids[0]), ids[1]);
  assert.equal(next(ids[0], 'T.FAMILY'), ids[1]);
});

test('P5c — номер внутри уровня учитывает порядок быстрого пути и отложенные уроки', () => {
  const {main, later} = pathGroups(items, 'fast');
  const ids = [...main, ...later].map(item => item.id);
  assert.equal(lessonLabel(ids, 'G.A1.01'), 'Урок 1');
  assert.equal(lessonLabel(ids, 'G.A1.25'), 'Урок 4');
  assert.equal(lessonLabel(ids, 'G.A2.03'), 'Урок 2');
  assert.equal(lessonLabel(ids, later.find(item => item.level === 'A1')!.id), 'Урок 20');
});

test('P5c — все уроки доступны, 29 дополнительных тренировок, звуки отдельно', () => {
  const fast = pathGroups(items, 'fast');
  const full = pathGroups(items, 'full');
  assert.equal(fast.sounds.length, 8);
  assert.deepEqual(fast.sounds, full.sounds);
  assert.equal(fast.later.length, 32);
  assert.equal(full.later.length, 0);
  assert.deepEqual(['A0','A1','A2','B1','B2'].map(level => fast.main.filter(x => x.level === level).length), [12,19,10,35,40]);
  assert.deepEqual(new Set([...fast.main, ...fast.later]), new Set(full.main));
  assert.equal(items.filter(x => hasExtraPractice(x.id)).length, 29);
  for (const item of items) {
    const title = pathCaption({...item, title: item.level === 'A0' ? 'Фраза' : ''}).title;
    assert.ok(title, item.id);
    assert.doesNotMatch(title, /продуктивн|предпосыл|освоен|перенос|зачёт|цель|модуль/i);
  }
});

test('P5c — счётчик учитывает один ответ на задание, включая помощь, без повторения и проверки', () => {
  const snapshot = emptySnapshot();
  const id = 'G.A0.09';
  const ids = members[id];
  const now = Date.now();
  const attempt = (exerciseId: string): StudyEvidence => ({
    exerciseId, chapterId: id, chapterVersion: DEEP_VERSION, action: 'attempt', assisted: true,
    mode: 'practice', at: new Date(now).toISOString(), id: exerciseId, skill: 'grammar',
  });
  const result = () => pathLesson({id, exercises: []}, snapshot, lessonCompletions(snapshot), members, now);
  snapshot.study.push(attempt(ids[0]), attempt(ids[0]), {...attempt(ids[1]), mode: 'control'},
    {...attempt(ids[2]), studyIntent: 'review'}, {...attempt(ids[3]), intent: 'training'},
    {...attempt(ids[4]), at: new Date(now + 1000).toISOString()});
  assert.equal(result().answered, 1);
  assert.equal(result().done, false);
  snapshot.study.push(...ids.slice(1).map(attempt));
  assert.equal(result().answered, ids.length);
  assert.equal(result().done, true);
  assert.deepEqual([1, 3, 11, 22].map(taskCount), ['1 задание','3 задания','11 заданий','22 задания']);
  assert.deepEqual(productiveLabels(productiveWork([])), {work:'', assessment:''});
});

register('./fixtures/jsx-loader.mjs', import.meta.url);
test('P5c — в списке один выбранный урок, доступны статья, разговор и проверка', async () => {
  const {PathLevel} = await import('../app/screens/path-level.tsx');
  const {withReading} = await import('../app/screens/PathPage.tsx');
  const entries = ['G.A1.01', 'G.A1.03'].map((id, i) => {
    const chapter = {id, level:'A1', sectionId:'s', title:'', position:i+1, status:'unseen',
      missing:[], productive:productiveLabels(productiveWork([])), legacyLessonIds:[], academyIds:[],
      lesson:pathLesson({id, exercises:[]}, emptySnapshot(), new Map(), members, Date.now())} as unknown as PathChapter;
    return {chapter, rows:chapterRows(chapter, {lessons:[], academy:[]})};
  });
  const section: PathSection = {id:'s', level:'A1', title:'', optional:false, entries, end:[]};
  const html = renderToStaticMarkup(createElement(PathLevel, {level:'A1', sections:[withReading(section)],
    nextId:'G.A1.03', onAction() {}, onJump() {}}));
  assert.equal(html.match(/class="rl-p-start"/g)?.length, 1);
  assert.match(html, /path-G.A1.03-details/);
  assert.doesNotMatch(html, /path-G.A1.01-details|нет данных/);
  for (const label of ['Полное объяснение','Разговор вслух','Проверить себя','Ещё практика по этой теме']) {
    assert.ok(html.includes(label), label);
  }
  assert.deepEqual(entries[1].rows.slice(0,4).map(row => row.actions[0].page), ['learn','talk','check','extra']);
});

test('P5c — звуки без записи в общей карте доступны с отдельным прогрессом', () => {
  const snapshot = emptySnapshot();
  const id = 'G.A0.01';
  const now = Date.now();
  const chapter = {
    id, exercises: [{id:'sound', mode:'practice' as const, familyId:'a', objectiveId:'b'}],
  };
  const measure = () => pathLesson(chapter, snapshot, new Map(), {}, now);
  assert.equal(measure().done, false);
  snapshot.study.push({
    id:'event', chapterId:id, chapterVersion:DEEP_VERSION, exerciseId:'sound', at:new Date(now).toISOString(),
    mode:'practice', skill:'grammar', assisted:false, action:'attempt',
  });
  assert.equal(measure().done, true);
  assert.equal(measure().total, 1);
  const rows = chapterRows({...chapter, optional:true, legacyLessonIds:[], academyIds:[]} as unknown as PathChapter,
    {lessons:[], academy:[]});
  assert.deepEqual(rows.map(row => row.actions[0].page), ['learn','check','workbook','session']);
  assert.equal(rows.find(row => row.key === 'workbook')?.actions[0].id, 'wb-a0-01');
});

test('P1-01 — дополнительные уроки сохраняют завершение старой и текущей серии', () => {
  const id = 'G.A0.07';
  const old = Array.from({length: 16}, (_, i) => String(i + 1).padStart(2, '0'));
  const current = ['cafea', 'studenti', 'dimineata'];
  const exercises = [...old, ...current].map(key => ({
    id: id + '.practice.' + key, objectiveId: 'o', familyId: 'f', mode: 'practice' as const,
    practiceRevision: current.includes(key) ? 2 : 1,
  }));
  const now = Date.parse('2026-12-19T13:00:00Z');
  for (const series of [exercises.slice(0, 16), exercises.slice(16)]) {
    const snapshot = emptySnapshot();
    const attempts = series.map(({id: exerciseId, practiceRevision}): StudyEvidence => ({
      id: exerciseId, exerciseId, chapterId: id, chapterVersion: DEEP_VERSION,
      at: new Date(now).toISOString(), action: 'attempt', mode: 'practice', assisted: true,
      skill: 'grammar', ...(practiceRevision === 2 ? {practiceRevision, schedulePolicy: 5} : {}),
    }));
    const result = () => pathLesson({id, exercises}, snapshot, new Map(), members, now);
    const last = attempts.pop()!;
    snapshot.study.push(...attempts, {...last, studyIntent: 'review'}, {...last, intent: 'training'},
      {...last, at: new Date(now + 1).toISOString()});
    assert.equal(result().done, false);
    snapshot.study.push(last);
    const {done, answered, total} = result();
    assert.deepEqual([done, answered, total], [true, series.length, series.length]);
  }
});
