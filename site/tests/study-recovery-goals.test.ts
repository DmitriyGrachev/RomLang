import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap,deepChapters, deepCounts} from '../lib/course/deep.ts';
import {DEEP_VERSION,gradeDeepAnswer,nextStudyReview,objectiveProgress,retentionSeries,studyReviewMode,validateStudyPayload} from '../lib/course/deep-engine.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {createLearningSync} from '../lib/course/sync.ts';
import {createBrowserRecovery} from '../lib/course/recovery.ts';
import {dailyStudyActivity,studyContinuation} from '../lib/course/daily-study.ts';
import {readPracticeDraft,savePracticeDraft} from '../lib/course/practice-draft.ts';
import {emptySnapshot,reduceEvents,validateEvent} from '../lib/course/records.ts';
import type {DeepChapter,DeepExercise,StudyEvidence} from '../lib/course/deep-types.ts';
import type {LearningEvent} from '../lib/course/types.ts';
const start=Date.parse('2026-02-01T12:00:00Z');
const day=86_400_000;
const catalog={exercises:new Map(),lessonIds:new Set<string>(),wordIds:new Set<string>(),missions:new Map(),lessonExercises:new Map(),studyChapters:deepChapterMap};
function add(chapter:DeepChapter,item:DeepExercise,history:StudyEvidence[],days:number,answer=item.answers[0],assisted=false){
 const at=new Date(start+days*day+history.length).toISOString();
 const payload=validateStudyPayload({chapterId:chapter.id,action:'attempt',exerciseId:item.id,answer,assisted},deepChapterMap,history,at);
 const event={...payload,id:'test.'+history.length,at} as StudyEvidence;
 history.push(event);return event;
}

test('all objectives recover after a failed delayed check on a distinct authored example, including replay of v13 evidence',()=>{
 let recovered=0;
 for(const chapter of deepChapters)for(const objective of chapter.objectives){
  const history:StudyEvidence[]=[];
  const items=chapter.exercises.filter(e=>e.objectiveId===objective.id&&!isRetiredExercise(e.id));
  const controls=items.filter(e=>e.mode==='control');
  const delayed=items.find(e=>e.mode==='retention'&&!e.recovery)!;
  const reserve=items.find(e=>e.recovery)!;
  const progress=()=>objectiveProgress(chapter,history).find(o=>o.id===objective.id)!;
  const first=controls[0],second=controls.find(e=>e.familyId!==first.familyId)!;
  add(chapter,first,history,0);add(chapter,second,history,0);
  assert.equal(progress().independent,true,objective.id);
  add(chapter,delayed,history,1,'eroare demonstrativă');
  // These are unchanged event shapes from v13.
  assert.equal(progress().independent,false,objective.id);
  assert.equal(progress().retained,false,objective.id);
  const due=nextStudyReview(chapter.id,history);
  const replay=add(chapter,delayed,history,2);
  assert.equal(replay.novel,false,objective.id);assert.equal(nextStudyReview(chapter.id,history),due,objective.id);
  assert.equal(progress().retained,false,objective.id);
  assert.ok(reserve&&reserve.familyId!==delayed.familyId&&reserve.prompt!==delayed.prompt,objective.id);
  for(const key of reserve.answers)assert.equal(gradeDeepAnswer(key,reserve).status,'correct',reserve.id);
  const fresh=retentionSeries(chapter,history,start+day*2).find(e=>e.objectiveId===objective.id&&!isRetiredExercise(e.id))!;
  assert.ok(fresh&&fresh.id!==delayed.id,objective.id);
  assert.equal(fresh.id,reserve.id,objective.id);
  const restored=add(chapter,reserve,history,2);
  assert.equal(restored.novel,true,objective.id);
  assert.equal(progress().independent,true,objective.id);assert.equal(progress().retained,true,objective.id);
  assert.deepEqual(objectiveProgress(chapter,[...history,restored]),objectiveProgress(chapter,history));
  recovered++;
 }
 assert.equal(recovered,deepCounts.objectives);
});

test('early and helped reserve answers cannot certify retention, repeated submissions do not create additional mastery or work',()=>{
 const chapter=deepChapters[0],goal=chapter.objectives[0];
 const items=chapter.exercises.filter(e=>e.objectiveId===goal.id&&!isRetiredExercise(e.id));
 const history:StudyEvidence[]=[];
 for(const c of items.filter(e=>e.mode==='control'))add(chapter,c,history,0);
 add(chapter,items.find(e=>e.mode==='retention'&&!e.recovery)!,history,0);
 const reserve=items.find(e=>e.recovery)!;
 const helped=add(chapter,reserve,history,2,reserve.answers[0],true);
 assert.equal(objectiveProgress(chapter,history)[0].retained,false);
 const submitted:LearningEvent={id:helped.id,type:'study',at:helped.at,payload:{chapterId:chapter.id,action:'attempt',exerciseId:reserve.id,answer:reserve.answers[0],assisted:true}};
 const checked=validateEvent(submitted,catalog,emptySnapshot());
 const state=reduceEvents([checked,checked],catalog);
 assert.equal(state.study.length,1);assert.equal(dailyStudyActivity(state,new Date(checked.at)).today.total,1);
});

test('even exhausting every fresh context after errors can be repaired by two different spaced checks',()=>{
 const chapter=deepChapters[0],goal=chapter.objectives[0],history:StudyEvidence[]=[];
 const items=chapter.exercises.filter(e=>e.objectiveId===goal.id&&!isRetiredExercise(e.id));
 for(const c of items.filter(e=>e.mode==='control'))add(chapter,c,history,0);
 for(const r of items.filter(e=>e.mode==='retention'))add(chapter,r,history,1,'eroare');
 const old=items.find(e=>e.mode==='retention')!;
 assert.equal(add(chapter,old,history,2).reassessment,undefined);
 assert.equal(objectiveProgress(chapter,history)[0].retained,false);
 const checks=retentionSeries(chapter,history,start+25*day).filter(e=>e.objectiveId===goal.id&&!isRetiredExercise(e.id));
 assert.equal(checks.length,2);
 for(const r of checks){const e=add(chapter,r,history,25);assert.equal(e.reassessment,true);assert.equal(e.novel,false);}
 assert.equal(objectiveProgress(chapter,history)[0].retained,true);
});

test('Today, the map and short-session continuation retain the active entry chapter through a B2 reference visit',()=>{
 const a0=deepChapterMap.get('G.A0.09')??deepChapterMap.get('G.A1.25')!, b2=deepChapters.at(-1)!,history:StudyEvidence[]=[];
 const view=(chapter:DeepChapter,intent:'reference'|'study',at:number)=>{
  const time=new Date(start+at).toISOString();const payload=validateStudyPayload({action:'view',chapterId:chapter.id,viewIntent:intent},deepChapterMap,history,time);
  history.push({...payload,at:time,id:chapter.id+'.'+at} as StudyEvidence);
 };
 view(a0,'study',0);view(b2,'reference',1);
 assert.equal(studyContinuation(deepChapters,history)?.chapter.id,a0.id);
 add(a0,a0.exercises.find(e=>e.mode==='practice')!,history,1);
 assert.equal(studyContinuation(deepChapters,[...history].reverse())?.chapter.id,a0.id);
 // Deliberately choosing B2 is independent of its already-recorded theory view.
 view(b2,'study',day+1000);assert.equal(studyContinuation(deepChapters,history)?.chapter.id,b2.id);
});

test('daily totals count submitted writing, speech and listening once per task and scenario, excluding drafts',()=>{
 const chapter=deepChapters[0],at=new Date(start).toISOString(),state=emptySnapshot();
 for(const action of ['writing','speaking','listening'] as const){
  state.study.push({id:action,at,chapterId:chapter.id,chapterVersion:DEEP_VERSION,action,skill:action,scenario:'main',assisted:false,status:'submitted'});
  state.events.push({id:action,type:'study',at,payload:{action,chapterId:chapter.id,scenario:'main'}});
 }
 state.study.push({...state.study[0],id:'retry'},{...state.study[0],id:'draft',action:'draft'});
 assert.equal(dailyStudyActivity(state,new Date(at)).today.total,3);
});

test('guest practice restores its exact unsent answer and item on return without inventing a submitted result',()=>{
 const chapter=deepChapters[0],route=chapter.id+'~control';
 const initial=readPracticeDraft(null,route,chapter,'control',[]);
 savePracticeDraft(null,route,{...initial,index:1,answer:'Răspuns',wordHelp:true});
 const resumed=readPracticeDraft(null,route,chapter,'control',[]);
 assert.equal(resumed.index,1);assert.equal(resumed.ids[1],initial.ids[1]);assert.equal(resumed.answer,'Răspuns');
 assert.equal(resumed.wordHelp,true);assert.equal(resumed.receipt,'');
 savePracticeDraft(null,route,{...resumed,index:resumed.ids.length});
 assert.equal(readPracticeDraft(null,route,chapter,'control',[]).answer,'');
});

test('an account replays the new recovery item once after a v13 failure, offline reload and lost acknowledgment',async()=>{
 const chapter=deepChapters[0],goal=chapter.objectives[0];
 const items=chapter.exercises.filter(e=>e.objectiveId===goal.id&&!isRetiredExercise(e.id));
 const prior:StudyEvidence[]=[];
 for(const item of items.filter(e=>e.mode==='control'))add(chapter,item,prior,0);
 const failed=items.find(e=>e.mode==='retention'&&!e.recovery)!;
 add(chapter,failed,prior,1,'incorrect');
 add(chapter,failed,prior,2);
 // Model the existing D1 rows as stored by v13, without new nullable fields.
 const server:LearningEvent[]=prior.map(({id,at,...payload})=>({id,type:'study',at,payload}));
 const before=JSON.stringify(server);const disk=new Map<string,string>();
 const storage={getItem:(k:string)=>disk.get(k)??null,setItem:(k:string,v:string)=>{disk.set(k,v);},removeItem:(k:string)=>{disk.delete(k);}};
 const cache=()=>createBrowserRecovery(storage,'a'.repeat(64));
 let online=true,lost=false;
 const transport={load:async()=>{if(!online)throw Error('offline');return [...server];},save:async(batch:LearningEvent[])=>{
  if(!online)throw Error('offline');
  for(const raw of batch)if(!server.some(e=>e.id===raw.id))server.push(validateEvent(raw,catalog,reduceEvents(server,catalog)));
  if(lost){lost=false;throw Error('lost acknowledgment');}
  return [...server];
 }};
 const first=createLearningSync(transport,catalog,cache());await first.initialize();
 assert.equal(objectiveProgress(chapter,first.getState().snapshot.study)[0].retained,false);
 const recovery=retentionSeries(chapter,first.getState().snapshot.study).find(e=>e.objectiveId===goal.id&&!isRetiredExercise(e.id))!;
 online=false;
 const attempt=first.send('study',{chapterId:chapter.id,action:'attempt',exerciseId:recovery.id,answer:recovery.answers[0]});
 await first.retry();assert.equal(first.getState().hasPending,true);
 const reopened=createLearningSync(transport,catalog,cache());await reopened.initialize();
 assert.equal(reopened.getState().hasPending,true);
 online=true;lost=true;await reopened.retry();assert.equal(reopened.getState().hasPending,true);
 const final=createLearningSync(transport,catalog,cache());await final.initialize();await final.retry();
 assert.equal(final.getState().hasPending,false);assert.equal(server.filter(e=>e.id===attempt.id).length,1);
 assert.equal(JSON.stringify(server.slice(0,prior.length)),before);
 assert.equal(objectiveProgress(chapter,final.getState().snapshot.study)[0].retained,true);
});

test('exhausted control items yield to a fresh delayed example once its day is due',()=>{
 const chapter=deepChapters[0],history:StudyEvidence[]=[];
 const checks=chapter.exercises.filter(e=>e.objectiveId===chapter.objectives[0].id&&e.mode==='control'&&!isRetiredExercise(e.id));
 add(chapter,checks[0],history,0);
 for(const item of checks.slice(1))add(chapter,item,history,0,'greșit');
 assert.equal(nextStudyReview(chapter.id,history,chapter),new Date(start+day).toISOString());
 assert.equal(studyReviewMode(chapter.id,history,start+2*day,chapter),'retention');
});

test('all active goals remain reachable after hints on every control and delayed family', () => {
  for (const chapter of deepChapters) for (const {id} of chapter.objectives) {
    const pool = chapter.exercises.filter(item => item.objectiveId === id && !isRetiredExercise(item.id));
    const practice = pool.filter(item => item.mode === 'practice');
    const controls = pool.filter(item => item.mode === 'control');
    const delayed = pool.filter(item => item.mode === 'retention');
    assert.ok(practice.length && delayed.some(item => item.recovery), id);
    const familiar = new Set(practice.map(item => item.familyId));
    const independent = controls.filter(item => !familiar.has(item.familyId));
    assert.ok(new Set(independent.map(item => item.familyId)).size >= 2, id);
    for (const item of controls) familiar.add(item.familyId);
    assert.ok(new Set(delayed.filter(item => !familiar.has(item.familyId)).map(item => item.familyId)).size >= 2, id);

    const study: StudyEvidence[] = [...controls, ...delayed].map(item => ({
      id: item.id, targetId: item.id, chapterId: chapter.id, action: 'help', chapterVersion: DEEP_VERSION,
      at: new Date(start).toISOString(), assisted: true, skill: 'grammar',
    }));
    const first = independent[0];
    const second = independent.find(item => item.familyId !== first.familyId)!;
    add(chapter, first, study, 21);
    add(chapter, second, study, 21);
    const progress = () => objectiveProgress(chapter, study).find(goal => goal.id === id)!;
    assert.ok(progress().independent && !progress().retained, id);
    const due = Date.parse(study.at(-1)!.at) + day;
    const series = (at: number) => retentionSeries(chapter, study, at).filter(item => item.objectiveId === id);
    assert.equal(series(due - 1).length, 0, id);
    const task = series(due).find(item => item.mode === 'retention');
    assert.ok(task && !isRetiredExercise(task.id), id);
    add(chapter, task, study, 22);
    assert.equal(progress().retained, true, id);
  }
});
