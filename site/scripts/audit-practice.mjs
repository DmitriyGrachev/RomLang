import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { deepChapters, studyLevels } from '../lib/course/deep.ts';
import { normalizeDeep } from '../lib/course/deep-grading.ts';
import { visualsForChapter } from '../lib/course/theory-visuals.ts';

const modes = ['practice', 'control', 'retention', 'recovery'];
const norm = s => s.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim();
const length = s => s.trim().split(/\s+/).length;
const has = (s, part) => (' ' + s + ' ').includes(' ' + part + ' ');
const discourse = /аргумент|посреднич|медиаци|синтез|переговор|письм[оауе]|писем|эссе|мнени|отч[её]т|доклад|перефраз|пересказ|вывод|обоснован|резюм|позици|адресат/iu;
const instruction = /(?<!\p{L})(?:использу(?:йте|й)|use)\s*[:—-]?\s*[«"“‘']?\s*(?:a )?$/u;

export function isDictation(e) {
  return e.template === 'T6' && e.kind === 'transform' && e.answers.length === 1 && e.audio === e.answers[0];
}

export function detectKeys(exercise) {
  /** @type {Record<string, string>} */
  const matches = {};
  for (const field of ['prompt', 'context', 'translation', 'audio']) {
    // Only the recording itself may supply a dictation key. Still audit its
    // transcript against examples and theory, and inspect every visible field.
    if (field === 'audio' && isDictation(exercise)) continue;
    const source = normalizeDeep(exercise[field] ?? '');
    if (!source) continue;
    for (const answer of exercise.answers) {
      const key = normalizeDeep(answer);
      if (!/[\p{L}\p{N}]/u.test(key)) continue;
      const escaped = key.replace(/[.*+?^$()|[\]{}\\]/g, '\\$&');
      const pattern = new RegExp('(?<![\\p{L}\\p{N}-])' + escaped + '(?![\\p{L}\\p{N}-])', 'gu');
      for (const hit of source.matchAll(pattern)) {
        const fragment = field + ' → ' + hit[0];
        matches.keyInPrompt ??= fragment;
        matches[exercise.kind === 'choice' ? 'keyChoice' : 'keyOpen'] ??= fragment;
        const prefix = source.slice(0, hit.index).match(instruction);
        if (prefix) matches.instruction ??= field + ' → ' + prefix[0] + hit[0];
      }
    }
  }
  return matches;
}

// Keep cells, paragraphs and individual examples separate. The same sentence
// may contain punctuation in one version and none in the other.
function latinRuns(text) {
  return text.normalize('NFC').split(/[^\p{Script=Latin}\p{N}'\s-]+/u)
    .map(norm).filter(s => length(s) >= 4);
}

function theoryMatcher(chapter, allowlist) {
  const fields = [];
  function collect(value) {
    if (typeof value === 'string') fields.push(value);
    else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (!['id', 'chapterId', 'key', 'sourceIds', 'url', 'from', 'to'].includes(key)) collect(child);
      }
    }
  }
  collect([chapter.title, chapter.summary, chapter.objectives, chapter.sections, chapter.forms,
    chapter.examples, chapter.contrasts, chapter.pitfalls, chapter.selfExplanation,
    chapter.vocabulary, chapter.ruleReferences, visualsForChapter(chapter.id)]);
  const sources = ' ' + fields.map(norm).filter(s => length(s) >= 4).join(' | ') + ' ';
  const fragments = [...new Set(fields.flatMap(text => [
    ...latinRuns(text), ...latinRuns(norm(text)),
  ]))].sort((a, b) => b.length - a.length);
  return (id, texts) => {
    // Skip only the exact formula. Keep looking for other copies in this item.
    const allowed = run => Object.hasOwn(allowlist, id + ':theoryCopy:' + run);
    for (const text of texts) {
      const source = ' ' + text.split(/_{2,}/).map(norm).join(' | ') + ' ';
      const embedded = fragments.find(run => source.includes(' ' + run + ' ') && !allowed(run));
      if (embedded) return embedded;
      const part = latinRuns(text).find(run => sources.includes(' ' + run + ' ') && !allowed(run));
      if (part) return part;
    }
  };
}

export function audit(chapters, allowlist = {}) {
  const rows = [];
  const groups = new Map();
  for (const chapter of chapters) {
    const examples = (chapter.examples ?? []).map(e => norm(e.ro)).filter(s => length(s) >= 3);
    const theoryMatch = theoryMatcher(chapter, allowlist);
    for (const e of chapter.exercises) {
      const matches = detectKeys(e);
      const raw = [e.prompt, e.context ?? '', e.audio ?? ''];
      if (chapter.profile === 'phrase' || e.sinceSchedulePolicy === 5) {
        raw.push(e.translation ?? '', e.hint ?? '', ...(e.choices ?? []), e.tokens?.join(' ') ?? '');
      }
      const normalized = raw.map(norm);
      const restore = s => e.answers.flatMap(a => [s.replace(/_{2,}/g, a), s.replace(/«[^»]+»/g, a)])
        .filter(result => result !== s);
      const solutions = [...e.answers, ...raw.flatMap(restore)];
      const solved = solutions.map(norm);
      for (const example of examples) {
        if (normalized.some(s => has(s, example))) matches.exampleCopy ??= example;
        else if (solved.some(s => has(s, example))) matches.restored ??= example;
      }
      const visible = theoryMatch(e.id, raw);
      const restored = theoryMatch(e.id, solutions);
      if (visible || restored) matches.theoryCopy = visible || restored;
      if (restored && restored !== visible) matches.restored ??= restored;
      const longest = e.answers.reduce((a, b) => a && length(a) >= length(b) ? a : b, '');
      if (e.kind === 'choice') matches.choice = e.kind;
      if (longest && length(longest) <= 2) {
        matches.shortAnswer = longest;
        if (length(longest) === 1 && !matches.choice) matches.oneOpen = longest;
        const label = chapter.objectives?.find(o => o.id === e.objectiveId)?.label;
        if (label && discourse.test(label)) matches.objectiveFit = label;
      }
      const row = {
        id: e.id, chapter: chapter.id, level: chapter.level,
        mode: e.recovery ? 'recovery' : e.mode, kind: e.kind, matches,
      };
      rows.push(row);
      const words = e.prompt.toLowerCase().replace(/«[^»]*»/g, ' ').replace(/перевод:.*/gu, ' ')
        .match(/[а-яё]+/giu) ?? [];
      if (words.length >= 3) {
        const template = words.join(' ');
        if (!groups.has(template)) groups.set(template, []);
        groups.get(template).push(row);
      }
    }
  }
  for (const [template, group] of groups) {
    if (new Set(group.map(r => r.chapter)).size >= 2) {
      for (const row of group) row.matches.template = template;
    }
  }
  return rows.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const metrics = ['keyInPrompt', 'keyChoice', 'keyOpen', 'instruction', 'exampleCopy', 'restored',
  'theoryCopy', 'template', 'shortAnswer', 'oneOpen', 'objectiveFit', 'choice'];

function totals(rows) {
  const counts = Object.fromEntries(metrics.map(key => [key, rows.filter(r => key in r.matches).length]));
  const examples = rows.filter(({ matches: m }) => m.exampleCopy || m.restored);
  const transfers = examples.filter(r => r.mode !== 'practice').length;
  const union = rows.filter(({ matches: m }) => m.exampleCopy || m.restored || m.theoryCopy).length;
  const priority = 10 * counts.keyOpen + 5 * counts.instruction + 8 * transfers +
    3 * (examples.length - transfers) + 2 * counts.objectiveFit + counts.theoryCopy + counts.template;
  return { ...counts, examples: examples.length, union, priority };
}

function summarize(rows) {
  return { total: rows.length, ...totals(rows), choiceShare: (rows.filter(r => r.matches.choice).length / rows.length || 0).toFixed(4) };
}

function compare(before, after) {
  const names = [...new Set([...before, ...after].map(r => r.chapter))].sort();
  const keys = Object.keys(totals([]));
  console.log(['chapter', 'beforePriority', 'afterPriority', ...keys.map(k => 'delta_' + k)].join(','));
  for (const name of names) {
    const a = totals(before.filter(r => r.chapter === name));
    const b = totals(after.filter(r => r.chapter === name));
    console.log([name, a.priority, b.priority, ...keys.map(k => b[k] - a[k])].join(','));
  }
}

const grammar = '013 035 037 040 059 064 139 165 274 280 293 299'.split(' ');
const carry = 'B1.17.control.o3.2 B1.18.control.o3.2 B1.20.retention.o3.1 B1.28.control.o2.2 B2.13.retention.06 B2.20.control.10 B2.30.control.08';
const named = 'A0.04.retention.02 A2.04.retention.lectura-aplicata B2.23.control.01 B2.23.control.10 B2.23.control.11 B2.23.retention.02 B2.12.retention.05 B2.13.retention.06 B2.19.retention.06 B2.19.control.09 B2.20.control.10 B2.20.retention.05 B2.20.retention.07 B2.24.control.09';

function table(records) {
  const line = cells => '| ' + cells.join(' | ') + ' |';
  const columns = Object.keys(records[0]);
  return [line(columns), line(columns.map(() => '---')), ...records.map(r => line(Object.values(r)))].join('\n');
}

function report(rows, chapters, directory) {
  const checks = rows.filter(r => r.mode !== 'practice');
  const groups = [['Всего', rows],
    ...studyLevels.map(level => [level, rows.filter(r => r.level === level)])];
  const byMode = groups.flatMap(([group, list]) => ['all', ...modes].map(mode => ({
    group, mode, ...summarize(list.filter(r => mode === 'all' || mode === r.mode)),
  })).filter(r => r.total));
  const top = chapters.filter(c => c.mode === 'all').sort((a, b) => b.priority - a.priority).slice(0, 40);
  const current = totals(checks);
  const comparison = [
    { source: 'Этап 0', templatesAll: 2456, keyInPrompt: 258, keyOpen: 133, examples: 690, union: 774 },
    { source: 'Снимок', templatesAll: totals(rows).template, keyInPrompt: current.keyInPrompt,
      keyOpen: current.keyOpen, examples: current.examples, union: current.union },
  ];
  const index = new Map(rows.map(r => [r.id, Object.keys(r.matches).join(', ') || 'без меток']));
  const describe = id => id + ' (' + (index.get(id) ?? 'ID отсутствует') + ')';
  const list = ids => ids.split(' ').map(id => '- ' + describe('G.' + id)).join('\n');
  const matrix = readFileSync(join(directory, '../2026-12-12-stage0/grammar-matrix.md'), 'utf8').split(/\r?\n/);
  const links = grammar.map(n => {
    const line = matrix.find(s => s.startsWith('| A' + n + ' |'));
    const ids = new Set(line.match(/G\.[AB]\d\.\d+\.(?:practice|control|retention)\.[\w-]+(?:\.[\w-]+)*/g));
    return '- **A' + n + '** ' + line.split('|')[3].trim() + ' — ' + [...ids].map(describe).join(', ');
  });
  return [
    '# Этап 3. Практика до правок',
    'Из site/ запустите npm run audit:practice для пересоздания снимка. Для сравнения без записи используйте npm run audit:practice -- --compare docs/audits/2026-12-12-stage3/metrics/items.json. Дельта равна текущему значению минус исходное. В items.json попадают только задания с метками, поэтому сравниваются абсолютные счётчики и баллы.',
    'Резерв выделен из retention. Каждая метка считается один раз на задание. В matches хранится первое совпадение. choiceShare — доля choice от 0 до 1. Ключ ищется целыми словами после normalizeDeep в prompt, context и translation, без choices и подсказок. instruction отмечает «Используйте» или Use перед ключом, в том числе с a перед инфинитивом.',
    'exampleCopy ищет целый пример от трёх слов в условии или контексте. theoryCopy ищет цельный латинский фрагмент от четырёх слов во всей теории главы, включая таблицы, разборы и схемы. restored отмечает совпадения с примерами и теорией в ответе или после подстановки в пропуск или «кавычки». examples объединяет exampleCopy и restored, union добавляет theoryCopy.',
    'По §9.1 template требует минимум три русских слова после удаления «кавычек» и части от «Перевод:», совпадение минимум в двух главах по всему курсу. shortAnswer требует до двух слов во всех вариантах, oneOpen — до одного вне choice. objectiveFit отмечает короткие ответы при упоминании дискурсивных навыков в названии цели (аргумент, письмо, пересказ и др.). Требуется ручная проверка, особенно для выбора и извлечения из текста.',
    'Приоритет = 10 × keyOpen + 5 × instruction + 8 × examples вне practice + 3 × examples в practice + 2 × objectiveFit + theoryCopy + template. Метки складываются. При равенстве выше меньший ID.',
    '## Сверка с этапом 0',
    'templatesAll охватывает все режимы, остальные столбцы — проверки с резервом. На данных 01a2665 аудит воспроизводит все пять значений из defects.md. Расхождение связано с изменениями заданий в пяти файлах уровней после этапа 0. В §9.2 использована тематическая выборка из 12 глав и в основном кратчайший вариант ответа. Здесь проверяются все главы и самый длинный вариант.',
    table(comparison),
    '## Итоги по уровням и режимам', table(byMode),
    '## Первые 40 глав', table(top),
    '## Грамматическая матрица', links.join('\n'),
    '## Семь заданий этапа 1', list(carry),
    'Отдельный редакционный вопрос из журнала этапа 1 — ' + describe('G.B2.32.retention.04') + '.',
    '## Именованные случаи §2.2', list(named),
  ].join('\n\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const { values } = parseArgs({ options: { compare: { type: 'string' } } });
  const rows = audit(deepChapters);
  const flagged = rows.filter(r => Object.keys(r.matches).length);
  if (values.compare) {
    compare(JSON.parse(readFileSync(values.compare, 'utf8')), flagged);
  } else {
    const directory = resolve(import.meta.dirname, '../docs/audits/2026-12-12-stage3');
    const folder = join(directory, 'metrics');
    const chapters = Object.entries(Object.groupBy(rows, r => r.chapter)).flatMap(([chapter, list]) =>
      ['all', ...modes].map(mode => ({
        chapter, mode, ...summarize(list.filter(r => mode === 'all' || mode === r.mode)),
      })));
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'items.json'), '[\n' + flagged.map(r => JSON.stringify(r)).join(',\n') + '\n]\n');
    writeFileSync(join(folder, 'chapters.csv'), [Object.keys(chapters[0]), ...chapters.map(Object.values)]
      .map(row => row.join(',')).join('\n') + '\n');
    writeFileSync(join(directory, 'metrics-before.md'), report(rows, chapters, directory));
    console.log(summarize(rows));
  }
}
