import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {gradeDeepAnswer, listeningReceiptSummary, studyAnswerFeedback, objectiveProgress, validateStudyPayload} from '../lib/course/deep-engine.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/records.ts';
import {
  advanceStudySession,
  reconcileStudySession,
  startStudySession,
  studySessionReport,
  studySessionStep,
} from '../lib/course/study-session.ts';
import {createLearningSync} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {generate} from '../scripts/bench-event-log.mjs';

const chapterId = 'G.A0.02';
const exerciseId = 'G.A0.02.retention.02';
const chapter = catalog.studyChapters!.get(chapterId)!;
const exercise = chapter.exercises.find(item => item.id === exerciseId)!;
const answer = 'Bună, ștefan!';
const at = '2026-11-28T12:00:00.000Z';

function event(type: LearningEvent['type'], payload: LearningEvent['payload'], id = 'grading-test'): LearningEvent {
  return {id, at, type, payload};
}

const oldReceipt = event('study', {
  ...validateStudyPayload({chapterId, exerciseId, action: 'attempt', answer}, catalog.studyChapters!, [], at),
  status: 'correct',
  courseVersion,
});

test('an accepted unversioned study answer keeps its grade in feedback and the repair queue', () => {
  const earlierMiss = {...oldReceipt, id: 'prior-miss', at: '2026-11-27T12:00:00.000Z',
    payload: {...oldReceipt.payload, status: 'incorrect'}};
  const {study} = reduceEvents([earlierMiss, oldReceipt], catalog);
  assert.equal(gradeDeepAnswer(answer, exercise).status, 'incorrect');
  assert.equal(study[1].status, 'correct');
  assert.equal(studyAnswerFeedback(answer, exercise, study[1]).status, 'correct');
  assert.equal(studyAnswerFeedback(answer, exercise, {...study[1], status: undefined}).status, 'incorrect');

  const started = startStudySession({id: 'mistakes~5', source: 'mistakes', size: 5}, [study[0]], null,
    {now: Date.parse(at) - 1000, id: 'grading-round', chapters: [chapter]});
  assert.ok(started);
  const round = reconcileStudySession({...started, draft: answer}, study, [chapter]);
  assert.equal(studySessionStep(round)?.feedback?.status, 'correct');
  assert.equal(reconcileStudySession(round, study, [chapter]), round);
  assert.equal(studySessionReport(round).repairRemaining, 0);
  assert.equal(advanceStudySession(round, Date.parse(at)).phase, 'complete');
});

test('validation stamps current rules on graded events only', () => {
  const legacy = [...catalog.exercises.values()][0];
  const word = [...catalog.wordRecall!.values()][0];
  const card = endingCards[0];
  const state = emptySnapshot();
  for (const input of [
    oldReceipt,
    event('study', {chapterId, action: 'listening', answers: chapter.listening.questions.map(question => question.answers[0])}),
    event('attempt', {exerciseId: legacy.id, answer: legacy.answers[0], rules: 999}),
    event('wordReview', {wordId: word.wordId, mode: 'recall', answer: word.answers[0]}),
    event('endingReview', {cardId: card.id, answer: card.answers[0]}),
  ]) {
    assert.equal(validateEvent(input, catalog, state).payload.rules, GRADING_RULES, `${input.type} ${input.payload.action ?? ''}`);
  }
  for (const input of [
    event('study', {chapterId, action: 'view', rules: 999}),
    event('wordReview', {wordId: word.wordId, mode: 'recognition', recalled: true, rules: 999}),
  ]) {
    assert.equal(Object.hasOwn(validateEvent(input, catalog, state).payload, 'rules'), false);
  }
});

test('stored spelling feedback retains the answer variant matched by the grader', () => {
  const item = {...exercise, kind: 'transform' as const, answers: ['Nu este Victor la gară?', 'Victor nu este la gară?']};
  const customChapter = {...chapter, exercises: [item]};
  const customCatalog = {...catalog, studyChapters: new Map([[chapterId, customChapter]])};
  const answer = 'Victor nu este la gara?';
  const receipt = validateEvent(event('study', {
    chapterId, exerciseId, action: 'attempt', answer, canonical: 'untrusted',
  }), customCatalog, emptySnapshot());
  assert.equal(receipt.payload.canonical, 'Victor nu este la gară?');
  const {study: [stored]} = reduceEvents([receipt], customCatalog);
  assert.deepEqual(studyAnswerFeedback(answer, {...item, answers: [item.answers[0]]}, stored), {
    status: 'spelling', canonical: 'Victor nu este la gară?',
  });
  const legacy = {...stored, canonical: undefined};
  assert.deepEqual(studyAnswerFeedback(answer, item, legacy), {
    status: 'spelling', canonical: 'Victor nu este la gară?',
  });
  assert.deepEqual(studyAnswerFeedback(answer, {...item, answers: [...item.answers, answer]}, legacy), {
    status: 'spelling', canonical: 'Victor nu este la gară?',
  });
});

test('seeded unversioned histories replay to byte-identical snapshot JSON', () => {
  // SHA-256 of the full snapshot JSON on origin/main at 50eaca6, including review queue metadata.
  const cases = [
    {size: 100, seed: 1, hash: '379af970a63c610ea3371a723d3dc3fdbd68fb2abbd5c5c7316447b225185caf'},
    {size: 256, seed: 29, hash: 'c1926e693d021bcebd37d0fcddf360eb0d191d01dbd127b17fa8d6a0845b512b'},
    {size: 5000, seed: 1, hash: '19eeb0133228734b45488ae4e3ca84e88f0ccc87e825537bec5c89e4be728338'},
    {size: 5000, seed: 29, hash: 'a2537fc2570c55a10e36b63f087249e8a5886a0a2f31278c3e8336105b22c399'},
    {size: 5000, seed: 1729, hash: 'c5ba07bdbcd3546ffeeec8c5ab0c33c796dacf4638e73f3b765092aeffcbb465'},
  ];
  // The benchmark submits the first authored answer. Use the original first keys
  // to generate the same historical input while replaying against today's catalog.
  const historicalKeys = new Map<string, string>([
    ['G.A0.01.control.04', 'Noi'],
    ['G.A0.01.control.05', 'Dan este acolo?'],
    ['G.A0.01.retention.01', 'Ana este acasă.'],
    ['G.A0.01.retention.02', 'Ana'],
    ['G.A0.01.retention.lectura-aplicata', 'Mara'],
    ['G.A0.02.control.03', 'Mulțumesc, Ștefan!'],
    ['G.A0.02.retention.lectura-aplicata', 'Ț'],
    ['G.A0.03.control.06', 'măr'],
    ['G.A0.03.retention.02', 'nor'],
    ['G.A0.03.retention.03', 'i'],
    ['G.A0.04.control.04', 'ș'],
    ['G.A0.04.retention.01', 'j'],
    ['G.A0.05.retention.02', 'cheie h'],
    ['G.A0.06.practice.14', 'taxi'],
    ['G.A0.06.retention.01', 'taxi 1'],
    ['G.A0.06.retention.02', 'doi studenți'],
    ['G.A0.06.retention.03', 'copiii 3'],
    ['G.A0.07.control.04', '1'],
    ['G.A0.07.control.05', 'România'],
    ['G.A0.07.retention.01', 'FEA'],
    ['G.A0.07.retention.02', '4'],
    ['G.A0.07.retention.03', 'București'],
    ['G.A0.08.o3.recovery', 'сравнивает буквы'],
    ['G.A0.08.retention.01', 'o pâine'],
    ['G.A0.08.retention.lectura-aplicata', '16'],
    ['G.A1.01.control.05', 'Ana este obosită'],
    ['G.A1.01.retention.01', 'Noi suntem vecini.'],
    ['G.A1.01.retention.03', 'Sunt în Cluj'],
    ['G.A1.02.control.03', 'Maria are treizeci de ani.'],
    ['G.A1.02.control.05', 'Nu aveți o rezervare?'],
    ['G.A1.02.control.06', 'Ai timp?'],
    ['G.A1.02.retention.01', 'Noi avem o hartă.'],
    ['G.A1.02.retention.02', 'Am nevoie de un ghid.'],
    ['G.A1.02.retention.03', 'Nu aveți o rezervare?'],
    ['G.A1.03.control.03', 'Noi nu suntem acasă.'],
    ['G.A1.03.control.06', 'Voi aveți timp?'],
    ['G.A1.03.o3.recovery', 'dumneavoastră'],
    ['G.A1.03.retention.02', 'Noi nu suntem acasă'],
    ['G.A1.03.retention.03', 'Dumneavoastră aveți timp?'],
    ['G.A1.03.retention.lectura-aplicata', 'nu'],
    ['G.A1.04.control.01', 'o carte — două cărți'],
    ['G.A1.04.control.05', 'hotel'],
    ['G.A1.04.retention.01', 'hotel'],
    ['G.A1.04.retention.02', 'două cărți'],
    ['G.A1.04.retention.03', 'două scaune'],
    ['G.A1.06.control.05', 'Scaunele sunt albe.'],
    ['G.A1.06.retention.03', 'Scaunele sunt albe'],
    ['G.A1.06.retention.lectura-aplicata', 'Biletul'],
    ['G.A1.07.control.01', 'doi băieți buni'],
    ['G.A1.07.retention.01', 'o masă nouă'],
    ['G.A1.07.retention.02', 'mari'],
    ['G.A1.07.retention.03', 'Scaunele sunt albe'],
    ['G.A1.08.retention.01', 'aceste bilete'],
    ['G.A1.08.retention.02', 'geanta aceasta'],
    ['G.A1.08.retention.03', 'geanta aceea'],
    ['G.A1.09.retention.01', 'telefoanele noastre'],
    ['G.A1.09.retention.03', 'casa noastră'],
    ['G.A1.10.retention.02', 'De obicei dimineața'],
    ['G.A1.10.retention.03', 'Nu locuiți aici?'],
    ['G.A1.11.control.01', 'Ea merge la piață.'],
    ['G.A1.11.control.03', 'Noi luăm două pâini.'],
    ['G.A1.11.control.05', 'Eu fac o cafea'],
    ['G.A1.11.o3.recovery', 'gară'],
    ['G.A1.11.retention.01', 'Noi mergem la curs și facem o pauză'],
    ['G.A1.11.retention.03', 'cu metroul'],
    ['G.A1.12.control.03', 'Voi nu vă treziți devreme?'],
    ['G.A1.12.control.05', 'Eu merg la curs'],
    ['G.A1.12.o3.recovery', 'имя'],
    ['G.A1.12.retention.01', 'Noi ne trezim și ne spălăm'],
    ['G.A1.12.retention.03', 'spăl o cană'],
    ['G.A1.13.control.02', 'Ana este în magazin'],
    ['G.A1.13.control.03', 'Pe birou este o carte'],
    ['G.A1.13.control.05', 'În cameră este o masă. Pe masă sunt două cărți.'],
    ['G.A1.13.control.06', 'în geantă'],
    ['G.A1.13.retention.01', 'Cheia este în geantă'],
    ['G.A1.13.retention.02', 'În cameră sunt două scaune'],
    ['G.A1.13.retention.03', 'Geanta este sub masă'],
    ['G.A1.14.control.02', 'la gară'],
    ['G.A1.14.control.03', 'Intru în magazin'],
    ['G.A1.14.control.05', 'Mai întâi la hotel, apoi la gară'],
    ['G.A1.14.control.06', 'hotel'],
    ['G.A1.14.o3.recovery', 'parc'],
    ['G.A1.14.practice.16', 'stație'],
    ['G.A1.14.retention.01', 'Vin din parc și merg la gară'],
    ['G.A1.14.retention.02', 'Merg spre centru'],
    ['G.A1.14.retention.03', 'gară'],
    ['G.A1.15.control.01', 'douăzeci și doi de lei'],
    ['G.A1.15.control.04', 'nouăsprezece lei'],
    ['G.A1.15.control.06', 'treizeci de lei'],
    ['G.A1.15.retention.01', 'două scaune'],
    ['G.A1.15.retention.02', 'treizeci de lei; un kilogram de mere'],
    ['G.A1.16.control.05', 'marți la nouă și un sfert'],
    ['G.A1.16.control.06', '17:30'],
    ['G.A1.16.o3.recovery', '14.30'],
    ['G.A1.16.practice.08', 'la'],
    ['G.A1.16.retention.01', 'la nouă și un sfert'],
    ['G.A1.16.retention.02', 'Marțea'],
    ['G.A1.16.retention.lectura-aplicata', '14'],
    ['G.A1.17.control.03', 'Unde este Maria?'],
    ['G.A1.17.control.04', 'Dumneavoastră unde locuiți?'],
    ['G.A1.17.control.05', 'De ce pleci?'],
    ['G.A1.17.retention.02', 'Unde locuiești?'],
    ['G.A1.18.control.05', 'Trebuie să cumpăr un bilet'],
    ['G.A1.18.control.06', 'Trebuie să cumpăr un bilet'],
    ['G.A1.18.retention.01', 'Nu pot veni joi'],
    ['G.A1.18.retention.02', 'Noi vrem să mergem'],
    ['G.A1.19.control.01', 'Voi vreți să fiți aici'],
    ['G.A1.19.control.03', 'Ele vor să facă o listă'],
    ['G.A1.19.control.05', 'Vreau să nu merg'],
    ['G.A1.19.retention.01', 'Noi vrem să fim acasă'],
    ['G.A1.19.retention.02', 'Ana vrea să meargă și să facă o cafea'],
    ['G.A1.19.retention.03', 'Vreau să nu plec'],
    ['G.A1.19.retention.lectura-aplicata', 'vin'],
    ['G.A1.20.control.03', 'Tu vei face tema'],
    ['G.A1.20.control.04', 'Vor pleca'],
    ['G.A1.20.control.05', 'Voi merge mâine'],
    ['G.A1.20.retention.01', 'Noi o să venim mâine'],
    ['G.A1.21.control.03', 'Tu ai făcut o cafea'],
    ['G.A1.21.control.05', 'Am citit cartea până la capăt'],
    ['G.A1.21.retention.01', 'Ei au venit ieri'],
    ['G.A1.21.retention.02', 'făcut'],
    ['G.A1.22.control.01', 'Îți place parcul'],
    ['G.A1.22.control.03', 'Vă place camera?'],
    ['G.A1.22.control.05', 'Îmi place cafeaua'],
    ['G.A1.22.retention.01', 'Ne place parcul'],
    ['G.A1.22.retention.02', 'Vă place cafeaua?'],
    ['G.A1.22.retention.03', 'preferință'],
    ['G.A1.23.control.03', 'Mă doare mâna'],
    ['G.A1.23.control.05', 'Am nevoie de o programare'],
    ['G.A1.23.retention.01', 'Ne e sete'],
    ['G.A1.23.retention.02', 'Mă dor mâinile'],
    ['G.A1.23.retention.03', 'Am nevoie de o programare'],
    ['G.A1.24.control.01', 'Pot joi, dar nu pot luni'],
    ['G.A1.24.control.03', 'Ieri am mers la curs'],
    ['G.A1.24.control.05', 'Ana are o geantă. Ana este la curs'],
    ['G.A1.24.control.06', 'la unsprezece'],
    ['G.A1.24.o2.recovery', 'am'],
    ['G.A1.24.retention.02', 'Ieri am mers la curs'],
    ['G.A1.22.control.04', 'Ana'],
    ['G.A2.25.practice.o1.3', 'De la robinet curge apă.'],
    ['G.A2.25.practice.o2.3', 'Am sunat proprietarul.'],
    ['G.A2.28.practice.o3.3', 'Aș dori să clarific o întrebare.'],
    ['G.B1.04.control.o2.1', 'Dintre trasee, aleg cel scurt.'],
    ['G.B1.04.control.o2.2', 'Dintre săli, prefer cea de la parter.'],
    ['G.B1.05.control.o2.1', 'Ajutorul de care am nevoie este simplu.'],
    ['G.B1.07.practice.o2.3', 'Radu își pregătește cina pentru el.'],
    ['G.B1.07.control.o2.1', 'Radu îi pregătește cina Anei.'],
    ['G.B1.07.control.o2.2', 'Ei își aleg locurile pentru ei.'],
    ['G.B1.16.practice.o3.2', 'La birou a spus „Aici este liniște”. Relatând de acasă: a spus că acolo este liniște.'],
    ['G.B1.16.control.o3.1', 'Luni a spus „Plec azi”. Relatând joi: a spus că pleacă în ziua aceea.'],
    ['G.B1.19.practice.o1.2', 'Chiar dacă va ploua, vom merge; încă nu știm vremea.'],
    ['G.B1.25.practice.o3.2', 'Adică, avem nevoie de încă o copie.'],
    ['G.B1.26.control.o3.1', 'El spune că este posibil să schimbe ora.'],
  ]);
  const historicalCatalog = {
    ...catalog,
    studyChapters: new Map([...catalog.studyChapters!].map(([id, chapter]) => {
      // The new answer overlap changes the display order in B2.15.
      // Seeded histories used the original numbered practice order.
      const historicalPractice = id === 'G.B2.15'
        ? chapter.exercises.filter(item => item.mode === 'practice').sort((a, b) => a.id.localeCompare(b.id))
        : [];
      let practiceIndex = 0;
      const exercises = chapter.exercises.map(current => {
        const item = historicalPractice.length && current.mode === 'practice'
          ? historicalPractice[practiceIndex++]
          : current;
        const firstKey = historicalKeys.get(item.id);
        return firstKey === undefined ? item : {...item, answers: [firstKey, ...item.answers]};
      });
      return [id, {...chapter, exercises}];
    })),
  };
  for (const {size, seed, hash} of cases) {
    const {events, rejections} = generate(size, seed, undefined, historicalCatalog);
    assert.deepEqual(rejections, {});
    const unversioned: LearningEvent[] = events.map(event => {
      const payload = {...event.payload};
      delete payload.rules;
      delete payload.schedulePolicy;
      delete payload.exposurePolicy;
      delete payload.explicitHelp;
      if (event.type === 'study') delete payload.canonical;
      return {...event, payload};
    });
    const json = JSON.stringify(reduceEvents(unversioned, catalog));
    assert.equal(createHash('sha256').update(json).digest('hex'), hash, `size=${size} seed=${seed}`);
  }
});

test('the listening total follows the server receipt for the submitted attempt', async () => {
  const answers = chapter.listening.questions.map(question => question.answers[0]);
  const other = validateEvent(event('study', {chapterId, action: 'listening', answers}, 'other-listening'), catalog, emptySnapshot());
  const sync = createLearningSync({
    load: async () => [other],
    save: async events => [...events.map(event => ({
      ...event, payload: {...event.payload, score: 0, total: answers.length + 1, assisted: true},
    })), other],
  }, catalog);
  await sync.initialize();
  const receipt = sync.send('study', {chapterId, action: 'listening', answers});
  const summary = () => listeningReceiptSummary(sync.getState().snapshot.study, receipt.id);
  assert.deepEqual(summary(), {score: answers.length, total: answers.length, assisted: false});
  await sync.retry();
  // The server changed the score and inferred assistance. There was no
  // transcript in this journal and this submission has explicitHelp: false.
  assert.equal(sync.getState().snapshot.study.find(e => e.id === receipt.id)!.assisted, true);
  assert.deepEqual(summary(), {score: 0, total: answers.length + 1, assisted: false});
});

test('import revalidates an unversioned answer before saving it', async () => {
  const store = createLearningSync({load: async () => [], save: async events => events}, catalog);
  assert.equal(Object.hasOwn(oldReceipt.payload, 'rules'), false);
  await store.restore([oldReceipt]);
  const {snapshot} = store.getState();
  assert.equal(snapshot.events[0].payload.rules, GRADING_RULES);
  assert.equal(snapshot.study[0].status, 'incorrect');
});

test('a rules-2 answer keeps its original grade and progress after the key changes', async () => {
  const chapterId = 'G.B1.04';
  const exerciseId = 'G.B1.04.control.o2.1';
  const answer = 'Dintre trasee, aleg cel scurt.';
  const chapter = catalog.studyChapters!.get(chapterId)!;
  const exercise = chapter.exercises.find(item => item.id === exerciseId)!;
  const previousExercise = {...exercise, answers: [answer]};
  const previousChapter = {
    ...chapter,
    exercises: chapter.exercises.map(item => item.id === exerciseId ? previousExercise : item),
  };
  const previousCatalog = {...catalog, studyChapters: new Map([[chapterId, previousChapter]])};
  const submission = event('study', {chapterId, exerciseId, action: 'attempt', answer});
  const old = validateEvent(submission, previousCatalog, emptySnapshot());
  const receipt = {...old, payload: {...old.payload, rules: 2}};

  assert.equal(gradeDeepAnswer(answer, exercise).status, 'incorrect');
  const previous = reduceEvents([receipt], previousCatalog);
  const replayed = reduceEvents([receipt], catalog);
  assert.deepEqual(replayed, previous);
  assert.equal(replayed.events[0].payload.rules, 2);
  assert.deepEqual(studyAnswerFeedback(answer, exercise, replayed.study[0]), {
    status: 'correct', canonical: answer,
  });
  assert.deepEqual(objectiveProgress(chapter, replayed.study), objectiveProgress(previousChapter, previous.study));

  const store = createLearningSync({load: async () => [], save: async events => events}, catalog);
  await store.restore([receipt]);
  const imported = store.getState().snapshot;
  assert.equal(imported.events[0].payload.rules, GRADING_RULES);
  assert.equal(imported.study[0].status, 'incorrect');
});

test('a rules-3 spelling exercise retains its stored grade after capitalization becomes required', async () => {
  const chapterId = 'G.A0.02';
  const exerciseId = 'G.A0.02.practice.10';
  const answer = 'românia';
  const chapter = catalog.studyChapters!.get(chapterId)!;
  const exercise = chapter.exercises.find(item => item.id === exerciseId)!;
  const previousChapter = {
    ...chapter,
    exercises: chapter.exercises.map(item => item.id === exerciseId ? {...item, caseSensitive: false} : item),
  };
  const previousCatalog = {...catalog, studyChapters: new Map([[chapterId, previousChapter]])};
  const submission = event('study', {chapterId, exerciseId, action: 'attempt', answer});
  const old = validateEvent(submission, previousCatalog, emptySnapshot());
  const receipt = {...old, payload: {...old.payload, rules: 3}};

  assert.equal(gradeDeepAnswer(answer, exercise).status, 'incorrect');
  const previous = reduceEvents([receipt], previousCatalog);
  const replayed = reduceEvents([receipt], catalog);
  assert.deepEqual(replayed, previous);
  assert.equal(replayed.events[0].payload.rules, 3);
  assert.deepEqual(studyAnswerFeedback(answer, exercise, replayed.study[0]), {
    status: 'correct', canonical: 'România',
  });
  assert.deepEqual(objectiveProgress(chapter, replayed.study), objectiveProgress(previousChapter, previous.study));

  const store = createLearningSync({load: async () => [], save: async events => events}, catalog);
  await store.restore([receipt]);
  const imported = store.getState().snapshot;
  assert.equal(imported.events[0].payload.rules, 4);
  assert.equal(imported.study[0].status, 'incorrect');
});

test('rules-3 control evidence keeps its old accuracy and mastery until regraded on import', async () => {
  const chapterId = 'G.A1.24';
  const exerciseId = 'G.A1.24.control.03';
  const answer = 'Am mers la curs ieri';
  const chapter = catalog.studyChapters!.get(chapterId)!;
  const exercise = chapter.exercises.find(item => item.id === exerciseId)!;
  const previousChapter = {
    ...chapter,
    exercises: chapter.exercises.map(item => item.id === exerciseId
      ? {...item, answers: ['Ieri am mers la curs']}
      : item),
  };
  const previousCatalog = {...catalog, studyChapters: new Map([[chapterId, previousChapter]])};
  const baseline = {
    ...event('study', {
      chapterId, exerciseId: 'G.A1.24.control.04', action: 'attempt', answer: 'o să vin',
    }, 'baseline-control'),
    at: '2026-11-27T12:00:00.000Z',
  };
  const baselineReceipt = validateEvent(baseline, previousCatalog, emptySnapshot());
  const previousBaseline = {...baselineReceipt, payload: {...baselineReceipt.payload, rules: 3}};
  const previousState = reduceEvents([previousBaseline], previousCatalog);
  const submission = event('study', {chapterId, exerciseId, action: 'attempt', answer}, 'changed-control');
  const old = validateEvent(submission, previousCatalog, previousState);
  const receipt = {...old, payload: {...old.payload, rules: 3}};
  const history = [previousBaseline, receipt];

  const replayed = reduceEvents(history, catalog);
  assert.equal(replayed.events[1].payload.rules, 3);
  assert.equal(replayed.study.find(item => item.id === receipt.id)?.status, 'incorrect');
  const oldProgress = objectiveProgress(chapter, replayed.study).find(item => item.id === exercise.objectiveId)!;
  assert.equal(oldProgress.evidence.length, 2);
  assert.equal(oldProgress.accuracy, 0.5);
  assert.equal(oldProgress.independent, false);

  const store = createLearningSync({load: async () => [], save: async events => events}, catalog);
  await store.restore(history);
  const imported = store.getState().snapshot;
  assert.equal(imported.events[1].payload.rules, 4);
  assert.equal(imported.study.find(item => item.id === receipt.id)?.status, 'correct');
  const newProgress = objectiveProgress(chapter, imported.study).find(item => item.id === exercise.objectiveId)!;
  assert.equal(newProgress.evidence.length, 2);
  assert.equal(newProgress.accuracy, 1);
  assert.equal(newProgress.independent, true);
});
