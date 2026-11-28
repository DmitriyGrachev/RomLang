import {test} from 'node:test';
import assert from 'node:assert/strict';
import {examPapers,fullExamPapers,examPaperRegistry,examProfile,examProfileRegistry} from '../lib/course/exams.ts';
import {applyExamEvent,validateExamPayload,examScores,examReadiness,examWritingCriteria} from '../lib/course/exam-engine.ts';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import type {ExamPaper,ExamSession} from '../lib/course/exam-types.ts';

const startAt='2026-11-23T10:00:00.000Z';
function setup(){
 const sessions:Record<string,ExamSession>={};
 let serial=0;
 const send=(sessionId:string,p:Record<string,unknown>,at=startAt)=>{
  const payload=validateExamPayload({...p,sessionId},examPaperRegistry,examProfile,sessions,at,examProfileRegistry);
  applyExamEvent(sessions,{at,id:'event-'+serial++,payload});
 };
 const start=(sessionId:string,paper:ExamPaper,at=startAt)=>{
  send(sessionId,{action:'start',paperId:paper.id,paperVersion:paper.version,mode:'timed'},at);
  return sessions[sessionId];
 };
 return {sessions,send,start};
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
