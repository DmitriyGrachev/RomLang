import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepExerciseMap} from '../lib/course/deep.ts';
import {gradeDeepAnswer, normalizeDeep} from '../lib/course/deep-grading.ts';

const resultMarkers = [
  'prin urmare', 'drept urmare', 'așadar', 'în consecință', 'deci',
  'ca urmare', 'astfel', 'de aceea', 'ca atare', 'din acest motiv',
];
const consecutive = ['așa că', 'astfel că', 'așa încât', 'astfel încât', 'motiv pentru care'];
const clauseMarkers = [
  ...resultMarkers, ...consecutive,
  ...resultMarkers.filter(marker => marker !== 'deci').map(marker => marker + ','),
];
const otherRelations = ['totuși', 'însă', 'de exemplu'];

function check(id: string, accepted: string[], rejected: string[]) {
  const item = deepExerciseMap.get('G.' + id);
  assert.ok(item, id);
  for (const answer of accepted) {
    assert.equal(gradeDeepAnswer(answer, item).status, 'correct', id + ' — ' + answer);
  }
  for (const answer of rejected) {
    assert.equal(gradeDeepAnswer(answer, item).status, 'incorrect', id + ' — ' + answer);
  }
  return item;
}

const results: [id: string, frame: string, markers?: string[]][] = [
  ['B1.17.practice.o3.1', '___', clauseMarkers],
  ['B1.17.practice.o3.3', 'Nu aveam numerar, ___ am plătit cu cardul.', clauseMarkers],
  ['B1.17.control.o3.2', 'Magazinul era închis, ___ am mers la piață.', clauseMarkers],
  ['B1.18.practice.o3.1', '___', clauseMarkers],
  ['B1.18.practice.o3.3', 'Am verificat, ___ acum știu.', clauseMarkers],
  ['B1.18.control.o3.2', 'S-a stricat liftul, ___ am urcat pe scări.', clauseMarkers],
  ['B1.20.practice.o1.3', '___, alegem acest traseu.'],
  ['B1.20.practice.o1.3', '___ alegem acest traseu.'],
  ['B1.20.practice.o3.3', 'Nu aveam timp. ___, am amânat vizita.'],
  ['B1.20.practice.o3.3', 'Nu aveam timp. ___ am amânat vizita.'],
  ['B1.20.retention.o3.1', '___'],
  ['B1.20.retention.lectura-aplicata', '___'],
  ['B1.28.practice.o2.2', 'Datele erau clare, ___ am continuat.', clauseMarkers],
  ['B1.28.control.o2.2', 'Nu am găsit adresa, ___ am sunat la recepție.', clauseMarkers],
  ['B1.28.control.o2.2', 'N-am găsit adresa, ___ am sunat la recepție.', clauseMarkers],
  ['B2.19.practice.04', '___'],
  ['B2.19.practice.12', '___'],
  ['B2.19.control.03', '___', [...resultMarkers, 'Din această cauză', 'Drept consecință']],
  ['B2.19.retention.04', '___'],
  ['B2.19.retention.06', '___', [...resultMarkers, 'În concluzie', 'Drept consecință']],
  ['B2.25.practice.04', '___'],
  ['B2.32.retention.04', '___'],
  ['B2.32.control.11', '___'],
];

test('consequences preserve the requested sentence, register and logical relation', () => {
  for (const [id, frame, markers = resultMarkers] of results) {
    const fill = (marker: string) => frame.replace('___', marker);
    const wrong = [...otherRelations, 'pentru că', 'ca să', 'în încheiere'];
    if (markers === clauseMarkers) wrong.push(...consecutive.map(marker => marker + ','));
    check(id, markers.map(fill), wrong.map(fill));
  }
  check('B1.20.practice.o1.3', ['În concluzie, alegem acest traseu.'], ['Așa că, alegem acest traseu.']);
  check('B1.20.practice.o3.3', ['Nu aveam timp. Așa că am amânat vizita.'], ['Nu aveam timp. Așa că, am amânat vizita.']);
  check('B1.20.retention.o1.1', ['În concluzie', 'În încheiere', 'În final'], [...resultMarkers, ...otherRelations]);
  check('B2.19.retention.04', ['În concluzie'], ['În încheiere']);
  check('B1.25.practice.o2.3', ['Deci vin la zece, corect?'], ['Așadar vin la zece, corect?']);
  check('B1.17.o3.recovery', ['așadar'], ['drept urmare']);
});

const recall: [id: string, accepted: string[], rejected: string[]][] = [
  ['A0.04.retention.02', ['gheață'], ['hartă', 'cheie', 'gh']],
  ['A0.04.retention.03', ['sud'], ['sut', 'nord']],
  ['A2.04.control.o1.1', ['O întâlnesc pe Mara.'], ['O întâlnesc la Mara.', 'O caut pe Irina.']],
  ['A2.04.control.o3.1', ['Le salut pe vecine.'], ['O salut pe vecine.', 'Le invit pe fete.']],
  ['A2.04.retention.lectura-aplicata', ['pe Irina'], ['Irina', 'pe', 'la Irina', 'cu Irina']],
  ['B2.12.retention.05', ['pentru a putea repeta', 'spre a putea repeta'], [
    'pentru a putea a repeta', 'pentru putea repeta', 'spre a putea a repeta', 'spre putea repeta',
  ]],
  ['B2.13.retention.06', ['Totuși'], ['Prin urmare', 'De exemplu']],
  ['B2.19.control.09', ['deoarece', 'pentru că', 'fiindcă', 'întrucât'], ['prin urmare', 'de exemplu']],
  ['B2.19.retention.06', resultMarkers, otherRelations],
  ['B2.20.control.10', [
    'Totuși', 'Cu toate acestea', 'Chiar și așa', 'Cu toate astea',
    'În ciuda acestui fapt', 'Chiar și în aceste condiții',
    'În pofida acestui fapt', 'Și totuși',
    'În ciuda acestui lucru', 'În pofida acestui lucru', 'Și cu toate acestea',
  ], ['Prin urmare', 'De exemplu']],
  ['B2.20.retention.05', ['în privința', 'în problema', 'în chestiunea'], ['cu privire la']],
  ['B2.20.retention.07', ['dacă'], ['deoarece', 'deși']],
  ['B2.23.control.01', ['amâna'], ['a amâna', 'amânăm']],
  ['B2.23.retention.02', ['garanta', 'asigura'], ['a garanta', 'garantăm']],
  ['B2.23.control.11', ['garanta', 'asigura'], ['a garanta', 'garantăm']],
  ['B2.24.control.09', [
    'în legătură cu', 'cu privire la', 'referitor la', 'în ceea ce privește', 'privind', 'despre', 'privitor la',
  ], ['în privința', 'în legătură']],
  ['B2.30.control.08', ['100%', '100 %', 'o sută la sută', 'sută la sută'], ['50%', '200 %']],
];

function words(value: string) {
  return ' ' + normalizeDeep(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
}

test('control and retention require recall without printing an accepted answer', () => {
  for (const [id, accepted, rejected] of recall) {
    const item = check(id, accepted, rejected);
    for (const field of [item.prompt, item.context, item.translation, item.hint]) {
      if (!field) continue;
      for (const answer of item.answers) {
        assert.ok(!words(field).includes(words(answer)), id + ' — ' + answer + ' in ' + field);
      }
    }
  }
});

test('solved transfer tasks use a different sentence from chapter examples and theory', () => {
  for (const id of [
    'G.A2.04.control.o1.1', 'G.A2.04.control.o3.1',
    'G.A2.04.retention.lectura-aplicata', 'G.B2.23.retention.02',
  ]) {
    const item = deepExerciseMap.get(id);
    const chapter = deepChapterMap.get(id.split('.').slice(0, 3).join('.'));
    assert.ok(item && chapter, id);
    const sources = [
      ...chapter.examples.map(example => example.ro),
      ...chapter.sections.flatMap(section => section.body),
    ].map(words);
    for (const answer of item.answers) {
      const sentence = item.kind === 'gap'
        ? item.prompt.split(/[.:«]/u).find(part => part.includes('___'))?.replace('___', answer)
        : answer;
      assert.ok(sentence, id);
      assert.ok(!sources.some(source => source.includes(words(sentence))), id + ' — ' + sentence);
    }
  }
});
