import {useState} from 'react';
import {SayButton} from '../ds/SayButton.tsx';
import {Button} from '../ds/Button.tsx';
import type {DeepExercise, StudyEvidence} from '../../lib/course/deep-types.ts';
import {commaFeedback, normalizeForAnswerKey} from '../../lib/course/deep-grading.ts';
import {omitsRomanianMarks} from '../../lib/course/engine.ts';

export function hasLessonAudio(item: DeepExercise) {
  return Boolean(item.audio);
}

export function LessonAudio({item, answered, busy, onHelp, onPlayback, onDefer}: {
  item: DeepExercise;
  answered: boolean;
  busy?: boolean;
  onHelp?: () => Promise<boolean>;
  onPlayback?: (played: boolean) => void;
  onDefer?: () => void;
}) {
  const [failure, setFailure] = useState('');
  const [revealed, setRevealed] = useState(false);
  if (!item.audio) return null;
  const playback = {
    onFallback(message: string) {
      setFailure(message);
      onPlayback?.(false);
    },
    onComplete() {
      setFailure('');
      onPlayback?.(true);
    },
  };
  return <div className="rl-ds rl-lesson-listen">
    <span><SayButton text={item.audio} rate={1} label="Послушать в обычном темпе" {...playback}/> 1×</span>
    <span><SayButton text={item.audio} rate={0.75} label="Послушать медленно" {...playback}/> 0,75×</span>
    {failure && <p role="status">{failure}</p>}
    {!answered && failure && onDefer && <>
      <p>Звук недоступен. Попробуй ещё раз или продолжи позже. Задание останется без ответа.</p>
      <Button disabled={busy} onClick={onDefer}>Отложить</Button>
    </>}
    {!answered && !revealed && onHelp && <Button disabled={busy} onClick={async () => {
      if (await onHelp()) setRevealed(true);
    }}>Показать текст с помощью</Button>}
    <div aria-live="polite">{(answered || revealed) && <p lang="ro">{item.audio}</p>}</div>
  </div>;
}

export function audioChoiceLanguage(item: DeepExercise) {
  const romanian = item.choicesInRomanian ?? !item.choices?.some(choice => /\p{Script=Cyrillic}/u.test(choice));
  return romanian ? 'ro' : 'ru';
}

export function savedMarksNote(item: DeepExercise, receipt?: Pick<StudyEvidence, 'status' | 'answer' | 'canonical' | 'rules' | 'exerciseId'>) {
  const punctuation = receipt?.answer && commaFeedback(receipt.answer, item, receipt);
  if (punctuation) return <p>{punctuation}</p>;
  if (receipt?.status !== 'correct' || !receipt.canonical || !receipt.answer) return null;
  const entered = normalizeForAnswerKey(receipt.answer, item);
  const expected = normalizeForAnswerKey(receipt.canonical, item);
  return entered !== expected && omitsRomanianMarks(entered, expected)
    ? <p>В ответе пропущена диакритика. Запомни написание с румынскими буквами.</p> : null;
}
