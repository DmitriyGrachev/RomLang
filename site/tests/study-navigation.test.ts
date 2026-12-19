import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION,objectiveProgress} from '../lib/course/deep-engine.ts';
import {chapterLearningState,chapterNextAction,resumableStudySession,resumeSessionDestination} from '../lib/course/study-navigation.ts';
import {advanceStudySession,recordStudySessionAttempt,startStudySession,studySessionStep} from '../lib/course/study-session.ts';
import {studyContinuation,dailyStudyActivity} from '../lib/course/daily-study.ts';
import {emptySnapshot,validateEvent,reduceEvents} from '../lib/course/records.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const [chapter, second, third] = deepChapters.filter(item => item.level === 'A2');
const at='2026-11-24T10:00:00.000Z';
const catalog={exercises:new Map(),lessonIds:new Set<string>(),wordIds:new Set<string>(),missions:new Map(),lessonExercises:new Map(),studyChapters:new Map(deepChapters.map(item=>[item.id,item]))};
const evidence=(action:StudyEvidence['action'],extra:Partial<StudyEvidence>={}):StudyEvidence=>({id:action,chapterId:chapter.id,chapterVersion:DEEP_VERSION,action,at,assisted:false,skill:'grammar',...extra});

test('course and progress links resume the exact unfinished round without crossing account or topic boundaries',()=>{
 const saved=startStudySession({id:chapter.id+'~5',source:chapter.id,size:5},[],'learner');
 assert.ok(saved);
 saved.draft='ещё не отправленный ответ';
 assert.equal(resumeSessionDestination(chapter.id+'~10',saved,'learner'),chapter.id+'~5');
 assert.equal(resumeSessionDestination(chapter.id+'~10',saved,'different'),chapter.id+'~10');
 assert.equal(resumeSessionDestination('G.A0.02~10',saved,'learner'),'G.A0.02~10');
 assert.equal(resumeSessionDestination(chapter.id+'~10',{...saved,phase:'complete'},'learner'),chapter.id+'~10');
 assert.equal(resumeSessionDestination(chapter.id+'~10',{...saved,chapterVersion:'2.0.0'},'learner'),chapter.id+'~10');
 const errors={...saved,route:{id:'mistakes~15',source:'mistakes',size:15 as const}};
 assert.equal(resumeSessionDestination('mistakes~10',errors,'learner'),'mistakes~15');
 assert.equal(saved.draft,'ещё не отправленный ответ');
});

test('a later read in another chapter leaves the exact unfinished round and draft available',()=>{
 for(const size of [5,10,15] as const){
  const saved=startStudySession({id:chapter.id+'~'+size,source:chapter.id,size},[],'learner',{now:Date.parse(at)});
  assert.ok(saved);
  saved.draft='Ana este aici?';
  saved.helpedExerciseIds=[saved.items[0].exerciseId];
  const laterRead=evidence('read',{chapterId:third.id,at:'2026-11-24T12:00:00.000Z'});
  assert.equal(studyContinuation(deepChapters,[laterRead])?.chapter.id,third.id);
  const resumed=resumableStudySession(saved,'learner');
  assert.equal(resumed,saved);
  assert.equal(resumed.route.id,chapter.id+'~'+size);
  assert.equal(resumed.draft,'Ana este aici?');
  assert.deepEqual(resumed.helpedExerciseIds,[saved.items[0].exerciseId]);
  assert.equal(resumableStudySession(saved,'different'),null);
  assert.equal(resumableStudySession(saved,null),null);
  assert.equal(resumableStudySession({...saved,chapterVersion:'2.0.0'},'learner'),null);
  assert.equal(resumableStudySession({...saved,phase:'complete'},'learner'),null);
 }
});

test('continuation preserves the repair queue, current answer and guest in-memory round',()=>{
 let round=startStudySession({id:chapter.id+'~5',source:chapter.id,size:5},[],null,{now:Date.parse(at)});
 assert.ok(round);
 const originalIds=round.items.map(item=>item.exerciseId);
 for(let index=0;index<round.items.length;index++){
  const current=studySessionStep(round)!;
  const exercise=chapter.exercises.find(item=>item.id===current.item.exerciseId)!;
  const attempt=evidence('attempt',{id:'resume-repair-'+index,exerciseId:exercise.id,objectiveId:exercise.objectiveId,familyId:exercise.familyId,mode:exercise.mode,answer:'неверный ответ',status:'incorrect'});
  round=advanceStudySession(recordStudySessionAttempt(round,attempt),Date.parse(at));
 }
 assert.equal(round.phase,'repair');
 round.draft='исправляю ответ';
 const resumed=resumableStudySession(round,null);
 assert.equal(resumed,round);
 assert.equal(studySessionStep(resumed)?.item.exerciseId,originalIds[0]);
 assert.deepEqual(resumed.items.map(item=>item.exerciseId),originalIds);
 assert.equal(resumed.draft,'исправляю ответ');
 assert.equal(resumableStudySession(round,'learner'),null);
});

test('opening and legacy viewing do not silently mark a theory as read',()=>{
 for(const history of [[],[evidence('view')],[evidence('view',{viewIntent:'study'})],[evidence('read',{chapterVersion:'2.0.0'})]]){
  const state=chapterLearningState(chapter,history);
  assert.equal(state.theoryRead,false);
  assert.equal(state.independent,false);
  assert.equal(chapterNextAction(chapter,history).stage,'theory');
 }
});

test('explicit reading survives validated export replay but grants neither mastery nor exercise activity',()=>{
 const raw:LearningEvent={id:'read-first',type:'study',at,payload:{chapterId:chapter.id,action:'read',assisted:true,status:'correct',score:99}};
 const checked=validateEvent(raw,catalog,emptySnapshot());
 const state=reduceEvents(JSON.parse(JSON.stringify([checked,checked])),catalog);
 assert.equal(state.study.length,1);
 assert.equal(state.study[0].assisted,false);
 assert.equal(state.study[0].status,undefined);
 assert.equal(chapterLearningState(chapter,state.study).theoryRead,true);
 assert.equal(objectiveProgress(chapter,state.study).some(goal=>goal.independent||goal.retained),false);
 assert.equal(dailyStudyActivity(state,new Date(at)).today.total,0);
 assert.equal(chapterNextAction(chapter,state.study).stage,'practice');
});

test('a read acknowledgement anchors the explicitly selected topic',()=>{
 const selected=third;
 const history=[evidence('read',{chapterId:selected.id})];
 assert.equal(studyContinuation(deepChapters,history)?.chapter.id,selected.id);
});

test('a completed assisted series leads to the independent check, not to the next chapter',()=>{
 const history:StudyEvidence[]=chapter.exercises.filter(item=>item.mode==='practice').map(item=>evidence('attempt',{id:item.id,exerciseId:item.id,objectiveId:item.objectiveId,familyId:item.familyId,mode:'practice',status:'correct',assisted:true,practiceRevision:item.practiceRevision??1}));
 const state=chapterLearningState(chapter,history);
 assert.equal(state.practiceComplete,true);
 assert.equal(state.independent,false);
 assert.equal(chapterNextAction(chapter,history).id,chapter.id+'~control');
 assert.equal(studyContinuation(deepChapters,history)?.chapter.id,chapter.id);
});

test('independent evidence advances the guided course without manufacturing a read acknowledgement',()=>{
 const history:StudyEvidence[]=[evidence('view',{viewIntent:'study'})];
 for(const goal of chapter.objectives)for(let index=0;index<2;index++)history.push(evidence('attempt',{id:goal.id+'.'+index,objectiveId:goal.id,familyId:goal.id+'.family.'+index,mode:'control',status:'correct',novel:true}));
 const state=chapterLearningState(chapter,history);
 assert.equal(state.independent,true);
 assert.equal(state.theoryRead,false);
 assert.equal(studyContinuation(deepChapters,history)?.chapter.id,second.id);
});
