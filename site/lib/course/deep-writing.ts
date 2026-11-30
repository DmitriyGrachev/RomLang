import type {DeepChapter} from './deep-types.ts';

export function writingRubric<T>(
  task: {rubric: T[]; transferRubric?: T[]},
  scenario: 'main' | 'transfer',
): T[] {
  return (scenario === 'transfer' && task.transferRubric) || task.rubric;
}

export function writingAssignment(chapter: DeepChapter, scenario: 'main' | 'transfer') {
  const task = chapter.writing;
  const transfer = scenario === 'transfer';
  return {
    prompt: transfer ? task.transferPrompt : task.prompt,
    // A new assignment must never accidentally disclose the first assignment's sources.
    sources: (transfer ? task.transferSources : task.sources) ?? [],
    plan: (transfer && task.transferPlan) || task.plan,
    rubric: writingRubric(task, scenario),
    targetWords: (transfer && task.transferTargetWords) || task.targetWords,
  };
}
