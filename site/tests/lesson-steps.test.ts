import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import test from 'node:test';
import {communicationChapters} from './fixtures/communication-chapters.ts';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapters, deepCounts} from '../lib/course/deep.ts';
import {lessonPresentation, lessonQuestion} from '../lib/course/exercise-presentation.ts';
import {lessonSpeech, shownLessonAnswer} from '../lib/course/lesson-display.ts';
import {normalizeDeep} from '../lib/course/deep-grading.ts';
import type {DeepExercise} from '../lib/course/deep-types.ts';
import {emptyLessonDraft, emptyLessonSession, lessonReportBudget, lessonReportText, readLessonSession, saveLessonSession, shouldKeepLessonCheckpoint} from '../lib/course/lesson-session.ts';
import {isVisibleLessonStep, buildLessonSteps, lessonEvidence, lessonFeedback, lessonRepair, theoryScreens, type LessonStep} from '../lib/course/lesson-steps.ts';
import {practiceItems} from '../lib/course/practice-draft.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

test('разбор произносит сохранённый вариант в полной фразе', () => {
  const practice = (id: string) => deepChapters.find(c => id.startsWith(c.id + '.'))!.exercises.find(i => i.id === id)!;
  const gap = practice('G.A1.03.practice.08');
  assert.equal(lessonSpeech(gap, 'e', 'El nu este din Cluj.'), 'El nu e din Cluj.');
  assert.equal(lessonSpeech(practice('G.B2.05.practice.01'), 'mi-l', 'Ana mi-l arată.'), 'Ana mi-l arată.');
  assert.equal(lessonSpeech(practice('G.A1.09.practice.03'), 'lui'), 'Cartea lui este nouă.');
  assert.equal(lessonSpeech({...gap, prompt: 'Впиши слово. Tu ___ aici?'}, 'ești'), 'Tu ești aici?');
  assert.equal(lessonSpeech({...gap, prompt: 'Впиши слова. Tu ___ ___?'}, 'ești'), 'ești');
});

test('образец можно составить из показанных плиток или выбрать в текущем списке', () => {
  const practice = (id: string) => deepChapters.find(c => id.startsWith(c.id + '.'))!.exercises.find(i => i.id === id)!;
  const item = practice('G.B2.30.practice.12');
  const tokens = ['cincizeci', 'la', 'sută'];
  assert.equal(shownLessonAnswer(item, {as: 'tiles', tokens}, item.answers[0]), 'cincizeci la sută');
  const pair = practice('G.B1.16.practice.a261');
  const options = ['era/este', 'este/era', 'este/este'];
  assert.equal(shownLessonAnswer(pair, {as: 'choice', options}, pair.answers[0]), 'este/era');
  assert.equal(shownLessonAnswer(pair), pair.answers[0]);
});

test('новая инструкция сохраняет пример, пропуск и дополнительные условия без повтора команд', () => {
  const practice = (id: string) => deepChapters.find(c => id.startsWith(c.id + '.'))!.exercises.find(i => i.id === id)!;
  for (const [id, ask, task] of [
    ['G.A1.03.practice.10', 'Собери вопрос без ошибки. Сохрани обращение Dumneavoastră.', 'Dumneavoastră ai timp?'],
    ['G.A1.18.practice.09', 'Собери фразу «Мы можем прийти». Начни с Noi и исправь только poate.', 'Noi poate veni.'],
    ['G.A1.03.practice.05', 'Выбери слово «они» для Аны и Ирины.', 'Ana și Irina: ___ sunt aici.'],
  ]) {
    const item = practice(id);
    assert.equal(lessonQuestion(item, ask), ask);
    assert.equal(lessonPresentation(item, ask).task, task);
  }
  const item = practice('G.A1.10.practice.15');
  const ask = 'Выбери «обычно» для фразы «___ lucrez dimineața».';
  assert.equal(lessonQuestion(item, ask), ask);
  assert.doesNotMatch(lessonQuestion(item, ask), /obicei/u);
  assert.match(lessonQuestion(item, 'Выбери ответ.'), /___ lucrez dimineața/u);
});

test('the teacher question budget accounts for the complete review payload', () => {
  const chapter = deepChapters[0];
  const targetId = chapter.exercises[0].id;
  const answer = 'Bună! 🙂\n';
  const question = 'x'.repeat(lessonReportBudget(answer));
  const payload = lessonReportText(answer, question);
  const validate = (answer: string) => validateStudyPayload({chapterId: chapter.id, action: 'review', targetId, answer},
    new Map([[chapter.id, chapter]]), [], '2026-11-30T12:00:00Z', () => undefined);
  assert.equal(payload, `Мой ответ: ${answer}\nВопрос к проверке: ${question}`);
  assert.equal(payload.length, 4000);
  assert.equal(validate(payload).answer, payload);
  assert.throws(() => validate(payload + 'x'), /Проверьте текст ответа/);
  assert.equal(lessonReportBudget('x'.repeat(4000)), 0);
});

test('finished checkpoints keep unconfirmed attempts and undiscarded questions', () => {
  const chapter = deepChapters[0];
  const step = buildLessonSteps(chapter, []).find(step => step.kind === 'practice')!;
  const receipt = lessonEvidence({id: 'answer', at: '2026-01-01T00:00:00.000Z', type: 'study',
    payload: {chapterId: chapter.id, action: 'attempt', exerciseId: step.exercise.id, status: 'pending'}});
  const session = {...emptyLessonSession, index: 1, receipts: {[step.id]: receipt.id}};
  const journal = {attempts: new Map([[step.id, receipt]]), savedReports: new Set<string>(),
    unconfirmedAttempts: new Set([step.id])};
  const steps = [step];

  assert.equal(shouldKeepLessonCheckpoint(steps, session, journal), true, 'optimistic grade in the queue');
  const unrelatedPending = {...journal, unconfirmedAttempts: new Set<string>()};
  assert.equal(shouldKeepLessonCheckpoint(steps, session, unrelatedPending), false, 'confirmed self-check');
  assert.equal(shouldKeepLessonCheckpoint(steps, session, {...unrelatedPending, attempts: new Map()}), true,
    'receipt lookup unresolved');
  assert.equal(shouldKeepLessonCheckpoint(steps, {...session, receipts: {}}, unrelatedPending), true,
    'missing or rejected receipt removed during reconciliation');

  const withQuestion = {...session, drafts: {[step.id]: {...emptyLessonDraft, report: 'Есть вопрос'}}};
  assert.equal(shouldKeepLessonCheckpoint(steps, withQuestion, unrelatedPending), true);
  assert.equal(shouldKeepLessonCheckpoint(steps, withQuestion, {...unrelatedPending, savedReports: new Set([step.id])}), false);
  const discarded = {...withQuestion, drafts: {[step.id]: {...emptyLessonDraft, report: ''}}};
  assert.equal(shouldKeepLessonCheckpoint(steps, discarded, unrelatedPending), false);
});

test('all chapters keep every section and practice task, in engine order within each objective', () => {
  assert.ok(deepChapters.length > 0);
  for (const chapter of deepChapters) {
    const steps = buildLessonSteps(chapter, [], publishedCoverage);
    assert.deepEqual(steps, buildLessonSteps(chapter, [], publishedCoverage), chapter.id);
    const cards = steps.filter(step => step.kind === 'theory');
    const practice = steps.filter(step => step.kind === 'practice');
    const original = chapter.exercises.filter(item => item.mode === 'practice');
    assert.deepEqual(practice.filter(isVisibleLessonStep).map(step => step.id).sort(),
      practiceItems(chapter, 'practice', []).map(item => item.id).sort());
    assert.deepEqual(cards.map(card => card.section), chapter.sections, chapter.id);
    assert.equal(new Set(steps.map(step => step.id)).size, steps.length, chapter.id);
    assert.equal(practice.length, original.length, chapter.id);
    for (const {id} of chapter.objectives) {
      assert.deepEqual(practice.filter(step => step.exercise.objectiveId === id).map(step => step.exercise),
        original.filter(exercise => exercise.objectiveId === id), id);
    }
    const seen = new Set<string>();
    for (const card of cards) {
      const remaining = card.section.body.filter(text => !seen.has(text));
      assert.deepEqual(card.paragraphs.slice(0, remaining.length), remaining, card.id);
      for (const paragraph of card.paragraphs) {
        assert.ok(!seen.has(paragraph), card.id);
        seen.add(paragraph);
      }
      assert.ok(card.examples.length >= 2, card.id);
      assert.ok(card.examples.every(example => chapter.examples.includes(example) && example.ro), card.id);
    }

    for (const section of chapter.sections) {
      const shown = [...seen].filter(text => section.body.includes(text));
      assert.deepEqual(shown, section.body, chapter.id + '.' + section.key);
    }

    const authoredOrder = practice.every((step, index) => step.exercise === original[index]);
    for (let index = 0; index < cards.length - 1; index++) {
      const gap = steps.slice(steps.indexOf(cards[index]) + 1, steps.indexOf(cards[index + 1]));
      const exercises = gap.filter(step => step.kind === 'practice').map(step => step.exercise);
      assert.equal(exercises.length, gap.length);
      assert.ok(exercises.length >= 1 && exercises.length <= 3, cards[index].id);
      if (!authoredOrder) assert.ok(exercises.every(exercise => exercise.objectiveId === exercises[0].objectiveId), cards[index].id);
    }
  }
});

test('compact screens preserve every block and all pre-pagination checkpoint positions', () => {
  const ids: string[] = [];
  const current: string[] = [];
  const prior: string[] = [];
  const stageFour: string[] = [];
  const stageFive: string[] = [];
  for (const chapter of deepChapters) {
    const added = (id: string) => {
      const entry = chapter.editionIndex?.[id];
      return entry && 'base' in entry && entry.base === null;
    };
    const existing = chapter.exercises.some(item => !added(item.id));
    let extended = false;
    for (const step of buildLessonSteps(chapter, [], publishedCoverage)) {
      current.push(step.id);
      if (chapter.profile !== 'phrase' && (step.kind === 'theory' || (step.exercise.sinceSchedulePolicy ?? 1) < 5)) {
        ids.push(step.id);
        if (!communicationChapters.has(chapter.id)) stageFive.push(step.id);
        if (chapter.sinceSchedulePolicy !== 4
          && (step.kind === 'theory' || (step.exercise.sinceSchedulePolicy ?? 1) < 4)) stageFour.push(step.id);
        if (existing) {
          if (added(step.id)) extended = true;
          else {
            assert.equal(extended, false, step.id + ' moved behind a new item');
            prior.push(step.id);
          }
        }
      }
      if (step.kind !== 'theory') continue;
      const screens = theoryScreens(step);
      for (const field of ['paragraphs', 'rows', 'examples'] as const) {
        assert.deepEqual(screens.map(screen => screen[field]).flat(), step[field], step.id);
      }
      for (const screen of screens) {
        const text = [
          ...screen.paragraphs,
          ...screen.rows.flatMap(({form, cells}) => [form.title, ...form.headers, ...cells]),
          ...screen.examples.flatMap(({ro, ru}) => [ro, ru]),
        ].join(' ').trim();
        assert.ok(text && text.split(/\s+/u).length <= 120, step.id);
      }
    }
  }
  assert.equal(current.length, deepCounts.practice + deepChapters.reduce((sum, chapter) => sum + chapter.sections.length, 0));
  assert.equal(ids.length, 3305);
  assert.equal(createHash('sha256').update(ids.join('\n')).digest('hex'),
    'b72ec0f8b3e0196db61c8905bab78e4e91d9c6b87cd5f631f6164ea72491ba06');
  assert.equal(stageFive.length, 2942);
  assert.equal(createHash('sha256').update(stageFive.join('\n')).digest('hex'),
    '6e1f9ee69df85fd6d0ff268a1651e6b97ce6f78313a84f1a7db6c91c68760a5e');
  assert.equal(prior.length, 2677);
  assert.equal(stageFour.length, 2810);
  assert.equal(createHash('sha256').update(stageFour.join('\n')).digest('hex'),
    '75b63b52f474874061f5fd5d2e04d44afb0d831c68e4656a19a3156dac39fc99');
  assert.equal(createHash('sha256').update(prior.join('\n')).digest('hex'),
    '0622bd800d87fa411ca9c43a32832b4b4113c098f5ca720c89f9aa79d11b12cd');
});

test('rules and examples precede the audited exercises on the paginated path', () => {
  for (const [chapterId, suffix, rule] of [
    ['G.A2.06', 'o2.1', /\bal\b/u],
    ['G.A2.12', 'o2.1', /\bfiu\b/u],
    ['G.B2.01', '03', /a lucra → am lucrat → lucra-.*Для eu это -sem.*к lucra- добавили -sem/u],
    ['G.B2.12', '05', /cu condiția să/u],
    ['G.B2.12', '03', /încât/u],
    ['G.A1.25', 't01', /Prenume и Prenumele, Nume и Numele/u],
    ['G.A2.32', 'c01', /individual .*în grup .*cu ghid/u],
    ['G.A2.33', 'extra1', /Mă bucur pentru Ana.*pentru tine/u],
    ['G.A2.33', 'extra2', /Mi-e teamă că.*a se teme.*Mă tem de/u],
    ['G.B1.18', 'a210', /a aprinde.*Am aprins o lumânare/u],
    ['G.B2.11', '17', /После a termina форма supin/u],
    ['G.B2.35', '02', /unei.*o noapte → două nopți/u],
    ['G.B2.36', 'sign', /rândunică.*barză/u],
    ['G.B2.38', 'gafa', /оплошность.*o gafă/u],
    ['G.B2.39', 'basket', /puterea de cumpărare scade/u],
    ['G.B2.39', 'weight', /взвешиванием \(cântărire\)/u],
    ['G.B2.39', 'air', /выбросы \(emisiile\)/u],
    ['G.B2.39', 'instrument', /замеров называют măsurători/u],
  ] as const) {
    const chapter = deepChapters.find(item => item.id === chapterId)!;
    const id = `${chapterId}.practice.${suffix}`;
    if (chapterId === 'G.A2.33') {
      const current = buildLessonSteps(chapter, [], publishedCoverage);
      const position = current.findIndex(step => step.id === id);
      assert.ok(position > 0);
      const shown = current.slice(0, position).flatMap(step => step.kind === 'theory' ? step.brief ?? [] : []);
      const text = shown.flatMap(screen => [...screen.text ?? [], ...screen.lines?.map(line => line.ro) ?? []]).join(' ');
      assert.match(text, suffix === 'extra1' ? /pentru tine.*Mă bucur pentru/iu : /Mi-e teamă că.*Mă tem de/u);
    }
    // The full article must still cover these rules in its original order.
    const steps = buildLessonSteps(chapterId === 'G.A2.33' ? {...chapter, brief: undefined} : chapter, [], publishedCoverage);
    const index = steps.findIndex(step => step.id === id);
    assert.ok(index > 0);
    const cards = steps.slice(0, index).filter(step => step.kind === 'theory').flatMap(theoryScreens);
    assert.match(cards.flatMap(card => card.paragraphs).join(' '), rule, chapterId);
    if (chapterId === 'G.B2.12' && suffix === '03') {
      assert.ok(cards.some(card => card.examples.some(example => example.ro.includes('încât'))));
    }
  }
});

test('G.A0.07 presents the four stress rules in order across theory screens', () => {
  const chapter = deepChapters.find(item => item.id === 'G.A0.07')!;
  const rules = buildLessonSteps(chapter, [], publishedCoverage)
    .filter(step => step.kind === 'theory').flatMap(theoryScreens)
    .flatMap(screen => screen.paragraphs).filter(text => text.startsWith('Тенденция '));
  assert.deepEqual(rules.map(text => text.split('.')[0]), ['Тенденция 1', 'Тенденция 2', 'Тенденция 3', 'Тенденция 4']);
});

test('a key found only in a later rule or table appears before practice, even without coverage', () => {
  const chapter = deepChapters.find(item => item.id === 'G.A2.01')!;
  const exercise = chapter.exercises.find(item => item.mode === 'practice')!;
  const form = {title: 'Формы', headers: ['Лицо', 'Форма'], rows: [['eu', 'fiu'], ['tu', 'fii']], note: ''};
  const fixture = {...chapter, forms: [form], sections: [
    {...chapter.sections[0], body: ['Вводная часть']},
    {...chapter.sections[1], body: ['Условие вводится через dacă.']},
  ], exercises: [{...exercise, answers: ['fiu']}, {...exercise, id: 'later', answers: ['dacă']}]};
  const [card, first, second] = buildLessonSteps(fixture, []);
  assert.ok(card.kind === 'theory' && first.kind === 'practice' && second.kind === 'practice');
  assert.deepEqual(card.rows, [{form, cells: form.rows[0]}]);
  assert.ok(card.paragraphs.includes(fixture.sections[1].body[0]));
  assert.equal(second.sectionKey, fixture.sections[1].key);
});

test('no canonical practice key remains hidden in a section already passed', () => {
  const normalize = (text: string) => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const missing: string[] = [];
  for (const chapter of deepChapters) {
    const passed: string[] = [];
    const visible: string[] = [];
    for (const step of buildLessonSteps(chapter, [], publishedCoverage)) {
      if (step.kind === 'theory') {
        passed.push(...step.section.body.map(normalize));
        for (const screen of theoryScreens(step)) {
          visible.push(...screen.paragraphs.map(normalize), ...screen.examples.map(item => normalize(item.ro)));
        }
        continue;
      }
      if (!isVisibleLessonStep(step)) continue;
      assert.ok(chapter.sections.some(section => section.key === step.sectionKey), step.id);
      const key = step.exercise.answers[0];
      if (!key) continue;
      const matches = (text: string) => text.includes(normalize(key));
      if (passed.some(matches) && !visible.some(matches)) missing.push(step.id);
    }
  }
  assert.deepEqual(missing, []);
});

test('a pre-change checkpoint at B2.12 step four restores the same exercise and stored grade', () => {
  const chapter = deepChapters.find(item => item.id === 'G.B2.12')!;
  const steps = buildLessonSteps(chapter, [], publishedCoverage);
  const id = 'G.B2.12.practice.03';
  const saved = {...emptyLessonSession, index: 3, receipts: {[id]: 'old-attempt'}};
  saveLessonSession(null, 'legacy-b2', saved);
  const restored = readLessonSession(null, 'legacy-b2', steps, chapter.id)!;
  assert.equal(steps[restored.index].id, id);
  const receipt = lessonEvidence({type: 'study', at: '2026-01-01T10:00:00Z', id: 'old-attempt',
    payload: {action: 'attempt', chapterId: chapter.id, exerciseId: id, answer: 'încât', status: 'wrong'}});
  assert.equal(restored.receipts[id], receipt.id);
  assert.equal(lessonFeedback(receipt, chapter.exercises.find(item => item.id === id)!).status, 'wrong');
  saveLessonSession(null, 'legacy-b2');
});

test('lesson scheduling introduces no adjacent shared answers in any chapter', () => {
  const overlaps = (items: readonly DeepExercise[]) => items.flatMap((item, index) => {
    const next = items[index + 1];
    const keys = new Set(item.answers.map(normalizeDeep));
    return next?.answers.some(answer => keys.has(normalizeDeep(answer))) ? [`${item.id} → ${next.id}`] : [];
  });
  for (const chapter of deepChapters) {
    const authored = new Set(overlaps(practiceItems(chapter, 'practice', [])));
    const scheduled = buildLessonSteps(chapter, [], publishedCoverage).filter(isVisibleLessonStep)
      .flatMap(step => step.kind === 'practice' ? [step.exercise] : []);
    assert.deepEqual(overlaps(scheduled).filter(pair => !authored.has(pair)), [], chapter.id);
  }
});

test('repairs never requeue a second miss and feedback uses a stored verdict', () => {
  const step = buildLessonSteps(deepChapters[0], []).filter(isVisibleLessonStep).find((entry): entry is Extract<LessonStep, {kind: 'practice'}> => entry.kind === 'practice')!;
  const repair = lessonRepair(step, 'incorrect')!;
  assert.equal(lessonRepair(repair, 'spelling'), undefined);
  assert.equal(lessonRepair(step, 'pending'), undefined);
  const stored = {id: 'stored', type: 'study', at: '2026-11-30T12:00:00Z', payload: {answer: 'țară', status: 'incorrect'}} as const;
  assert.equal(lessonFeedback(lessonEvidence(stored), step.exercise).status, 'incorrect');
});
