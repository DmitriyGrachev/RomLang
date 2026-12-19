import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapterMap} from '../lib/course/deep.ts';
import {chapterPracticeComplete} from '../lib/course/deep-navigation.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {importAnswerKey} from '../lib/course/editions.ts';
import {stageFiveEditions, stageFourEditions} from '../lib/course/lesson-editions.ts';
import {currentPracticeRevision} from '../lib/course/practice-progress.ts';
import {chapterLearningState} from '../lib/course/study-navigation.ts';
import {studyContinuation,studyMilestones} from '../lib/course/daily-study.ts';
import {readPracticeDraft,savePracticeDraft} from '../lib/course/practice-draft.ts';
import {createAccumulator,emptySnapshot,reduceEvents,validateEvent,type Catalog} from '../lib/course/records.ts';
import type {DeepChapter,DeepExercise} from '../lib/course/deep-types.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const chapter=deepChapterMap.get('G.A1.05')!;
const next=deepChapterMap.get('G.A1.06')!;
const originalItems=chapter.exercises.filter(item=>item.mode==='practice'&&!item.practiceRevision&&!isRetiredExercise(item.id)).slice(0,3);
const extension:DeepExercise={...originalItems[0],id:chapter.id+'.new',familyId:chapter.id+'.new',practiceRevision:2};
const oldChapter={...chapter,exercises:originalItems};
const currentChapter={...chapter,exercises:[...originalItems,extension]};

function catalogFor(version:DeepChapter):Catalog{
 return {studyChapters:new Map([[chapter.id,version]]),exercises:new Map(),lessonIds:new Set(),wordIds:new Set(),missions:new Map(),lessonExercises:new Map()};
}
const oldCatalog=catalogFor(oldChapter);
const catalog=catalogFor(currentChapter);

test('completed grammar series survive expansion and the new practice remains accessible', () => {
  for (const versions of [stageFourEditions, stageFiveEditions]) for (const id of versions.keys()) {
    const current = deepChapterMap.get(id)!;
    const old = {...current, exercises: current.exercises.filter(item => versions === stageFourEditions
      ? importAnswerKey(current, item, 4) !== null : (item.sinceSchedulePolicy ?? 1) < 4)};
    const priorRevision = currentPracticeRevision(old);
    const additions = current.exercises.filter(item => item.mode === 'practice' && !old.exercises.includes(item));
    assert.ok(additions.length, current.id);
    assert.ok(additions.every(item => (item.practiceRevision ?? 1) > priorRevision), current.id);
    const priorCatalog = {...catalog, studyChapters: new Map([[old.id, old]])};
    const currentCatalog = {...catalog, studyChapters: new Map([[current.id, current]])};
    const prior = old.exercises.filter(item => item.mode === 'practice');
    const receipts = prior.map(item => validateEvent({
      id: item.id, type: 'study', at: '2026-11-29T12:00:00.000Z',
      payload: {chapterId: old.id, exerciseId: item.id, action: 'attempt', answer: item.answers[0] ?? 'Explicație'},
    }, priorCatalog, emptySnapshot()));
    const history = reduceEvents(receipts, currentCatalog).study;
    const before = chapterLearningState(old, reduceEvents(receipts, priorCatalog).study);
    assert.ok(before.practiceComplete);
    assert.equal(before.practiceTotal, prior.length);
    assert.deepEqual(chapterLearningState(current, history), before, current.id);
    const draft = readPracticeDraft(null, current.id + '~practice', current, 'practice', history);
    for (const item of additions) assert.equal(draft.ids.includes(item.id), !isRetiredExercise(item.id), item.id);
    assert.equal(chapterLearningState(current, []).practiceTotal, [...prior, ...additions].filter(item => !isRetiredExercise(item.id)).length);
  }
});

function localReceipt(item:DeepExercise,version:Catalog):LearningEvent{
 return validateEvent({
  id:item.id,type:'study',at:'2026-01-05T12:00:00.000Z',
  payload:{chapterId:chapter.id,exerciseId:item.id,action:'attempt',answer:item.answers[0]??'Моё объяснение'},
 },version,emptySnapshot());
}
function serverReceipts(events:LearningEvent[]){
 const state=createAccumulator(catalog);
 for(const e of events)state.append(validateEvent(e,catalog,state.snapshot));
 return state.snapshot.study;
}

test('before and after replay, a completed original series stays complete and awaits its independent check',()=>{
 const exported=originalItems.map(item=>localReceipt(item,oldCatalog));
 assert.ok(exported.every(e=>!('practiceRevision' in e.payload)&&e.payload.courseVersion));
 const stored=reduceEvents(exported,catalog).study;
 const replayed=serverReceipts([...exported].reverse());
 assert.ok(replayed.every(e=>e.practiceRevision===1));
 for(const history of [stored,replayed]){
  assert.equal(chapterPracticeComplete(currentChapter,history),true);
  assert.equal(studyContinuation([currentChapter,next],history)?.chapter.id,currentChapter.id);
  assert.equal(studyMilestones([currentChapter,next],history).practiceCompletedChapters,1);
  const last=studyContinuation([currentChapter],history)!;
  assert.deepEqual([last.practiceAnswered,last.practiceTotal],[3,3]);
 }
});

test('new and returning learners retain partial answers and finish the expanded series',()=>{
 for(const previousCount of [0,2]){
  const earlier=originalItems.slice(0,previousCount).map(item=>localReceipt(item,oldCatalog));
  const recent=originalItems.slice(previousCount).map(item=>localReceipt(item,catalog));
  assert.ok(recent.every(e=>e.payload.practiceRevision===2));
  const remaining=localReceipt(extension,catalog);
  const mixed=serverReceipts([...recent,...earlier]);
  assert.equal(mixed.filter(e=>e.practiceRevision===2).length,recent.length);
  assert.equal(chapterPracticeComplete(currentChapter,mixed),false);
  const unfinished=studyContinuation([currentChapter,next],mixed)!;
  assert.deepEqual([unfinished.chapter.id,unfinished.practiceAnswered,unfinished.practiceTotal],[chapter.id,3,4]);
  const finished=serverReceipts([remaining,...earlier,...recent].reverse());
  assert.equal(studyContinuation([currentChapter,next],finished)?.chapter.id,currentChapter.id);
  const last=studyContinuation([currentChapter],finished)!;
  assert.deepEqual([last.practiceAnswered,last.practiceTotal,last.practiceComplete],[4,4,true]);
  assert.throws(()=>serverReceipts([{...remaining,payload:{...remaining.payload,practiceRevision:1}}]));
 }
});

test('an open practice draft keeps its original order and answer, then offers the added items once',()=>{
 const route=chapter.id+'~practice';
 const old=readPracticeDraft(null,route,oldChapter,'practice',[]);
 const saved={...old,ids:[...old.ids].reverse(),index:1,answer:'niș',wordHelp:true};
 savePracticeDraft(null,route,saved);
 const restored=readPracticeDraft(null,route,currentChapter,'practice',[]);
 assert.deepEqual(restored,{...saved,ids:[...saved.ids,extension.id]});
 savePracticeDraft(null,route,restored);
 assert.deepEqual(readPracticeDraft(null,route,currentChapter,'practice',[]),restored);
});
