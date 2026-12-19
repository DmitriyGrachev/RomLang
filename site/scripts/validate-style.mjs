// From site/: node scripts/validate-style.mjs [--content-dir path] [--tighten]
// Compare without writing: --from-base. Initial snapshot: --write-baseline reads only 2a77045, never the working tree.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { words, explanationIssues } from './explanations-metrics.mjs'

const headings = /^(?:О чём эта тема|Как устроена форма|Как пользоваться в речи|Какие различия важны|Границы правила|(?:Опоры и )?ловушки (?:других языков|перевода)|Как проверять себя дальше)$/iu
const prose = {
  ipa: /[əɨʃʒʧʤɐɛɔɪʊˈˌ]/iu,
  boilerplate: /в этой главе|обрати(?:те)? внимание|важно понимать|пока запоминай|разбер[её]м в|не требуется|участник|учебн\S* помет|вымышленн\S* учебн\S* эпизод/iu,
  format: /запиши(?:те)? всю правильную строку|вставь(?:те)? только|сохраните|через пробел|через запятую|в исходном порядке|по порядку через/iu,
  address: /(?<![а-яё])(?:вставьте|выберите|послушайте|скажите|повторите|прочитайте|напишите|запишите|ответьте|сравните|соберите|укажите|проверьте|назовите|переведите|выпишите|поставьте|вы научитесь)(?![а-яё])/iu,
}
const bannedTasks = {
  count: /сколько (?:букв|слогов|слоговых|частей)|посчитай|сосчитай/iu,
  sign: /только (?:конечный )?знак/iu,
  spaces: /слит|слил|исчезли пробелы|восстанови(?:те)? пробелы/iu,
  extract: /выпиши(?:те)? (?:особую|только|ударный|букву|слог)/iu,
}

function sentences(text) {
  return text.split(/[.!?…]+/u).filter(s => words(s)).length || 1
}

const quoted = /«[^»]*»|“[^”]*”|„[^“]*“|"[^"]*"/gu
const numericTopic = /(?<!\p{L})(?:чис(?:ло|ла|ел|лу|лом|лам|лах|лами)|врем(?:я|ени|енем)|час(?:а|ы|ов|ам|ах|ами)?|(?:цен|сумм)(?:а|ы|у|е|ой|ам|ах|ами)?|сколько стоит)(?!\p{L})/iu

function allowsDigits(title = '') {
  const grammar = /(?:множественн|единственн|настоящ|прошедш|будущ)\p{L}*\s+(?:числ|врем)\p{L}*/giu
  return numericTopic.test(title.replace(grammar, ' '))
}

// The final sentence gives the action. Keep quoted words in the situation count.
function promptSituation(prompt) {
  const plain = prompt.replace(quoted, reply => reply.replace(/[.!?…·]/gu, ' '))
  const parts = plain.trim().split(/[.!?…]+\s+|·/u)
  return parts.slice(0, -1).join(' ')
}

export function violations(chapters) {
  const result = []
  for (const c of chapters) {
    const phrase = c.profile === 'phrase'
    function field(id, path, text, rules = prose) {
      const flag = code => result.push([c.id, id, path, code].join('|'))
      for (const [code, pattern] of Object.entries(rules)) {
        const instruction = code === 'address' ? text.replace(quoted, ' ') : text
        if (pattern.test(instruction)) flag(code)
      }
      if ((text.match(/то есть/giu) ?? []).length > 1) flag('filler')
      if (words(text) > 14 * sentences(text)) flag('mean')
      return flag
    }
    function scan(value, path) {
      if (typeof value === 'string') field(c.id, path, value)
      else if (value && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) scan(child, path + '.' + key)
      }
    }
    for (const key of ['title', 'summary', 'objectives', 'forms', 'examples', 'contrasts', 'pitfalls',
      'vocabulary', 'selfExplanation', 'listening', 'speaking', 'writing', 'mission', 'brief']) scan(c[key], key)
    for (const s of c.sections ?? []) {
      const title = field(s.key, 'title', s.title)
      if (headings.test(s.title.trim())) title('heading')
      s.body.forEach((text, i) => {
        const flag = field(s.key, 'body.' + i, text)
        if (!phrase && words(text) > 40) flag('micro')
      })
      if (phrase && words(s.body.join(' ')) > 40) result.push([c.id, s.key, 'body', 'card'].join('|'))
    }
    for (const e of c.exercises ?? []) {
      const prompt = e.prompt ?? ''
      const flag = field(e.id, 'prompt', prompt, { ...prose, ...bannedTasks })
      if (words(promptSituation(prompt)) > 12) flag('situation')
      if (e.translation) field(e.id, 'translation', e.translation)
      for (const key of ['audio', 'choices', 'answers', 'tokens']) {
        const items = [e[key]].flat().filter(item => typeof item === 'string')
        items.forEach((text, i) => field(e.id, key + '.' + i, text))
      }
      if (!allowsDigits(c.title) && (/цифрой|карточка №/iu.test(prompt) || /^\d+$/.test(e.answers?.[0]))) flag('digit')
      for (const key of ['context', 'situation']) {
        if (!e[key]) continue
        const situation = field(e.id, key, e[key])
        if (words(e[key]) > 12) situation('situation')
      }
      const hint = field(e.id, 'hint', e.hint ?? '')
      if (words(e.hint) > 12) hint('hint')
      const explanation = field(e.id, 'explanation', e.explanation ?? '')
      for (const code of explanationIssues(e, phrase)) explanation(code)
    }
  }
  return result.sort()
}

export function compareStyle(current, baseline) {
  const known = new Set(baseline)
  const active = new Set(current)
  return { added: current.filter(k => !known.has(k)), kept: baseline.filter(k => active.has(k)) }
}

const site = dirname(dirname(fileURLToPath(import.meta.url)))
const baseCommit = '2a7704511b1026d700ca80ac3cf6ab8d441ac6f0'
const base = baseCommit.slice(0, 7)
function original(level) {
  const root = dirname(site).replaceAll('\\', '/')
  return execFileSync('git', ['-c', 'safe.directory=' + root, 'show', baseCommit + ':site/content/deep/' + level + '.json'],
    { cwd: site, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
}

const levels = ['A0', 'A1']
function originalChapters() {
  return levels.flatMap(level => JSON.parse(original(level)))
}

async function run(args) {
  const index = args.indexOf('--content-dir')
  const dir = index < 0 ? join(site, 'content') : resolve(args[index + 1])
  const file = join(dir, 'coverage/style-baseline.json')
  const initial = args.includes('--write-baseline')
  const tighten = args.includes('--tighten')
  if (initial && (tighten || existsSync(file))) throw Error('Исходную линию можно создать только один раз')
  const fromBase = args.includes('--from-base')
  if (fromBase && (initial || tighten)) throw Error('--from-base только для чтения')
  const chapters = initial ? originalChapters() : levels.flatMap(level => {
    const path = join(dir, 'deep', level + '.json')
    if (index >= 0 && !existsSync(path)) return []
    return JSON.parse(readFileSync(path, 'utf8'))
  })
  if (!chapters.length) throw Error('Нет глав для проверки')
  if (!initial && index < 0) {
    const { romanianMap } = await import('../lib/course/romanian-map.ts')
    for (const [i, screen] of romanianMap.entries()) {
      chapters.push({ id: 'map.' + i, sections: [{ key: screen.chapterId, ...screen }], examples: screen.examples })
    }
  }
  const current = violations(chapters)
  const baseline = initial ? current : fromBase ? violations(originalChapters()) : JSON.parse(readFileSync(file, 'utf8')).violations
  const { added, kept } = compareStyle(current, baseline)
  for (const key of added) console.error('ERROR', key)
  if (added.length) process.exitCode = 1
  else if (initial || tighten) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify({ base, violations: kept }, null, 2) + '\n')
  }
  console.log('style: новых %d, осталось %d, устранено %d', added.length, kept.length, baseline.length - kept.length)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run(process.argv.slice(2))
