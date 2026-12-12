// Из site: node --experimental-strip-types docs/audits/2026-12-12-stage10/metrics.mjs [--write]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { normalizeDeep } from '../../../lib/course/deep-grading.ts'

const base = '813fdc4'
const limits = { A0: 8, A1: 24, A2: 28, B1: 28, B2: 32 }
const levels = Object.keys(limits)
const templates = [
  'Где была назначена или состоялась встреча?',
  'Во сколько была встреча?',
  'Какой предмет или материал нужно было иметь с собой?',
]

function readChapters(before) {
  return levels.flatMap(level => {
    const file = 'content/deep/' + level + '.json'
    const json = before
      ? execFileSync('git', ['show', base + ':site/' + file], { maxBuffer: 32 << 20 })
      : readFileSync(file)
    return JSON.parse(json)
  })
}

const unique = values => new Set(values).size
const count = (rows, predicate) => rows.filter(predicate).length
const frequencies = values => Object.fromEntries(
  Object.entries(Object.groupBy(values, value => value)).map(([key, group]) => [key, group.length])
)
const norm = text => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim()

function position(words, phrase) {
  const index = phrase ? (' ' + words + ' ').indexOf(' ' + phrase + ' ') : -1
  return index < 0 ? null : index === 0 ? 1 : words.slice(0, index).trim().split(' ').length + 1
}

function scenarios({ id, level, listening: l }) {
  return [
    { id, level, kind: 'О', script: l.script, questions: l.questions },
    { id, level, kind: 'П', script: l.transferScript, questions: l.transferQuestions },
  ]
}

function analyze({ id, kind, script, questions }) {
  // Считаем только произносимые слова. Однострочные монологи не имеют подписей.
  const spoken = script.includes('\n') ? script.replace(/^\p{Lu}[\p{L}-]+:[ \t]+/gmu, '') : script
  const words = norm(spoken)
  const length = words.split(' ').length
  return questions.map((q, index) => {
    const hits = q.answers.map(answer => position(words, norm(normalizeDeep(answer)))).filter(Boolean)
    const oldQuote = q.explanation.match(/индивидуальном фрагменте записи: «([^»]+)»/u)?.[1]
    const evidence = (q.evidence ?? []).map(quote => {
      const start = spoken.indexOf(quote)
      if (!quote || start < 0 || start !== spoken.lastIndexOf(quote)) return null
      const prefix = norm(spoken.slice(0, start))
      return prefix ? prefix.split(' ').length + 1 : 1
    })
    return {
      ref: id + ' ' + kind + (index + 1), kind, number: index + 1, prompt: q.prompt,
      focus: q.focus ?? 'unknown', length, evidence,
      key: hits.length ? Math.min(...hits) : null,
      cited: oldQuote ? position(words, norm(oldQuote).split(' ').slice(0, 8).join(' ')) : null,
    }
  })
}

function positions(values) {
  const found = values.filter(Boolean)
  return {
    total: values.length, le40: count(found, n => n <= 40), later: count(found, n => n > 40),
    missing: values.length - found.length,
    range: found.length ? [Math.min(...found), Math.max(...found)] : null,
  }
}

function listening(rows) {
  const quotes = rows.flatMap(r => r.evidence)
  const thirds = rows.flatMap(r => r.evidence.filter(Boolean).map(n => 1 + Math.floor(3 * (n - 1) / r.length)))
  const early = rows.map(r => r.key).filter(n => n && n <= 40)
  // Приближение §9.3 для старых вопросов. У новых учитываем начало первой опоры.
  const support = rows.map(r => {
    if (!r.evidence.length) return r.cited ?? r.key
    return r.evidence.includes(null) ? null : Math.min(...r.evidence)
  })
  return {
    uniquePrompts: unique(rows.map(r => r.prompt)),
    templates: templates.map(prompt => count(rows, r => r.prompt === prompt)),
    literal: positions(rows.map(r => r.key)),
    latestEarlyKey: early.length ? Math.max(...early) : null,
    supportEstimate: positions(support),
    focus: frequencies(rows.map(r => r.focus)),
    questionsWithEvidence: count(rows, r => r.evidence.length),
    evidence: positions(quotes), thirds: frequencies(thirds),
    oldExplanation: positions(rows.map(r => r.cited).filter(Boolean)),
  }
}

function speaking(chapters) {
  const markers = chapters.flatMap(c =>
    Array.from(c.speaking.prompt.matchAll(/напишите|перепишите|отредактируйте/giu),
      match => ({ id: c.id, verb: match[0].toLowerCase() })))
  const sets = chapters.map(c => c.speaking.followUps)
  const groups = frequencies(sets.map(set => JSON.stringify(set)))
  return {
    chapters: chapters.length, marked: [...new Set(markers.map(m => m.id))],
    markedCount: unique(markers.map(m => m.id)), verbs: frequencies(markers.map(m => m.verb)),
    followUps: sets.flat().length, uniqueFollowUps: unique(sets.flat()),
    uniqueSets: Object.keys(groups).length, setSizes: frequencies(Object.values(groups)),
  }
}

function report(chapters) {
  const original = chapters.filter(c => Number(c.id.split('.')[2]) <= limits[c.level])
  const result = {}
  for (const [name, sample] of Object.entries({
    originalB1: original.filter(c => c.level === 'B1'), original,
    allB1: chapters.filter(c => c.level === 'B1'), all: chapters,
  })) {
    const scripts = sample.flatMap(scenarios)
    const rows = scripts.flatMap(analyze)
    result[name] = {
      scripts: scripts.length, speaking: speaking(sample),
      speakingB2: name.endsWith('B1') ? undefined : speaking(sample.filter(c => c.level === 'B2')),
      listening: listening(rows),
      main: listening(rows.filter(r => r.kind === 'О')),
      transfer: listening(rows.filter(r => r.kind === 'П')),
      firstThree: listening(rows.filter(r => r.number <= 3)),
      fourth: listening(rows.filter(r => r.number === 4)),
    }
    if (name === 'all') {
      result.evidenceByQuestion = Object.fromEntries(rows.filter(r => r.evidence.length)
        .map(r => [r.ref, { focus: r.focus, words: r.length, starts: r.evidence }]))
    }
  }
  return result
}

function frames(chapters) {
  const rows = chapters.flatMap(scenarios).flatMap(({ id, level, kind, questions }) =>
    questions.map((q, i) => ({
      level, format: q.frames?.length ? 'frames' : q.format, id, label: kind + (i + 1), q,
    })))
  const table = cells => '| ' + cells.map(cell => String(cell).replaceAll('|', '\\|')
    .replace(/\r?\n/g, '<br>')).join(' | ') + ' |'
  const lines = [
    '# Этап 10 — форматы ответов на вопросы аудирования', '',
    'О — основной сценарий, П — перенос. Нумерация с единицы. Варианты разделены знаком « / ».', '',
    '- **frames** — принимается каждый ключ отдельно и в каждом шаблоне вместо {}.',
    '- **full** — полные предложения перечислены среди ключей.',
    '- **short** — краткий ответ по условию вопроса.', '',
    '| Уровень | Всего | frames | full | short |', '|---|---:|---:|---:|---:|',
  ]
  for (const level of [...levels, '**Всего**']) {
    const sample = level === '**Всего**' ? rows : rows.filter(r => r.level === level)
    lines.push(table([level, sample.length, ...['frames', 'full', 'short']
      .map(format => count(sample, r => r.format === format))]))
  }
  lines.push('', '| Глава | Вопрос | Условие | Формат | Ключи | Шаблоны |', '|---|---|---|---|---|---|')
  for (const { id, label, q, format } of rows) {
    lines.push(table([id, label, q.prompt, format, q.answers.join(' / '), q.frames?.join(' / ') ?? '']))
  }
  return lines.join('\n') + '\n'
}

const current = readChapters(false)
console.log(JSON.stringify({ base, templates, before: report(readChapters(true)), after: report(current) }, null, 2))
if (process.argv.includes('--write')) {
  writeFileSync(new URL('listening-frames.md', import.meta.url), frames(current))
}
