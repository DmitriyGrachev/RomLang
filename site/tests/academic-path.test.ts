import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapters, deepCounts} from '../lib/course/deep.ts';
import {buildCoverage} from '../lib/course/coverage.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';
import {validateStudyPayload} from '../lib/course/deep-engine.ts';
import {visualsForChapter} from '../lib/course/theory-visuals.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';

test('each published objective has an addressable route between practice, two controls and delayed transfer', () => {
  const rows=deepChapters.flatMap(chapter=>buildCoverage(chapter,[]));
  assert.equal(rows.length,deepCounts.objectives);
  assert.equal(new Set(rows.map(row=>row.objective.id)).size,rows.length);
  assert.ok(rows.every(row=>row.practice.length && row.controls.length >= 2 && row.delayed.length));
  assert.ok(rows.every(row=>!row.independent && !row.retained));
  const broken={...deepChapters[0],exercises:[]};
  assert.ok(buildCoverage(broken,[]).every(row=>row.gaps.includes('контроль')));
});

test('a transfer assignment and its saved feedback use the same task-specific criteria', () => {
  const base=deepChapters[0];
  const rubric=[{key:'ownership',label:'Autorul',description:'Atribuie afirmația sursei potrivite.'}];
  const chapter={...base,writing:{...base.writing,transferRubric:rubric,
    transferPlan:['Identifică autorul.'],transferTargetWords:[70,90] as [number,number],
    transferSources:[{title:'Comunicat',author:'Biblioteca',text:'Programul se schimbă.'}]}};
  assert.equal(writingAssignment(chapter,'main').prompt,base.writing.prompt);
  const task=writingAssignment(chapter,'transfer');
  assert.deepEqual(task.rubric,rubric);
  assert.deepEqual(task.plan,['Identifică autorul.']);
  assert.deepEqual(task.targetWords,[70,90]);
  assert.equal(task.sources[0].author,'Biblioteca');
  assert.deepEqual(writingAssignment(base,'transfer').plan,base.writing.transferPlan??base.writing.plan);
  const target:StudyEvidence={id:'submission',at:'2026-11-24T09:00:00Z',chapterId:base.id,chapterVersion:'3.0.0',action:'writing',scenario:'transfer',assisted:false,skill:'writing'};
  const event=validateStudyPayload({action:'feedback',chapterId:base.id,targetId:target.id,evaluation:{source:'self',scores:{ownership:3},comment:'Citez comunicatul.'}},new Map([[chapter.id,chapter]]),[target],target.at);
  assert.deepEqual((event.evaluation as {scores:Record<string,number>}).scores,{ownership:3});
});

test('pilot diagrams allow changing perspective and answering a fresh example', () => {
  for(const id of ['G.A1.10','G.A2.10','G.B2.09']){
    const visual=visualsForChapter(id)[0];
    assert.ok(visual.frames.length>=2,id);
    assert.ok(visual.check?.answers.length,id);
    assert.ok(visual.check?.why,id);
  }
});
