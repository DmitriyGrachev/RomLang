import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION,objectiveProgress,validateStudyPayload} from '../lib/course/deep-engine.ts';
import {chapterNeighbors,chapterPracticeComplete,nextStudyChapter} from '../lib/course/deep-navigation.ts';
import type {DeepExercise,StudyEvidence} from '../lib/course/deep-types.ts';

function view(chapterId:string,at='2026-11-03T12:00:00.000Z'):StudyEvidence{
 return {id:'view.'+chapterId,at,chapterId,chapterVersion:DEEP_VERSION,action:'view',assisted:false,skill:'grammar'};
}
function attempts(chapterId:string,mode:DeepExercise['mode'],options:{wrong?:boolean;version?:string}={}):StudyEvidence[]{
 const chapter=deepChapterMap.get(chapterId)!;
 const result:StudyEvidence[]=[];
 for(const item of chapter.exercises.filter(e=>e.mode===mode)){
  const at=new Date(Date.parse('2026-11-03T12:00:00.000Z')+result.length*1000).toISOString();
  const payload=validateStudyPayload({chapterId,chapterVersion:options.version??DEEP_VERSION,action:'attempt',exerciseId:item.id,answer:options.wrong?'Мой ответ':item.answers[0]??'Моё объяснение'},deepChapterMap,result,at);
  result.push({id:'attempt.'+item.id,at,...payload} as StudyEvidence);
 }
 return result;
}

test('chapter links lead from the first A0 chapter to the second and never invent a previous chapter',()=>{
 const neighbors=chapterNeighbors('G.A0.01');
 assert.equal(neighbors.previous,undefined);
 assert.equal(neighbors.next?.id,'G.A0.02');
 assert.equal(neighbors.index,0);
 assert.equal(neighbors.total,8);
});

test('chapter links follow curriculum order across level boundaries and stop at the final chapter',()=>{
 assert.equal(chapterNeighbors('G.A0.08').previous?.id,'G.A0.07');
 assert.equal(chapterNeighbors('G.A0.08').next,undefined);
 assert.equal(chapterNeighbors('G.A1.01').previous?.id, deepChapterMap.has('G.A0.09') ? 'G.A0.20' : 'G.A1.25');
 assert.equal(chapterNeighbors('G.B2.40').previous?.id,'G.B2.31');
 assert.equal(chapterNeighbors('G.B2.32').previous?.id,'G.B2.40');
 assert.equal(chapterNeighbors('G.B2.32').next,undefined);
});

test('an unknown chapter has no adjacent chapter instead of accidentally linking to the first chapter',()=>{
 const neighbors=chapterNeighbors('G.A0.missing');
 assert.equal(neighbors.index,-1);
 assert.equal(neighbors.previous,undefined);
 assert.equal(neighbors.next,undefined);
});

test('the course starts with phrases even after an optional visit',()=>{
 const first = deepChapterMap.has('G.A0.09') ? 'G.A0.09' : 'G.A1.25';
 assert.equal(nextStudyChapter([]).id,first);
 assert.equal(nextStudyChapter([view('G.A0.01')]).id,first);
});

test('repeating one exercise cannot make an unfinished chapter advance',()=>{
 const partial=attempts('G.A2.01','practice').slice(0,-1);
 partial.push({...partial[0],id:'repeat',at:'2026-11-03T12:01:00.000Z'});
 assert.equal(nextStudyChapter(partial).id,'G.A2.01');
 assert.equal(chapterPracticeComplete(deepChapterMap.get('G.A2.01')!,partial),false);
});

test('finishing every practice item keeps the topic ready for independent checking',()=>{
 const history=attempts('G.A2.01','practice',{wrong:true});
 const before=JSON.stringify(history);
 assert.equal(nextStudyChapter(history).id,'G.A2.01');
 assert.equal(chapterPracticeComplete(deepChapterMap.get('G.A2.01')!,history),true);
 assert.ok(objectiveProgress(deepChapterMap.get('G.A2.01')!,history).every(o=>!o.independent&&!o.retained));
 assert.equal(JSON.stringify(history),before);
});

test('independent demonstration of every objective advances even when practice was skipped',()=>{
 const history=[view('G.A2.01'), ...attempts('G.A2.01','control')];
 assert.equal(nextStudyChapter(history.slice(0,-1)).id,'G.A2.01');
 assert.equal(nextStudyChapter(history).id,'G.A2.02');
 assert.equal(chapterPracticeComplete(deepChapterMap.get('G.A2.01')!,history),false);
});

test('old-version practice remains available without completing the current chapter',()=>{
 const history=[view('G.A2.01'), ...attempts('G.A2.01','practice',{version:'2.0.0'})];
 assert.equal(nextStudyChapter(history).id,'G.A2.01');
 assert.equal(chapterPracticeComplete(deepChapterMap.get('G.A2.01')!,history),false);
});

test('resume uses the latest known chapter by time when synchronized history arrives out of order',()=>{
 const history=[view('G.A2.03','2026-11-03T15:00:00.000Z'),view('G.A2.01','2026-11-03T12:00:00.000Z'),view('unknown','2026-11-03T16:00:00.000Z')];
 const before=JSON.stringify(history);
 assert.equal(nextStudyChapter(history).id,'G.A2.03');
 assert.equal(JSON.stringify(history),before);
});

test('resume skips following chapters whose independent checks are complete',()=>{
 const history=[...attempts('G.A2.01','control'),...attempts('G.A2.02','control'),view('G.A2.01','2026-11-03T13:00:00.000Z')];
 assert.equal(nextStudyChapter(history).id,'G.A2.03');
});

test('finishing the final chapter keeps it available without wrapping back to A0',()=>{
 const next=nextStudyChapter(attempts('G.B2.32','practice'));
 assert.equal(next.id,'G.B2.32');
 assert.equal(chapterNeighbors(next.id).next,undefined);
});


test('background feedback from an older chapter does not override the latest learning location',()=>{
 const history=[view('G.A2.03','2026-11-03T15:00:00.000Z'),{...view('G.A2.01','2026-11-03T16:00:00.000Z'),id:'feedback.old-chapter',action:'feedback' as const}];
 assert.equal(nextStudyChapter(history).id,'G.A2.03');
});

test('a chapter without practice does not count as practice complete merely because the list is empty',()=>{
 const chapter={...deepChapterMap.get('G.A2.01')!,exercises:[]};
 assert.equal(chapterPracticeComplete(chapter,[]),false);
});
