import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../lib/course/data.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/records.ts';
import {deepChapters} from '../lib/course/deep.ts';
import {grade} from '../lib/course/engine.ts';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import type {LearningEvent, MissionVariant} from '../lib/course/types.ts';

test('all authored legacy keys pass and all displayed distractors fail including stress and letters', () => {
  for (const exercise of catalog.exercises.values()) {
    for (const key of exercise.answers) assert.ok(grade(key, exercise).correct, exercise.id);
    for (const choice of exercise.choices ?? []) {
      assert.equal(grade(choice, exercise).correct, exercise.answers.includes(choice), exercise.id + ': ' + choice);
    }
  }
});

test('target letter requires the right diacritic and a wrong answer earns no experience', () => {
  for (const [id, wrong] of [['A1.01.e2', 't'], ['A1.01.e6', 'a'], ['A1.01.e104', 'i'], ['A1.01.e5', 'si'], ['A1.02.e5', 'CA-fea'], ['A2.06.e2', 'făcut — scris — luât']]) {
    const exercise = catalog.exercises.get(id)!;
    const event = validateEvent({id, at: '2026-10-20', type:'attempt', payload:{exerciseId:id, answer:wrong}}, catalog, emptySnapshot());
    const snapshot = reduceEvents([event, event], catalog);
    assert.equal(snapshot.attempts[id][0].correct, false, id);
    assert.equal(snapshot.xp, 0);
    assert.equal(grade(exercise.answers[0],exercise).correct,true);
  }
  assert.equal(grade('ţ',catalog.exercises.get('A1.01.e2')!).correct,true);
  assert.equal(grade('fâcut',{answers:['făcut']}).correct,false);
  assert.equal(grade('facut',{answers:['făcut']}).spelling,true);
});

test('historical exercise grades are preserved and new offline retries use the current key', () => {
  const id='A1.01.e2';
  const legacy:LearningEvent={id:'old-letter',type:'attempt',at:'2026-10-01T12:00:00Z',payload:{
    exerciseId:id,answer:'t',result:{correct:true,spelling:true,canonical:'ț'},assisted:false,courseVersion:'1.0.0',
  }};
  const old=reduceEvents([legacy],catalog);
  const retry=validateEvent({id:'new-letter',type:'attempt',at:'2026-10-20',payload:{exerciseId:id,answer:'t'}},catalog,old);
  const replayed=reduceEvents([legacy,retry,JSON.parse(JSON.stringify(retry))],catalog);
  assert.deepEqual(replayed.attempts[id].map(attempt=>attempt.correct),[true,false]);
  assert.equal(replayed.xp,5);
  assert.equal(replayed.reviews[id].streak,0);
});

test('newly authored variants preserve person, meaning, and explicit punctuation', () => {
  const cluj = deepChapters.flatMap(c=>c.exercises).find(e=>e.id==='G.A1.10.control.06')!;
  assert.equal(gradeDeepAnswer('Tu locuiești în Cluj?',cluj).status,'correct');
  assert.equal(gradeDeepAnswer('El locuiește în Cluj?',cluj).status,'incorrect');
  assert.equal(gradeDeepAnswer('Tu locuiești în Cluj.',cluj).status,'incorrect');
  const copy = deepChapters.filter(c=>['A2','B1'].includes(c.level)).flatMap(c=>c.exercises).filter(e=>
    e.prompt.includes('Сохраните все данные слова и знаки') || (e.kind === 'transform' && e.punctuationSensitive)
  );
  assert.ok(copy.length >= 334);
  assert.ok(copy.filter(e=>e.answers[0].endsWith('?')).length>=26);
  for (const e of copy) {
    for (const answer of e.answers) {
      assert.equal(gradeDeepAnswer(answer,e).status,'correct',e.id);
      // Since rules 12 a dropped last mark is a slip, a different mark is still an error.
      assert.equal(gradeDeepAnswer(answer.replace(/[?.!]$/,''),e).status,'correct',e.id);
      assert.equal(gradeDeepAnswer(answer.slice(0,-1)+(answer.endsWith('?')?'.':'?'),e).status,'incorrect',e.id);
    }
  }
  const a1=deepChapters.filter(c=>c.level==='A1');
  for (const c of a1) for (const q of [...c.listening.questions,...c.listening.transferQuestions]) assert.ok(q.answers.length>1,q.prompt);
  const radu=a1.flatMap(c=>c.exercises).find(e=>e.id==='G.A1.17.control.03')!;
  assert.equal(gradeDeepAnswer('Unde e Radu?', radu).status, 'correct');
  assert.equal(gradeDeepAnswer('Unde e Maria?', radu).status, 'incorrect');
  const hour=deepChapters.find(c=>c.id==='G.A2.01')!.listening.questions[1];
  for(const value of ['la zece','la ora 10','10:00'])assert.equal(gradeDeepAnswer(value,{kind:'gap',...hour}).status,'correct');
  assert.equal(gradeDeepAnswer('la ora 9',{kind:'gap',...hour}).status,'incorrect');
  const floor=a1[0].listening.transferQuestions[2];
  assert.equal(gradeDeepAnswer('La etajul doi.',{kind:'gap',...floor}).status,'correct');
  assert.equal(gradeDeepAnswer('La etajul trei.',{kind:'gap',...floor}).status,'incorrect');
});

function paths(variant:MissionVariant) {
  const all:{choices:number[];good:number}[]=[];
  function traverse(id:string, choices:number[], good:number) {
    if(id==='done'){all.push({choices,good});return;}
    const node=variant.nodes.find(n=>n.id===id)!;
    node.options.forEach((option,i)=>traverse(option.next,[...choices,i],good+Number(option.good)));
  }
  traverse(variant.nodes[0].id,[],0);
  return all;
}
test('a dialogue with no appropriate reply is recorded, can be retried, and awards no completion or XP', () => {
  let zeroPaths=0;
  for(const mission of catalog.missions.values()) mission.variants.forEach((variant,i)=>{
    const all=paths(variant);const good=all.find(path=>path.good===path.choices.length)!;
    for(const failure of all.filter(path=>!path.good)){
      zeroPaths++;
      const make=(id:string,choices:number[]):LearningEvent=>validateEvent({id,at:'2026-10-20',type:'mission',payload:{missionId:mission.id,variant:i,choices}},catalog,emptySnapshot());
      const missed=make('miss',failure.choices), passed=make('pass',good.choices);
      const first=reduceEvents([missed,missed],catalog);
      assert.equal(first.xp,0);assert.equal(first.events.length,1);assert.equal(first.missions[mission.id+'.'+i],undefined);
      const recovered=reduceEvents([missed,passed,passed,{...missed,id:'again'}],catalog);
      assert.equal(recovered.xp,15);assert.equal(recovered.missions[mission.id+'.'+i].good,good.good);
    }
  });
  assert.ok(zeroPaths>=12);
});

test('word assembly is reproducible for a round and never displays a solved sentence', async () => {
  const {orderedTokens, orderedOptions}=await import('../lib/course/exercise-order.ts');
  const bank=[...catalog.exercises.values()].filter(e=>e.type==='order');
  assert.ok(bank.length>=668);
  for(const item of bank) for(const run of ['a','b','c']) {
    const seed=item.id+run;
    const tokens=orderedTokens(item,seed);
    assert.equal(grade(tokens.join(' '),item).correct,false,item.id);
    assert.deepEqual([...tokens].sort(),[...item.tokens!].sort());
    assert.deepEqual(tokens,orderedTokens(item,seed));
  }
  const positions=new Set(Array.from({length:30},(_,n)=>orderedOptions(['A','B','C'],'session'+n).indexOf('A')));
  assert.equal(positions.size,3);
});

test('B2 practice separates revealed answers in full and short runs', async () => {
  const {selectStudySessionItems}=await import('../lib/course/study-session.ts');
  for(const c of deepChapters.filter(chapter=>chapter.level==='B2')) {
    const bank=c.exercises.filter(e=>e.mode==='practice');
    for(const exercises of [bank, ...([5,10,15] as const).map(size => selectStudySessionItems({source:c.id,id:c.id,size},[]).map(item=>bank.find(e=>e.id===item.exerciseId)!))]) {
      for(let i=1;i<exercises.length;i++) {
        const previous=exercises[i-1].answers.map(answer=>answer.toLocaleLowerCase('ro'));
        assert.ok(exercises[i].answers.every(answer=>!previous.includes(answer.toLocaleLowerCase('ro'))),c.id+' '+exercises[i].id);
      }
    }
  }
});

test('feedback completes the visible Romanian frame and only diagnoses a mark when the words match', async()=>{
  const {answerSentence,punctuationFeedback}=await import('../lib/course/exercise-feedback.ts');
  assert.equal(answerSentence({kind:'gap',prompt:'Вставьте пропущенную группу: Tu ___ un mesaj. Перевод: Ты читаешь сообщение.'},'citești'),'Tu citești un mesaj.');
  assert.equal(answerSentence({kind:'gap',prompt:'Вставьте слово.\n___ acasă.'},'suntem'),'Suntem acasă.');
  assert.equal(answerSentence({kind:'gap',prompt:'Какую группу вы вставите?'},'citești'),'citești');
  assert.equal(answerSentence({kind:'gap',prompt:'Отметь ___ и ___.'},'acum'),'acum');
  const item={answers:['O cunoști pe Ioana?'],punctuationSensitive:true};
  assert.ok(punctuationFeedback(item,'O cunoști pe Ioana.'));
  for(const value of ['O cunoști pe Ana.','O cunoști pe Ioana?'])assert.equal(punctuationFeedback(item,value),undefined);
});
