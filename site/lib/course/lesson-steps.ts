import {isRetiredExercise} from './learner-path.ts';
import {orderedOptions} from './exercise-order.ts';
import {normalizeDeep, studyAnswerFeedback} from './deep-grading.ts';
import {needsStudyRepair} from './study-session-core.ts';
import type {CoverageLink} from './coverage-material.ts';
import type {BriefScreen, DeepChapter, DeepExample, DeepExercise, StudyEvidence} from './deep-types.ts';
import type {LearningEvent} from './types.ts';

type Section = DeepChapter['sections'][number];
type LessonExercise = DeepExercise & {tokens?: readonly string[]; audio?: string; choicesInRomanian?: boolean};

export type Presentation = {ask?: string} & (
  | {as: 'choice'; options: string[]}
  | {as: 'listen'; say: string; options?: string[]}
  | {as: 'tiles'; tokens: string[]; extra?: string[]}
);

export type LessonStep =
  | {kind: 'theory'; id: string; section: Section; paragraphs: string[]; examples: DeepExample[];
      /** Есть у глав с короткой теорией. Пустой список — шаг скрыт, но место в уроке сохранено. */
      brief?: BriefScreen[];
      rows: {form: DeepChapter['forms'][number]; cells: string[]}[]}
  | {kind: 'practice'; id: string; exercise: LessonExercise; sectionKey?: Section['key']; choices?: string[]; presentation?: Presentation; repair: boolean};

type TheoryCard = Extract<LessonStep, {kind: 'theory'}>;
type TheoryScreen = Pick<TheoryCard, 'paragraphs' | 'rows' | 'examples'>;

// Only the enclosing step has a checkpoint. Keep each paragraph, table row
// with its own headers, and bilingual example intact on a single screen.
export function theoryScreens(card: TheoryCard): TheoryScreen[] {
  const screens: TheoryScreen[] = [];
  let used = 0;
  function fit(...parts: string[]) {
    const size = parts.join(' ').match(/\S+/gu)?.length ?? 0;
    if (!screens.length || used + size > 120) {
      screens.push({paragraphs: [], rows: [], examples: []});
      used = 0;
    }
    used += size;
    return screens[screens.length - 1];
  }
  for (const paragraph of card.paragraphs) fit(paragraph).paragraphs.push(paragraph);
  for (const row of card.rows) fit(row.form.title, ...row.form.headers, ...row.cells).rows.push(row);
  for (const example of card.examples) fit(example.ro, example.ru).examples.push(example);
  return screens;
}

function words(text: string) {
  return ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
}

// Checkpoints store numeric positions. Enrich existing cards only, after the final
// practice order is known, including chapters that revert to authored spacing.
function prepareTheory(chapter: DeepChapter, steps: LessonStep[], coverage: Record<string, CoverageLink>) {
  let card: Extract<LessonStep, {kind: 'theory'}> | undefined;
  const seen = new Set<string>();
  const sections = new Set<Section['key']>();
  for (const step of steps) {
    if (step.kind === 'theory') {
      card = step;
      sections.add(card.section.key);
      // A rule brought forward for practice has already been read.
      card.paragraphs = card.paragraphs.filter(paragraph => !seen.has(paragraph));
      for (const paragraph of card.paragraphs) seen.add(paragraph);
      continue;
    }
    if (!card) continue;
    const short = Boolean(card.brief);
    const link = coverage[step.exercise.objectiveId];
    const linked = chapter.sections.find(section => section.key === link?.section);
    const key = words(step.exercise.answers[0] ?? '');
    const matches = (text: string) => key.length > 2 && words(text).includes(key);
    const source = linked?.body.some(matches) ? linked : chapter.sections.find(section => section.body.some(matches));
    const reading = chapter.brief?.find(screen => screen.readingSection &&
      screen.tasks.some(task => chapter.id + '.' + task === step.exercise.id));
    step.sectionKey = reading?.readingSection ?? source?.key ?? linked?.key ?? card.section.key;
    // Короткие экраны готовит автор: длинные абзацы в урок не подтягиваем.
    if (short) continue;
    // Bring forward the prerequisites along with the matching rule.
    const section = source ?? (linked && !sections.has(linked.key) ? linked : undefined);
    if (section) {
      for (const paragraph of section.body) {
        if (!seen.has(paragraph)) {
          card.paragraphs.push(paragraph);
          seen.add(paragraph);
        }
        if (!source || matches(paragraph)) break;
      }
    }
    if (linked && !sections.has(linked.key)) {
      const example = chapter.examples.find(item => item.ro === link.example && matches(item.ro));
      if (example && !card.examples.includes(example)) card.examples.push(example);
    }
    if (source || key.length <= 2) continue;
    for (const form of chapter.forms) {
      const cells = form.rows.find(row => row.some(matches));
      if (!cells) continue;
      if (!card.rows.some(row => row.cells === cells)) card.rows.push({form, cells});
      break;
    }
  }
  return steps;
}

function practiceBatches(items: DeepExercise[], gaps: number) {
  // Sections have no objective IDs. Keep the authored order within each objective.
  const byObjective = new Map<string, DeepExercise[]>();
  for (const exercise of items) {
    const group = byObjective.get(exercise.objectiveId) ?? [];
    group.push(exercise);
    byObjective.set(exercise.objectiveId, group);
  }
  const groups = [...byObjective.values()];
  const minimum = groups.reduce((total, exercises) => total + (exercises.length > 1 ? Math.ceil(exercises.length / 3) : 0), 0);
  let extra = Math.max(0, gaps - minimum);
  return groups.flatMap(exercises => {
    if (exercises.length === 1) return [exercises];
    // Two triples can become three pairs when a chapter needs an additional gap.
    let sizeTwo = (3 - exercises.length % 3) % 3;
    const triples = (exercises.length - 2 * sizeTwo) / 3;
    const splits = Math.min(extra, Math.floor(triples / 2));
    extra -= splits;
    sizeTwo += splits * 3;
    const batches: DeepExercise[][] = [];
    for (let index = 0; index < exercises.length;) {
      const size = batches.length < sizeTwo ? 2 : 3;
      batches.push(exercises.slice(index, index + size));
      index += size;
    }
    return batches;
  });
}

export function isVisibleLessonStep(step: LessonStep) {
  if (step.kind === 'theory') return step.brief?.length !== 0;
  return !isRetiredExercise(step.exercise.id);
}

// Four cards with two closing dialogue turns. At ten tasks the groups are 2/3/3/2.
function phraseSteps(chapter: DeepChapter, items: DeepExercise[], makePractice: (item: DeepExercise) => LessonStep) {
  const middle = Math.ceil((items.length - 4) / 2);
  const starts = [0, 2, 2 + middle, items.length - 2, items.length];
  return chapter.sections.flatMap((section, index): LessonStep[] => [
    {kind: 'theory', id: `${chapter.id}:section:${index}`, section, paragraphs: [...section.body], rows: [],
      examples: chapter.examples.slice(index * 2, index === 3 ? undefined : index * 2 + 2)},
    ...items.slice(starts[index], starts[index + 1]).map(item => ({...makePractice(item), sectionKey: section.key})),
  ]);
}

export function buildLessonSteps(chapter: DeepChapter, history: readonly StudyEvidence[], coverage: Record<string, CoverageLink> = {}, choiceSeed = history.length,
  presentation?: Readonly<Record<string, Presentation>>): LessonStep[] {
  const authored = chapter.exercises.filter(item => item.mode === 'practice');
  // Saved checkpoints use positions. Keep the existing batches (including
  // earlier interleaved revisions) and put subsequent additions after them.
  const firstAddition = authored.findIndex(item => {
    if (item.sinceSchedulePolicy === 5 && (item.practiceRevision ?? 1) > 1) return true;
    const entry = chapter.editionIndex?.[item.id];
    return (item.practiceRevision ?? 1) > 1 && entry && 'base' in entry && entry.base === null;
  });
  const boundary = firstAddition > 0 ? firstAddition : authored.length;
  const makePractice = (exercise: DeepExercise): LessonStep => {
    const view = chapter.level !== 'A0' && !exercise.audio && !exercise.tokens && !exercise.choices
      && exercise.kind !== 'explain' ? presentation?.[exercise.id] : undefined;
    const options = exercise.choices ?? (view?.as !== 'tiles' ? view?.options : undefined);
    return {
      kind: 'practice', id: exercise.id, exercise, repair: false,
      choices: options && orderedOptions(options, `${exercise.id}:${choiceSeed}`),
      ...(view && {presentation: view}),
    };
  };
  if ('profile' in chapter && chapter.profile === 'phrase') return phraseSteps(chapter, authored, makePractice);
  const batches = practiceBatches(authored.slice(0, boundary), chapter.sections.length - 1);
  const links = chapter.objectives.map(objective => coverage[objective.id]).filter(link => link !== undefined);
  const steps = chapter.sections.flatMap((section, index): LessonStep[] => {
    // Prefer the teaching section recorded in the published coverage.
    const matched = batches.findIndex(batch => batch.length > 1 && coverage[batch[0].objectiveId]?.section === section.key);
    const multi = matched === -1 ? batches.findIndex(batch => batch.length > 1) : matched;
    const [batch] = batches.splice(Math.max(0, multi), 1);
    const linked = new Set(links.filter(link => link.section === section.key).map(link => link.example));
    const rotated = chapter.examples.map((_, offset) => chapter.examples[(index * 2 + offset) % chapter.examples.length]);
    const examples = rotated.sort((a, b) => Number(linked.has(b.ro)) - Number(linked.has(a.ro))).slice(0, 2);
    return [
      {kind: 'theory', id: `${chapter.id}:section:${index}`, section, paragraphs: [...section.body], examples, rows: [],
        ...(chapter.brief && {brief: chapter.brief.filter(screen => screen.section === section.key)})},
      ...(batch ?? []).map(makePractice),
    ];
  });
  steps.push(...batches.flatMap(batch => batch.map(makePractice)));
  const sharesAnswer = (left: DeepExercise, right: DeepExercise) =>
    left.answers.some(answer => right.answers.some(candidate => normalizeDeep(answer) === normalizeDeep(candidate)));
  const originalNeighbors = new Map(authored.map((item, index) => [item.id, authored[index + 1]?.id]));
  const scheduled = steps.flatMap(step => step.kind === 'practice' ? [step.exercise] : []);
  const revealsAnswer = scheduled.some((item, index) => {
    const next = scheduled[index + 1];
    return next && originalNeighbors.get(item.id) !== next.id && sharesAnswer(item, next);
  });
  // Keep the theory card cadence and the authored spacing when regrouping would leak a key.
  let index = 0;
  const ordered = revealsAnswer ? steps.map(step => step.kind === 'theory' ? step : makePractice(authored[index++])) : steps;
  ordered.push(...authored.slice(boundary).map(makePractice));
  prepareTheory(chapter, ordered.filter(isVisibleLessonStep), coverage);
  return ordered;
}

export function lessonPracticePayload(chapterId: string, step: Extract<LessonStep, {kind: 'practice'}>, answer: string, helped: boolean) {
  return {chapterId, action: 'attempt', exerciseId: step.exercise.id, answer, assisted: helped || step.repair};
}

export function lessonEvidence(event: LearningEvent): StudyEvidence {
  return {...event.payload, id: event.id, at: event.at} as StudyEvidence;
}

export function lessonFeedback(receipt: StudyEvidence, exercise: DeepExercise) {
  return studyAnswerFeedback(receipt.answer ?? '', exercise, receipt);
}

export function lessonRepair(step: Extract<LessonStep, {kind: 'practice'}>, status: StudyEvidence['status']) {
  // Same first-pass miss policy as study-session. Each missed step appends once.
  if (step.repair || !isVisibleLessonStep(step) || !needsStudyRepair({status})) return;
  return {...step, id: `${step.id}:repair`, repair: true};
}
