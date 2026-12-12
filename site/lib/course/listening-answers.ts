import type {ListeningQuestion} from './deep-types.ts';

export type ListeningKey = Pick<ListeningQuestion, 'answers' | 'frames'>;

function capitalize(text: string) {
  return text.charAt(0).toLocaleUpperCase('ro') + text.slice(1);
}

// Romanian typographic quotes „…” also accepted as plain ASCII quotes "…".
function asciiQuotes(text: string) {
  return text.replace(/[„”]/gu, '"');
}

/**
 * Accepted answers for a listening question: the short keys plus every
 * authored frame with each key substituted. A frame that opens with the key
 * starts the sentence with a capital letter, so the sample shown after
 * checking reads as a proper sentence.
 */
export function listeningAnswerKey({answers, frames = []}: ListeningKey) {
  const variants = new Set(answers);
  for (const frame of frames) {
    for (const answer of answers) {
      let sentence = frame.replace('{}', () => answer);
      if (frame.startsWith('{}')) sentence = capitalize(sentence);
      variants.add(sentence);
      const plain = asciiQuotes(sentence);
      if (plain !== sentence) variants.add(plain);
    }
  }
  return {kind: 'gap' as const, answers: [...variants]};
}

/** Instruction shown under a listening question. */
export function listeningFormatHint({frames, format}: Pick<ListeningQuestion, 'frames' | 'format'>) {
  return format === 'short' ? 'Ответьте кратко по-румынски.' :
    frames?.length || format === 'full' ? 'Можно ответить кратко или полным предложением.' : '';
}

type CoverageChapter = {
  id: string;
  listening: Record<'questions' | 'transferQuestions', readonly ListeningQuestion[]>;
};

/**
 * Every listening question must state how it may be answered: authored
 * frames, `format: 'full'` (verified full sentences are already among the
 * keys) or `format: 'short'`.
 */
export function listeningCoverageGaps(chapters: readonly CoverageChapter[]) {
  const gaps: string[] = [];
  for (const chapter of chapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      chapter.listening[group].forEach(({frames, format, prompt}, index) => {
        if (frames?.length || format === 'short' || format === 'full') return;
        gaps.push(`${chapter.id}.listening.${group}[${index}] ${prompt}`);
      });
    }
  }
  return gaps;
}
