import {orderedOptions} from './exercise-order.ts';
import {normalizeDeep, studyAnswerFeedback} from './deep-grading.ts';
import {needsStudyRepair} from './study-session-core.ts';
import type {CoverageLink} from './coverage-material.ts';
import type {DeepChapter, DeepExample, DeepExercise, StudyEvidence} from './deep-types.ts';
import type {LearningEvent} from './types.ts';

export const theoryWordLimit = 120;
type Section = DeepChapter['sections'][number];
type LessonExercise = DeepExercise & {tokens?: readonly string[]; audio?: string; choicesInRomanian?: boolean};

export type LessonStep =
  | {kind: 'theory'; id: string; section: Section; paragraphs: string[]; examples: DeepExample[]}
  | {kind: 'practice'; id: string; exercise: LessonExercise; choices?: string[]; repair: boolean};

function theoryExcerpt(section: Section) {
  const paragraphs: string[] = [];
  let remaining = theoryWordLimit;
  for (const paragraph of section.body) {
    const words = paragraph.trim().split(/\s+/u);
    if (words.length <= remaining) {
      paragraphs.push(paragraph);
      remaining -= words.length;
      continue;
    }
    if (!paragraphs.length) {
      const prefix = words.slice(0, remaining).join(' ');
      const sentences = prefix.match(/^.*[.!?](?=\s|$)/u)?.[0];
      paragraphs.push(sentences || prefix + '…');
    }
    break;
  }
  return paragraphs;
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

export function buildLessonSteps(chapter: DeepChapter, history: readonly StudyEvidence[], coverage: Record<string, CoverageLink> = {}, choiceSeed = history.length): LessonStep[] {
  const authored = chapter.exercises.filter(item => item.mode === 'practice');
  const batches = practiceBatches(authored, chapter.sections.length - 1);
  const links = chapter.objectives.map(objective => coverage[objective.id]).filter(link => link !== undefined);
  const makePractice = (exercise: DeepExercise): LessonStep => ({
    kind: 'practice', id: exercise.id, exercise, repair: false,
    choices: exercise.choices && orderedOptions(exercise.choices, `${exercise.id}:${choiceSeed}`),
  });
  const steps = chapter.sections.flatMap((section, index): LessonStep[] => {
    // Prefer the teaching section recorded in the published coverage.
    const matched = batches.findIndex(batch => batch.length > 1 && coverage[batch[0].objectiveId]?.section === section.key);
    const multi = matched === -1 ? batches.findIndex(batch => batch.length > 1) : matched;
    const [batch] = batches.splice(Math.max(0, multi), 1);
    const linked = new Set(links.filter(link => link.section === section.key).map(link => link.example));
    const rotated = chapter.examples.map((_, offset) => chapter.examples[(index * 2 + offset) % chapter.examples.length]);
    const examples = rotated.sort((a, b) => Number(linked.has(b.ro)) - Number(linked.has(a.ro))).slice(0, 2);
    return [
      {kind: 'theory', id: `${chapter.id}:section:${index}`, section, paragraphs: theoryExcerpt(section), examples},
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
  if (!revealsAnswer) return steps;

  // Keep the theory card cadence and the authored spacing when regrouping would leak a key.
  let index = 0;
  return steps.map(step => step.kind === 'theory' ? step : makePractice(authored[index++]));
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
  if (step.repair || !needsStudyRepair({status})) return;
  return {...step, id: `${step.id}:repair`, repair: true};
}
