import assert from 'node:assert/strict';
import test from 'node:test';
import { audit, detectKeys } from '../scripts/audit-practice.mjs';
import { compareIssues, violations } from '../scripts/validate-practice.mjs';

const item = {
  id: 'one', mode: 'control', kind: 'gap', objectiveId: 'obj',
  prompt: 'Вставьте слово в предложение «Eu ___ acasă».', answers: ['merg'],
};
const chapter = {
  id: 'a', level: 'A1', objectives: [{ id: 'obj', label: 'Обосновать мнение' }],
  examples: [{ ro: 'Eu merg acasă.' }], sections: [{ body: ['Eu merg acasă azi.'] }],
  exercises: [item],
};

test('ключ сохраняет диакритику и границы, выбор и перевод учитываются отдельно', () => {
  const q = { ...item, answers: ['Și eu!'], prompt: 'si eu, și eu-nsumi, deși eu' };
  assert.deepEqual(detectKeys(q), {});
  assert.deepEqual(detectKeys({ ...q, kind: 'choice', translation: 'ȘI   eu.' }), {
    keyInPrompt: 'translation → și eu', keyChoice: 'translation → și eu',
  });
  assert.deepEqual(violations([{ exercises: [{ ...q, translation: 'Și eu' }] }], {}), []);
});

test('прямая инструкция учитывается и при выборе, и в разрешённом задании', () => {
  for (const context of ['Используйте «merg».', 'Use merg!']) {
    const q = { ...item, kind: 'choice', context };
    assert.deepEqual(violations([{ exercises: [q] }], { one: 'извлечение' }), ['one:instruction']);
  }
  assert.throws(() => violations([], { one: ' ' }));
});

test('пример после подстановки, шаблон между главами и длина всех вариантов', () => {
  const second = { ...item, id: 'two', prompt: 'Вставьте слово в предложение «Eu merg acasă azi».',
    answers: ['merg', 'Eu merg acasă'] };
  const [first, other] = audit([chapter, { ...chapter, id: 'b', exercises: [second] }]);
  assert.deepEqual(first.matches, {
    restored: 'eu merg acasă', shortAnswer: 'merg', oneOpen: 'merg',
    template: 'вставьте слово в предложение', objectiveFit: 'Обосновать мнение',
  });
  assert.deepEqual(other.matches, {
    keyInPrompt: 'prompt → merg', keyOpen: 'prompt → merg', exampleCopy: 'eu merg acasă',
    theoryCopy: 'eu merg acasă azi', template: 'вставьте слово в предложение',
  });
  const single = audit([{ ...chapter, exercises: [item, { ...second, answers: [] }] }]);
  assert.ok(single.every(row => !('template' in row.matches)));
  assert.ok(!('shortAnswer' in single[1].matches));
});

test('новая утечка не компенсируется исправлением другой, ужесточение только удаляет', () => {
  assert.deepEqual(compareIssues(['a:keyOpen', 'a:instruction'], ['a:keyOpen', 'b:keyOpen']), {
    added: ['a:instruction'], fixed: ['b:keyOpen'], retained: ['a:keyOpen'],
  });
});

test('таблица форм проверяется по ячейкам, в том числе после подстановки в контекст', () => {
  const q = { ...item, prompt: 'Вставьте предлог.', context: 'Ia un litru ___ lapte.', answers: ['de'] };
  const source = { ...chapter, forms: [{ rows: [['Объём', 'un litru de lapte']] }], exercises: [q] };
  const [{ matches }] = audit([source]);
  assert.equal(matches.theoryCopy, 'un litru de lapte');
  assert.equal(matches.restored, 'un litru de lapte');
  assert.deepEqual(violations([source], {}), ['one:examples', 'one:theoryCopy']);
  assert.deepEqual(violations([{ ...source, forms: [{ rows: [['un litru', 'de lapte']] }] }], {}), []);
});

test('разбор ошибки и сопоставление проверяются во всех режимах контроля', () => {
  const q = { ...item, prompt: 'Întreb «că» mai sunt bilete.', answers: ['dacă'] };
  const source = { ...chapter, pitfalls: [{ right: 'Întreb dacă mai sunt bilete.' }],
    exercises: [q, { ...q, id: 'later', mode: 'retention' },
      { ...q, id: 'reserve', recovery: true, mode: 'retention' }, { ...q, id: 'practice', mode: 'practice' }] };
  assert.deepEqual(violations([source], {}), ['later:examples', 'later:theoryCopy',
    'one:examples', 'one:theoryCopy', 'reserve:examples', 'reserve:theoryCopy']);
  const comparison = { ...chapter, contrasts: [{ left: { ro: 'Întreb dacă mai sunt bilete.' } }], exercises: [q] };
  assert.equal(audit([comparison])[0].matches.restored, 'întreb dacă mai sunt bilete');
  assert.deepEqual(violations([chapter], {}), ['one:examples']);
});

test('исключение для одной формулы не скрывает следующую копию в том же задании', () => {
  const source = { ...chapter, sections: [{ key: 'depth', body: ['Mi se pare că', 'Ana e cu el.'] }],
    exercises: [{ ...item, prompt: 'Mi se pare că Ana e cu el.' }] };
  const allowed = { 'one:theoryCopy:mi se pare că': 'Формула оценки' };
  assert.deepEqual(violations([source], allowed), ['one:theoryCopy']);
  assert.deepEqual(violations([{ ...source, exercises: [{ ...item, prompt: 'Mi se pare că plouă.' }] }], allowed), []);
});
