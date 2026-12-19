import assert from 'node:assert/strict';
import test from 'node:test';
import {emptySnapshot,reduceEvents,validateEvent} from '../lib/course/records.ts';
import type {Catalog} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {bucharestDay,dailyStudyActivity,dailyStudyTarget,dailyWordDestination,dueStudyChapters,studyContinuation,studyMilestones} from '../lib/course/daily-study.ts';
import {deepChapters,deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-engine.ts';
import type {DeepChapter,StudyEvidence} from '../lib/course/deep-types.ts';

const catalog:Catalog={exercises:new Map(),lessonIds:new Set(),wordIds:new Set(),missions:new Map(),lessonExercises:new Map()};
function preference(id:string,payload:Record<string,unknown>):LearningEvent{
 return {id,type:'preference',at:'2026-10-30T12:00:00.000Z',payload};
}

test('a daily goal survives validated event replay without replacing existing preferences',()=>{
 const initial=emptySnapshot();
 assert.deepEqual(initial.preferences,{minutes:75,level:'A1'});
 const old=validateEvent(preference('old',{minutes:'60',level:'B1'}),catalog,initial);
 const state=reduceEvents([old],catalog);
 const goal=validateEvent(preference('goal',{dailyTarget:5}),catalog,state);
 assert.equal(goal.payload.dailyTarget,5);
 assert.equal(goal.payload.minutes,undefined);
 const restored=reduceEvents([old,goal,goal],catalog);
 assert.equal(restored.preferences.minutes,60);
 assert.equal(restored.preferences.level,'B1');
 assert.equal(restored.preferences.dailyTarget,5);
 assert.equal(restored.events.length,2);
});

test('daily goals accept only the supported round sizes and normalize numeric restore values',()=>{
 for(const value of [5,10,15,'10']){
  const event=validateEvent(preference('valid',{dailyTarget:value}),catalog,emptySnapshot());
  assert.equal(event.payload.dailyTarget,Number(value));
 }
 for(const value of [0,-5,1,6,20,Infinity,NaN,null,true,[],[5],{},'five']){
  assert.throws(()=>validateEvent(preference('invalid',{dailyTarget:value}),catalog,emptySnapshot()),/цель/);
 }
});

test('old snapshots get a useful daily goal without changing their preferences',()=>{
 const state=emptySnapshot();
 const before=JSON.stringify(state);
 assert.equal(dailyStudyTarget(state.preferences),10);
 assert.equal(dailyStudyTarget({dailyTarget:5}),5);
 assert.equal(dailyStudyTarget({dailyTarget:15}),15);
 assert.equal(dailyStudyTarget({dailyTarget:900}),10);
 assert.equal(JSON.stringify(state),before);
});

test('the daily word step prioritizes due and explicitly collected words before suggesting chapter vocabulary',()=>{
 const cards=[{id:'A1.word',custom:false},{id:'custom.word',custom:true}];
 assert.deepEqual(dailyWordDestination({recall:2,recognition:4},cards,['A1.word'],'G.A0.01'),{page:'cards',id:'due~recall'});
 assert.deepEqual(dailyWordDestination({recall:0,recognition:4},cards,['A1.word'],'G.A0.01'),{page:'cards',id:'due~recognition'});
 assert.deepEqual(dailyWordDestination({recall:0,recognition:0},cards,['A1.word'],'G.A0.01'),{page:'cards',id:'saved~recognition'});
 assert.deepEqual(dailyWordDestination({recall:0,recognition:0},cards,[],'G.A0.01'),{page:'cards',id:'custom~recognition'});
 assert.deepEqual(dailyWordDestination({recall:0,recognition:0},cards.slice(0,1),['deleted.word'],'G.A0.01'),{page:'deep',id:'G.A0.01~textbook-vocabulary'});
});

test('daily dates follow Bucharest midnight in winter and summer independently of the device zone',()=>{
 const cases=[
  ['2026-11-05T21:59:59.000Z','2026-11-05'],
  ['2026-11-05T22:00:00.000Z','2026-11-06'],
  ['2026-06-14T20:59:59.000Z','2026-06-14'],
  ['2026-06-14T21:00:00.000Z','2026-06-15'],
  ['2026-03-28T22:00:00.000Z','2026-03-29'],
  ['2026-03-29T20:59:59.000Z','2026-03-29'],
  ['2026-03-29T21:00:00.000Z','2026-03-30'],
  ['2026-10-24T21:00:00.000Z','2026-10-25'],
  ['2026-10-25T21:59:59.000Z','2026-10-25'],
  ['2026-10-25T22:00:00.000Z','2026-10-26'],
 ];
 for(const [at,expected] of cases)assert.equal(bucharestDay(at),expected,at);
 assert.equal(bucharestDay('invalid'),undefined);
});

function recorded(id:string,type:LearningEvent['type'],at:string,payload:Record<string,unknown>):LearningEvent{return {id,type,at,payload}}
function legacyAt(id:string,at:string):LearningEvent{return recorded(id,'attempt',at,{exerciseId:'legacy.question',answer:'answer'})}
function evidence(chapterId:string,action:StudyEvidence['action'],at='2026-10-30T12:00:00.000Z',extra:Partial<StudyEvidence>={}):StudyEvidence{
 return {id:action+'.'+chapterId,chapterId,chapterVersion:DEEP_VERSION,action,at,assisted:false,skill:'grammar',...extra};
}
function practice(chapter:DeepChapter,version=DEEP_VERSION):StudyEvidence[]{
 return chapter.exercises.filter(item=>item.mode==='practice').map((item,index)=>evidence(chapter.id,'attempt',new Date(Date.parse('2026-10-30T12:00:00.000Z')+index*1000).toISOString(),{
  id:item.id,chapterVersion:version,exerciseId:item.id,familyId:item.familyId,objectiveId:item.objectiveId,mode:'practice',status:item.kind==='explain'?'pending':'incorrect',answer:'ответ',novel:true,
 }));
}

test('daily work deduplicates retries and snapshot projections while keeping exercise and word directions separate',()=>{
 const at='2026-11-05T22:30:00.000Z';
 const snapshot=emptySnapshot();
 snapshot.events=[
  recorded('deep','study',at,{chapterId:'chapter',action:'attempt',exerciseId:'same',assisted:true,status:'incorrect'}),
  recorded('deep.retry','study',at,{chapterId:'chapter',action:'attempt',exerciseId:'same',status:'correct'}),
  recorded('legacy','attempt',at,{exerciseId:'same',answer:'test'}),
  recorded('recognition','wordReview',at,{wordId:'same',mode:'recognition',recalled:false}),
  recorded('recall','wordReview',at,{wordId:'same',mode:'recall',answer:'test'}),
  recorded('recall.retry','wordReview',at,{wordId:'same',mode:'recall',answer:'test'}),
  recorded('view','study',at,{chapterId:'chapter',action:'view'}),
  recorded('hint','study',at,{chapterId:'chapter',action:'help',targetId:'other'}),
  recorded('cursor','cursor',at,{lessonId:'lesson',index:4}),
  recorded('exposure','wordExposure',at,{wordId:'other',mode:'recall'}),
  recorded('bad.date','attempt','not-a-date',{exerciseId:'other'}),
  recorded('future','attempt','2026-11-06T22:10:00.000Z',{exerciseId:'future'}),
 ];
 snapshot.study=[evidence('chapter','attempt',at,{exerciseId:'same'})];
 snapshot.attempts.same=[{exerciseId:'same',answer:'test',correct:true,spelling:false,assisted:false,at,tag:'tag',skill:'grammar'}];
 snapshot.wordAttempts.same=[{wordId:'same',mode:'recall',answer:'test',correct:true,spelling:false,canonical:'test',assisted:false,source:'checked',at}];
 const before=JSON.stringify(snapshot);
 const activity=dailyStudyActivity(snapshot,new Date('2026-11-06T12:00:00.000Z'));
 assert.deepEqual(activity.today,{date:'2026-11-06',total:4,deep:1,legacy:1,words:2,endings:0});
 assert.equal(activity.streak,1);
 assert.equal(activity.activeDaysThisWeek,1);
 assert.equal(JSON.stringify(snapshot),before);
});

test('editing a card resets its memory state without erasing the original day of learning',()=>{
 const events:LearningEvent[]=[];
 for(const input of [
  recorded('card','customCard','2026-10-30T09:00:00.000Z',{action:'upsert',cardId:'custom.word',ro:'carte',ru:'книга',example:''}),
  recorded('answer','wordReview','2026-10-30T10:00:00.000Z',{wordId:'custom.word',mode:'recognition',recalled:true}),
  recorded('edit','customCard','2026-10-30T11:00:00.000Z',{action:'upsert',cardId:'custom.word',ro:'cartea',ru:'эта книга',example:''}),
 ])events.push(validateEvent(input,catalog,reduceEvents(events,catalog)));
 const snapshot=reduceEvents(events,catalog);
 assert.deepEqual(snapshot.wordAttempts,{});
 assert.equal(dailyStudyActivity(snapshot,new Date('2026-10-30T14:00:00.000Z')).today.words,1);
});

test('a seven-day calendar and streak remain consecutive across the short spring DST day',()=>{
 const events=[
  legacyAt('one','2026-03-26T22:30:00.000Z'),
  legacyAt('two','2026-03-27T22:30:00.000Z'),
  legacyAt('three','2026-03-28T22:30:00.000Z'),
  legacyAt('four','2026-03-29T21:30:00.000Z'),
 ];
 const activity=dailyStudyActivity({events},new Date('2026-03-29T22:00:00.000Z'));
 assert.deepEqual(activity.week.map(day=>day.date),['2026-03-24','2026-03-25','2026-03-26','2026-03-27','2026-03-28','2026-03-29','2026-03-30']);
 assert.deepEqual(activity.week.map(day=>day.total),[0,0,0,1,1,1,1]);
 assert.equal(activity.streak,4);
 assert.equal(activity.activeDaysThisWeek,4);
});

test('repeated autumn-clock hours count once and the next local midnight starts a new day',()=>{
 const events=[
  legacyAt('previous','2026-10-24T12:00:00.000Z'),
  legacyAt('summer.hour','2026-10-25T00:30:00.000Z'),
  legacyAt('winter.hour','2026-10-25T01:30:00.000Z'),
  legacyAt('next.day','2026-10-25T22:00:00.000Z'),
 ];
 const activity=dailyStudyActivity({events},new Date('2026-10-25T21:59:00.000Z'));
 assert.equal(activity.today.date,'2026-10-25');
 assert.equal(activity.today.total,1);
 assert.equal(activity.streak,2);
 assert.deepEqual(activity.week.map(day=>day.date),['2026-10-19','2026-10-20','2026-10-21','2026-10-22','2026-10-23','2026-10-24','2026-10-25']);
 const tomorrow=dailyStudyActivity({events},new Date('2026-10-25T22:01:00.000Z'));
 assert.equal(tomorrow.today.total,1);
 assert.equal(tomorrow.streak,3);
});

test('a streak can continue from yesterday but a missed calendar day breaks it',()=>{
 const events=[legacyAt('one','2026-11-03T12:00:00.000Z'),legacyAt('two','2026-11-04T12:00:00.000Z')];
 const yesterday=dailyStudyActivity({events},new Date('2026-11-05T12:00:00.000Z'));
 assert.equal(yesterday.today.total,0);
 assert.equal(yesterday.streak,2);
 assert.equal(dailyStudyActivity({events},new Date('2026-11-06T12:00:00.000Z')).streak,0);
 assert.equal(dailyStudyActivity({},new Date('2026-11-06T12:00:00.000Z')).streak,0);
});

const firstChapters=deepChapters.filter(chapter => chapter.level === 'A2').slice(0,4);
test('a new learner is sent to the first theory chapter, not to unseen practice',()=>{
 const continuation=studyContinuation(firstChapters,[])!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.01');
 assert.equal(continuation.entry,'theory');
 assert.equal(continuation.theoryOpened,false);
 assert.equal(continuation.practiceAnswered,0);
 assert.equal(studyContinuation([],[]),undefined);
});

test('reviewing an earlier chapter does not replace the furthest deliberately opened learning topic',()=>{
 const history=[
  evidence('G.A2.03','view','2026-10-29T10:00:00.000Z',{viewIntent:'study'}),
  ...practice(firstChapters[0]).map(e=>({...e,studyIntent:'review' as const})),
  evidence('G.A2.01','view','2026-10-30T17:00:00.000Z',{viewIntent:'reference'}),
  evidence('G.A2.04','feedback','2026-10-30T18:00:00.000Z'),
 ];
 const before=JSON.stringify(history);
 const continuation=studyContinuation(firstChapters,history)!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.03');
 assert.equal(continuation.entry,'practice');
 assert.equal(continuation.independentObjectives,0);
 assert.equal(JSON.stringify(history),before);
});

test('an advanced diagnostic control or a hint alone never becomes the beginner learning anchor',()=>{
 const advanced=deepChapterMap.get('G.B2.01')!;
 const item=advanced.exercises.find(exercise=>exercise.mode==='control')!;
 const history=[
  evidence(advanced.id,'attempt',undefined,{mode:'control',exerciseId:item.id,status:'incorrect'}),
  evidence('G.A2.04','help'),
 ];
 assert.equal(studyContinuation(deepChapters,history)?.chapter.id,deepChapterMap.has('G.A0.09')?'G.A0.09':'G.A1.25');
});

test('a legitimately attempted chapter still opens its theory first when no theory view was saved',()=>{
 const continuation=studyContinuation(firstChapters,practice(firstChapters[1]).slice(0,1))!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.02');
 assert.equal(continuation.entry,'theory');
 assert.equal(continuation.practiceAnswered,1);
});

test('finishing practice keeps the current topic for its independent check',()=>{
 const history=[evidence('G.A2.01','view'),...practice(firstChapters[0])];
 const continuation=studyContinuation(firstChapters,history)!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.01');
 assert.equal(continuation.practiceComplete,true);
 const progress=studyMilestones(firstChapters,history);
 assert.equal(progress.practiceCompletedChapters,1);
 assert.equal(progress.independentObjectives,0);
 assert.equal(progress.openedChapters,1);
});

test('retries and old-version answers cannot complete the current practice series',()=>{
 const chapter=firstChapters[0];
 const partial=practice(chapter).slice(0,-1);
 const history=[evidence(chapter.id,'view'),...partial,{...partial[0],id:'retry'},...practice(chapter,'2.0.0')];
 const continuation=studyContinuation(firstChapters,history)!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.01');
 assert.equal(continuation.practiceComplete,false);
 assert.equal(continuation.practiceAnswered,chapter.exercises.filter(item=>item.mode==='practice').length-1);
 assert.equal(studyMilestones(firstChapters,history).practiceCompletedChapters,0);
});

test('the final completed chapter remains available and never wraps back to the start',()=>{
 const last=firstChapters.at(-1)!;
 const history=[evidence(last.id,'view'),...practice(last)];
 const continuation=studyContinuation(firstChapters,history)!;
 assert.ok(continuation);
 assert.equal(continuation.chapter.id,'G.A2.04');
 assert.equal(continuation.practiceComplete,true);
 assert.equal(continuation.entry,'practice');
});

test('due chapter recommendations preserve the existing control and delayed-retention modes',()=>{
 const first=firstChapters[0];
 const second=firstChapters[1];
 const item=second.exercises.find(exercise=>exercise.mode==='control')!;
 const history=[
  ...practice(first).slice(0,1),
  evidence(second.id,'attempt','2026-10-28T12:00:00.000Z',{exerciseId:item.id,objectiveId:item.objectiveId,familyId:item.familyId,mode:'control',novel:true,status:'correct'}),
 ];
 const due=dueStudyChapters(firstChapters,history,new Date('2026-10-31T12:00:00.000Z'));
 assert.deepEqual(due.map(item=>[item.chapter.id,item.mode]),[['G.A2.02','retention'],['G.A2.01','control']]);
 assert.deepEqual(dueStudyChapters(firstChapters,[],new Date('2026-10-31T12:00:00.000Z')),[]);
});
