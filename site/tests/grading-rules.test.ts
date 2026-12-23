import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {gradeDeepAnswer, listeningReceiptSummary, studyAnswerFeedback, objectiveProgress, validateStudyPayload} from '../lib/course/deep-engine.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {importAnswerKey} from '../lib/course/editions.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/records.ts';
import {
  advanceStudySession,
  recordStudySessionAttempt,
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
  // A known receipt retains its grade. An interrupted send cannot claim a different edition.
  assert.equal(reconcileStudySession({...started, draft: answer}, study, [chapter]).attempts.length, 0);
  const round = recordStudySessionAttempt(started, study[1], [chapter]);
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
    event('wordReview', {wordId: word.wordId, mode: 'recognition', recalled: true, rules: 999}),
    event('endingReview', {cardId: card.id, answer: card.answers[0]}),
  ]) {
    assert.equal(validateEvent(input, catalog, state).payload.rules, GRADING_RULES, `${input.type} ${input.payload.action ?? ''}`);
  }
  const view = event('study', {chapterId, action: 'view', rules: 999});
  assert.equal(Object.hasOwn(validateEvent(view, catalog, state).payload, 'rules'), false);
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
    ['G.A0.01.practice.15', 'Dan'],
    ['G.A0.01.retention.01', 'Ana este acasă.'],
    ['G.A0.01.retention.02', 'Ana'],
    ['G.A0.01.retention.lectura-aplicata', 'Mara'],
    ['G.A0.02.control.03', 'Mulțumesc, Ștefan!'],
    ['G.A0.02.retention.lectura-aplicata', 'Ț'],
    ['G.A0.03.control.04', 'i'],
    ['G.A0.03.control.06', 'măr'],
    ['G.A0.03.retention.02', 'nor'],
    ['G.A0.03.retention.03', 'i'],
    ['G.A0.04.control.04', 'ș'],
    ['G.A0.04.retention.01', 'j'],
    ['G.A0.05.retention.02', 'cheie h'],
    ['G.A0.06.o1.recovery', 'pomi'],
    ['G.A0.06.practice.14', 'taxi'],
    ['G.A0.06.retention.01', 'taxi 1'],
    ['G.A0.06.retention.02', 'doi studenți'],
    ['G.A0.06.retention.03', 'copiii 3'],
    ['G.A0.07.control.04', '1'],
    ['G.A0.07.control.05', 'România'],
    ['G.A0.07.retention.01', 'FEA'],
    ['G.A0.07.retention.02', '4'],
    ['G.A0.07.retention.03', 'București'],
    ['G.A0.08.o1.recovery', 'scaune'],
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
    ['G.A1.03.control.04', 'nu are'],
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
    ['G.A1.24.practice.12', 'Nu vin pentru că lucrez.'],
    ['G.A1.24.practice.14', 'Nu vin pentru că lucrez'],
    ['G.A1.24.retention.02', 'Ieri am mers la curs'],
    ['G.A1.22.control.04', 'Ana'],
    ["G.A2.01.control.o1.1","Curierul aduce pachetul."],
    ["G.A2.01.control.o1.2","Noi verificăm numărul."],
    ["G.A2.01.control.o2.2","O invit pe Maria."],
    ["G.A2.01.control.o3.1","Îi trimit Mariei fotografia."],
    ["G.A2.01.control.o3.2","Le ofer copiilor apă."],
    ["G.A2.01.retention.lectura-aplicata","Marei"],
    ["G.A2.01.retention.o1.1","așteaptă"],
    ["G.A2.01.retention.o2.1","fereastra"],
    ["G.A2.02.o3.recovery","cheia"],
    ["G.A2.02.retention.o1.1","Le"],
    ["G.A2.03.control.o1.1","Ei ne aduc apă."],
    ["G.A2.03.control.o1.2","Eu vă răspund acum."],
    ["G.A2.03.control.o2.1","Vă plac filmele românești?"],
    ["G.A2.03.control.o2.2","Îi place acest cartier."],
    ["G.A2.03.control.o3.1","Ne este cald."],
    ["G.A2.03.control.o3.2","Vă este frică?"],
    ["G.A2.03.retention.o3.1","Le este"],
    ["G.A2.04.control.o1.2","Îl cunosc pe Vlad."],
    ["G.A2.04.control.o2.1","Cine trimite mesajul?"],
    ["G.A2.04.control.o2.2","Pe cine cauți aici?"],
    ["G.A2.04.o2.recovery","Ioana"],
    ["G.A2.04.retention.lectura-aplicata","pe"],
    ["G.A2.04.retention.o1.1","pe"],
    ["G.A2.04.retention.o2.1","Cine"],
    ["G.A2.04.retention.o3.1","Îl"],
    ["G.A2.05.control.o1.1","Telefonul colegei sună."],
    ["G.A2.05.control.o1.2","Programul magazinului este nou."],
    ["G.A2.05.control.o2.1","Verific numărul unei facturi."],
    ["G.A2.05.control.o3.1","Îi ofer ajutor colegei."],
    ["G.A2.05.control.o3.2","Le explic elevilor."],
    ["G.A2.05.retention.o2.1","unei"],
    ["G.A2.06.retention.o1.1","tăi"],
    ["G.A2.06.retention.o2.1","ale"],
    ["G.A2.07.control.o1.1","Noi ne odihnim puțin."],
    ["G.A2.07.control.o1.2","Voi vă întâlniți mâine."],
    ["G.A2.07.control.o2.1","Nu ne oprim aici."],
    ["G.A2.07.control.o2.2","Unde vă întâlniți?"],
    ["G.A2.07.control.o3.1","Îl trezesc pe copil."],
    ["G.A2.07.control.o3.2","Mă întâlnesc cu Irina."],
    ["G.A2.07.retention.o1.1","se"],
    ["G.A2.07.retention.o2.1","Nu se"],
    ["G.A2.07.retention.o3.1","Se trezește"],
    ["G.A2.08.control.o1.1","Noi am vizitat muzeul."],
    ["G.A2.08.control.o1.2","Voi ați citit anunțul."],
    ["G.A2.08.control.o2.1","Am spus adevărul."],
    ["G.A2.08.control.o2.2","Ați scris un mesaj."],
    ["G.A2.08.control.o3.1","Nu au răspuns ieri."],
    ["G.A2.08.control.o3.2","Unde a lucrat Dan?"],
    ["G.A2.08.retention.lectura-aplicata","am"],
    ["G.A2.08.retention.o3.1","Nu am"],
    ["G.A2.09.control.o1.1","Cheile? Le-am adus."],
    ["G.A2.09.control.o1.2","Cartea? Am citit-o."],
    ["G.A2.09.control.o2.1","Noi ne-am întâlnit ieri."],
    ["G.A2.09.control.o3.1","Scrisorile? Nu le-am primit."],
    ["G.A2.09.control.o3.2","De ce s-a oprit trenul?"],
    ["G.A2.09.control.o3.scris","Nu mi-ai scris."],
    ["G.A2.09.retention.lectura-aplicata","Am găsit-o."],
    ["G.A2.09.retention.o1.1","L-am"],
    ["G.A2.09.retention.o3.1","Nu ne-am"],
    ["G.A2.10.control.o2.1","În copilărie locuiam la țară."],
    ["G.A2.10.control.o3.2","Dormeam când a început furtuna."],
    ["G.A2.11.control.o2.1","Noi vom verifica adresa."],
    ["G.A2.11.control.o2.2","Voi veți afla rezultatul."],
    ["G.A2.11.retention.o2.1","vor"],
    ["G.A2.11.retention.o3.1","au să"],
    ["G.A2.12.control.o1.1","Putem să intrăm."],
    ["G.A2.12.control.o1.2","Vreau să citiți."],
    ["G.A2.12.control.o2.1","Vrem să fim punctuali."],
    ["G.A2.12.control.o2.2","Trebuie să aveți răbdare."],
    ["G.A2.12.control.o3.2","Prefer să nu răspund acum."],
    ["G.A2.12.o3.recovery","nu"],
    ["G.A2.12.retention.o3.1","nu greșească"],
    ["G.A2.13.control.o2.2","Nu te grăbi!"],
    ["G.A2.13.control.o3.1","Nu închideți fereastra!"],
    ["G.A2.13.o2.recovery","intra"],
    ["G.A2.13.retention.lectura-aplicata","veni"],
    ["G.A2.13.retention.o1.1","Deschide"],
    ["G.A2.14.control.o1.1","Vă rog să confirmați ora."],
    ["G.A2.14.control.o2.1","Aș dori o confirmare."],
    ["G.A2.14.control.o2.2","Vă rog să trimiteți formularul."],
    ["G.A2.14.control.o3.2","Putem schimba ora, vă rog?"],
    ["G.A2.14.retention.o1.1","Poți"],
    ["G.A2.14.retention.o2.1","anulez"],
    ["G.A2.14.retention.o3.1","Pot"],
    ["G.A2.15.control.o3.1","Mai avem puțin timp."],
    ["G.A2.15.control.o3.2","În sală sunt puține scaune."],
    ["G.A2.15.o2.recovery","de"],
    ["G.A2.15.retention.o1.1","Câte"],
    ["G.A2.15.retention.o2.1","de"],
    ["G.A2.16.control.o1.1","Nimeni nu a venit."],
    ["G.A2.16.control.o1.2","Nu am înțeles nimic."],
    ["G.A2.16.control.o2.1","Ai găsit ceva?"],
    ["G.A2.16.control.o2.2","Cuiva îi trebuie un pix."],
    ["G.A2.16.control.o3.1","Nu mai locuiesc aici; m-am mutat."],
    ["G.A2.16.control.o3.2","Nu este niciun loc liber."],
    ["G.A2.16.retention.o1.1","niciodată"],
    ["G.A2.16.retention.o2.1","nimănui"],
    ["G.A2.16.retention.o3.1","Încă nu"],
    ["G.A2.17.control.o1.2","Cartea este pe masă."],
    ["G.A2.17.control.o2.2","Primesc un mesaj de la Ana."],
    ["G.A2.17.control.o3.1","Mașina este în spatele casei."],
    ["G.A2.17.control.o3.2","Intrarea este lângă stație."],
    ["G.A2.18.control.o1.1","Ai nevoie de timp?"],
    ["G.A2.18.control.o1.2","Totul depinde de vreme."],
    ["G.A2.18.control.o2.1","Particip la curs."],
    ["G.A2.18.control.o3.1","Îl ajut pe Dan."],
    ["G.A2.18.retention.o1.1","de"],
    ["G.A2.19.control.o2.1","Pantofii pe care îi port sunt comozi."],
    ["G.A2.19.retention.lectura-aplicata","o"],
    ["G.A2.19.retention.o1.1","care"],
    ["G.A2.19.retention.o2.1","îl"],
    ["G.A2.20.control.o1.1","Te rog să aștepți."],
    ["G.A2.20.control.o1.2","Cred că magazinul este deschis."],
    ["G.A2.20.control.o3.2","Spune-mi când începe cursul."],
    ["G.A2.20.retention.o1.1","să"],
    ["G.A2.21.control.o1.1","După aceea am sunat acasă."],
    ["G.A2.21.control.o3.1","Era frig, așa că am intrat."],
    ["G.A2.21.control.o3.2","Am trimis cererea și am primit o confirmare."],
    ["G.A2.21.retention.o1.1","În cele din urmă"],
    ["G.A2.21.retention.o2.1","de"],
    ["G.A2.21.retention.o3.1","Lucram"],
    ["G.A2.22.control.o1.1","Hotelul este mai aproape decât gara."],
    ["G.A2.22.control.o1.2","Geanta este mai ușoară decât valiza."],
    ["G.A2.22.control.o3.1","Acestea sunt cele mai ieftine bilete."],
    ["G.A2.22.o1.recovery","decât"],
    ["G.A2.22.retention.lectura-aplicata","de"],
    ["G.A2.22.retention.o1.1","mai rapid"],
    ["G.A2.22.retention.o2.1","de"],
    ["G.A2.22.retention.o3.1","cea"],
    ["G.A2.23.control.o1.1","De când înveți româna?"],
    ["G.A2.23.control.o2.1","Sunt liber până la prânz."],
    ["G.A2.23.control.o2.2","Trenul pleacă peste o oră."],
    ["G.A2.23.control.o3.1","Deja am plătit; am bonul."],
    ["G.A2.23.control.o3.2","Am lucrat timp de trei ore."],
    ["G.A2.23.retention.o1.1","de"],
    ["G.A2.23.retention.o2.1","la"],
    ["G.A2.24.control.o2.1","Băieții sunt obosiți."],
    ["G.A2.24.control.o2.2","Maria este îngrijorată."],
    ["G.A2.24.control.o3.1","Ne este dor de casă."],
    ["G.A2.24.control.o3.2","Sunt surprins de rezultat."],
    ["G.A2.24.retention.o1.1","Vă"],
    ["G.A2.24.retention.o2.1","trist"],
    ["G.A2.25.control.o1.1","Lampa nu funcționează."],
    ["G.A2.25.control.o1.2","Ușa nu se închide."],
    ["G.A2.25.control.o2.1","Am citit instrucțiunile."],
    ["G.A2.25.control.o2.2","Am încercat altă priză."],
    ["G.A2.25.control.o3.1","Vă rog să trimiteți un mesaj."],
    ["G.A2.25.control.o3.2","Ce document trebuie să aduc?"],
    ["G.A2.25.o1.recovery","aprinde"],
    ["G.A2.25.retention.o1.1","sunt"],
    ["G.A2.25.retention.o2.1","notat"],
    ["G.A2.25.retention.o3.1","explicați"],
    ["G.A2.26.control.o1.1","Aș dori să confirm numărul de persoane."],
    ["G.A2.26.control.o1.2","Vreau să verific peronul."],
    ["G.A2.26.control.o2.1","Săptămâna trecută am cumpărat biletele."],
    ["G.A2.26.control.o2.2","Acum camera nu este liberă."],
    ["G.A2.26.control.o3.1","Dacă este posibil, aleg camera liniștită."],
    ["G.A2.26.control.o3.2","Vă rog să confirmați rezervarea pentru marți."],
    ["G.A2.26.o1.recovery","peronul"],
    ["G.A2.26.o2.recovery","autobuzul"],
    ["G.A2.26.retention.o2.1","o să ajung"],
    ["G.A2.26.retention.o3.1","de"],
    ["G.A2.27.control.o1.2","Îl doare spatele."],
    ["G.A2.27.control.o2.1","Încă mă doare."],
    ["G.A2.27.control.o3.1","Puteți să repetați, vă rog?"],
    ["G.A2.27.control.o3.2","Nu știu dacă pot veni marți."],
    ["G.A2.27.retention.lectura-aplicata","dor"],
    ["G.A2.27.retention.o1.1","dor"],
    ["G.A2.27.retention.o3.1","scrieți"],
    ["G.A2.28.control.o1.1","Vă mulțumesc pentru răspuns."],
    ["G.A2.28.control.o1.2","Mă interesează programul școlii."],
    ["G.A2.28.control.o2.1","Nu știu dacă formularul este complet."],
    ["G.A2.28.control.o2.2","Luni am completat formularul."],
    ["G.A2.28.control.o3.1","Vă rog să explicați acest câmp."],
    ["G.A2.28.control.o3.2","Nu știu când pot ridica documentul."],
    ["G.A2.28.o2.recovery","V"],
    ["G.A2.28.o3.recovery","confirmați"],
    ["G.A2.28.retention.lectura-aplicata","primit"],
    ["G.A2.28.retention.o2.1","Deja"],
    ["G.A2.28.retention.o3.1","trimiteți"],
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
    // Original first answers used by the seeded histories for B2.01–B2.16.
    ['G.B2.01.control.06', 'primise'],
    ['G.B2.01.control.08', 'uitase'],
    ['G.B2.01.retention.01', 'locuiseră'],
    ['G.B2.01.retention.03', 'știuserăm'],
    ['G.B2.01.retention.05', 'aterizase'],
    ['G.B2.02.retention.04', 'aș fi verificat'],
    ['G.B2.03.control.03', 'să nu fi primit'],
    ['G.B2.03.control.08', 'ar fi demisionat'],
    ['G.B2.03.control.10', 'să'],
    ['G.B2.03.retention.06', 'că'],
    ['G.B2.04.retention.03', 'am decis'],
    ['G.B2.05.retention.07', 'Nu mi le descrie.'],
    ['G.B2.06.retention.06', 'le-a restituit-o'],
    ['G.B2.07.control.02', 'Nu mi-o spune'],
    ['G.B2.07.control.03', 'Dați-ni-l'],
    ['G.B2.07.control.08', 'Nu i-l înapoia'],
    ['G.B2.07.o3.recovery', 'mi le'],
    ['G.B2.08.control.01', 'asociației'],
    ['G.B2.08.control.03', 'unei profesoare'],
    ['G.B2.08.control.04', 'unor întrebări'],
    ['G.B2.08.control.06', 'acestor colege'],
    ['G.B2.08.control.07', 'comisiei'],
    ['G.B2.08.control.08', 'unei vecine'],
    ['G.B2.08.retention.01', 'colegului acestuia'],
    ['G.B2.08.retention.02', 'acestei persoane'],
    ['G.B2.08.retention.03', 'firmelor'],
    ['G.B2.08.control.09', 'unui cercetător'],
    ['G.B2.09.control.11', 'căruia'],
    ['G.B2.09.retention.07', 'în a cărui bibliotecă'],
    ['G.B2.10.control.02', 'comisiei'],
    ['G.B2.10.control.04', 'propunerii'],
    ['G.B2.10.retention.06', 'noii directoare'],
    ['G.B2.10.retention.07', 'tuturor dificultăților'],
    ['G.B2.11.control.02', 'a exagera'],
    ['G.B2.11.retention.02', 'de a pleca'],
    ['G.B2.12.control.10', 'încât'],
    ['G.B2.12.retention.05', 'a putea citi'],
    ['G.B2.12.o1.recovery', 'să'],
    ['G.B2.13.control.01', 'întârzierii'],
    ['G.B2.13.control.07', 'oboselii'],
    ['G.B2.13.retention.01', 'Deși'],
    ['G.B2.13.retention.03', 'riscurilor'],
    ['G.B2.13.control.09', 'chiar dacă va bate vântul'],
    ['G.B2.13.control.10', 'în ciuda obstacolelor'],
    ['G.B2.13.control.11', 'ci și'],
    ['G.B2.14.retention.06', 'să așteptăm confirmarea'],
    ['G.B2.15.control.06', 'să nu fi primit'],
    ['G.B2.15.control.09', 'să reușească'],
    ['G.B2.15.retention.06', 'să intrați'],
    ['G.B2.15.o2.recovery', 'opțiune'],
    ['G.B2.16.control.07', 'anunțați'],
    ['G.B2.16.retention.04', 'acceptate'],
    ['G.B2.16.o3.recovery', 'analizează'],
    // Original first answers used by the seeded histories for B2.17–B2.32.
    ['G.B2.17.control.11', 'de către comisie'],
    ['G.B2.17.control.nominalizare-cereri', 'scăderea numărului de cereri'],
    ['G.B2.17.retention.07', 'Echipa va verifica datele până miercuri.'],
    ['G.B2.18.control.03', 'am analizat-o'],
    ['G.B2.18.retention.06', 'Lor le-am explicat criteriul.'],
    ['G.B2.18.retention.07', 'repetați numele firmei'],
    ['G.B2.19.control.06', 'Din punctul meu de vedere'],
    ['G.B2.19.retention.05', 'că'],
    ['G.B2.19.retention.07', 'unele situații'],
    ['G.B2.20.control.05', 'că'],
    ['G.B2.20.control.11', 'ci'],
    ['G.B2.20.retention.04', 'dacă'],
    ['G.B2.20.retention.06', 'pe de altă parte'],
    ['G.B2.21.retention.05', 'Dorești să participi?'],
    ['G.B2.22.control.10', 'să verificăm adresa'],
    ['G.B2.22.control.11', 'ziua'],
    ['G.B2.23.control.09', 'Am putea livra joi'],
    ['G.B2.23.o1.recovery', 'angajament'],
    ['G.B2.23.retention.07', 'reducerea volumului'],
    ['G.B2.24.control.03', 'mesajului'],
    ['G.B2.24.control.07', 'că'],
    ['G.B2.24.control.08', 'cu stimă'],
    ['G.B2.24.retention.05', 'Coletul a ajuns joi'],
    ['G.B2.24.retention.06', 'să explicați diferența'],
    ['G.B2.25.control.10', 'unele cazuri'],
    ['G.B2.25.retention.06', 'nu în toate cazurile'],
    ['G.B2.26.control.05', 'că'],
    ['G.B2.26.retention.02', 'aceeași'],
    ['G.B2.26.retention.06', 'Ambele'],
    ['G.B2.27.control.08', 'magazin'],
    ['G.B2.27.control.10', 'în cele din urmă'],
    ['G.B2.28.control.11', 'reorganizare'],
    ['G.B2.29.control.11', 'îmi'],
    ['G.B2.29.o1.recovery', 'luăm'],
    ['G.B2.30.control.04', 'cu'],
    ['G.B2.30.control.06', 'de'],
    ['G.B2.30.control.10', '10'],
    ['G.B2.30.retention.02', 'demonstrează'],
    ['G.B2.30.retention.06', '50%'],
    ['G.B2.30.retention.07', 'de'],
    ['G.B2.31.control.02', 'ci'],
    ['G.B2.31.retention.06', 'l-aș recomanda'],
    ['G.B2.32.control.07', 'să mi-l trimiteți'],
    ['G.B2.32.control.08', 'Nu mi-l trimiteți'],
    // Original first answers used by the seeded histories for B1.
    ['G.B1.01.control.o1.2', 'Maria citea când am intrat.'],
    ['G.B1.01.control.o2.1', 'Între 2020 și 2022 am locuit la Brașov.'],
    ['G.B1.01.control.o2.2', 'Sâmbătă am așteptat o oră, apoi am plecat.'],
    ['G.B1.01.control.o3.1', 'Dar ieri am ales cafea pentru prima dată.'],
    ['G.B1.01.control.o3.2', 'În copilărie citeam în fiecare seară.'],
    ['G.B1.01.retention.lectura-aplicata', 'așteptam'],
    ['G.B1.02.control.o2.1', 'Am așteptat până când a sosit trenul.'],
    ['G.B1.02.control.o3.2', 'Am intrat. După aceea, am completat formularul.'],
    ['G.B1.02.retention.o3.1', 'La final'],
    ['G.B1.03.control.o2.1', 'Ușa bibliotecii este închisă.'],
    ['G.B1.04.control.o1.2', 'Am citit un articol al ei.'],
    ['G.B1.04.retention.o1.1', 'a'],
    ['G.B1.04.control.o3.2', 'Aceste documente sunt ale noastre.'],
    ['G.B1.05.control.o1.1', 'Cartea pe care o recomand este utilă.'],
    ['G.B1.05.control.o2.2', 'Proiectul la care lucrez este nou.'],
    ['G.B1.05.control.o3.1', 'Colega căreia îi răspund este aici.'],
    ['G.B1.05.control.o3.2', 'Sala unde ne întâlnim este la etaj.'],
    ['G.B1.06.control.o1.2', 'Îl ascult pe profesor.'],
    ['G.B1.06.control.o2.1', 'O așteptăm pe ea.'],
    ['G.B1.06.retention.lectura-aplicata', 'îi'],
    ['G.B1.07.control.o1.1', 'Eu vă explic problema.'],
    ['G.B1.07.control.o1.2', 'Ei ne aduc materialele.'],
    ['G.B1.07.control.o3.1', 'Tu îți verifici telefonul.'],
    ['G.B1.07.control.o3.2', 'Copiii își pregătesc ghiozdanele.'],
    ['G.B1.08.control.o1.1', 'Documentele? Le-am trimis.'],
    ['G.B1.08.control.o2.1', 'Biletul? Prefer să nu-l pierd.'],
    ['G.B1.08.control.o3.2', 'Telefonul? Nu-l folosi!'],
    ['G.B1.08.retention.o3.1', 'Adu-le'],
    ['G.B1.09.control.o1.1', 'Noi am discuta mâine.'],
    ['G.B1.09.control.o1.2', 'Voi ați accepta propunerea.'],
    ['G.B1.09.control.o2.1', 'Ai avea timp mâine?'],
    ['G.B1.09.control.o2.2', 'Aș face o copie.'],
    ['G.B1.09.control.o3.1', 'Am putea încerca alt traseu.'],
    ['G.B1.09.control.o3.2', 'Aș vrea să întreb ceva.'],
    ['G.B1.09.o3.recovery', 'cerere'],
    ['G.B1.09.retention.lectura-aplicata', 'aș'],
    ['G.B1.10.control.o1.2', 'Dacă primim răspunsul, vă anunțăm.'],
    ['G.B1.10.control.o2.2', 'Dacă ați avea o hartă, ați găsi locul.'],
    ['G.B1.10.control.o3.1', 'Întreb dacă pot modifica data.'],
    ['G.B1.10.control.o3.2', 'Dacă nu ai bilet, cumpără unul.'],
    ['G.B1.10.retention.lectura-aplicata', 'am'],
    ['G.B1.10.o3.recovery', 'întrebare'],
    ['G.B1.11.control.o1.1', 'Documentele sunt verificate.'],
    ['G.B1.11.control.o2.1', 'Camerele au fost curățate ieri.'],
    ['G.B1.11.control.o3.1', 'Mesajul a fost trimis de coordonator.'],
    ['G.B1.11.control.o3.2', 'Camera este curățată de către personal.'],
    ['G.B1.11.retention.o1.1', 'cumpărate'],
    ['G.B1.11.retention.o2.1', 'vor fi'],
    ['G.B1.12.control.o1.1', 'Se caută un coleg nou.'],
    ['G.B1.12.control.o1.2', 'Se închiriază camere.'],
    ['G.B1.12.control.o2.1', 'Nu se fumează înăuntru.'],
    ['G.B1.12.control.o2.2', 'Se vorbește românește la curs.'],
    ['G.B1.12.control.o3.1', 'Ușa se închide automat.'],
    ['G.B1.12.control.o3.2', 'Colega se pregătește pentru curs.'],
    ['G.B1.12.o3.recovery', 'reciproc'],
    ['G.B1.12.retention.o1.1', 'verifică'],
    ['G.B1.13.control.o1.1', 'Ea are de completat trei formulare.'],
    ['G.B1.13.control.o1.2', 'Mai aveți de verificat două numere.'],
    ['G.B1.13.retention.o1.1', 'reparat'],
    ['G.B1.13.retention.o2.1', 'trimise'],
    ['G.B1.13.control.o2.1', 'Camera este curățată deja.'],
    ['G.B1.13.control.o2.2', 'Sunt două scrisori de trimis.'],
    ['G.B1.13.control.o3.1', 'Nu avem nimic de adăugat.'],
    ['G.B1.13.control.o3.2', 'Este ușor de folosit.'],
    ['G.B1.13.retention.lectura-aplicata', 'de'],
    ['G.B1.13.o2.recovery', 'rezultat'],
    ['G.B1.14.o2.recovery', 'Lia'],
    ['G.B1.15.control.o1.1', 'Nu am înțeles cum se completează.'],
    ['G.B1.15.control.o2.2', 'Nu am auzit pe cine ai invitat.'],
    ['G.B1.15.control.o3.1', 'Verific câți participanți vin.'],
    ['G.B1.15.control.o3.2', 'Nu am înțeles de când este valabil permisul.'],
    ['G.B1.16.control.o1.1', 'Maria spune: „Sunt acasă.” Maria spune că este acasă.'],
    ['G.B1.16.control.o1.2', 'Noi spunem: „Avem timp.” Noi spunem că avem timp.'],
    ['G.B1.16.control.o2.1', 'Ne-a rugat să trimitem actele.'],
    ['G.B1.16.control.o2.2', 'A explicat că trenul are întârziere.'],
    ['G.B1.16.o2.recovery', 'să'],
    ['G.B1.17.control.o1.1', 'Am ales trenul pentru că este mai rapid.'],
    ['G.B1.17.control.o1.2', 'Nu am răspuns fiindcă lucram.'],
    ['G.B1.17.control.o2.1', 'Am învățat datorită profesoarei.'],
    ['G.B1.17.control.o2.2', 'Nu am dormit din cauza zgomotului.'],
    ['G.B1.17.control.o3.1', 'Am luat un taxi pentru că întârziam.'],
    ['G.B1.17.control.o3.2', 'Cursul era plin, așa că am ales altă grupă.'],
    ['G.B1.18.control.o1.1', 'Lucrăm împreună ca să terminăm.'],
    ['G.B1.18.control.o1.2', 'Vă dau exemple ca să vedeți diferența.'],
    ['G.B1.18.control.o2.2', 'Învăț pentru a putea lucra aici.'],
    ['G.B1.18.retention.o2.1', 'afla'],
    ['G.B1.18.control.o3.2', 'Nu mai erau locuri, așa că am ales alt tren.'],
    ['G.B1.19.control.o2.2', 'Nu era ușor. Totuși, am terminat.'],
    ['G.B1.19.control.o3.1', 'În ciuda întârzierii, am ajuns la timp.'],
    ['G.B1.19.retention.o3.1', 'zgomotului'],
    ['G.B1.20.control.o1.1', 'În al doilea rând, stația este aproape.'],
    ['G.B1.20.control.o1.2', 'Pe de altă parte, drumul durează mai mult.'],
    ['G.B1.20.control.o2.1', 'Am citit trei articole. Acestea descriu aceeași problemă.'],
    ['G.B1.20.control.o2.2', 'Am făcut un plan. Acesta are trei etape.'],
    ['G.B1.20.control.o3.2', 'Prețul este mare. Totuși, oferta merită analizată.'],
    ['G.B1.21.control.o1.1', 'Nu sunt de acord cu această concluzie.'],
    ['G.B1.21.control.o1.2', 'Mi se pare că drumul este prea lung.'],
    ['G.B1.21.retention.o1.1', 'de'],
    ['G.B1.21.control.o2.1', 'Ați putea compara prețurile.'],
    ['G.B1.21.control.o2.2', 'Ar trebui să citiți condițiile.'],
    ['G.B1.21.control.o3.1', 'Sunt de acord cu scopul, dar nu cu metoda.'],
    ['G.B1.21.control.o3.2', 'Planul este simplu. Totuși, lipsește un termen.'],
    ['G.B1.22.control.o1.1', 'Puteți să confirmați ora?'],
    ['G.B1.22.control.o1.2', 'Îți mulțumesc pentru ajutor.'],
    ['G.B1.22.control.o3.1', 'Ne vedem curând!'],
    ['G.B1.22.control.o3.2', 'Aștept răspunsul dumneavoastră.'],
    ['G.B1.23.control.o1.2', 'Înscrierea la curs începe luni.'],
    ['G.B1.23.retention.lectura-aplicata', 'proiectelor'],
    ['G.B1.23.control.o2.1', 'Activitatea este bine organizată.'],
    ['G.B1.23.control.o2.2', 'Proiectele sunt bine organizate.'],
    ['G.B1.23.control.o3.1', 'Explicația este clară.'],
    ['G.B1.23.control.o3.2', 'Trebuie să explicăm diferența.'],
    ['G.B1.24.control.o1.2', 'Trebuie să dăm un răspuns.'],
    ['G.B1.24.control.o2.2', 'Mă bazez pe aceste date.'],
    ['G.B1.24.retention.o2.1', 'pe'],
    ['G.B1.24.control.o3.2', 'Acest capitol face parte din manual.'],
    ['G.B1.25.control.o1.1', 'Puteți să explicați diferența?'],
    ['G.B1.25.control.o1.2', 'Legătura s-a întrerupt.'],
    ['G.B1.25.control.o2.1', 'Puteți scrie adresa, vă rog?'],
    ['G.B1.25.control.o2.2', 'Este marți, nu miercuri, corect?'],
    ['G.B1.25.control.o3.1', 'M-am exprimat greșit.'],
    ['G.B1.25.control.o3.2', 'Nu asta am vrut să spun.'],
    ['G.B1.25.o1.recovery', 'sunet'],
    ['G.B1.26.control.o1.1', 'Este un document pe care îl primești după plată.'],
    ['G.B1.26.control.o1.2', 'Este un aparat care încălzește apa.'],
    ['G.B1.26.control.o2.1', 'Se folosește pentru a încărca telefonul.'],
    ['G.B1.26.control.o2.2', 'Este util pentru a păstra documente.'],
    ['G.B1.26.control.o3.2', 'Maria cere o confirmare scrisă.'],
    ['G.B1.27.control.o1.1', 'În text se precizează că este nevoie de o copie.'],
    ['G.B1.27.control.o1.2', 'Potrivit programului, biroul se închide la șase.'],
    ['G.B1.27.control.o2.1', 'Mi se pare că explicația este clară.'],
    ['G.B1.27.control.o2.2', 'Am văzut doar versiunea scurtă.'],
    ['G.B1.27.control.o3.1', 'Textul nu menționează programul de sâmbătă.'],
    ['G.B1.27.control.o3.2', 'Trebuie să verific data publicării.'],
    ['G.B1.28.control.o1.1', 'Marți am verificat toate datele.'],
    ['G.B1.28.control.o1.2', 'Era liniște când am început.'],
    ['G.B1.28.control.o2.1', 'Am întrebat ca să înțeleg cerința.'],
    ['G.B1.28.control.o2.2', 'Nu am primit răspuns, așa că am trimis o întrebare.'],
    ['G.B1.28.control.o3.1', 'Puteți preciza ce etapă vă interesează?'],
    ['G.B1.28.control.o3.2', 'Din câte știu, termenul este vineri.'],
    ['G.B1.28.retention.lectura-aplicata', 'Am trimis tabelul.'],
    ['G.B1.28.o2.recovery', 'Propunem'],
    ["G.A1.02.control.04","treizeci"],
    ["G.A1.08.control.06","aceste cărți"],
    ["G.A1.15.control.05","trei"],
    ["G.A1.20.retention.lectura-aplicata","venim"],
    ["G.A2.04.control.o3.2","O întreb pe vecină."],
    ["G.A2.06.control.o2.2","Calculatorul este al tău."],
    ["G.A2.10.control.o1.1","Noi aveam mult timp."],
    ["G.A2.11.control.o3.1","Noi avem să discutăm."],
    ["G.A2.12.control.o3.1","Vă rog să nu fumați."],
    ["G.A2.15.control.o2.2","Ia un litru de lapte."],
    ["G.A2.18.control.o2.2","Mă întâlnesc cu vecina."],
    ["G.A2.19.control.o2.2","Camera pe care o aleg are balcon."],
    ["G.A2.20.control.o2.1","Întreb dacă mai sunt bilete."],
    ["G.A2.20.control.o2.2","Dacă termini devreme, vino."],
    ["G.A2.20.control.o3.1","Nu vin pentru că am o programare."],
    ["G.A2.21.control.o1.2","Înainte de plecare am luat apă."],
    ["G.A2.22.control.o2.1","Este foarte frumos, îmi place mult."],
    ["G.A2.22.control.o2.2","Avem prea puțin timp; nu terminăm."],
    ["G.B1.01.control.o1.1","Ploua când am ajuns la gară."],
    ["G.B1.02.control.o3.1","Eu am cumpărat biletele. Între timp, Dan căuta hotelul."],
    ["G.B1.03.retention.o1.1","clădiri"],
    ["G.B1.04.control.o3.1","Acesta este cel mai simplu plan."],
    ["G.B1.08.control.o2.2","Mesajul? Pot să îl trimit."],
    ["G.B1.10.control.o1.1","Dacă este liberă camera, o aleg."],
    ["G.B1.12.retention.o2.1","merge"],
    ["G.B1.14.control.o2.1","În timp ce Ana deschidea aplicația"],
    ["G.B1.14.control.o3.1","Fiind frig, am intrat: am intrat pentru că era frig."],
    ["G.B1.14.retention.lectura-aplicata","citeam"],
    ["G.B1.15.control.o1.2","Vreau să aflu dacă mai sunt locuri."],
    ["G.B1.16.control.o3.2","Dan spune aici „Aici lucrez”. Tot aici relatăm: spune că aici lucrează."],
    ["G.B1.18.control.o2.1","Verific pentru a evita greșelile."],
    ["G.B1.18.control.o3.1","Textul era atât de clar, încât l-am înțeles imediat."],
    ["G.B1.19.control.o1.2","Deși camera este mică, este comodă."],
    ["G.B1.19.control.o2.1","Trenul este rapid. În schimb, autobuzul este ieftin."],
    ["G.B1.19.control.o3.2","Deși eram obosit, am răspuns."],
    ["G.B1.22.control.o2.1","V-aș ruga să precizați ora."],
    ["G.B1.22.control.o2.2","Ați putea trimite lista completă?"],
    ["G.B1.24.control.o3.1","Noi luăm parte la discuție."],
    ["G.B1.28.retention.o2.1","confirmăm"],
    ["G.B2.03.control.01","să fi plecat"],
    ["G.B2.04.control.06","a deschis"],
    ["G.B2.07.control.05","Nu ni le trimiteți"],
    ["G.B2.07.control.11","Puteți să mi-o arătați?"],
    ["G.B2.11.control.10","ușa"],
    ["G.B2.12.control.06","să înțelegem"],
    ["G.B2.14.control.06","să verificăm"],
    ["G.B2.15.control.10","nu este necesar să plecați"],
    ["G.B2.15.retention.03","să păstrați"],
    ["G.B2.16.control.03","comunicate"],
    ["G.B2.22.control.06","să clarificați"],
    ["G.B2.22.control.07","să presupun"],
    ["G.B2.22.control.09","Vreți să spuneți că schimbăm ora?"],
    ["G.B2.26.retention.01","Pe baza ambelor texte"],
    ['G.B2.15.control.03', 'să completați'],
    ['G.B2.17.control.03', 'Organizarea'],
    ['G.B2.21.practice.04', 'Stimate domn'],
    ['G.B2.21.practice.12', 'Stimate domn'],
  ]);
  // Keep the original inputs for the two rewritten B1 recovery tasks.
  historicalKeys.set('G.B1.20.o2.recovery', 'ceea ce');
  historicalKeys.set('G.B1.26.o3.recovery', 'raportului');
  // Practice order before "Chiar dacă" was also accepted for factual concessions.
  const b213Order = '01 02 03 04 09 05 06 07 08 10 11 12 13 14 15 16 17 18 19 20'.split(' ');
  const historicalCatalog = {
    ...catalog,
    studyChapters: new Map([...catalog.studyChapters!].filter(([, chapter]) => chapter.exercises.some(item => (item.sinceSchedulePolicy ?? 1) < 5)).map(([id, chapter]) => {
      // The seeded generator indexes the entire bank. Later additions must
      // not shift the original positions or change the practice revision.
      const original = chapter.exercises.filter(item => (item.sinceSchedulePolicy ?? 1) < 5 && importAnswerKey(chapter, item, 4) !== null);
      // Reproduce the original practice positions when generating historical inputs.
      const historicalPractice = id === 'G.B2.15' || id === 'G.B2.13'
        ? original.filter(item => item.mode === 'practice')
        : [];
      if (id === 'G.B2.15') historicalPractice.sort((a, b) => a.id.localeCompare(b.id));
      if (id === 'G.B2.13') {
        historicalPractice.sort((a, b) => b213Order.indexOf(a.id.slice(-2)) - b213Order.indexOf(b.id.slice(-2)));
      }
      let practiceIndex = 0;
      const exercises = original.map(current => {
        const item = historicalPractice.length && current.mode === 'practice'
          ? historicalPractice[practiceIndex++]
          : current;
        const firstKey = historicalKeys.get(item.id);
        return firstKey === undefined ? item : {...item, answers: [firstKey, ...item.answers]};
      });
      return [id, {...chapter, exercises}];
    })),
  };
  // An answer shown the evening before still counted as help the next morning: the window was exactly 24 hours.
  const helpedNextDay = new Set(['1a42be88f50699d41c9444913e9d42c8', '76b892a4ce66287fd5f26e2820ac72ba']);
  for (const {size, seed, hash} of cases) {
    const {events, rejections} = generate(size, seed, undefined, historicalCatalog);
    assert.deepEqual(rejections, {});
    const unversioned: LearningEvent[] = events.map(event => {
      const payload = {...event.payload};
      delete payload.rules;
      delete payload.schedulePolicy;
      delete payload.exposurePolicy;
      delete payload.explicitHelp;
      if (helpedNextDay.has(event.id)) payload.assisted = true;
      if (event.type === 'study') {
        delete payload.canonical;
        // The generator never requested training. Policy 5 adds this stamp
        // during live validation of exercises still active in the old bank.
        if (payload.intent !== undefined) {
          assert.equal(payload.intent, 'training');
          assert.ok(typeof payload.exerciseId === 'string' && isRetiredExercise(payload.exerciseId));
          delete payload.intent;
        }
      }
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
  assert.equal(Object.hasOwn(snapshot.events[0].payload, 'rules'), false);
  // The published key did not require a capital letter.
  assert.equal(snapshot.study[0].status, 'correct');
  assert.equal(snapshot.study[0].canonical, 'Bună, Ștefan!');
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
  assert.equal(imported.events[0].payload.rules, 2);
  // Local rules 2–4 share the pre-stage-3 key, which requires «îl».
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
  assert.equal(imported.events[0].payload.rules, 3);
  assert.equal(imported.study[0].status, 'incorrect');
});

test('rules-3 control keeps its stored accuracy on replay and uses the base keys on import', async () => {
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
  assert.equal(imported.events[1].payload.rules, 3);
  assert.equal(imported.study.find(item => item.id === receipt.id)?.status, 'correct');
  const newProgress = objectiveProgress(chapter, imported.study).find(item => item.id === exercise.objectiveId)!;
  assert.equal(newProgress.evidence.length, 2);
  assert.equal(newProgress.accuracy, 1);
  assert.equal(newProgress.independent, true);
});
