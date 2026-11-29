import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCoverage} from '../lib/course/coverage.ts';
import {deepChapters,deepChapterMap} from '../lib/course/deep.ts';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {DEEP_VERSION,validateStudyPayload} from '../lib/course/deep-engine.ts';
import type {StudyEvidence,DeepExercise} from '../lib/course/deep-types.ts';

test('each objective has its own practice and unseen families for both stages of control',()=>{
 for(const chapter of deepChapters){
  const rows=buildCoverage(chapter,[]);
  for(const row of rows){
   assert.ok(row.instruction,row.objective.id);
   assert.ok(row.practice.every(t=>t.objectiveId===row.objective.id));
   assert.ok(row.controls.every(t=>t.objectiveId===row.objective.id&&t.kind!=='explain'));
   assert.ok(row.delayed.every(t=>t.objectiveId===row.objective.id&&t.mode==='retention'));
   assert.deepEqual(row.prerequisites,chapter.prerequisites);
   if(row.rule)assert.ok(row.rule.anchor);
  }
 }
});
test('a chapter bibliography, unrelated exercise and shared writing task do not supply a goal-specific link',()=>{
 const base=deepChapterMap.get('G.B1.05')!;
 const objective={...base.objectives[0],id:'test.unmapped'};
 const chapter={...base,objectives:[objective],exercises:base.exercises.filter(t=>t.objectiveId===base.objectives[0].id).map(t=>({...t,objectiveId:objective.id}))};
 const row=buildCoverage(chapter,[])[0];
 assert.equal(row.editorial,'unlinked');
 assert.ok(row.unlinked.includes('точное место во внешнем источнике'));
 assert.equal(row.transfer,undefined);
 const orphaned={...chapter,exercises:chapter.exercises.filter(t=>t.objectiveId!==row.objective.id)};
 const orphan=buildCoverage(orphaned,[])[0];
 assert.equal(orphan.editorial,'missing');assert.ok(orphan.gaps.includes('контроль'));assert.ok(orphan.gaps.includes('тренировка'));
 assert.ok(!orphan.controls.length&&!orphan.delayed.length);
});
test('course pilot links resolve to their actual examples and keep the source locator and vocabulary',()=>{
 const row=buildCoverage(deepChapterMap.get('G.B2.26')!,[])[0];
 assert.match(row.example?.ro??'',/Potrivit raportului/u);
 assert.ok(row.source?.title);
 assert.ok(row.source?.url.startsWith('https://'));
 assert.ok(row.transfer&&row.genre);assert.equal(row.editorial,'available');
 const beginner=buildCoverage(deepChapterMap.get('G.A0.01')!,[])[1];
 assert.ok(beginner.vocabulary.some(w=>w.ro==='citește'&&w.ru));
});
test('guided work, recorded writing and a familiar retest do not count as fresh objective transfer',()=>{
 const chapter=deepChapterMap.get('G.A0.01')!;
 const material=buildCoverage(chapter,[])[0];
 const at=(day:number)=>new Date(Date.UTC(2026,10,day,12)).toISOString();
 const attempt=(task:DeepExercise,day:number,other:Partial<StudyEvidence>={}):StudyEvidence=>({
  id:task.id+day,at:at(day),chapterId:chapter.id,chapterVersion:DEEP_VERSION,action:'attempt',
  exerciseId:task.id,objectiveId:task.objectiveId,familyId:task.familyId,mode:task.mode,
  answer:task.answers[0],assisted:false,novel:true,status:'correct',skill:material.objective.skill,...other,
 });
 const guided=attempt(material.practice[0],1,{assisted:true});
 const writing:StudyEvidence={...guided,id:'essay',action:'writing',objectiveId:undefined,assisted:false,skill:'writing'};
 const row=(events:StudyEvidence[])=>buildCoverage(chapter,events)[0];
 assert.equal(row([writing]).evidenceState,'unconfirmed');
 assert.equal(row([guided,writing]).evidenceState,'assisted');
 const first=attempt(material.controls[0],2),second=attempt(material.controls.find(t=>t.familyId!==first.familyId)!,2);
 assert.equal(row([guided,first,second]).evidenceState,'independent');
 const early=attempt(material.delayed[0],2);
 assert.equal(row([first,second,early]).retained,false);
 const fresh=attempt(material.delayed[0],4);
 assert.equal(row([first,second,fresh]).evidenceState,'fresh');
 const repeat=attempt(material.delayed[0],28,{novel:false,reassessment:true});
 assert.equal(row([first,second,fresh,repeat]).evidenceState,'spaced');
 assert.equal(row([first,second,fresh,repeat]).evidence.at(-1)?.id,repeat.id);
 const miss=attempt(material.delayed[1],29,{status:'incorrect'});
 assert.equal(row([first,second,fresh,miss]).retained,false);
});

test('every authored registry link resolves to an existing objective, cited passage and teaching example',()=>{
 const goals=new Map(deepChapters.flatMap(c=>c.objectives.map(o=>[o.id,c] as const)));
 assert.deepEqual(Object.keys(publishedCoverage).sort(),Array.from(goals.keys()).sort());
 const knownFields=new Set(['section','example','genre','vocabulary','source','sourceTitle','transfer','transferPrompt']);
 for(const [id,entry] of Object.entries(publishedCoverage)){
  const c=goals.get(id);
  assert.ok(c,id);
  assert.ok(Object.keys(entry).every(field=>knownFields.has(field)),id);
  if(entry.vocabulary)assert.ok(entry.vocabulary.every(word=>c.vocabulary?.some(w=>w.ro===word)),id+' words');
  if(entry.section)assert.ok(c.sections.some(s=>s.key===entry.section),id+' section');
  if(entry.example)assert.ok(c.examples.some(e=>e.ro===entry.example),id+' example');
  if(entry.transferPrompt)assert.ok(entry.transferPrompt.trim().length>18,id+' transfer prompt');
  if(entry.sourceTitle)assert.ok(c.ruleReferences?.some(r=>r.title===entry.sourceTitle),id+' source title');
  if(entry.source){
   assert.match(entry.source.url,/^https:\/\//,id);
   assert.ok(entry.source.note.trim()&&entry.source.title.trim(),id);
  }
 }
});
test('an authored independent writing prompt is recorded with the right goal and earns no objective credit',()=>{
 const c=deepChapterMap.get('G.A0.01')!;
 const id=c.objectives[0].id;
 const actual=publishedCoverage[id];
 try{
  publishedCoverage[id]={...actual,transferPrompt:'Întrebați în scris dacă Maria este acasă.'};
  const send=(objectiveId:string)=>validateStudyPayload({chapterId:c.id,action:'review',objectiveId,answer:'Maria este acasă?',prompt:'Forged'},new Map([[c.id,c]]),[],'2026-11-23T10:00:00Z');
  const result=send(id);
  assert.equal(result.prompt,publishedCoverage[id].transferPrompt);
  assert.equal(result.status,'submitted');assert.equal(result.skill,'writing');
  const evt={...result,id:'goal-writing',at:'2026-11-23T10:00:00Z'} as StudyEvidence;
  const row=buildCoverage(c,[evt])[0];
  assert.equal(row.submission?.answer,'Maria este acasă?');assert.equal(row.evidenceState,'unconfirmed');
  assert.throws(()=>send('G.B1.01.o1'));
 }finally{
  if(actual)publishedCoverage[id]=actual;else delete publishedCoverage[id];
 }
});
