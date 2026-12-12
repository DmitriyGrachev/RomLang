import type {ListeningQuestion} from './deep-types.ts';

export type ListeningKey = Pick<ListeningQuestion, 'answers' | 'frames'>;

export function listeningAnswerKey({answers, frames = []}: ListeningKey) {
  const variants = new Set(answers);
  for (const frame of frames) {
    for (const answer of answers) {
      variants.add(frame.replace('{}', () => answer));
    }
  }
  return {kind: 'gap' as const, answers: [...variants]};
}

type CoverageChapter = {
  id: string;
  listening: Record<'questions' | 'transferQuestions', readonly ListeningQuestion[]>;
};

export function listeningCoverageGaps(chapters: readonly CoverageChapter[]) {
  const gaps: string[] = [];
  for (const chapter of chapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      chapter.listening[group].forEach(({answers, frames, format, prompt}, index) => {
        if (frames?.length || format === 'short') return;
        if (answers.every(answer => answer.trim().split(/\s+/u).length <= 4)) {
          gaps.push(`${chapter.id}.listening.${group}[${index}] ${prompt}`);
        }
      });
    }
  }
  return gaps;
}
