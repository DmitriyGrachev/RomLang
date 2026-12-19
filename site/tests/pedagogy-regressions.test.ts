import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapters,deepChapterMap} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';

const exercise=(id:string)=>{
  const chapter=deepChapterMap.get(id.split('.').slice(0,3).join('.'));
  const item=chapter?.exercises.find(item=>item.id===id);
  assert.ok(item,`Missing exercise ${id}`);
  return item;
};

test('short and full normative copulas are accepted when a full form is not required',()=>{
  const item=exercise('G.A1.01.practice.03');
  assert.equal(gradeDeepAnswer('e',item).status,'correct');
  assert.equal(gradeDeepAnswer('este',item).status,'correct');
  assert.equal(gradeDeepAnswer('sunt',item).status,'incorrect');
});

test('beginner independent questions do not print their own answer in the instruction',()=>{
  for(const id of ['G.A0.05.control.05','G.A0.08.control.03','G.A0.08.control.04']){
    const item=exercise(id);
    for(const answer of item.answers)assert.equal(item.prompt.toLowerCase().includes(answer.toLowerCase()),false,id);
  }
});

test('future formation follows the subjunctive forms it uses in the A2 route',()=>{
  const index=(id:string)=>deepChapters.findIndex(chapter=>chapter.id===id);
  assert.ok(index('G.A2.12')<index('G.A2.11'));
  assert.ok(deepChapterMap.get('G.A2.11')?.prerequisites.includes('G.A2.12'));
});

test('a potentially valid future sentence is constrained before asking for a present repair',()=>{
  const item=exercise('G.A1.11.practice.12');
  assert.match(item.prompt,/Voi значит «вы»/u);
  assert.match(item.prompt,/происходит сейчас/u);
  assert.equal(gradeDeepAnswer('Voi mergeți la curs.',item).status,'correct');
  assert.match(item.explanation,/voi merge значит «я пойду»/u);
});

test('the mixed-conditional edit targets the present consequence, not the past condition',()=>{
  const item=exercise('G.B2.02.practice.16');
  assert.match(item.prompt,/Dacă trenul ar fi plecat la timp, acum «sunt»/);
  assert.doesNotMatch(item.prompt,/aș fi/);
  assert.equal(gradeDeepAnswer('sunt',item).status,'incorrect');
  assert.equal(gradeDeepAnswer('aș fi',item).status,'correct');
  assert.equal(gradeDeepAnswer('aș fi fost',item).status,'incorrect');
});
