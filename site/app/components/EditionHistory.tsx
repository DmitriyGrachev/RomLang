'use client';

import {useEffect, useState, type ReactNode} from 'react';
import {savedMarksNote} from '../screens/lesson-audio.tsx';
import {loadChapter} from '../../lib/course/content-client';
import {attemptReview, type ChapterEditions} from '../../lib/course/editions';
import type {DeepExercise, StudyEvidence} from '../../lib/course/deep-types';

export function EditionHistory({chapterId, children}: {
  chapterId: string;
  children: (editions: ChapterEditions) => ReactNode;
}) {
  const [loaded, setLoaded] = useState<{id: string; editions?: ChapterEditions}>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void loadChapter(chapterId).then(
      bundle => { if (active) setLoaded({id: chapterId, editions: bundle.editions}); },
      () => { if (active) setLoaded({id: chapterId}); },
    );
    return () => { active = false; };
  }, [chapterId, retry]);

  if (loaded?.id !== chapterId) return <p role="status">Загружаем прежнюю редакцию…</p>;
  if (!loaded.editions) return <p role="alert">Не удалось загрузить прежнюю редакцию.{' '}
    <button className="text-button" onClick={() => {setLoaded(undefined); setRetry(value => value + 1);}}>Повторить</button>
  </p>;
  return children(loaded.editions);
}

export function ArchivedAttempt({item, receipt}: {item: DeepExercise; receipt: StudyEvidence}) {
  return <EditionHistory key={receipt.chapterId} chapterId={receipt.chapterId}>{editions => {
    const {exercise, result, note} = attemptReview(item, receipt, editions);
    if (!note) return <p role="alert">Прежняя редакция задания недоступна.</p>;
    return <>
      <p className="deep-notice">{note}</p>
      <p>{exercise.prompt}</p>
      {exercise.context && <p>{exercise.context}</p>}
      {exercise.translation && <p>{exercise.translation}</p>}
      {exercise.choices && <ul>{exercise.choices.map((choice, i) => <li key={i}>{choice}</li>)}</ul>}
      <p>Твой ответ — {receipt.answer}</p>
      <p>{{correct: 'Верно', incorrect: 'Неверно', pending: 'Ожидает проверки', spelling: 'Проверь диакритику'}[result.status]}</p>
      {result.canonical && <p lang="ro">{result.canonical}</p>}
      {savedMarksNote(exercise, receipt)}
      <p>{exercise.explanation}</p>
    </>;
  }}</EditionHistory>;
}
