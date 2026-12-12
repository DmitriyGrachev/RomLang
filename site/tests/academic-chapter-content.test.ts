import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deepChapterMap,deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION,gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import {chapterPracticeProgress} from '../lib/course/practice-progress.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';

test('the introductory reading and conjugation examples lead to new independently checked responses',()=>{
  const introduction=deepChapterMap.get('G.A0.01')!;
  assert.equal(introduction.contrasts[0].left.ro,'Ana citește.');
  assert.equal(introduction.contrasts[0].right.ro,'Ana citește?');
  assert.match(introduction.writing.sources![0].text!,/Sala: 12/);
  assert.match(introduction.writing.transferSources![0].text!,/Sala: 14/);

  const chapter=deepChapterMap.get('G.A1.10')!;
  assert.equal(chapter.contrasts[0].left.ro,'Eu citesc un mesaj.');
  assert.equal(chapter.contrasts[0].right.ro,'Tu citești un mesaj.');
  const example=chapter.exercises.find(e=>e.id.endsWith('.cititor-tu'))!;
  for(const answer of ['Citești o carte.','Tu citești o carte.'])
    assert.equal(gradeDeepAnswer(answer,example).status,'correct');
  assert.equal(gradeDeepAnswer('Citește o carte.',example).status,'incorrect');
  const transfer=chapter.exercises.find(e=>e.id.endsWith('.colega-invitatie'))!;
  assert.equal(transfer.mode,'retention');
  assert.equal(gradeDeepAnswer('Citești invitația?',transfer).status,'correct');
  assert.equal(gradeDeepAnswer('Citești invitația.',transfer).status,'incorrect');
  assert.ok(chapter.exercises.some(e=>e.mode==='retention'&&e.answers.includes('doarme')));
});

test('B2 reflections, case files and writing criteria remain tied to the chapter and scenario',()=>{
  const chapters=deepChapters.filter(c=>c.level==='B2');
  const questions=chapters.flatMap(c=>c.selfExplanation);
  assert.ok(chapters.length > 0);
  const extraReflections = new Map([['G.B2.36', 4], ['G.B2.37', 4], ['G.B2.39', 6], ['G.B2.40', 4]]);
  for (const chapter of chapters) {
    assert.equal(chapter.selfExplanation.length, extraReflections.get(chapter.id) ?? 3, chapter.id);
  }
  assert.equal(new Set(questions).size,questions.length);
  for(const chapter of chapters){
    const task=chapter.writing;
    for(const sources of [task.sources,task.transferSources]){
      assert.ok(sources?.length,chapter.id);
      for(const s of sources){
        assert.ok(s.author && s.title && (s.text || s.rows?.length),chapter.id);
        if(s.rows) assert.ok(s.rows.every(row=>row.length===s.headers?.length),chapter.id);
      }
    }
    assert.notDeepEqual(task.sources,task.transferSources,chapter.id);
    assert.notDeepEqual(task.rubric,task.transferRubric,chapter.id);
    assert.deepEqual(task.rubric.map(c=>c.key),task.transferRubric?.map(c=>c.key),chapter.id);
    assert.equal(/[А-Яа-яЁё]/u.test(task.prompt+' '+task.transferPrompt),false,chapter.id);
  }
  const synthesis=deepChapterMap.get('G.B2.26')!.writing;
  assert.equal(synthesis.sources!.length,2);
  assert.equal(new Set(synthesis.sources!.map(f=>new URL(f.url!).href)).size,2);
  const transfer = synthesis.transferSources!;
  assert.equal(transfer.length, 2);
  assert.equal(new Set(transfer.map(source => source.text)).size, 2);
  for (const source of transfer) {
    assert.match(source.author, /^Redacția cursului/);
    assert.ok(source.text);
    assert.equal(source.url, undefined);
  }
  const editing=deepChapterMap.get('G.B2.25')!.writing;
  const extractLength=editing.transferSources![0].text!.split(/\s+/).length;
  assert.ok(editing.transferTargetWords![0]<=extractLength*2/3);
  assert.ok(editing.transferTargetWords![1]>=extractLength*2/3);
  assert.ok(editing.transferTargetWords![1]<editing.targetWords[0]);
});

test('discourse chapters keep assessment keys and give each scenario its own material and criteria', () => {
  const followUps = new Set<string>();
  for (const [level, numbers] of Object.entries({
    B1: [20, 21, 22, 26, 27, 28],
    B2: [19, 20, 23, 24, 25, 26, 31, 32],
  })) {
    for (const number of numbers) {
      const id = `G.${level}.${number}`;
      const {writing, speaking} = deepChapterMap.get(id)!;
      assert.ok(writing.sources?.length && writing.transferSources?.length, id);
      assert.notDeepEqual(writing.transferSources, writing.sources, id);
      assert.notDeepEqual(writing.transferRubric, writing.rubric, id);
      assert.ok(writing.transferRubric, id);
      for (const rubric of [writing.rubric, writing.transferRubric, speaking.rubric]) {
        const keys = rubric === speaking.rubric
          ? ['task', 'interaction', 'clarity', 'accuracy']
          : ['task', 'organisation', 'range', 'accuracy'];
        assert.deepEqual(rubric.map(item => item.key), keys, id);
        for (const criterion of rubric) {
          assert.match(criterion.label, /[а-яё]/iu, id);
          assert.match(criterion.description, /[а-яё]/iu, id);
        }
      }
      assert.doesNotMatch(speaking.prompt, /напишите|перепишите|отредактируйте/iu, id);
      for (const question of speaking.followUps) {
        assert.ok(!followUps.has(question), id);
        followUps.add(question);
      }
    }
  }
});

test('A2 comprehension uses evidence from each situation and distinguishes a proposal from a confirmed appointment',()=>{
  const a2=deepChapters.filter(c=>c.level==='A2');
  const all=a2.flatMap(c=>[...c.listening.questions,...c.listening.transferQuestions]);
  assert.equal(all.length,a2.length * 8);
  for(const stale of ['Где была назначена или состоялась встреча?','Во сколько была встреча?','Какой предмет или материал нужно было иметь с собой?']){
    assert.ok(all.every(q=>q.prompt!==stale));
  }
  const consultation=deepChapterMap.get('G.A2.14')!.listening;
  assert.match(consultation.script,/m-a trecut pe listă pentru joi la trei/);
  const time=consultation.questions.find(q=>q.prompt.includes('новое время'))!;
  assert.equal(gradeDeepAnswer('15:00',{kind:'gap',...time}).status,'correct');
  assert.equal(gradeDeepAnswer('10',{kind:'gap',...time}).status,'incorrect');
  assert.ok(consultation.transferQuestions.some(q=>q.prompt.includes('Подтвердила ли')&&q.answers.includes('nu')));
});

test('A2 clitic practice distinguishes the caller, recipient and dative without resetting completed practice',()=>{
  const chapter=deepChapterMap.get('G.A2.09')!;
  const cases=[
    ['caller-eu','te-am','m-ai'],
    ['caller-tu','m-ai','mi-ai'],
    ['writer-tu','mi-ai','m-ai'],
  ];
  for(const [suffix,answer,wrongRole] of cases){
    const item=chapter.exercises.find(e=>e.id.endsWith('.'+suffix))!;
    assert.ok(item,suffix);
    assert.equal(gradeDeepAnswer(answer,item).status,'correct');
    assert.equal(gradeDeepAnswer(wrongRole,item).status,'incorrect');
    assert.equal(item.practiceRevision,2);
  }
  const negative=chapter.exercises.find(e=>e.id==='G.A2.09.control.o3.scris')!;
  for(const answer of ['Nu mi-ai trimis adresa.','Tu nu mi-ai trimis adresa.'])assert.equal(gradeDeepAnswer(answer,negative).status,'correct');
  assert.equal(gradeDeepAnswer('Nu m-ai trimis adresa.',negative).status,'incorrect');
  assert.ok(chapter.exercises.some(e=>e.id==='G.A2.09.retention.lectura-aplicata'));
  assert.equal(chapter.forms.find(form=>form.title==='Возвратное прошедшее: a se trezi')?.rows.length,6);
  assert.ok(chapter.sections.find(section=>section.key==='formation')?.body.some(p=>p.includes('I-am scris')&&p.includes('I-am văzut')));
  const original=chapter.exercises.filter(e=>e.mode==='practice'&&!e.practiceRevision);
  assert.equal(original.length,12);
  const oldAnswers:StudyEvidence[]=original.map((item,i)=>({id:'previous-'+i,at:'2026-11-20T12:00:00Z',chapterId:chapter.id,chapterVersion:DEEP_VERSION,action:'attempt',mode:'practice',exerciseId:item.id,skill:'grammar',assisted:false,status:'correct'}));
  assert.deepEqual(chapterPracticeProgress(chapter,oldAnswers,DEEP_VERSION),{practiceAnswered:12,practiceTotal:12,practiceComplete:true});
  const second=chapter.exercises.filter(e=>e.mode==='practice'&&(e.practiceRevision??1)<=2);
  assert.equal(second.length,15);
  const completed=second.map((item,i)=>({...oldAnswers[0],id:'second-'+i,exerciseId:item.id,practiceRevision:2}));
  assert.deepEqual(chapterPracticeProgress(chapter,completed,DEEP_VERSION),{practiceAnswered:15,practiceTotal:15,practiceComplete:true});
  assert.deepEqual(chapterPracticeProgress(chapter,[],DEEP_VERSION),{practiceAnswered:0,practiceTotal:17,practiceComplete:false});
});
