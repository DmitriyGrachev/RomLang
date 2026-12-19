import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { romanianMap } from '../lib/course/romanian-map.ts'
import { compareStyle, violations } from '../scripts/validate-style.mjs'
import { computeWithDetails, explanationIssues, floorViolations, words } from '../scripts/explanations-metrics.mjs'

const section = (id: string, text: string, key = 'meaning') => ({
  id, sections: [{ key, title: 'Как назвать себя', body: [text] }],
})

test('долг привязан к главе, разделу и полю, ужесточение только удаляет', () => {
  const debt = 'В этой главе'
  const baseline = violations([section('old', debt)])
  assert.equal(baseline.length, 1)
  for (const chapter of [section('new', debt), section('old', debt, 'usage'), section('old', '/ə/')]) {
    const { added, kept } = compareStyle(violations([chapter]), baseline)
    assert.equal(added.length, 1)
    assert.deepEqual(kept, [])
  }
  const clean = compareStyle([], baseline)
  assert.deepEqual(clean.kept, [])
  assert.deepEqual(compareStyle(baseline, clean.kept).added, baseline)
})

test('профиль фраз проверяет каждую карточку, подсказку и ситуацию', () => {
  const clean = section('G.A0.09', 'Сравни eu/noi/voi. Как сказать «вы»?')
  assert.deepEqual(violations([clean]), [])
  const long = 'один '.repeat(13)
  const bad = violations([{
    ...clean, profile: 'phrase',
    sections: [{ key: 'meaning', title: 'Как устроена форма', body: [long, long, long, long] }],
    exercises: [{ id: 'e', hint: long, context: long, prompt: 'Сколько слогов? Вставьте только знак через пробел.' }],
  }])
  for (const code of ['heading', 'hint', 'situation', 'card', 'count', 'format', 'sign', 'address']) {
    assert.ok(bad.some((key: string) => key.endsWith('|' + code)), code)
  }
})

test('разбору нужна форма или причина, границы включительны', () => {
  const check = (n: number, phrase = true) => explanationIssues({
    answers: ['Mulțumesc!'], explanation: 'Mulțumesc ' + 'слово '.repeat(n - 1),
  }, phrase)
  assert.deepEqual(check(5), ['length'])
  assert.deepEqual(check(6), [])
  assert.deepEqual(check(20), [])
  assert.deepEqual(check(21), ['length'])
  assert.deepEqual(check(25, false), [])
  assert.deepEqual(check(26, false), ['length'])
  assert.deepEqual(explanationIssues({ explanation: 'Это наиболее подходящий ответ в такой ситуации.' }, true), ['specific'])
})

test('старое произношение не подсказывает ответ в разговоре и наоборот', () => {
  const chapter = (id: string, word: string, answer: string, profile?: string) => ({
    ...section(id, word), level: 'A0', profile,
    exercises: [{ id, answers: [answer] }],
  })
  const { missing } = computeWithDetails([
    chapter('G.A0.01', 'copac', 'pâine'),
    chapter('G.A0.09', 'pâine', 'copac', 'phrase'),
    chapter('G.A0.10', 'apă', 'pâine', 'phrase'),
  ])
  assert.deepEqual(missing, { 'G.A0.09': ['copac'], 'G.A0.01': ['paine'] })
})

test('одного сопоставления хватает разговору, барьеры повторов и лексики действуют', () => {
  const metrics = {
    profile: 'phrase', limitsWords: 0, interferenceWords: 0, distinctExampleWhy: 8,
    distinctContrastWhy: 1, repeatedWhyShare: 0, whyCopiesNote: 0, templatedExplanationShare: 0,
    templatedHintShare: 0, meanExplanationWords: 7, uncoveredExercises: 0, exercises: 16,
  }
  assert.deepEqual(floorViolations('new', metrics), [])
  assert.equal(floorViolations('new', { ...metrics, profile: undefined }).length, 3)
  assert.equal(floorViolations('new', { ...metrics, uncoveredExercises: 2, repeatedWhyShare: 1 }).length, 2)
})

test('карта ведёт к главам курса, вводные правила A1 укладываются в 40 слов', () => {
  const ids = new Set<string>()
  for (const level of ['A0', 'A1', 'A2', 'B1', 'B2']) {
    const file = new URL('../content/deep/' + level + '.json', import.meta.url)
    for (const chapter of JSON.parse(readFileSync(file, 'utf8'))) {
      ids.add(chapter.id)
      if (level === 'A1') assert.ok(words(chapter.sections[0].body[0]) <= 40, chapter.id)
    }
  }
  assert.ok(romanianMap.length >= 10 && romanianMap.length <= 12)
  for (const screen of romanianMap) {
    assert.ok(ids.has(screen.chapterId))
    assert.equal(screen.examples.length, 2)
    assert.ok(screen.examples.every(e => e.ro && e.ru))
  }
})
