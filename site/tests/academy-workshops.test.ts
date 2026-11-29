import assert from 'node:assert/strict';
import test from 'node:test';
import {academyUnits,surveyWorkshop,universityWorkshops} from '../lib/course/academy.ts';
import {catalog} from '../lib/course/data.ts';
import {createAccumulator,emptySnapshot,validateEvent,reduceEvents} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {writingWorkspace,writingChecks,rubricRating,withRubricRating,workshopTextParts,withEditorialNote} from '../lib/course/writing.ts';

test('each B2 workshop has two independent Romanian source packs and a rubric for its own transfer genre',()=>{
 const units=academyUnits.filter(u=>u.level==='B2');
 assert.equal(units.length,22);
 const rubrics=new Set<string>();
 for(const u of units){
  const main=writingWorkspace(u.writing,'main'), transfer=writingWorkspace(u.writing,'transfer');
  for(const version of [main,transfer]){
   assert.doesNotMatch(version.prompt,/\p{Script=Cyrillic}/u);
   assert.ok(version.sources.length);
   assert.ok(version.sources.every(source=>source.title&&source.byline&&(source.text||source.table?.rows.length)));
  }
  assert.notDeepEqual(main.sources,transfer.sources);
  assert.equal(main.benchmarks.length,2);
  assert.notDeepEqual(main.rubric,transfer.rubric);
  rubrics.add(JSON.stringify(transfer.rubric));
  for(const reading of u.readings)for(const question of reading.questions)assert.doesNotMatch(question.prompt,/\p{Script=Cyrillic}/u);
 }
 assert.equal(rubrics.size,22);
 const source=units[14].readings[0].materials?.[0];
 assert.deepEqual(source?.table?.rows.map(([,all,partial])=>Number(partial)/Number(all)),[.2,.2,.1]);
 assert.deepEqual(source,units[14].writing.sources?.[0]);
 assert.equal(units[13].writing.transferSources?.length,2);
});
test('A2 and B1 instructions retain optional Russian support and B1 summaries provide both source voices',()=>{
 for(const u of academyUnits.filter(u=>['A2','B1'].includes(u.level)))for(const scenario of ['main','transfer'] as const){
  const workspace=writingWorkspace(u.writing,scenario);
  assert.doesNotMatch(workspace.prompt,/\p{Script=Cyrillic}/u);
  assert.match(workspace.translation!,/\p{Script=Cyrillic}/u);
 }
 const unit=academyUnits.find(u=>u.id==='ACA.B1.15')!;
 for(const scenario of ['main','transfer'] as const)assert.equal(writingWorkspace(unit.writing,scenario).sources.length,2);
});
test('survey scoring preserves an explicit zero, accepts one mark per dimension and replays a four-criterion transfer',()=>{
 const event=(taskId:string,scenario:'main'|'transfer',criteria:number[]):LearningEvent=>({id:taskId+scenario,at:'2026-10-01T09:00:00Z',type:'writing',payload:{taskId,scenario,action:'revision',text:'O recomandare pentru coordonator.',criteria,modelViewed:false}});
 const acc=createAccumulator(catalog);
 let marks=withRubricRating([],0,0);
 marks=withRubricRating(marks,3,2);
 assert.equal(rubricRating(marks,0),0);assert.equal(rubricRating(marks,1),undefined);
 marks=withRubricRating(marks,0,2);
 acc.append(validateEvent(event(surveyWorkshop.id,'main',marks),catalog,acc.snapshot));
 assert.deepEqual(acc.snapshot.writing[surveyWorkshop.id].revisions[0].criteria,[11,2]);
 assert.throws(()=>validateEvent(event(surveyWorkshop.id,'main',[0,2]),catalog,emptySnapshot()));
 assert.throws(()=>validateEvent(event(surveyWorkshop.id,'main',[12]),catalog,emptySnapshot()));
 const academic=universityWorkshops.find(t=>t.id==='UNI.B2.nota')!;
 assert.equal(writingWorkspace(academic,'transfer').rubric.length,4);
 acc.append(validateEvent(event(academic.id,'transfer',[0,3]),catalog,acc.snapshot));
 assert.throws(()=>validateEvent(event(academic.id,'transfer',[4]),catalog,acc.snapshot));
 assert.deepEqual(reduceEvents(acc.snapshot.events,catalog).writing,acc.snapshot.writing);
 assert.ok(writingChecks(surveyWorkshop.model,surveyWorkshop.targetWords).inRange);
 for(const benchmark of surveyWorkshop.benchmarks!)assert.ok(writingChecks(benchmark.text,surveyWorkshop.targetWords).inRange);
});
test('editorial note survives draft serialization and stays outside the letter word count',()=>{
 const id='ACA.B2.20.write';
 assert.equal(workshopTextParts(id,'transfer','Bună ziua').body,'Bună ziua');
 const value=withEditorialNote('Vă mulțumim.','Consiliul va decide.');
 assert.deepEqual(workshopTextParts(id,'transfer',value),{body:'Vă mulțumim.',note:'Consiliul va decide.',separateNote:true});
 assert.equal(workshopTextParts(id,'main',value).body,value);
});
