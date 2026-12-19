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

function phraseIssues(exercise: object, title = 'Приветствие') {
  return violations([{
    id: 'c', profile: 'phrase', title,
    exercises: [{ id: 'e', answers: ['Bună ziua!'], explanation: 'Bună ziua подходит для встречи с соседом.', ...exercise }],
  }])
}

test('имя из условия или аудио не заменяет форму ответа или объяснение связи', () => {
  const generic = {
    prompt: 'Ana: Salut! Поздоровайся.', audio: 'Ana: Salut!', answers: ['Bună ziua!'],
    explanation: 'Ana выбирает самый подходящий ответ из списка',
  }
  const price = {
    answers: ['zece lei'],
    explanation: 'При десяти леях название валюты идёт сразу после числа',
  }
  for (const phrase of [true, false]) {
    assert.deepEqual(explanationIssues(generic, phrase), ['specific'])
    assert.deepEqual(explanationIssues(price, phrase), [])
    assert.deepEqual(explanationIssues({ ...generic, explanation: 'Bună подходит для приветствия при встрече днём.' }, phrase), [])
  }
  assert.deepEqual(phraseIssues(generic), ['c|e|explanation|specific'])
  assert.deepEqual(phraseIssues(price), [])
})

test('вежливая реплика допустима, прямое обращение на вы запрещено', () => {
  assert.deepEqual(phraseIssues({ prompt: 'Скажи «Повторите, пожалуйста».' }), [])
  for (const prompt of ['Повторите фразу', 'Скажите «Повторите, пожалуйста».']) {
    assert.deepEqual(phraseIssues({ prompt }), ['c|e|prompt|address'])
  }
})

test('пустой разбор с «ведь» попадает в нарушения стиля', () => {
  for (const link of ['ведь', 'а значит,']) {
    const issues = phraseIssues({ answers: ['Zece lei.'], explanation: 'Это ответ на вопрос, ' + link + ' он правильный' })
    assert.deepEqual(issues, ['c|e|explanation|specific'])
  }
  const quoted = phraseIssues({ answers: ['Zece lei.'], explanation: 'Это ответ на вопрос «Cât costă?», а значит, он правильный.' })
  assert.deepEqual(quoted, ['c|e|explanation|specific'])
  assert.deepEqual(phraseIssues({ answers: ['Cobor aici.'], explanation: 'Cobor значит «я спускаюсь» или «я выхожу».' }), [])
})

test('разделитель «·» отделяет действие от ситуации только вне цитаты', () => {
  const prompt = 'Ты утром первый раз видишь нового соседа в подъезде своего дома после переезда · Поздоровайся.'
  assert.deepEqual(phraseIssues({ prompt }), ['c|e|prompt|situation'])
  assert.deepEqual(phraseIssues({ prompt: prompt.replace('утром ', '') }), [])
  const quoted = 'Найди на табло время отправления первого утреннего поезда из Бухареста по маршруту «București · Brașov».'
  assert.deepEqual(phraseIssues({ prompt: quoted }), [])
})

test('ситуация в prompt ограничена 12 словами без действия, перевод проходит общие проверки', () => {
  const prompt = 'Ты утром первый раз видишь нового соседа в подъезде своего дома после переезда. Поздоровайся.'
  assert.deepEqual(phraseIssues({ prompt }), ['c|e|prompt|situation'])
  assert.deepEqual(phraseIssues({ prompt: prompt.replace('утром ', '') }), [])
  assert.deepEqual(phraseIssues({ translation: 'В этой главе /ə/.' }), [
    'c|e|translation|boilerplate', 'c|e|translation|ipa',
  ])
})

test('ответ цифрой разрешён только в темах чисел, времени и цен', () => {
  const task = { prompt: 'Ответь цифрой', answers: ['3'], explanation: 'Trei означает три, поэтому подходит цифра 3.' }
  for (const title of ['Как сказать, что ты сейчас дома', 'Множественное число', 'Настоящее время', 'Оценка']) {
    assert.deepEqual(phraseIssues(task, title), ['c|e|prompt|digit'], title)
  }
  for (const title of ['Числа и количество', 'Который час?', 'Время', 'Цены', 'Сравнение цен', 'Сколько стоит хлеб?']) {
    assert.deepEqual(phraseIssues(task, title), [], title)
  }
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
