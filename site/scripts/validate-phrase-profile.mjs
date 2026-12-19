const text = s => typeof s === 'string' && !!s.trim();
const words = s => s.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) ?? [];
const norm = s => s.normalize('NFC').toLowerCase().replace(/[.!?]+$/u, '').replace(/\s+/gu, ' ').trim();
const fold = s => norm(s).normalize('NFD').replace(/\p{M}/gu, '');
const ro = s => text(s) && /\p{Script=Latin}/u.test(s) && !/[\p{Script=Cyrillic}şţŞŢ]/u.test(s);
const ru = s => text(s) && /[а-яё]/iu.test(s) && !/\p{Script=Latin}/u.test(s);
const speech = s => ro(s) && !/[:\r\n<>_[\]]/u.test(s);
const phraseIds = Array.from({length: 12}, (_, i) => 'G.A0.' + String(i + 9).padStart(2, '0'));
const sounds = Array.from({length: 8}, (_, i) => 'G.A0.0' + (i + 1));
export const isSoundChapter = id => sounds.includes(id);
// Связи из таблицы SPEC-A0. Уроки старого курса берём из самих глав A1.
const relatedA1 = {
  '09': ['03', '25'], '10': ['03', '17'], '11': ['04', '05', '26'], '12': ['15'],
  '13': ['06'], '14': ['01', '07', '12', '25'], '15': ['11', '13', '14'], '16': ['18', '19'],
  '17': ['16'], '18': ['23'], '19': ['18'], '20': ['03'],
};

export function checkGrid(level, chapters, count, ensure) {
  const ids = chapters.map(c => c.id);
  ensure(chapters.every(c => c.level === level), level + ': chapter in wrong file');
  for (const c of chapters) {
    const phrase = phraseIds.includes(c.id);
    ensure(c.profile === (phrase ? 'phrase' : undefined), c.id + ': invalid profile');
    if (!phrase) ensure(c.soundChapterId === undefined && c.grammarChapterId === undefined,
      c.id + ': unexpected phrase links');
  }
  if (level === 'A0') {
    ensure(count === 8 || count === 20, 'A0: insert all twelve chapters together');
    const order = count === 20 ? [...phraseIds, ...sounds] : sounds;
    ensure(ids.length === order.length && order.every((id, i) => ids[i] === id), 'A0: wrong chapter IDs or order');
  } else {
    for (let i = 1; i <= count; i++) {
      const id = 'G.' + level + '.' + String(i).padStart(2, '0');
      ensure(ids.includes(id), 'Missing chapter ' + id);
    }
  }
}

function checkTheory(c, chapters, ensure) {
  const keys = ['meaning', 'formation', 'usage', 'contrasts'];
  ensure(c.sinceSchedulePolicy === 5 && c.strand === 'Румынский для жизни в Бухаресте' &&
    !c.prerequisites.length, c.id + ': invalid strand, policy or prerequisites');
  ensure(sounds.includes(c.soundChapterId) && ['A1', 'A2'].includes(chapters.get(c.grammarChapterId)?.level),
    c.id + ': invalid sound or grammar link');
  const related = relatedA1[c.id.slice(-2)] ?? [];
  const lessons = new Set(related.flatMap(n => chapters.get('G.A1.' + n)?.legacyLessonIds ?? []));
  ensure(c.legacyLessonIds.length && c.legacyLessonIds.every(id => lessons.has(id)), c.id + ': A1 legacy link required');
  ensure(c.sections.length === keys.length && keys.every((key, i) => c.sections[i].key === key &&
    words(c.sections[i].body.join(' ')).length <= 40), c.id + ': expected four ordered cards of up to 40 words');
  ensure(c.examples.length >= 8 && c.examples.length <= 10 && c.vocabulary?.length === c.examples.length &&
    new Set(c.examples.map(x => x.ro)).size === c.examples.length &&
    c.examples.every(({ro: line, ru: meaning, why}, i) => {
      const phrase = c.vocabulary[i];
      return ro(line) && text(meaning) && text(why) && phrase.ro === line && phrase.ru === meaning && text(phrase.note);
    }), c.id + ': expected 8–10 matching translated phrases with register');
  ensure(c.forms.every(t => text(t.title) && text(t.note)), c.id + ': table needs title and note');
  ensure(c.contrasts.every(t => [t.left, t.right].every(x => ro(x?.ro) && text(x.ru) && text(x.why))),
    c.id + ': incomplete contrast');
  ensure(c.selfExplanation.every(text), c.id + ': empty self-check');
}

function checkProduction(c, ensure) {
  const {speaking, writing, listening} = c;
  ensure(ro(speaking?.model) && speaking.followUps?.every(text), c.id + ': missing speaking model or follow-ups');
  ensure(writing?.plan?.every(text) && writing.targetWords?.every(n => Number.isInteger(n) && n > 0),
    c.id + ': invalid writing plan or target');
  for (const rubric of [speaking?.rubric, writing?.rubric]) {
    ensure(rubric?.every(r => text(r.key) && text(r.label) && text(r.description)) &&
      new Set(rubric.map(r => r.key)).size === rubric.length, c.id + ': incomplete or duplicate rubric');
  }
  for (const [script, questions] of [['script', 'questions'], ['transferScript', 'transferQuestions']]) {
    const lines = listening[script].trim().split(/\r?\n/u);
    ensure(lines.length >= 4 && lines.length <= 6 && lines.every(line => {
      const match = /^([\p{L}][\p{L} '-]*): (.+)$/u.exec(line);
      return match && speech(match[2]);
    }) && new Set(lines.map(line => line.split(':')[0])).size >= 2, c.id + ': invalid dialogue ' + script);
    ensure(listening[questions].length === 3 && listening[questions].every(q =>
      (q.format === 'short' || q.frames?.length) && q.answers.every(text)), c.id + ': expected three short or framed questions');
  }
  ensure(norm(listening.script) !== norm(listening.transferScript), c.id + ': duplicate dialogue');
}

// Count equal tiles once per position. A tile may contain a group of words.
function canBuild(answer, tiles, requireSpares) {
  const counts = new Map();
  for (const tile of tiles) counts.set(tile, (counts.get(tile) ?? 0) + 1);
  function take(rest, left) {
    if (!rest) return !requireSpares || left === 1 || left === 2;
    for (const [tile, count] of counts) {
      if (!count || (rest !== tile && !rest.startsWith(tile + ' '))) continue;
      counts.set(tile, count - 1);
      if (take(rest.slice(tile.length + 1), left - 1)) return true;
      counts.set(tile, count);
    }
    return false;
  }
  return text(answer) && answer === answer.trim() && take(answer, tiles.length);
}

function checkTiles(e, phrase, ensure) {
  ensure(Array.isArray(e.tokens) && e.tokens.every(s => text(s) && s === s.trim() &&
    (!phrase || ro(s) || /^\d+$/u.test(s))) &&
    Array.isArray(e.answers) && e.answers.length && e.answers.every(a =>
      canBuild(a, e.tokens, phrase) && (!phrase || !(' ' + e.tokens.join(' ') + ' ').includes(' ' + a + ' '))),
    e.id + (phrase ? ': shuffle tiles and leave one or two spare positions for each exact answer'
      : ': cannot build every answer with the supplied tiles'));
}

function checkChoice(e, ensure) {
  const russian = e.template === 'T1';
  const options = e.choices;
  ensure(russian ? [false, undefined].includes(e.choicesInRomanian) : e.choicesInRomanian === true,
    e.id + ': wrong choice language flag');
  ensure(Array.isArray(options) && options.length >= 2 && options.every(russian ? ru : ro) &&
    new Set(options.map(norm)).size === options.length && e.answers.length === 1 && options.includes(e.answers[0]),
    e.id + ': expected distinct choices and one literal key');
}

export function checkTemplate(e, ensure) {
  if (!Array.isArray(e.answers) || !e.answers.length || !e.answers.every(text)) {
    ensure(false, e.id + ': empty answer key');
    return;
  }
  const t = e.template;
  const choice = ['T1', 'T2', 'T4'].includes(t) || (t === 'T7' && e.kind === 'choice');
  const tiles = t === 'T3' || (t === 'T7' && !choice && e.tokens !== undefined);
  const audio = ['T1', 'T2', 'T6', 'T7'].includes(t);
  ensure(text(t) && /^T[1-7]$/u.test(t) && e.kind === (choice ? 'choice' : 'transform'), e.id + ': invalid template or kind');
  ensure(audio ? speech(e.audio) : e.audio === undefined, e.id + ': invalid audio');
  ensure(!choice && !tiles ? e.acceptMissingMarks === true : e.acceptMissingMarks === undefined,
    e.id + ': acceptMissingMarks only for typed answers');
  if (choice) checkChoice(e, ensure);
  else {
    ensure(e.choices === undefined && e.choicesInRomanian === undefined && e.answers.every(ro) &&
      new Set(e.answers.map(fold)).size === e.answers.length, e.id + ': invalid or duplicate Romanian key');
  }
  if (tiles) checkTiles(e, true, ensure);
  else ensure(e.tokens === undefined, e.id + ': unexpected tiles');
  if (t === 'T6') ensure(e.answers.length === 1 && e.answers[0] === e.audio, e.id + ': dictation must match audio');
  if (t === 'T7') ensure(e.mode === 'practice', e.id + ': dialogue only in practice');
}

export function checkAdditionalExercise(e, ensure) {
  if (e.template !== undefined) checkTemplate(e, ensure);
  else if (e.tokens !== undefined) checkTiles(e, false, ensure);
}

export function checkPhraseGoal(id, controls, delayed, ensure) {
  const typed = e => !e.recovery && e.template === 'T5' && e.kind === 'transform' &&
    e.acceptMissingMarks === true && !e.audio && !e.tokens;
  ensure(controls.some(typed), id + ': missing independent text response in control');
  ensure(controls.some(e => !e.recovery && (e.template === 'T2' || e.template === 'T6') && speech(e.audio)),
    id + ': missing T2 or T6 in control');
  ensure(delayed.some(typed), id + ': missing independent text response in retention');
}

const forbidden = /сколько (?:букв|слогов|слоговых)|посчитайте|цифрой|карточка №|только (?:конечный )?знак|слит|слил|исчезли пробелы|восстановите пробелы|выпишите (?:особую|только|ударный)|через (?:пробел|запятую)|в исходном порядке|по порядку через|вставьте только пропущенный фрагмент|учебн\S* помет/iu;

function checkTaskText(id, prompt, explanation, ensure) {
  ensure(!forbidden.test(prompt) && !/\/[^/\s]*[əɨʃʒ][^/\s]*\//u.test(prompt + ' ' + explanation),
    id + ': prohibited format B.3');
}

function checkPractice(c, items, ensure) {
  const n = items.length;
  ensure(n >= 8 && n <= 12 && n + c.sections.length <= 16, c.id + ': practice or step count');
  const types = items.map(e => e.template);
  for (const type of ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']) {
    const count = types.filter(t => t === type).length;
    ensure(count >= 1 && count <= 3, c.id + ': expected 1–3 ' + type);
  }
  ensure(types.indexOf('T7') === n - 2 && types.at(-1) === 'T7', c.id + ': finish with two dialogue turns');
  if (n === 10) ensure(types.slice(0, 2).sort().join(' ') === 'T1 T2' &&
    types.slice(2, 5).sort().join(' ') === 'T3 T4 T5' && types.slice(5, 8).sort().join(' ') === 'T1 T3 T6',
    c.id + ': expected groups T1/T2, T3/T4/T5, T6/T1/T3, T7/T7');
  const count = fn => items.filter(fn).length;
  ensure(count(e => speech(e.audio)) * 2 >= n, c.id + ': too little audio');
  ensure(count(e => ['T3', 'T5', 'T7'].includes(e.template)) * 3 >= n, c.id + ': too few whole phrases');
  ensure(count(e => e.kind === 'choice' && !e.audio) * 3 <= n, c.id + ': too many text choices');
  const other = items.filter(e => e.template !== 'T1');
  ensure(other.filter(e => words(e.answers[0]).length <= 1).length * 10 <= other.length * 3,
    c.id + ': too many short answers');
  const russian = items.map(e => (e.prompt.match(/[а-яё]+(?:-[а-яё]+)*/giu) ?? []).length);
  ensure(Math.max(...russian) <= 20 && russian.reduce((a, b) => a + b, 0) <= n * 12,
    c.id + ': Russian prompt length');
  const latin = items.map(e => (e.prompt.match(/\p{Script=Latin}/gu) ?? []).length /
    Math.max(1, (e.prompt.match(/\p{L}/gu) ?? []).length));
  ensure(latin.reduce((a, b) => a + b, 0) >= n * 0.3, c.id + ': too little Latin text in prompts');
  for (const [i, e] of items.entries()) {
    if (i) ensure(!e.answers.some(a => items[i - 1].answers.map(norm).includes(norm(a))), e.id + ': adjacent key');
  }
}

function checkExercises(c, ensure) {
  const groups = {practice: [], control: [], retention: []};
  for (const e of c.exercises) {
    if (!Object.hasOwn(groups, e.mode)) continue;
    groups[e.mode].push(e);
    const id = c.id + '.' + e.mode + '.' + String(groups[e.mode].length).padStart(2, '0');
    ensure(e.id === id && !e.recovery && (e.practiceRevision ?? 1) === 1 &&
      (e.sinceSchedulePolicy ?? 5) === 5, e.id + ': expected initial exercise ' + id);
    ensure([e.prompt, e.familyId, e.hint, e.explanation].every(text), e.id + ': empty task field');
    checkTemplate(e, ensure);
    checkTaskText(id, e.prompt + ' ' + (e.context ?? ''), e.explanation, ensure);
    const size = e.explanation.trim().split(/\s+/u).length;
    ensure(size >= 6 && size <= 20, e.id + ': explanation must contain 6–20 words');
  }
  checkPractice(c, groups.practice, ensure);
  ensure(groups.control.map(e => e.template).sort().join(' ') === 'T2 T5 T5 T6', c.id + ': control mix');
  for (const {id} of c.objectives) {
    const own = e => e.objectiveId === id;
    checkPhraseGoal(id, groups.control.filter(own), groups.retention.filter(own), ensure);
  }
  ensure(groups.retention.length >= 2 && groups.retention.length <= 3, c.id + ': expected 2–3 scheduled checks');
  ensure(c.exercises.filter(e => e.kind === 'choice' && !e.audio).length * 3 <= c.exercises.length,
    c.id + ': too many text choices');
}

function checkSupport(c, recovery, coverage, transfers, ensure) {
  ensure(Array.isArray(recovery) && recovery.length === 2, c.id + ': two recovery prompts required');
  for (const [i, {id}] of c.objectives.entries()) {
    const prompt = recovery?.[i];
    const match = text(prompt) && /^[^[\]]*\[([^[\]]+)\][^[\]]*$/u.exec(prompt);
    ensure(match && match[1].split('|').every(ro) && text(prompt.replace(/\[.*\]/u, '')), id + ': invalid recovery');
    if (text(prompt)) checkTaskText(id, prompt, '', ensure);
    const link = coverage[id];
    ensure(link && c.sections.some(s => s.key === link.section) && c.examples.some(e => e.ro === link.example) &&
      [link.genre, link.source?.title, link.source?.url, link.source?.note, link.transferPrompt].every(text) &&
      !transfers.has(norm(link.transferPrompt)), id + ': incomplete coverage or repeated transfer prompt');
    if (text(link?.transferPrompt)) transfers.add(norm(link.transferPrompt));
  }
}

export function checkPhraseProfile(c, chapters, recovery, coverage, transfers, ensure) {
  checkTheory(c, chapters, ensure);
  checkProduction(c, ensure);
  checkExercises(c, ensure);
  checkSupport(c, recovery, coverage, transfers, ensure);
}
