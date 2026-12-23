// Короткая теория уроков (поле brief). Из site/:
//   node --experimental-strip-types scripts/validate-brief.mjs              все главы A1–B2 должны быть готовы
//   node --experimental-strip-types scripts/validate-brief.mjs --partial    главы без brief — только предупреждение
// Пределы сверху, а не снизу: проверка не даёт теории в уроке снова разрастись.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {shortA2, words} from './explanations-metrics.mjs';
import {courseSpeech} from '../lib/course/audio-manifest.ts';
import {tableRowSpeech} from '../lib/course/brief-speech.ts';

export const LIMITS = {
  screens: [3, 7], chapterWords: 220, screenWords: 45, textSentences: 2, sentenceWords: 12,
  titleWords: 7, noteWords: 8, whyWords: 12, lines: 4, rows: 6, columns: 3, mistakes: 2,
};
// Настоящее время и частые глаголы: в главе 25 и 22 задания, таблиц больше.
export const LARGE = {screens: [3, 9], chapterWords: 280};
export const largeChapters = new Set(['G.A1.10', 'G.A1.11']);
// Дальше по курсу в главе больше целей и заданий, а ученик уже читает длиннее.
export const LEVEL_LIMITS = {
  A2: LARGE,
  B1: {screens: [4, 10], chapterWords: 360, screenWords: 65, sentenceWords: 14, noteWords: 10, whyWords: 14},
  B2: {screens: [4, 11], chapterWords: 420, screenWords: 70, textSentences: 3, sentenceWords: 15, noteWords: 11, whyWords: 15},
};
export const requiredLevels = ['A1', 'A2', 'B1', 'B2'];

export function limitsFor({id, level}) {
  return {...LIMITS, ...LEVEL_LIMITS[level], ...largeChapters.has(id) && LARGE};
}

// Слова, которых не должно быть на экране урока. Справа — чем заменить.
export const BANNED = [
  [/подлежащ|сказуем/iu, 'кто делает / что делает'],
  [/инфинитив|словарн\S* форм/iu, 'слово из словаря'],
  [/вспомогательн|клитик|согласован|согласу|спряж|склонен|лексем|словоформ/iu, 'показать на примере'],
  [/неопредел[её]нн|определ[её]нн/iu, 'какой-то / тот самый'],
  [/говорящ|слушател|адресат/iu, 'ты / тот, с кем говоришь'],
  [/опозна|вводит|выступает|служит|употребля|осуществля|представляет|передаёт|обозначает|указывает/iu, 'простой глагол: значит, говорят, добавь'],
  [/данн(?:ый|ая|ое|ые|ого|ой|ых|ом|ым|ую)(?!\p{L})|следует|необходимо|таким образом|в зависимости|соответству/iu, 'убрать'],
  [/то есть|обрати(?:те)? внимание|важно понимать|в этой главе/iu, 'убрать'],
];

// На B1–B2 это обычные слова тем: письмо адресату, данные отчёта, a face — инфинитив.
const allowedB = /инфинитив|адресат|данн(?:ые|ых|ым|ыми)(?!\p{L})/giu;

const cyrillic = /\p{Script=Cyrillic}/u;
const badMarks = /[şţŞŢ]/u;
const plain = text => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
const sentences = text => text.split(/[.!?…]+/u).filter(part => words(part));
const screenText = ({title, text = [], lines = [], table, mistakes = []}) => [
  title, ...text, ...lines.flatMap(({ro, ru, note = ''}) => [ro, ru, note]),
  ...table ? [...table.headers, ...table.rows.flat()] : [],
  ...mistakes.flatMap(({wrong, right, why}) => [wrong, right, why]),
];

// Сравниваем целые предложения. Форма из таблицы может быть частью фразы задания.
function shownExamples({lines = [], table, mistakes = []}) {
  const examples = [
    ...lines.map(line => line.ro ?? ''),
    ...(table?.rows.flat().map(cell => cell.split(' · ')[0]) ?? []),
    ...mistakes.map(pair => pair.right),
  ];
  return new Set(examples.flatMap(example => example.split(/[.!?…]+/u)).map(plain));
}

function completedAnswers({answers, prompt, context}) {
  const result = new Set();
  for (const answer of answers) {
    if (words(answer) > 1) result.add(plain(answer));
    for (const field of [prompt, context]) {
      const source = field?.replace(/\.{3}|…/gu, '___');
      if (!source?.includes('___')) continue;
      const count = source.split('___').length - 1;
      const parts = count === 1 ? [answer] : answer.split(/[,;/]/u);
      if (parts.length !== count) continue;
      let next = 0;
      for (const phrase of source.split(/[.!?:«»„“”"—\p{Script=Cyrillic}]+/u)) {
        if (!phrase.includes('___')) continue;
        const filled = phrase.replaceAll('___', () => parts[next++].trim());
        if (words(filled) > 1) result.add(plain(filled));
      }
    }
  }
  return result;
}

/**
 * @param chapter глава с полем brief
 * @param steps видимые шаги урока в том порядке, в каком их встречает ученик
 * @param retired ID заданий, убранных из уроков
 */
export function briefIssues(chapter, steps, retired = new Set()) {
  const issues = [];
  const limits = limitsFor(chapter);
  const upper = chapter.level.startsWith('B');
  const {brief} = chapter;
  const order = chapter.sections.map(section => section.key);
  const flag = (index, text) => issues.push(`${chapter.id}${index === undefined ? '' : ` экран ${index + 1}`}: ${text}`);
  if (brief.length < limits.screens[0] || brief.length > limits.screens[1]) flag(undefined, `экранов ${brief.length}, нужно ${limits.screens.join('–')}`);
  if (shortA2.has(chapter.id)) for (const item of chapter.exercises) {
    if (item.mode !== 'practice') continue;
    if (!item.hint || words(item.hint) > 15) flag(undefined, item.id + ': нужна подсказка до 15 слов');
    if (!item.explanation || words(item.explanation) < 6 || words(item.explanation) > 24) {
      flag(undefined, item.id + ': разбор должен содержать 6–24 слова');
    }
  }
  const total = brief.reduce((sum, screen) => sum + words(screenText(screen).join(' ')), 0);
  if (total > limits.chapterWords) flag(undefined, `слов ${total}, предел ${limits.chapterWords}`);

  brief.forEach((screen, index) => {
    const {title, text = [], lines = [], table, mistakes = []} = screen;
    const all = screenText(screen);
    const count = words(all.join(' '));
    if (!order.includes(screen.section)) flag(index, `нет раздела ${screen.section}`);
    if (screen.readingSection && !order.includes(screen.readingSection)) flag(index, 'нет раздела полного объяснения');
    if (index && order.indexOf(screen.section) < order.indexOf(brief[index - 1].section)) flag(index, 'порядок экранов расходится с порядком разделов');
    if (count > limits.screenWords) flag(index, `слов ${count}, предел ${limits.screenWords}`);
    if (!cyrillic.test(title) || words(title) > limits.titleWords || /[.:]$/u.test(title)) flag(index, `заголовок «${title}»: до ${limits.titleWords} слов, по-русски, без точки`);
    if (!lines.length && !table && !mistakes.length) flag(index, 'нет ни одного румынского примера');
    if (text.flatMap(sentences).length > limits.textSentences) flag(index, `больше ${limits.textSentences} предложений текста`);
    for (const sentence of text.flatMap(sentences)) if (words(sentence) > limits.sentenceWords) flag(index, `длинное предложение: «${sentence.trim()}»`);
    for (const {why} of mistakes) if (words(why) > limits.whyWords) flag(index, `длинная причина: «${why}»`);
    for (const {ro, ru, note} of lines) {
      if (!courseSpeech(ro ?? '')) flag(index, 'нельзя озвучить пример «' + ro + '»');
      if (cyrillic.test(ro) || !cyrillic.test(ru)) flag(index, `перепутаны языки: «${ro}» — «${ru}»`);
      if (note && words(note) > limits.noteWords) flag(index, `длинное пояснение: «${note}»`);
    }
    for (const {wrong, right} of mistakes) if (cyrillic.test(wrong + right) || wrong === right) flag(index, `неверная пара ошибки: «${wrong}» → «${right}»`);
    if (lines.length > limits.lines || mistakes.length > limits.mistakes) flag(index, 'слишком много строк');
    if (table && !table.rows.length) flag(index, 'таблица без строк');
    table?.rows.forEach((row, i) => {
      if (!tableRowSpeech(row)) flag(index, 'нельзя озвучить строку таблицы ' + (i + 1));
    });
    if (table && (table.headers.length > limits.columns || table.rows.length > limits.rows
      || table.rows.some(row => row.length !== table.headers.length))) flag(index, `таблица: до ${limits.columns} столбцов и ${limits.rows} строк одинаковой длины`);
    if (badMarks.test(all.join(' '))) flag(index, 'ş и ţ с седилью вместо ș и ț');
    // На B1–B2 перевод примера может содержать любое слово, просто должны быть объяснения.
    const checked = upper ? [title, ...text, ...lines.map(line => line.note ?? ''), ...mistakes.map(pair => pair.why)]
      .join(' ').replace(allowedB, '') : all.join(' ');
    for (const [pattern, instead] of BANNED) {
      const found = pattern.exec(checked);
      if (found) flag(index, `«${found[0]}» — замени: ${instead}`);
    }
  });

  // Каждое задание главы должно решаться по экранам, которые ученик уже видел.
  const position = new Map();
  steps.forEach((step, index) => {
    if (step.kind === 'practice') position.set(step.exercise.id, index);
    else step.brief?.forEach(screen => position.set(screen, index));
  });
  const taught = new Map();
  brief.forEach((screen, index) => {
    if (!position.has(screen)) flag(index, 'экран не попадает в урок');
    for (const task of screen.tasks) {
      const id = chapter.id + '.' + task;
      if (!chapter.exercises.some(exercise => exercise.id === id)) flag(index, `нет задания ${task}`);
      taught.set(id, [...taught.get(id) ?? [], index]);
    }
  });
  const examples = brief.map(shownExamples);
  for (const exercise of chapter.exercises) {
    // Резервные задания (….recovery) собираются из готовых примеров главы, автор их не размечает.
    if (retired.has(exercise.id) || exercise.id.endsWith('.recovery')) continue;
    const screens = taught.get(exercise.id);
    if (!screens) {
      flag(undefined, `${exercise.id}: ни один экран не учит этому заданию`);
      continue;
    }
    const practice = exercise.mode === 'practice';
    if (practice) for (const index of screens) {
      if (position.get(brief[index]) > position.get(exercise.id)) flag(index, 'показан после задания ' + exercise.id);
    }
    const answers = [...completedAnswers(exercise)];
    examples.forEach((shown, index) => {
      if (practice && !(position.get(brief[index]) < position.get(exercise.id))) return;
      if (answers.some(answer => shown.has(answer))) flag(index, exercise.id + ': готовый ответ стоит в примере');
    });
  }
  return issues;
}

async function run(args) {
  const partial = args.includes('--partial');
  const only = args.filter(arg => arg.startsWith('G.'));
  const {deepChapters} = await import('../lib/course/deep.ts');
  const {coverageLink} = await import('../lib/course/coverage-material.ts');
  const {buildLessonSteps, isVisibleLessonStep} = await import('../lib/course/lesson-steps.ts');
  const {retiredIds} = await import('../lib/course/retired-ids.ts');
  let ready = 0;
  const missing = [];
  const issues = [];
  for (const chapter of deepChapters) {
    if (only.length && !only.includes(chapter.id)) continue;
    if (!chapter.brief) {
      if (requiredLevels.includes(chapter.level) || shortA2.has(chapter.id)) missing.push(chapter.id);
      continue;
    }
    const coverage = Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)]));
    ready++;
    issues.push(...briefIssues(chapter, buildLessonSteps(chapter, [], coverage).filter(isVisibleLessonStep), retiredIds));
  }
  for (const issue of issues) console.error('ERROR', issue);
  if (missing.length) console[partial ? 'warn' : 'error'](`${partial ? 'WARN' : 'ERROR'} без короткой теории: ${missing.join(', ')}`);
  console.log(`brief: готово глав ${ready}, без короткой теории ${missing.length}, ошибок ${issues.length}`);
  if (issues.length || (missing.length && !partial)) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run(process.argv.slice(2));
