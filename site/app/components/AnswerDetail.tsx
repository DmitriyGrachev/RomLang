import type {DeepChapter, DeepExercise, StudyEvidence} from '../../lib/course/deep-types.ts';
import {answerNote} from '../../lib/course/answer-notes/index.ts';
import type {Learning} from './useLearning';

export function AnswerDetail({chapter, item, receipt, learning}: {
  learning: Pick<Learning, 'pendingEventIds' | 'hasPending' | 'conflicts' | 'status'>;
  chapter: Pick<DeepChapter, 'id' | 'pitfalls'>;
  item: DeepExercise;
  receipt?: StudyEvidence;
}) {
  // A local snapshot includes optimistic attempts. An unrelated pending event
  // should not suppress feedback when the queue gives us individual IDs.
  if (!receipt || learning.status === 'loading' || (learning.pendingEventIds?.has(receipt.id) ?? learning.hasPending)
    || learning.conflicts.some(({event}) => event.id === receipt.id)) return null;
  const note = answerNote(chapter, item, receipt);
  return note ? <p><strong>В твоём ответе</strong> · {note.message}</p> : null;
}
