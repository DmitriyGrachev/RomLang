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
