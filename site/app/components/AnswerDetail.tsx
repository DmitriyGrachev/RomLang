import type {DeepChapter, DeepExercise, StudyEvidence} from '../../lib/course/deep-types.ts';
import {answerNote} from '../../lib/course/answer-notes/index.ts';

export function AnswerDetail({chapter, item, receipt}: {
  chapter: Pick<DeepChapter, 'id' | 'pitfalls'>;
  item: DeepExercise;
  receipt?: StudyEvidence;
}) {
  const note = answerNote(chapter, item, receipt);
  return note ? <p><strong>В твоём ответе</strong> · {note.message}</p> : null;
}
