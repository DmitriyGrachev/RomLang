// node --experimental-strip-types scripts/validate-presentation.mjs [--partial | --draft file.json]
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {parseArgs} from 'node:util';
import {deepChapters} from '../lib/course/deep.ts';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {buildLessonSteps, isVisibleLessonStep} from '../lib/course/lesson-steps.ts';
import {gradeDeepAnswer, normalizeForAnswerKey} from '../lib/course/deep-grading.ts';

const sizes = {A1: 423, A2: 450, B1: 456, B2: 836};
const chapters = deepChapters.filter(c => Object.hasOwn(sizes, c.level));
const owners = new Map();
for (const chapter of chapters) {
  for (const item of chapter.exercises) {
    if (item.mode === 'practice') owners.set(item.id, chapter);
  }
}

// For reviewed exceptions add only individual exercise IDs with a reason.
// 'listen' excludes a misleading frame, 'type' requires free input.
// Neither can waive validation of an authored entry or exempt a whole chapter.
const exceptions = new Map();

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const clean = s => typeof s === 'string' && s.trim() === s && s.length > 0 &&
  !/[\p{C}ŞşŢţ]/u.test(s.normalize('NFC'));
const romanian = s => clean(s) && /[a-zăâîșț]/iu.test(s) &&
  !/[^\p{Script=Latin}\p{M}\p{N}\p{P} %€+]/u.test(s) && !/___|\.\.\.|…/.test(s);
const words = s => s.trim().split(/\s+/u);
const spoken = s => s.normalize('NFC').toLocaleLowerCase('ro')
  .replace(/[\p{P}\s]+/gu, ' ').trim();
const gap = /_{3,}|\.{3}|…/gu;

function phrases(item) {
  if (!['gap', 'transform'].includes(item.kind)) return [];
  // Some chapters keep the Romanian sentence in context. A colon after the
  // gap may introduce a list of pronoun hints instead of spoken words.
  const source = item.prompt.match(gap) ? item.prompt : item.context ?? '';
  const prompt = source.replace(/(___|…|\.{3})([^:]*):\s*(?:mie|ție|lui|ei|nouă|vouă|lor)\s*,.*/iu, '$1$2').split(/перевод\s*:/iu)[0].replace(/\([^()]*\)/gu, ' ');
  if (prompt.match(gap)?.length !== 1) return [];
  // The frame may be quoted, follow a Russian instruction on the same line,
  // or precede more instructions. Drop hints in parentheses and the translation.
  const frame = prompt.split(/[\p{Script=Cyrillic}«»\n]/u).find(s => s.match(gap));
  if (!frame) return [];
  const [prefix, after] = frame.split(gap);
  // A Russian direction can end in a Latin example ("от carte. ___ este nouă").
  const before = prefix.replace(/^\s*[-\p{Script=Latin}]+[.:?!]\s+/u, '');
  const left = spoken(before);
  const right = spoken(after);
  if (!left && !right) return [];
  return item.answers.filter(romanian).flatMap(answer => {
    if (answer.includes('/')) return [];
    const key = spoken(answer);
    // Some transformations require writing the entire completed sentence.
    if ((!left || key.startsWith(left + ' ')) && (!right || key.endsWith(' ' + right))) return [];
    return [{answer, phrase: spoken(before + answer + after)}];
  });
}

function checkOptions(item, options, fail) {
  if (!Array.isArray(options) || options.length !== 3 || !options.every(romanian)) {
    fail('нужны три румынских варианта');
    return;
  }
  if (new Set(options.map(spoken)).size !== 3) fail('варианты повторяются');
  const grades = options.map(s => gradeDeepAnswer(s, item));
  if (grades.filter(g => g.status === 'correct').length !== 1 ||
      grades.some(g => g.status === 'spelling')) {
    fail('нужен один верный ответ и два неверных');
    return;
  }
  const index = grades.findIndex(g => g.status === 'correct');
  const answer = options[index];
  if (spoken(answer) !== spoken(grades[index].canonical)) fail('проверь диакритику ответа');
  return {answer, index};
}

function checkTiles(item, {tokens, extra = []}, fail) {
  const tile = s => romanian(s) && !/\s/u.test(s);
  if (!Array.isArray(tokens) || tokens.length < 3 || tokens.length > 9 || !tokens.every(tile) ||
      !Array.isArray(extra) || extra.length > 2 || !extra.every(tile)) {
    return fail('нужно 3–9 отдельных слов и до двух лишних');
  }
  const answer = tokens.join(' ');
  if (gradeDeepAnswer(answer, item).status !== 'correct' ||
      !item.answers.some(a => words(a).join(' ').normalize() === answer.normalize())) {
    fail('сверь плитки с ответом, включая регистр и знаки');
  }
  const all = [...tokens, ...extra];
  if (new Set(extra.map(spoken)).size !== extra.length ||
      extra.some(e => tokens.some(t => spoken(t) === spoken(e)))) fail('лишняя плитка повторяется');
  // Match a multiset, including repeated words. A shorter accepted answer
  // formed without extras is legitimate (e.g. optional subject pronoun).
  const normalize = s => normalizeForAnswerKey(s, item);
  for (const variant of item.answers) {
    const bank = [...all];
    let usedExtra = false;
    const parts = words(variant);
    const possible = parts.every((word, position) => {
      const i = bank.findIndex(t => position === parts.length - 1
        ? normalize(t) === normalize(word)
        : normalize(t + ' x') === normalize(word + ' x'));
      if (i < 0) return false;
      usedExtra ||= extra.includes(bank[i]);
      bank.splice(i, 1);
      return true;
    });
    if (possible && usedExtra) fail('из лишних плиток получается другой верный ответ');
  }
}

const fields = {
  choice: ['options'],
  listen: ['say', 'options'],
  tiles: ['tokens', 'extra'],
};

function checkEntry(item, entry, frames, fail) {
  if (!record(entry) || typeof entry.as !== 'string' || !Object.hasOwn(fields, entry.as)) {
    fail('ожидается choice, listen или tiles');
    return;
  }
  const allowed = ['as', 'ask', ...fields[entry.as]];
  for (const key of Object.keys(entry)) if (!allowed.includes(key)) fail('лишнее поле ' + key);
  const selecting = entry.as !== 'listen' || entry.options !== undefined;
  if (entry.ask !== undefined) {
    if (!clean(entry.ask) || !/[а-яё]/iu.test(entry.ask) ||
        (selecting && /пиш(?:и|ите)|печатай/iu.test(entry.ask))) fail('проверь инструкцию ask');
  } else if (selecting && /пиш(?:и|ите)|печатай/iu.test(item.prompt)) {
    fail('замени просьбу написать ответ короткой инструкцией ask');
  }
  if (entry.as === 'tiles') return checkTiles(item, entry, fail);
  const chosen = selecting ? checkOptions(item, entry.options, fail) : undefined;
  if (entry.as === 'choice') {
    if (chosen && words(chosen.answer).length > 2) fail('для choice ответ длиннее двух слов');
  } else if (!romanian(entry.say) || !frames.some(({answer, phrase}) =>
    phrase === spoken(entry.say) && (!chosen || spoken(answer) === spoken(chosen.answer)))) {
    fail('say должен совпадать с фразой с одним пропуском и верным ответом');
  }
  return chosen?.index;
}

function checkChapter(chapter, entries, report) {
  const items = buildLessonSteps(chapter, [], publishedCoverage)
    .filter(step => step.kind === 'practice' && isVisibleLessonStep(step))
    .map(step => step.exercise);
  const visible = new Set(items.map(item => item.id));
  const error = message => report.errors.push(chapter.id + ' — ' + message);
  const note = message => report.exceptions.push(chapter.id + ' — ' + message);
  for (const id of entries.keys()) if (!visible.has(id)) error(id + ' вне урока');
  const positions = [];
  const forced = [];
  let listening = 0, available = 0, typed = 0;
  let last, run = [];
  let reportedRun = false;
  for (const item of items) {
    const fail = message => report.errors.push(item.id + ' — ' + message);
    const exception = exceptions.get(item.id);
    const frames = exception ? [] : phrases(item);
    if (exception) note(item.id + ' — ' + exception.reason);
    if (frames.length) available++;
    const required = item.kind === 'explain' || exception?.type === 'type' ||
      (!item.choices && !frames.length && !item.answers.some(a => romanian(a) && words(a).length <= 9));
    if (required) forced.push(item.id);
    const entry = entries.get(item.id);
    if (entries.has(item.id)) {
      if (required) fail('нужен самостоятельный ответ');
      const index = checkEntry(item, entry, frames, fail);
      if (index !== undefined) positions.push(index);
    }
    const kind = entry?.as ?? (item.choices ? 'choice' : 'type');
    if (kind === 'listen') listening++;
    if (kind === 'type' || (kind === 'listen' && !entry.options)) typed++;
    if (kind !== last) {
      run = [];
      reportedRun = false;
    }
    last = kind;
    run.push({id: item.id, required});
    if (run.length === 4) {
      const message = 'четыре ' + kind + ' подряд: ' + run.map(r => r.id).join(', ');
      if (kind === 'type' && run.every(r => r.required)) note(message);
      else if (!reportedRun) {
        error(message);
        reportedRun = true;
      }
      run.shift();
    }
  }
  if (positions.length > 1 && positions.every(i => i === 0)) error('верный вариант всегда первый');
  if (available < 2) note('подходящих пропусков: ' + available);
  if (listening < Math.min(available, 2)) error('мало заданий на слух: ' + listening);
  const percent = chapter.level.startsWith('A') ? 45 : 60;
  if (typed * 100 > items.length * percent) {
    const message = 'печать ' + typed + '/' + items.length + ', предел ' + percent + '%';
    if (typed === forced.length) note(message + ' — ' + forced.join(', '));
    else error(message);
  }
  report.chapters++;
  report.exercises += items.length;
  return items.length;
}

function validate(sources, partial) {
  const report = {errors: [], exceptions: [], chapters: 0, exercises: 0};
  const groups = new Map();
  for (const [level, data] of sources) {
    if (!record(data)) {
      report.errors.push((level ?? 'Черновик') + ' — нужен объект с ключами заданий');
      continue;
    }
    for (const [id, entry] of Object.entries(data)) {
      const chapter = owners.get(id);
      if (!chapter || (level && chapter.level !== level)) {
        report.errors.push(id + ' — нет такого задания практики на этом уровне');
        continue;
      }
      if (!groups.has(chapter)) groups.set(chapter, new Map());
      groups.get(chapter).set(id, entry);
    }
  }
  const totals = {};
  for (const chapter of chapters) {
    if (partial && !groups.has(chapter)) continue;
    const count = checkChapter(chapter, groups.get(chapter) ?? new Map(), report);
    totals[chapter.level] = (totals[chapter.level] ?? 0) + count;
  }
  if (!partial) {
    if (report.chapters !== 136) report.errors.push('ожидается 136 глав');
    for (const [level, count] of Object.entries(sizes)) {
      if (totals[level] !== count) report.errors.push(level + ' — ожидается заданий: ' + count);
    }
  }
  return report;
}

/** Pass a parsed presentation JSON object. No other presentation files are loaded. */
export function validateDraft(data) {
  const report = validate([[null, data]], true);
  if (!report.chapters) report.errors.push('В черновике нет глав для проверки');
  return report;
}

function read(file) {
  return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const {values} = parseArgs({options: {partial: {type: 'boolean'}, draft: {type: 'string'}}});
    const report = values.draft !== undefined ? validateDraft(read(values.draft)) :
      validate(Object.keys(sizes).map(level => [
        level, read(new URL('../content/presentation/' + level + '.json', import.meta.url)),
      ]), values.partial);
    for (const note of report.exceptions) console.log('Исключение:', note);
    for (const error of report.errors) console.error(error);
    console.log('Глав:', report.chapters, 'заданий:', report.exercises, 'ошибок:', report.errors.length);
    if (report.errors.length) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
