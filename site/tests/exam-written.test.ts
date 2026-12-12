import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examPapers,examSample,fullExamPapers,examPaperRegistry,examProfile,examProfileRegistry} from '../lib/course/exams.ts';
import {applyExamEvent,validateExamPayload,examScores,examReadiness,examWritingCriteria,writtenReserveStatus} from '../lib/course/exam-engine.ts';
import {reduceEvents} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import type {ExamPaper,ExamSession} from '../lib/course/exam-types.ts';

const startAt='2026-11-23T10:00:00.000Z';
function setup(){
 const sessions:Record<string,ExamSession>={};
 const events:LearningEvent[]=[];
 const send=(sessionId:string,p:Record<string,unknown>,at=startAt)=>{
  const payload=validateExamPayload({...p,sessionId},examPaperRegistry,examProfile,sessions,at,examProfileRegistry);
  const event:LearningEvent={type:'exam',at,id:'event-'+events.length,payload};
  events.push(event);
  applyExamEvent(sessions,event);
 };
 const start=(sessionId:string,paper:ExamPaper,at=startAt)=>{
  send(sessionId,{action:'start',paperId:paper.id,paperVersion:paper.version,mode:'timed'},at);
  return sessions[sessionId];
 };
 const status=(now=Date.parse(startAt))=>writtenReserveStatus(Object.values(sessions),examPapers,examProfile,now);
 return {sessions,send,start,events,status};
}
test('each written paper has its own sources, six fragment placements, and eight derived words',()=>{
 const documents=new Set<string>();
 const essays=new Set<string>();
 for(const paper of examPapers){
  assert.deepEqual(paper.reading.map(b=>b.items.length),[6,8,6]);
  assert.deepEqual(paper.language.map(b=>b.items.length),[10,10,10,6,6,8]);
  assert.deepEqual(paper.listening,[]);assert.deepEqual(paper.speaking,[]);
  for(const block of paper.reading){
   assert.ok(!documents.has(block.text!));documents.add(block.text!);
  }
  const reconstruction=paper.reading[2];
  const letters=reconstruction.instructions.split('\n').slice(1).map(s=>s.slice(0,1));
  assert.deepEqual(letters,['A','B','C','D','E','F','G','H']);
  const legacy=examPaperRegistry.get(paper.id+'@1.0.0')!.reading[2];
  const fragments=(block:typeof legacy)=>new Map(block.instructions.split('\n').slice(1).map(s=>[s[0],s.slice(3)]));
  const oldFragments=fragments(legacy),newFragments=fragments(reconstruction);
  for(const [i,item] of reconstruction.items.entries()){
   assert.ok(reconstruction.text!.includes('['+(i+1)+']'));
   assert.equal(newFragments.get(item.answers[0]),oldFragments.get(legacy.items[i].answers[0]));
  }
  for(const [i,task] of paper.writing.entries()){
   assert.deepEqual(task.targetWords,i===0?[120,140]:[160,180]);
   assert.equal(task.sources!.length,2);assert.equal(task.taskCriteria!.length,2);
   assert.doesNotMatch(task.prompt,/[а-яё]/i);
   assert.ok(!essays.has(task.prompt));essays.add(task.prompt);
   for(const source of task.sources!){
    assert.ok(source.text.length>80);assert.ok(!documents.has(source.text));documents.add(source.text);
   }
  }
 }
 const key=examPapers[1].language[2].items[0];
 assert.equal(gradeDeepAnswer('cu scopul de',key).status,'correct');
 assert.notEqual(gradeDeepAnswer('din cauza',key).status,'correct');
});
test('choice positions are balanced and session-specific while source labels and replay remain stable',()=>{
 const {start}=setup();
 for(const paper of fullExamPapers){
  const first=start(paper.id+'.one',paper);
  const second=start(paper.id+'.two',paper);
  const replay=setup().start(paper.id+'.one',paper);
  assert.deepEqual(first.paper,replay.paper);
  assert.deepEqual(first.paper.reading[2],paper.reading[2]);
  for(const block of [first.paper.listening[2],first.paper.reading[0],first.paper.language[0],first.paper.language[3]]){
   const positions=block.items.map(i=>i.choices!.indexOf(i.answers[0]));
   assert.ok(!positions.includes(-1));
   const counts=block.items[0].choices!.map((_,index)=>positions.filter(p=>p===index).length);
   assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
  }
  assert.notDeepEqual(first.paper.reading[0],second.paper.reading[0]);
  assert.equal(second.novel,false);
 }
});
test('written and full editions share exposure, cannot exchange profiles, and preserve legacy sessions',()=>{
 const {start,send}=setup();const main=examPapers[1];
 assert.throws(()=>send('mismatch',{action:'start',paperId:main.id,paperVersion:main.version,profileVersion:fullExamPapers[1].profileVersion,mode:'timed'}));
 const legacy=start('old',examPaperRegistry.get(main.id+'@1.0.0')!);
 assert.equal(legacy.profile.parts[0].id,'listening');
 assert.equal(start('current',main).novel,false);
 assert.equal(start('full',fullExamPapers[1]).novel,false);
});
test('written evidence requires scoring both submitted texts and two distinct unfamiliar reserves on separate days',()=>{
 const {start,send,sessions}=setup();
 function finish(id:string,paper:ExamPaper,at:string){
  const session=start(id,paper,at);
  for(const part of ['reading','language'] as const){
   for(const block of session.paper[part]){
    for(const item of block.items)send(id,{action:'answer',itemId:item.id,answer:item.answers[0]},at);
   }
   send(id,{action:'submit-part',part},at);
  }
  for(const task of paper.writing)send(id,{action:'answer',itemId:task.id,answer:task.model},at);
  send(id,{action:'submit-part',part:'writing'},at);
  const pending=examScores(session);
  assert.equal(pending.total,null);assert.equal(pending.objectiveTotal,40);assert.equal(pending.maximum,60);
  const scores=Object.fromEntries(paper.writing.flatMap(t=>examWritingCriteria.map(c=>[t.id+'.'+c.key,2])));
  send(id,{action:'review',part:'writing',scores,source:'self',comment:'Автономный разбор'},at);
  assert.equal(examScores(session).total,56);assert.equal(examReadiness([session],examProfile).eligible.length,0);
  send(id,{action:'review',part:'writing',scores,source:'teacher-reported',reviewer:'I. M.',comment:'Обоснование преподавателя'},at);
  assert.equal(examReadiness([session],examProfile).eligible.length,1);assert.equal(session.reviews.length,2);assert.equal(session.reviews[1].reviewer,'I. M.');
  return session;
 }
 const first=finish('reserve1',examPapers[1],startAt);
 const second=finish('reserve2',examPapers[2],'2026-11-25T10:00:00Z');
 assert.equal(examReadiness(Object.values(sessions),examProfile).met,true);
 assert.equal(examReadiness([first,{...second,paper:first.paper}],examProfile).met,false);
 assert.equal(examReadiness([first,{...second,startedAt:startAt}],examProfile).met,false);
 assert.equal(examReadiness([first,{...second,assisted:true}],examProfile).met,false);
});

const jan = (day: number) => `2026-01-0${day}T10:00:00Z`;
const [,r1,r2] = examPapers;

test('expired empty reserves cannot qualify or regain novelty on replay', () => {
 const {start,status,events,sessions} = setup();
 start('one',r1,jan(1));
 start('two',r2,jan(1));
 const before = structuredClone(sessions);
 assert.equal(status(Date.parse(jan(1))).pending.length,2);
 const later = status(Date.parse(jan(3)));
 assert.deepEqual(later.pending,[]);
 assert.deepEqual(later.impossible.map(s=>s.id),['one','two']);
 assert.equal(later.remaining,0);
 assert.deepEqual(sessions,before);
 const replay = reduceEvents(events,{
  exercises:new Map(),lessonIds:new Set(),wordIds:new Set(),missions:new Map(),lessonExercises:new Map(),
 }).exams;
 assert.deepEqual(replay,before);
 assert.deepEqual(writtenReserveStatus(Object.values(replay),examPapers,examProfile,Date.parse(jan(3))),later);
});

test('locked answers can still qualify until the next unanswered section expires', () => {
 const {start,send,status} = setup();
 const session = start('one',r1,jan(1));
 for (const item of r1.reading.flatMap(block=>block.items)) {
  send('one',{action:'answer',itemId:item.id,answer:item.answers[0]},jan(1));
 }
 const [reading,language] = session.profile.parts;
 const deadline = Date.parse(jan(1)) + (reading.minutes + language.minutes) * 60000;
 assert.deepEqual(status(deadline-1).pending,[session]);
 assert.equal(status(deadline-1).refreshAfter,1);
 assert.deepEqual(status(deadline).impossible,[session]);
});

function writtenJournal() {
 const journal = setup();
 const {start,send,sessions} = journal;
 function submit(id: string, paper: ExamPaper, day: number) {
  const at = jan(day);
  const session = start(id,paper,at);
  for (const part of ['reading','language','writing'] as const) {
   const items = part === 'writing' ? paper.writing : paper[part].flatMap(b => b.items);
   for (const item of items) {
    send(id,{action:'answer',itemId:item.id,answer:'model' in item ? item.model : item.answers[0]},at);
   }
   send(id,{action:'submit-part',part},at);
  }
  return session;
 }
 function review(id: string, day: number, source: 'self'|'teacher-reported', points = 2.5) {
  const scores = Object.fromEntries(sessions[id].paper.writing.flatMap(t =>
   examWritingCriteria.map(c => [t.id+'.'+c.key,points])));
  send(id,{action:'review',part:'writing',source,scores,reviewer:'I. M.'},jan(day));
 }
 return {...journal,submit,review};
}

test('R1 and R2 keep the latest teacher grade even after self-review, including a downgrade',()=>{
 const {submit,review,status,events,sessions} = writtenJournal();
 const first = submit('one',r1,1);
 review('one',1,'teacher-reported');
 submit('two',r2,2);
 review('two',2,'self');
 assert.deepEqual(status().pending.map(s=>s.id),['two']);
 assert.equal(status().met,false);
 review('two',2,'teacher-reported');
 const row = () => {
  const {total,sources} = examScores(first);
  const {eligible,met} = status();
  return [total,sources.writing,eligible.length,met];
 };
 assert.deepEqual(row(),[60,'teacher-reported',2,true]);
 review('one',3,'self');
 assert.deepEqual(row(),[60,'teacher-reported',2,true]);
 assert.equal(examScores(first).latest.writing['teacher-reported']?.reviewer,'I. M.');
 review('one',4,'teacher-reported');
 assert.deepEqual(row(),[60,'teacher-reported',2,true]);
 review('one',5,'teacher-reported',1.5);
 review('one',6,'self',2);
 assert.deepEqual(row(),[52,'teacher-reported',1,false]);
 assert.equal(examScores(first).latest.writing.self?.total,16);
 assert.deepEqual(status().pending,[]);

 // No policy fields or score migration. Even a historical stored score differing
 // from today's key must survive replay alongside both sources and snapshots.
 const saved: LearningEvent[] = JSON.parse(JSON.stringify(events));
 const reading = saved.find(e=>e.payload.action==='submit-part' && e.payload.part==='reading')!;
 (reading.payload.result as {score:number}).score=18;
 const replay = reduceEvents(saved,{
  exercises:new Map(),lessonIds:new Set(),wordIds:new Set(),missions:new Map(),lessonExercises:new Map(),
 }).exams;
 assert.deepEqual(replay.one.reviews,sessions.one.reviews);
 assert.deepEqual(replay.one.paper,first.paper);
 assert.deepEqual(replay.one.profile,first.profile);
 assert.equal(replay.one.novel,true);
 assert.equal(examScores(replay.one).total,50);
 assert.deepEqual(examReadiness(Object.values(replay),examProfile).eligible.map(s=>s.id),['two']);
});

test('the sample uses only guided material and first starts alone consume the two reserves',()=>{
 const {start,status,events,send} = setup();
 assert.ok(examPapers.find(p=>p.kind==='guided')!.language.includes(examSample));
 assert.equal(status().remaining,2);
 assert.equal(events.length,0);
 start('one',r1);
 assert.equal(status().remaining,1);
 start('full',fullExamPapers[1]);
 assert.equal(status().remaining,1);
 start('two',r2);
 assert.equal(status().remaining,0);
 assert.deepEqual(status().pending.map(s=>s.id),['one','two']);
 send('one',{action:'help'});
 send('two',{action:'submit-part',part:'reading'});
 assert.deepEqual(status().pending,[]);
 send('two',{action:'submit-part',part:'language'});
 send('two',{action:'submit-part',part:'writing'});
 assert.deepEqual(status().pending,[]);
 assert.equal(status().remaining,0);
});

for (const scenario of ['untimed','full','legacy','both untimed'] as const) {
 test(`opening ${scenario} before any answers prevents a fresh written pair even with two 60/60 scores`,()=>{
  const {send,start,submit,review,status} = writtenJournal();
  const untimed = (paper: ExamPaper) => send('old-'+paper.id,{
   action:'start',paperId:paper.id,paperVersion:paper.version,mode:'learning',
  },jan(1));
  if (scenario==='full') start('full',fullExamPapers[1],jan(1));
  else if (scenario==='legacy') start('old',examPaperRegistry.get(r1.id+'@1.0.0')!,jan(1));
  else untimed(r1);
  if (scenario==='both untimed') untimed(r2);
  assert.equal(status().remaining,scenario==='both untimed'?0:1);
  const first = submit('one',r1,2);
  review('one',2,'teacher-reported');
  const second = submit('two',r2,3);
  review('two',3,'teacher-reported');
  assert.deepEqual([examScores(first).total,examScores(second).total],[60,60]);
  assert.equal(first.novel,false);
  assert.equal(status().remaining,0);
  assert.equal(status().met,false);
  assert.deepEqual(status().eligible.map(s=>s.id),scenario==='both untimed'?[]:['two']);
  assert.deepEqual(status().pending,[]);
 });
}
