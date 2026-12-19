import assert from 'node:assert/strict';
import test from 'node:test';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {orderedOptions} from '../lib/course/exercise-order.ts';
import type {DeepChapter, DeepExercise, PhraseTemplate} from '../lib/course/deep-types.ts';
import {checkGrid, checkPhraseProfile} from '../scripts/validate-phrase-profile.mjs';
import {checkActivePools, checkAuthoredPool} from '../scripts/validate-profile-pools.mjs';
import {violations} from '../scripts/validate-practice.mjs';

test('phrase tiles never show the entire answer in order, even during repair', () => {
  let total = 0;
  for (const chapter of deepChapterMap.values()) {
    if (chapter.profile !== 'phrase') continue;
    for (const item of chapter.exercises) {
      if (!item.tokens) continue;
      for (const seed of [item.id, item.id + ':repair']) {
        const tiles = orderedOptions(item.tokens, seed).join(' ').toLocaleLowerCase('ro');
        for (const answer of item.answers) {
          assert.ok(!(' ' + tiles + ' ').includes(' ' + answer.toLocaleLowerCase('ro') + ' '), seed);
        }
      }
      total++;
    }
  }
  assert.equal(total, 24);
});

type Ensure = (ok: unknown, message: string) => void;
function errors(check: (ensure: Ensure) => void) {
  const issues: string[] = [];
  check((ok, message) => { if (!ok) issues.push(message); });
  return issues;
}

function lesson() {
  const id = 'G.A0.09';
  const objectives = [1, 2].map(n => ({id: id + '.o' + n, label: 'Ответить собеседнику ' + n, skill: 'speaking' as const}));
  const exercises: DeepExercise[] = [];
  function task(mode: DeepExercise['mode'], template: PhraseTemplate, answer: string, audio?: string) {
    const n = exercises.filter(e => e.mode === mode).length + 1;
    const key = id + '.' + mode + '.' + String(n).padStart(2, '0');
    const choice = ['T1', 'T2', 'T4'].includes(template);
    const e: DeepExercise = {
      id: key, objectiveId: objectives[mode === 'control' ? Math.floor((n - 1) / 2) : (n - 1) % 2].id, familyId: key,
      mode, template, kind: choice ? 'choice' : 'transform', audio,
      prompt: 'La magazin. Ответь ' + n, hint: 'Учитывай ситуацию.',
      explanation: 'Эта реплика подходит для разговора с продавцом.', answers: [answer],
    };
    if (choice) {
      e.choices = [answer, template === 'T1' ? 'Пока' : 'Nu.'];
      e.choicesInRomanian = template !== 'T1';
    } else if (template === 'T3') e.tokens = [...answer.split(' ').reverse(), 'eu'];
    else e.acceptMissingMarks = true;
    exercises.push(e);
  }
  task('practice', 'T1', 'Добрый день', 'Bună ziua!');
  task('practice', 'T2', 'Da, sigur.', 'Doriți un bon?');
  task('practice', 'T3', 'Un ceai.');
  task('practice', 'T4', 'Vă mulțumesc!');
  task('practice', 'T5', 'La revedere!');
  task('practice', 'T6', 'O cafea.', 'O cafea.');
  task('practice', 'T1', 'До завтра', 'Pe mâine!');
  task('practice', 'T3', 'Bună seara!');
  task('practice', 'T7', 'Nu, mulțumesc.', 'O pungă?');
  task('practice', 'T7', 'Cu cardul.', 'Cum plătiți?');
  task('control', 'T2', 'Bine, mulțumesc!', 'Ce mai faceți?');
  task('control', 'T5', 'O zi bună!');
  task('control', 'T6', 'Ne vedem mâine.', 'Ne vedem mâine.');
  task('control', 'T5', 'Mulțumesc mult!');
  task('retention', 'T5', 'Vă rog.');
  task('retention', 'T5', 'Pe curând!');
  for (const e of exercises) if (e.mode !== 'practice') e.context = 'У кассы ' + e.id;
  const examples = ['Bună ziua!', 'La revedere!', 'Bună seara!', 'Un ceai.', 'O cafea.', 'Cu cardul.',
    'Vă mulțumesc!', 'Pe mâine!'].map(ro => ({ro, ru: 'Перевод', why: 'Вежливо.'}));
  const rubric = ['a', 'b', 'c', 'd'].map(key => ({key, label: 'Ясность', description: 'Фраза понятна.'}));
  const questions = [1, 2, 3].map(n => ({prompt: 'Кто? ' + n, answers: ['Ana'], explanation: 'Она.', format: 'short' as const}));
  const chapter: DeepChapter = {
    id, level: 'A0', title: 'В магазине', summary: 'Разговор', strand: 'Румынский для жизни в Бухаресте',
    profile: 'phrase', sinceSchedulePolicy: 5, soundChapterId: 'G.A0.02', grammarChapterId: 'G.A1.03',
    prerequisites: [], legacyLessonIds: ['A1.04'], academyIds: [], sourceIds: ['doom'], objectives, exercises,
    sections: (['meaning', 'formation', 'usage', 'contrasts'] as const).map(key => ({key, title: 'Ответь', body: ['Пример.']})),
    forms: [{title: 'Формы', headers: ['А', 'Б'], rows: [['da', 'nu']], note: 'Регистр'}],
    contrasts: [{left: examples[0], right: examples[1], why: 'Регистр'}],
    selfExplanation: ['Что сказать?'], pitfalls: [1, 2].map(() => ({wrong: 'a', right: 'b', why: 'Причина'})),
    examples, vocabulary: examples.map(({ro, ru}) => ({ro, ru, note: 'нейтр.'})),
    speaking: {prompt: 'Ответь.', model: 'Bună ziua!', followUps: ['Кто?', 'Где?', 'Как?'], rubric},
    writing: {prompt: 'Напиши.', transferPrompt: 'Пригласи.', plan: ['а', 'б', 'в'], targetWords: [3, 5], rubric},
    listening: {title: 'В магазине', questions, transferQuestions: questions,
      script: 'Ana: Bună!\nIon: Salut!\nAna: Ce faci?\nIon: Bine.',
      transferScript: 'Ana: Bună ziua!\nIon: Bună!\nAna: Un ceai?\nIon: Da.'},
  };
  return {chapter, recovery: ['Что скажешь? [Mulțumesc!]', 'Как попрощаешься? [Pa!]'],
    coverage: Object.fromEntries(objectives.map((o, i) => [o.id, {section: 'usage', example: examples[i].ro,
      genre: 'чат', source: {title: 'Книга', url: 'https://example.org', note: 'Глава'}, transferPrompt: 'Ответь ' + i}]))};
}

function inspect({chapter, recovery, coverage}: ReturnType<typeof lesson>) {
  return errors(ensure => {
    checkPhraseProfile(chapter, deepChapterMap, recovery, coverage, new Set(), ensure);
    checkAuthoredPool(chapter, ensure);
  });
}

test('каждой цели нужны собственные T5 и T2/T6, а также плановый T5 до добавления резерва', () => {
  for (const change of ['swap', 'audio', 'retention'] as const) {
    const {chapter, recovery, coverage} = lesson();
    const [first, second] = chapter.objectives;
    const [reply, written, dictation, , delayed] = chapter.exercises.filter(e => e.mode !== 'practice');
    let expected: string;
    if (change === 'swap') {
      // Общий состав T2/T5/T6/T5 и по две семьи на цель сохранены.
      written.objectiveId = second.id;
      dictation.objectiveId = first.id;
      expected = first.id + ': missing independent text response in control';
    } else if (change === 'audio') {
      reply.objectiveId = second.id;
      expected = first.id + ': missing T2 or T6 in control';
    } else {
      Object.assign(delayed, {template: 'T4', kind: 'choice', choicesInRomanian: true,
        choices: [delayed.answers[0], 'Da.']});
      delete delayed.acceptMissingMarks;
      expected = first.id + ': missing independent text response in retention';
    }
    const full = addRecoveryChecks(chapter, {[chapter.id]: recovery});
    for (const issues of [
      errors(ensure => checkPhraseProfile(chapter, deepChapterMap, recovery, coverage, new Set(), ensure)),
      errors(ensure => checkAuthoredPool(chapter, ensure)),
      errors(ensure => checkActivePools([full], [], ensure)),
    ]) {
      assert.ok(issues.includes(expected), change + ': ' + issues.join(', '));
      if (change === 'swap') assert.ok(issues.includes(second.id + ': missing T2 or T6 in control'));
    }
  }
});

test('все варианты резерва проверяются в исходной строке и после генерации T5', () => {
  const data = lesson();
  const {chapter, recovery} = data;
  for (const bad of ['Не знаю', 'Da|Не знаю', 'Nu|Ştiu|Da', 'Да|Nu']) {
    recovery[0] = 'Что скажешь? [' + bad + ']';
    assert.ok(inspect(data).includes('G.A0.09.o1: invalid recovery'));
  }
  recovery[0] = 'Что скажешь? [Mulțumesc!|Mersi!]';
  assert.deepEqual(inspect(data), []);
  const full = addRecoveryChecks(chapter, {[chapter.id]: recovery});
  assert.deepEqual(errors(ensure => checkActivePools([full], [], ensure)), []);
  for (const {id} of chapter.objectives) {
    const spare = full.exercises.find(e => e.objectiveId === id && e.recovery)!;
    assert.equal(spare.template, 'T5');
    assert.equal(spare.kind, 'transform');
    assert.equal(spare.acceptMissingMarks, true);
    assert.ok(!spare.audio);
    const changes: Partial<DeepExercise>[] = [
      {template: undefined}, {template: 'T6', audio: 'Pa!', answers: ['Pa!']}, {kind: 'gap'},
      {acceptMissingMarks: false}, {acceptMissingMarks: undefined}, {answers: ['Da', 'Не знаю']},
      {audio: 'Ce faci?'}, {tokens: ['Pa!', 'Da.']},
    ];
    for (const change of changes) {
      const exercises = full.exercises.map(e => e === spare ? {...e, ...change} : e);
      const issues = errors(ensure => checkActivePools([{...full, exercises}], [], ensure));
      assert.ok(issues.some(s => s.startsWith(spare.id + ':')), JSON.stringify(change));
    }
  }
});

test('А0 допускает только исходную сетку или все 12 новых глав перед исходными', () => {
  const old = Array.from({length: 8}, (_, i) => ({id: 'G.A0.0' + (i + 1), level: 'A0'}));
  const added = Array.from({length: 12}, (_, i) => ({
    id: 'G.A0.' + String(i + 9).padStart(2, '0'), level: 'A0', profile: 'phrase',
  }));
  const full = [...added, ...old];
  const grid = (list: typeof old, count = list.length) => errors(ensure => checkGrid('A0', list, count, ensure));
  assert.deepEqual(grid(old), []);
  assert.deepEqual(grid(full), []);
  for (const bad of [full.slice(1), [...old, ...added], [...added, ...old.slice(1), old[1]],
    [...added.slice(1), {id: 'G.A0.21', level: 'A0'}, ...old], [{...old[0], ...{profile: 'phrase'}}, ...old.slice(1)]]) {
    assert.ok(grid(bad).length);
  }
  assert.ok(grid(full, 8).length);
  assert.ok(grid(old, 20).length);
  assert.ok(errors(ensure => checkGrid('A1', [{id: 'G.A1.01', level: 'A1', profile: 'phrase'}], 1, ensure)).length);
});

test('в диктанте открыт только звук, все каналы контроля и резервы проверяются', () => {
  const {chapter, recovery} = lesson();
  const full = addRecoveryChecks(chapter, {[chapter.id]: recovery});
  const dictation = full.exercises[12];
  const check = (task: DeepExercise) => violations([{...full, exercises: [task]}], {});
  assert.deepEqual(check(dictation), []);
  for (const field of ['prompt', 'translation', 'context']) {
    assert.ok(check({...dictation, [field]: 'Ne vedem maine!'}).includes(dictation.id + ':keyOpen'));
  }
  assert.ok(check({...dictation, template: 'T5'}).includes(dictation.id + ':keyOpen'));
  const example = 'Ne vedem mâine.';
  assert.ok(violations([{...full, examples: [{ro: example}]}], {}).includes(dictation.id + ':examples'));
  const choice = full.exercises[10];
  assert.ok(check({...choice, audio: choice.answers[0]}).includes(choice.id + ':keyChoice'));
  assert.ok(check({...choice, prompt: choice.audio!}).includes(choice.id + ':transcript'));
  for (const e of [full.exercises[11], full.exercises[14], full.exercises.at(-1)!]) {
    const task = {...e, answers: [...e.answers, 'Vă aștept aici.']};
    for (const field of ['prompt', 'context', 'translation', 'audio', 'hint']) {
      assert.ok(check({...task, [field]: 'Va astept aici.'}).includes(e.id + ':keyOpen'));
    }
    assert.ok(violations([{...full, examples: [{ro: example}], exercises: [{...e, audio: example}]}], {})
      .includes(e.id + ':examples'));
  }
  const twin = {...full.exercises[11], id: 'other'};
  assert.ok(violations([{...full, exercises: [...full.exercises, twin]}], {}).includes('other:repeatedSituation'));
  twin.context = 'В кафе';
  assert.ok(violations([{...full, exercises: [...full.exercises, twin]}], {}).includes('other:repeatedCheck'));
});

test('расшифровка проверяется в каждой позиции отдельно от ключа и соседних вариантов', () => {
  const {chapter} = lesson();
  const task = {...chapter.exercises[10], audio: 'Cât e ora?', answers: ['E ora două.']};
  for (const source of [chapter, deepChapterMap.get('G.A0.01')!]) {
    const check = (choices: string[]) => violations([{...source,
      exercises: [{...task, choices, sinceSchedulePolicy: 5}]}], {});
    assert.deepEqual(check(['Cât e', 'ora?', task.answers[0]]), []);
    for (const transcript of ['Cât e ora?', 'Spune, CAT   e ora!']) {
      for (let i = 0; i < 4; i++) {
        const choices = ['Da.', task.answers[0], 'Nu.'];
        choices.splice(i, 0, transcript);
        assert.deepEqual(check(choices), [task.id + ':transcript']);
      }
    }
  }
});

test('в старой фонетике разрешено услышать слово, но нельзя прочитать его в условии или дистракторе', () => {
  const chapter = deepChapterMap.get('G.A0.02')!;
  const check = (e: DeepExercise) => violations([{...chapter, exercises: [e]}], {});
  const spelling = chapter.exercises.find(e => e.id.endsWith('.retention.salut'))!;
  assert.deepEqual(check(spelling), []);
  for (const option of ['Bună!', 'BUNĂ', 'Scrie Buna!']) {
    for (let i = 0; i <= spelling.choices!.length; i++) {
      const choices = [...spelling.choices!];
      choices.splice(i, 0, option);
      assert.deepEqual(check({...spelling, choices}), [spelling.id + ':transcript']);
    }
  }
  const dictation = chapter.exercises.find(e => e.id.endsWith('.control.tara'))!;
  assert.deepEqual(check(dictation), []);
  for (const field of ['prompt', 'translation', 'hint', 'context']) {
    const issues = check({...dictation, [field]: 'Țară.'});
    assert.ok(issues.includes(dictation.id + ':transcript'));
    assert.ok(issues.includes(dictation.id + ':keyOpen'));
  }
  const repair = chapter.exercises.find(e => e.id.endsWith('.control.pe-tabla'))!;
  assert.deepEqual(check(repair), []);
  assert.deepEqual(check({...repair, acceptMissingMarks: true}), [repair.id + ':keyOpen']);
  assert.deepEqual(check({...repair, hint: 'Măr.'}), [repair.id + ':keyOpen']);
});

test('вывод проверяется после генерации, резерв не заменяет плановую отсрочку', () => {
  const c = structuredClone(deepChapterMap.get('G.A0.01')!);
  const old = c.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5);
  c.exercises = old;
  const goal = old.filter(e => e.objectiveId === c.objectives[0].id);
  const reserve = goal.find(e => e.recovery)!;
  const active = (retired: string[]) => errors(ensure => checkActivePools([c], retired, ensure));
  assert.deepEqual(active([]), []);
  assert.ok(active(['unknown']).length);
  assert.ok(active([reserve.id, reserve.id]).length);
  assert.ok(active([reserve.id]).some(s => s.includes('recovery')));
  for (const mode of ['practice', 'control', 'retention']) {
    assert.ok(active(goal.filter(e => !e.recovery && e.mode === mode).map(e => e.id)).length);
  }
  const replacement = {...reserve, id: 'new', familyId: 'new', sinceSchedulePolicy: 5};
  c.exercises.push(replacement);
  assert.deepEqual(active([reserve.id]), []);
  replacement.familyId = goal.find(e => e.mode === 'retention' && !e.recovery)!.familyId;
  assert.ok(active([reserve.id]).length);
});

test('расширение не маскирует потерю старых минимумов и не меняет номер старой практики', () => {
  const c = structuredClone(deepChapterMap.get('G.A0.01')!);
  c.exercises = c.exercises.filter(e => !e.recovery && (e.sinceSchedulePolicy ?? 1) < 5);
  const check = () => errors(ensure => checkAuthoredPool(c, ensure));
  const extra = {...c.exercises.find(e => e.mode === 'practice')!, id: 'extra', familyId: 'extra', sinceSchedulePolicy: 5};
  c.exercises.push(extra);
  assert.ok(check().some(s => s.includes('practiceRevision')));
  extra.practiceRevision = 2;
  assert.deepEqual(check(), []);
  const control = c.exercises.find(e => e.mode === 'control')!;
  c.exercises = c.exercises.filter(e => e !== control);
  c.exercises.push({...control, id: 'next', familyId: 'next', sinceSchedulePolicy: 5});
  assert.ok(check().some(s => s.includes('control 5/6')));
});

test('дополнения старых глав проверяют каждый ключ из плиток и объявленный шаблон', () => {
  const source = deepChapterMap.get('G.A0.01')!;
  const original = source.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5);
  const extra: DeepExercise = {
    ...lesson().chapter.exercises[2], id: 'extra', familyId: 'extra', objectiveId: source.objectives[0].id,
    sinceSchedulePolicy: 5, practiceRevision: 2, answers: ['Eu sunt aici.'], tokens: ['aici.', 'Eu', 'tu', 'sunt'],
  };
  function check(change: Partial<DeepExercise>, pass: boolean) {
    const chapter = {...source, exercises: [...original, {...extra, ...change}]};
    const authored = {...chapter, exercises: chapter.exercises.filter(e => !e.recovery)};
    for (const issues of [errors(ensure => checkAuthoredPool(authored, ensure)),
      errors(ensure => checkActivePools([chapter], [], ensure))]) {
      if (pass) assert.deepEqual(issues, []);
      else assert.ok(issues.some(s => s.startsWith('extra:')), JSON.stringify(change));
    }
  }
  for (const template of ['T3', undefined] as const) {
    check({template}, true);
    check({template, tokens: ['Eu', 'aici', 'tu']}, false);
    check({template, answers: [...extra.answers, 'Eu sunt sunt aici.']}, false);
    check({template, answers: [...extra.answers, 'Eu sunt acolo.']}, false);
    check({template, answers: [...extra.answers, 'Eu sunt aici']}, false);
  }
  check({tokens: undefined}, false);
  check({template: 'T5', tokens: undefined, acceptMissingMarks: true}, true);
  check({template: 'T5', tokens: undefined}, false);
  check({template: 'T6', tokens: undefined, acceptMissingMarks: true, audio: 'Tu ești aici.'}, false);
  check({template: 'T7', mode: 'control', audio: 'Unde ești?'}, false);
});

test('профиль проходит с двумя самостоятельными целями и сгенерированными резервами', () => {
  const data = lesson();
  assert.deepEqual(inspect(data), []);
  const full = addRecoveryChecks(data.chapter, {[data.chapter.id]: data.recovery});
  assert.deepEqual(errors(ensure => checkActivePools([full], [], ensure)), []);
  assert.deepEqual(violations([full], {}), []);
});

test('границы практики, выбор и плитки в T7, третья плановая отсрочка', () => {
  for (const n of [8, 12]) {
    const data = lesson();
    const {id, exercises} = data.chapter;
    if (n === 8) exercises.splice(6, 2);
    else exercises.splice(8, 0,
      {...exercises[2], familyId: 'extra1', tokens: ['ceai!', 'eu', 'Doresc'], answers: ['Doresc ceai!']},
      {...exercises[3], familyId: 'extra2', choices: ['Pe mâine!', 'Pa!'], answers: ['Pe mâine!']});
    exercises.slice(0, n).forEach((e, i) => { e.id = id + '.practice.' + String(i + 1).padStart(2, '0'); });
    const first = exercises[n - 2];
    first.kind = 'choice';
    first.choicesInRomanian = true;
    first.choices = [...first.answers, 'Da.'];
    delete first.acceptMissingMarks;
    const last = exercises[n - 1];
    last.tokens = ['cardul.', 'eu', 'Cu'];
    delete last.acceptMissingMarks;
    const third = {...exercises[n + 4], id: id + '.retention.03', familyId: 'alternate',
      prompt: 'Ответь вечером.', answers: ['Noapte bună!']};
    exercises.push(third);
    assert.deepEqual(inspect(data), []);
    third.familyId = exercises[0].familyId;
    assert.ok(inspect(data).length);
  }
});

test('неполный профиль, неверные связи, подмена формата и недостижимая цель отклоняются', () => {
  const changes: ((c: DeepChapter, tasks: DeepExercise[]) => void)[] = [
    c => { c.soundChapterId = 'G.A0.09'; },
    c => { c.grammarChapterId = 'G.A1.99'; },
    c => { c.legacyLessonIds = ['A1.03']; },
    c => { c.sinceSchedulePolicy = 4; },
    c => { c.sections.reverse(); },
    c => { c.sections[0].body = ['слово '.repeat(41)]; },
    c => { c.vocabulary!.reverse(); },
    c => { c.listening.transferScript = c.listening.script; },
    c => { c.listening.script = c.listening.script.replace('Salut!', 'Привет!'); },
    c => { c.listening.questions[0].format = 'full'; },
    c => { c.speaking.model = ''; },
    (_, t) => { t[0].audio = 'Ana: Salut!'; },
    (_, t) => { t[0].choices![1] = 'Da'; },
    (_, t) => { t[1].choicesInRomanian = false; },
    (_, t) => { t[1].choices!.push(t[1].answers[0]); },
    (_, t) => { t[1].answers.push('Nu.'); },
    (_, t) => { t[3].audio = 'Salut!'; },
    (_, t) => { t[4].acceptMissingMarks = false; },
    (_, t) => { t[4].answers = ['Bună ziua!', 'Buna ziua!']; },
    (_, t) => { t[5].answers.push('O altă cafea.'); },
    (_, t) => { t[5].audio = 'Un ceai.'; },
    (_, t) => { t[6].answers = t[5].answers; },
    (_, t) => { t[7].prompt = 'Посчитайте буквы.'; },
    (_, t) => { t[8].audio = undefined; },
    (_, t) => { t[8] = {...t[8], kind: 'choice', choicesInRomanian: true, choices: [t[8].answers[0], 'Da.'],
      tokens: ['mulțumesc.', 'Nu,', 'eu'], acceptMissingMarks: undefined}; },
    (_, t) => { t[9].template = 'T5'; },
    (_, t) => { t[10].familyId = t[11].familyId; },
    (_, t) => { t[11].familyId = t[0].familyId; },
    (_, t) => { t[14].familyId = t[10].familyId; },
    (_, t) => { t.pop(); },
    (_, t) => { t.forEach(e => { e.prompt = 'Только русский текст.'; }); },
  ];
  for (const change of changes) {
    const data = lesson();
    change(data.chapter, data.chapter.exercises);
    assert.ok(inspect(data).length, String(change));
  }
  const data = lesson();
  data.recovery[0] = 'Что скажешь? [Da|]';
  assert.ok(inspect(data).length);
});

test('плитки учитывают повторные позиции, пунктуацию, каждый вариант и лишние слова', () => {
  const data = lesson();
  const e = data.chapter.exercises[2];
  e.answers = ['Da da bine.'];
  e.tokens = ['bine.', 'Da', 'nu', 'da'];
  assert.deepEqual(inspect(data), []);
  e.answers = ['da da bine.'];
  assert.ok(inspect(data).length);
  e.tokens = ['bine.', 'da', 'nu', 'da'];
  assert.deepEqual(inspect(data), []);
  for (const tiles of [['bine', 'da', 'nu', 'da'], ['bine.', 'da', 'da'], ['da', 'da', 'bine.', 'nu'],
    ['bine.', 'da', 'da', 'eu', 'tu', 'noi']]) {
    e.tokens = tiles;
    assert.ok(inspect(data).length);
  }
  e.tokens = ['bine.', 'da', 'nu', 'da'];
  e.answers.push('Da, bine.');
  assert.ok(inspect(data).length);
});
