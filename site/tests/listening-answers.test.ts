import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {gradeDeepAnswer, listeningReceiptSummary} from '../lib/course/deep-engine.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {listeningAnswerKey, listeningCoverageGaps, listeningFormatHint} from '../lib/course/listening-answers.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import {createLearningSync} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const chapterId = 'G.B2.01';
const questions = catalog.studyChapters!.get(chapterId)!.listening.questions;
const full = 'Registrul era în sala de ședințe.';
const negative = 'Registrul nu era în sala de ședințe.';
const question = {
  prompt: 'Unde era registrul?', answers: ['în sala de ședințe'],
  frames: ['Registrul era {}.'], explanation: '',
};

test('listening accepts only the key or a complete authored sentence', () => {
  const key = listeningAnswerKey(question);
  for (const answer of [question.answers[0], full, full.slice(0, -1), full.toUpperCase()]) {
    assert.equal(gradeDeepAnswer(answer, key).status, 'correct');
  }
  assert.equal(gradeDeepAnswer('Registrul era in sala de sedinte.', key).status, 'spelling');
  for (const answer of [negative, 'Dosarul era în sala de ședințe.', 'Registrul era în birou, nu în sala de ședințe.']) {
    assert.equal(gradeDeepAnswer(answer, key).status, 'incorrect');
  }
  const legacy = listeningAnswerKey({answers: question.answers});
  assert.equal(gradeDeepAnswer(full, legacy).status, 'incorrect');
  assert.equal(gradeDeepAnswer(question.answers[0], legacy).status, 'correct');
});

test('stage 4 accepts natural replies from the recordings without duplicated nouns or prepositions', () => {
  const replies: [string, number, string][] = [
    ['A2.29', 1, 'Am cumpărat mere și pere de la a doua tarabă de lângă intrare.'],
    ['A2.29', 2, 'Pentru fiecare copil am luat câte două mere.'],
    ['B1.29', 2, 'De data aceasta desenăm lângă lac, nu lângă pod.'],
    ['B1.29', 4, 'Seara le trimit o fotografie celor care îmi lasă adresa de e-mail.'],
    ['B1.29', 7, 'Celălalt udă florile.'],
    ['B1.29', 8, 'Le dau mănuși celor care plantează roșii.'],
    ['B2.33', 4, 'Două scaune pliante.'],
    ['B2.33', 4, 'Două scaune.'],
    ['B2.33', 5, 'Câte o oră.'],
    ['B2.33', 6, 'Taxa de închiriere va fi acoperită de post.'],
    ['B2.33', 7, 'Luni, imediat după emisiunea despre călătorii.'],
    ['B2.34', 2, 'De la bunica lui a primit un jurnal de călătorie.'],
    ['B2.34', 2, 'Băiatul a primit un jurnal de călătorie.'],
    ['B2.34', 3, 'Publicul punea mai puține întrebări.'],
    ['B2.34', 6, 'Și-a deschis o brutărie.'],
    ['B2.34', 8, 'Se va difuza duminică.'],
  ];
  const key = (chapter: string, number: number) => {
    const audio = catalog.studyChapters!.get('G.' + chapter)!.listening;
    return listeningAnswerKey([...audio.questions, ...audio.transferQuestions][number - 1]);
  };
  for (const [chapter, number, reply] of replies) {
    assert.equal(gradeDeepAnswer(reply, key(chapter, number)).status, 'correct', reply);
  }
  assert.equal(gradeDeepAnswer('Părinții vor lua două scaune pliante scaune pliante.', key('B2.33', 4)).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Am cumpărat mere și pere de la de la a doua tarabă.', key('A2.29', 1)).status, 'incorrect');
});

test('new B2 listening answers preserve case, agreement and single prepositions', () => {
  const {questions: pronouns, transferQuestions} = catalog.studyChapters!.get('G.B2.33')!.listening;
  const {questions: comparisons} = catalog.studyChapters!.get('G.B2.34')!.listening;
  const cases = [
    [pronouns[0], 'Și-au luat desenul acasă în septembrie.', 'Și-au luat desenul acasă în în septembrie.'],
    [pronouns[1], 'Pe prima pagină se vede o moară.', 'Pe prima pagină se vede moară.'],
    [pronouns[2], 'Dan le-a promis scaunele alor săi.', 'Dan le-a promis scaunele ai săi.'],
    [transferQuestions[3], 'Ascultătorii pot trimite întrebări până joi seara.', 'Ascultătorii pot trimite întrebări până până joi seara.'],
    [comparisons[0], 'Străzile duceau la port.', 'Străzile duceau spre la port.'],
    [comparisons[0], 'Străzile duceau spre port.', 'Străzile duceau spre spre port.'],
    [comparisons[3], 'Sâmbătă va fi identic numărul de participanți.', 'Sâmbătă va fi identică numărul de participanți.'],
  ] as const;
  for (const [item, correct, wrong] of cases) {
    const key = listeningAnswerKey(item);
    assert.equal(gradeDeepAnswer(correct, key).status, 'correct', correct);
    assert.equal(gradeDeepAnswer(wrong, key).status, 'incorrect', wrong);
  }
});

test('each frame expands every answer once, including sentence-initial answers', () => {
  const key = listeningAnswerKey({
    answers: ['el', 'Ion', 'el'], frames: ['{} a plecat primul.', 'Primul a plecat {}.'],
  });
  assert.deepEqual(key.answers, ['el', 'Ion', 'El a plecat primul.', 'Ion a plecat primul.',
    'Primul a plecat el.', 'Primul a plecat Ion.']);
  assert.equal(gradeDeepAnswer('El a plecat primul.', key).status, 'correct');
});

test('coverage reports every question whose answer format is not stated, whatever the key length', () => {
  const uncovered = {...question, frames: undefined};
  const long = {...uncovered, answers: ['în sala de ședințe', 'Registrul era în sala de ședințe de la etaj']};
  assert.deepEqual(listeningCoverageGaps([{id: 'test', listening: {
    questions: [question, uncovered, {...uncovered, format: 'short'}],
    transferQuestions: [long, {...long, format: 'full'}, {...uncovered, frames: []}],
  }}]), ['test.listening.questions[1] Unde era registrul?', 'test.listening.transferQuestions[0] Unde era registrul?',
    'test.listening.transferQuestions[2] Unde era registrul?']);
});

test('the sample answer after checking is a properly capitalised sentence', () => {
  const sample = (answer: string, q: {answers: string[]; frames: string[]}) => gradeDeepAnswer(answer, listeningAnswerKey(q));
  const notebook = sample('caietul colegei nu avea etichetă', {answers: ['caietul colegei'], frames: ['{} nu avea etichetă.']});
  assert.deepEqual(notebook, {status: 'correct', canonical: 'Caietul colegei nu avea etichetă.'});
  const apples = sample('Ana cere două kilograme de mere.', {answers: ['două', 'două kilograme de mere'], frames: ['Ana cere {}.']});
  assert.equal(apples.canonical, 'Ana cere două kilograme de mere.');
  const name = sample('Pe ghid îl cheamă Mihai', {answers: ['Mihai'], frames: ['Pe ghid îl cheamă {}.']});
  assert.equal(name.canonical, 'Pe ghid îl cheamă Mihai.');
});

test('typographic quotes in a frame may be typed as plain quotes', () => {
  const key = listeningAnswerKey({answers: ['Ana'], frames: ['{} spune „Sunt aici”.']});
  for (const answer of ['Ana spune „Sunt aici”.', 'Ana spune "Sunt aici".', 'ana spune "sunt aici"']) {
    assert.equal(gradeDeepAnswer(answer, key).status, 'correct', answer);
  }
});

test('each question carries its own answer-format instruction', () => {
  assert.equal(listeningFormatHint({format: 'short'}), 'Ответьте кратко по-румынски.');
  assert.equal(listeningFormatHint({frames: ['{}.']}), 'Можно ответить кратко или полным предложением.');
  assert.equal(listeningFormatHint({format: 'full'}), 'Можно ответить кратко или полным предложением.');
  assert.equal(listeningFormatHint({}), '');
});

test('G.B2.07 accepts the window as the landmark and rejects the window as the indicated object', () => {
  const [where, landmark] = catalog.studyChapters!.get('G.B2.07')!.listening.transferQuestions.slice(2, 4);
  const grade = (answer: string, q: typeof where) => gradeDeepAnswer(answer, listeningAnswerKey(q)).status;
  assert.equal(grade('Reperul este fereastra.', landmark), 'correct');
  assert.equal(grade('Regizorul a indicat masa de lângă fereastră.', landmark), 'correct');
  assert.equal(grade('Regizorul a indicat fereastra.', landmark), 'incorrect');
  assert.equal(grade('pe masa de lângă fereastră', where), 'correct');
});

function submission(answer: string): LearningEvent {
  const answers = questions.map((q, index) => index === 1 ? answer : q.answers[0]);
  return {id: 'listening-example', type: 'study', at: '2026-11-28T12:00:00.000Z',
    payload: {action: 'listening', chapterId, scenario: 'main', answers}};
}

test('G.B2.01 scores the full sentence 4/4 and the negation 3/4 in both catalogs', () => {
  for (const source of [catalog, serverCatalog()]) {
    for (const [answer, score] of [[full, 4], [negative, 3]] as const) {
      const {payload} = validateEvent(submission(answer), source, emptySnapshot());
      assert.equal(payload.total, 4);
      assert.equal(payload.score, score);
    }
  }
});

test('listening replay and display preserve old scores, import applies current rules', async () => {
  const event = validateEvent(submission(full), serverCatalog(), emptySnapshot());
  for (const rules of [1, 2, 3]) {
    const old = {...event, payload: {...event.payload, rules, score: 3}};
    const history = reduceEvents([old], catalog).study;
    for (let display = 0; display < 2; display++) {
      assert.deepEqual(listeningReceiptSummary(history, old.id), {score: 3, total: 4, assisted: false});
    }
    const sync = createLearningSync({load: async () => [], save: async events => events}, catalog);
    await sync.restore([old]);
    const {snapshot} = sync.getState();
    assert.equal(snapshot.events[0].payload.rules, GRADING_RULES);
    assert.equal(snapshot.study[0].score, 4);
  }
});

test('every listening question in the course states its answer format', async () => {
  const {deepChapters} = await import('../lib/course/deep.ts');
  assert.deepEqual(listeningCoverageGaps(deepChapters), []);
});

test('negation, another participant and contrast are rejected on every framed question', async () => {
  const {deepChapters} = await import('../lib/course/deep.ts');
  let checked = 0;
  for (const chapter of deepChapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      chapter.listening[group].forEach((question, index) => {
        if (!question.frames?.length) return;
        const key = listeningAnswerKey(question);
        const where = `${chapter.id}.${group}[${index}]`;
        for (const frame of question.frames) {
          for (const answer of question.answers) {
            const sentence = frame.replace('{}', () => answer);
            const [first, ...rest] = sentence.split(' ');
            const variants = [
              // negation inserted after the first word: "Registrul nu era …"
              /^(nu|n-)/i.test(rest[0] ?? '') ? null : [first, 'nu', ...rest].join(' '),
              // another participant in place of an authored subject
              frame.startsWith('{}') ? null : ['Altcineva', ...rest].join(' '),
              // the key inside a contrast
              `${frame.replace('{}', () => 'altceva')}, nu ${answer}`,
            ];
            for (const variant of variants) {
              if (!variant || key.answers.includes(variant)) continue;
              assert.notEqual(gradeDeepAnswer(variant, key).status, 'correct', `${where}: ${variant}`);
              checked++;
            }
          }
        }
      });
    }
  }
  assert.ok(checked > 2000, `only ${checked} negative variants checked`);
});

test('a capitalised key inside a frame is a proper noun from the recording', async () => {
  const {deepChapters} = await import('../lib/course/deep.ts');
  const problems: string[] = [];
  for (const chapter of deepChapters) {
    const script = chapter.listening.script + ' ' + chapter.listening.transferScript;
    const midSentence = new Set([...script.matchAll(/(?<![.!?:»"„]\s)(?<=\s)(\p{Lu}[\p{L}-]*)/gu)].map(match => match[1]));
    for (const group of ['questions', 'transferQuestions'] as const) {
      chapter.listening[group].forEach((question, index) => {
        for (const frame of question.frames ?? []) {
          if (frame.startsWith('{}')) continue;
          for (const answer of question.answers) {
            const word = answer.split(/[\s,]/u)[0];
            if (/^\p{Lu}/u.test(answer) && !midSentence.has(word)) problems.push(`${chapter.id}.${group}[${index}] ${answer}`);
          }
        }
      });
    }
  }
  assert.deepEqual(problems, []);
});

test('B1 audio accepts natural variants and checks both parts of the speaker’s conclusion', () => {
  const cases: [string, boolean, number, string[], string[]][] = [
    ['04', false, 4, ['lângă parc', 'oferta de lângă parc'], ['lângă lângă parc', 'de de lângă parc']],
    ['04', true, 4, ['caietul verde', 'cel verde'], ['caietul caietul verde', 'caietul roșu']],
    ['20', true, 4, ['trei părți', '3 părți', 'Raportul are trei părți.'], ['3 părți părți', 'Raportul are trei părți părți.']],
    ['22', true, 4, ['ora trei după-amiază', 'Ajung la ora trei după-amiază.'], ['la la ora trei', 'Ajung la ora ora trei după-amiază.']],
    ['20', true, 3, ['C', 'Livrările merg mai bine, dar mai sunt probleme de rezolvat.'], ['A', 'B', 'un pas înainte', 'Mai avem de lucru.']],
    ['23', false, 4, ['Nina'], ['Sorin', 'organizator']],
  ];
  for (const [id, transfer, n, valid, invalid] of cases) {
    const listening = catalog.studyChapters!.get('G.B1.' + id)!.listening;
    const key = listeningAnswerKey((transfer ? listening.transferQuestions : listening.questions)[n - 1]);
    for (const answer of valid) assert.equal(gradeDeepAnswer(answer, key).status, 'correct', answer);
    for (const answer of invalid) assert.equal(gradeDeepAnswer(answer, key).status, 'incorrect', answer);
  }
});
