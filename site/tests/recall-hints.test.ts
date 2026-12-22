import assert from 'node:assert/strict';
import test from 'node:test';
import {wordMap, wordRecallMap} from '../lib/course/data.ts';
import {recallHints, recallPrompt, withShownMark} from '../lib/course/recall-hints.ts';
import lessonWords from '../content/lesson-words.json' with {type: 'json'};

const word = (id: string, ru: string, pos = '', forms = '') => ({id, word: id, ru, pos, forms});

test('an ambiguous translation gives the length and just enough letters', () => {
  const hints = recallHints([
    word('fereastră', 'окно', 'сущ. ж.', 'o fereastră; ferestre'), word('geam', 'окно; стекло', 'сущ. ср.', 'un geam'),
    word('a pregăti', 'готовить; подготавливать'), word('a prepara', 'готовить'), word('a merge', 'идти'),
    word('a se trezi', 'просыпаться'), word('bun', 'хороший'), word('ce', 'что'), word('că', 'что'),
    word('în fața', 'перед; напротив'), word('înaintea', 'перед'), word('de obicei', 'обычно'),
    word('o dovadă', 'доказательство', 'существительное', 'o dovadă; dovezi'),
  ]);
  assert.deepEqual(Object.fromEntries(hints), {
    'fereastră': 'без артикля · f…, 9 букв', geam: 'без артикля · g…, 4 буквы',
    'a pregăti': 'a preg…, 7 букв', 'a prepara': 'a prep…, 7 букв', 'a merge': 'a …', 'a se trezi': 'a se …',
    ce: 'c…, 2 буквы', 'că': 'c…, 2 буквы',
    'în fața': 'î…, 6 букв, 2 слова', 'înaintea': 'î…, 8 букв', 'de obicei': '2 слова', 'o dovadă': 'o …',
  });
});

test('nouns say whether the card holds the article', () => {
  const hint = (id: string, forms: string) => recallHints([word(id, 'слово', 'существительное', forms)]).get(id);
  assert.equal(hint('cursul', 'un curs; cursuri; cursul'), 'с артиклем');
  assert.equal(hint('stația', 'o stație; stații; stația'), 'с артиклем');
  assert.equal(hint('sare', 'ж. р.; мн. ч. săruri; с артиклем sarea'), 'без артикля');
  assert.equal(hint('bani', 'bani; banii; ед. ban'), 'без артикля');
  assert.equal(hint('opțiuni', 'o opțiune; opțiuni'), 'без артикля');
  assert.equal(hint('iunie', 'м. р.; с артиклем iunie'), undefined);
});

test('the mark shown in the hint need not be typed', () => {
  assert.equal(withShownMark('coborî', 'a c…, 6 букв'), 'a coborî');
  assert.equal(withShownMark('a coborî', 'a c…, 6 букв'), 'a coborî');
  assert.equal(withShownMark('A coborî', 'a …'), 'A coborî');
  assert.equal(withShownMark('trezi', 'a se …'), 'a se trezi');
  assert.equal(withShownMark('se trezi', 'a se …'), 'a se trezi');
  assert.equal(withShownMark('ajunge', 'a …'), 'a ajunge');
  assert.equal(withShownMark('apă', 'без артикля · a…, 3 буквы'), 'apă');
  assert.equal(withShownMark('acesta', 'a…, 6 букв'), 'acesta');
  assert.equal(withShownMark('dovadă', 'o d…, 6 букв'), 'o dovadă');
  assert.equal(withShownMark('o dovadă', 'o …'), 'o dovadă');
  assert.equal(withShownMark('', 'a …'), '');
  assert.equal(withShownMark('merge', undefined), 'merge');
});

test('the question never quotes its own answer', () => {
  assert.equal(recallPrompt({word: 'stânga', ru: 'левая сторона; налево в la stânga'}), 'левая сторона; налево в la …');
  assert.equal(recallPrompt({word: 'rar', ru: 'редко; mai rar — медленнее'}), 'редко; mai … — медленнее');
  assert.equal(recallPrompt({word: 'a juca', ru: 'играть (в игру, роль); забавляться (a se juca)'}), 'играть (в игру, роль); забавляться (a se …)');
  assert.equal(recallPrompt({word: 'al', ru: 'показатель принадлежности (al meu — мой)'}), 'показатель принадлежности (… meu — мой)');
  assert.equal(recallPrompt({word: 'masă', ru: 'стол; еда'}), 'стол; еда');
});

test('every lesson word can be asked in writing and its question hides the answer', () => {
  const plain = (text: string) => ' ' + text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}]+/gu, ' ') + ' ';
  for (const id of new Set(Object.values(lessonWords).flat())) {
    if (id.startsWith('phrase.')) continue;
    const card = wordRecallMap.get(id);
    assert.ok(card?.answers.length, id);
    assert.ok(!plain(card.prompt).includes(plain(wordMap.get(id)!.word)), `${id}: ${card.prompt}`);
  }
});
