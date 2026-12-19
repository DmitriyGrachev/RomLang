import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {deepChapters} from '../lib/course/deep.ts';
import {listeningEdition} from '../lib/course/editions.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {listeningAnswerKey} from '../lib/course/listening-answers.ts';
import {listeningHistory} from '../lib/course/listening-history.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import {progressViewData} from '../lib/course/view-data/progress.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const event = (id: string, payload: LearningEvent['payload'], second = 0): LearningEvent => ({
  id, payload, type:'study', at: new Date(Date.UTC(2026, 11, 12, 12, 0, second)).toISOString(),
});

test('both grading catalogs distinguish the prior key from the replacement in every revised scenario', () => {
  let checked = 0;
  for (const chapter of deepChapters) for (const scenario of ['main','transfer'] as const) {
    const index = listeningEdition(chapter, scenario);
    if (!index?.previousQuestions) continue;
    const active = scenario === 'main' ? chapter.listening.questions : chapter.listening.transferQuestions;
    const before = index.previousQuestions.map(q => listeningAnswerKey(q).answers.at(-1)!);
    const now = active.map(q => q.answers[0]);
    const task = {chapterId:chapter.id, scenario, action:'listening'};
    for (const source of [catalog,serverCatalog()]) {
      const blank = emptySnapshot();
      const saved = event('prior', {...task, answers:before, rules:5, score:0, total:before.length, novel:true});
      const replay = validateEvent(saved,source,blank,true);
      assert.equal(replay.payload.score,0);
      assert.equal(replay.payload.edition,undefined);
      const restored = validateEvent(saved,source,blank,'import');
      const offline = validateEvent({...restored, payload:{...restored.payload,score:0}},source,blank,'receipt');
      assert.deepEqual(offline,restored);
      assert.equal(restored.payload.score,before.length,chapter.id);
      assert.equal(restored.payload.rules,5);
      assert.equal(validateEvent(restored,source,blank,'import').payload.score,before.length);
      const early = validateEvent(event('early',{...task, answers:before}),source,blank,'import');
      assert.equal(early.payload.score,before.length);
      assert.ok(!Object.hasOwn(early.payload,'rules'));
      const rules6 = event('rules6', {...task, answers: now, rules: 6, score: 0});
      const imported = validateEvent(rules6, source, blank, 'import');
      assert.equal(imported.payload.edition, 2);
      assert.equal(imported.payload.score, now.length);
      assert.equal(imported.payload.rules, GRADING_RULES);
      for (const ctx of [false,'receipt','import'] as const) {
        const submission = event('current', {...task, answers:now, rules:ctx === 'import'?GRADING_RULES:5, edition:1});
        const current = validateEvent(submission,source,reduceEvents([restored],source),ctx);
        assert.equal(current.payload.edition,2);
        assert.equal(current.payload.score,now.length);
        assert.equal(current.payload.novel,!index.sameScript);
        assert.equal(current.payload.rules,GRADING_RULES);
      }
    }
    checked++;
  }
  assert.equal(checked,67);
});

test('a late transcript disclosure affects only its own edition and each edition has a first attempt', () => {
  const chapterId = 'G.B1.01';
  const audio = catalog.studyChapters!.get(chapterId)!.listening;
  const answers = audio.questions.map(q=>q.answers[0]);
  const task = {chapterId, action:'listening', scenario:'main', answers};
  const help = event('hint',{chapterId,action:'help',targetId:chapterId+'.listen.main'});
  const old = validateEvent(event('old',{...task,rules:5},1),catalog,emptySnapshot(),'import');
  const current = validateEvent(event('new',task,2),catalog,reduceEvents([old,help],catalog));
  assert.equal(current.payload.assisted,false);
  const recent = validateEvent(help,catalog,emptySnapshot());
  assert.equal(recent.payload.edition,2);
  const counts = progressViewData({chapters:[]},reduceEvents([old,current],catalog),new Date(current.at)).skills.listening;
  assert.equal(counts.first.submissions,2);
  assert.equal(counts.scenarios.length,2);
  assert.equal(counts.repeats.submissions,0);
  for (const transcript of [help,recent]) {
    const snapshot = reduceEvents([old,current,transcript],catalog);
    const reconciled = [...listeningHistory(snapshot.study)];
    assert.deepEqual(reconciled.map(row=>row.assisted),transcript===help?[true,false]:[false,true]);
    assert.equal(snapshot.study.find(row=>row.id==='new')?.assisted,false);
  }
});

test('correcting a question never clears previous exposure to the same recording', () => {
  for (const [chapterId,scenario] of [['G.A2.12','main'],['G.A2.19','main'],['G.B2.08','transfer']] as const) {
    const source = serverCatalog();
    const chapter = source.studyChapters.get(chapterId)!;
    const targetId = chapterId + '.listen.' + scenario;
    const index = listeningEdition(chapter,scenario)!;
    const answers = index.previousQuestions!.map(item=>item.answers[0]);
    const old = validateEvent(event('before',{action:'listening', answers, chapterId, scenario,rules:5}),source,emptySnapshot(),'import');
    const help = validateEvent(event('help',{action:'help',targetId,chapterId},1),source,emptySnapshot(),'import');
    const queuedHelp = validateEvent(help,source,emptySnapshot(),'receipt');
    assert.deepEqual(queuedHelp,help);
    const prior = reduceEvents([old,queuedHelp],source);
    const next = validateEvent(event('after',{action:'listening',chapterId,scenario,answers},2),source,prior);
    assert.equal(next.payload.edition,2);
    assert.equal(next.payload.assisted,true);
    assert.equal(next.payload.novel,false);
    const snapshot = reduceEvents([old,next,help],source);
    assert.deepEqual([...listeningHistory(snapshot.study)].map(x=>x.assisted),[false,true]);
    assert.equal(progressViewData({chapters:[]},snapshot,new Date(next.at)).skills.listening.scenarios.length,1);
  }
});

test('the offline queue retains the preceding speaking task, recording and help stamp', () => {
  const chapterId = 'G.B1.20';
  const source = serverCatalog();
  const old = validateEvent(event('old',{chapterId, action:'speaking', edition:2,
    answer:'Putem muta întâlnirea.', recordingId:'recording-1'}),source,emptySnapshot(),'import');
  const help = validateEvent(event('hint',{chapterId, targetId:chapterId+'.speaking', action:'help',edition:2}),source,emptySnapshot(),'import');
  const snapshot = reduceEvents([help],source);
  const queued = validateEvent(old,source,snapshot,'receipt');
  assert.equal(queued.payload.edition,2);
  assert.equal(queued.payload.assisted,true);
  assert.equal(queued.payload.recordingId,'recording-1');
  const fresh = validateEvent(old,source,snapshot);
  assert.equal(fresh.payload.edition,3);
  assert.equal(fresh.payload.assisted,false);
});

test('the revised questions accept exact quotes and reject answers that change the facts', () => {
  for (const [id,i,yes,no] of [
    ['G.A2.12',0,'Ana vrea să facă fotografii.', 'Ana a ales să facă fotografii.'],
    ['G.A2.19',0,'Cea fără balcon era mai mare.', 'Primul prezentat'],
    ['G.B2.08',7,'A cerut confirmarea funcției actuale.', 'persoana de contact'],
    ['G.B1.03',3,'I-am trimis documentele coordonatoarei','Noi i-am trimis documentele coordonatoarei.'],
    ['G.B1.08',3,'Nu, nu a fost trimis încă.', 'A fost trimis.'],
    ['G.B1.16',7,'cât durează oprirea trenului','zece minute'],
  ] as const) {
    const l = catalog.studyChapters!.get(id)!.listening;
    const task = listeningAnswerKey([...l.questions,...l.transferQuestions][i]);
    assert.equal(gradeDeepAnswer(yes,task).status,'correct',id);
    assert.equal(gradeDeepAnswer(no,task).status,'incorrect',id);
  }
});
