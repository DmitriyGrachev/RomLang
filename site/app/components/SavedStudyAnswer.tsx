'use client';

import {useState, type ReactNode} from 'react';
import {ArchivedAttempt} from './EditionHistory';
import {previousExerciseText} from '../../lib/course/editions';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../../lib/course/deep-types';
import {CLOCK_RETRY, newLearningEvent, studyContactTime} from '../../lib/course/learning-event';
import type {Learning} from './useLearning';

export async function queueStudyHelp(learning: Learning, chapter: DeepChapter, target: DeepExercise) {
  const at = studyContactTime(chapter, target.objectiveId, learning.snapshot.study, Date.now());
  if (at === undefined) throw new Error(CLOCK_RETRY);
  learning.sendPrepared(newLearningEvent('study', {
    chapterId: chapter.id, action: 'help', targetId: target.id,
  }, new Date(at).toISOString()));
  if (!await learning.whenQueued()) throw new Error('Не удалось сохранить подсказку. Попробуй ещё раз.');
}

/** A correct historical answer can be the key to a future check. */
export function SavedStudyAnswer({learning, chapter, exerciseId, children, skip, receipt}: {
  learning: Learning;
  chapter?: DeepChapter;
  exerciseId?: string;
  receipt?: StudyEvidence;
  children: ReactNode;
  skip?: () => void;
}) {
  const [opened, setOpened] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const item = chapter?.exercises.find(e => e.id === exerciseId);
  if (!chapter || !item) return children;
  if (item.mode === 'practice' || opened === item.id) {
    return receipt && previousExerciseText(chapter, item.id, receipt.rules)
      ? <ArchivedAttempt item={item} receipt={receipt}/> : children;
  }

  const reveal = async () => {
    setSaving(true);
    try {
      await queueStudyHelp(learning, chapter, item);
      setOpened(item.id);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  };
  return <>
    <button type="button" className="text-button" disabled={saving} onClick={reveal}>
      Открыть ответ (считается подсказкой)
    </button>
    {skip && <button type="button" className="text-button" onClick={skip}>Дальше без разбора</button>}
    {error && <p role="alert">{error}</p>}
  </>;
}
