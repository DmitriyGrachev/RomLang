import {useState} from 'react';
import {SayButton} from '../ds/SayButton.tsx';
import {Button} from '../ds/Button.tsx';
import type {DeepExercise} from '../../lib/course/deep-types.ts';

type AudioItem = DeepExercise & {audio?: string; choicesInRomanian?: boolean};

export function hasLessonAudio(item: AudioItem) {
  return Boolean(item.audio);
}

export function LessonAudio({item, answered, onHelp}: {
  item: AudioItem;
  answered: boolean;
  onHelp?: () => boolean;
}) {
  const [failure, setFailure] = useState('');
  const [revealed, setRevealed] = useState(false);
  if (!item.audio) return null;
  return <div className="rl-ds rl-lesson-listen">
    <span><SayButton text={item.audio} rate={1} label="Послушать в обычном темпе" onFallback={setFailure}/> 1×</span>
    <span><SayButton text={item.audio} rate={0.75} label="Послушать медленно" onFallback={setFailure}/> 0,75×</span>
    {failure && <p role="status">{failure}</p>}
    {failure && !answered && !revealed && onHelp && <Button onClick={() => {
      if (onHelp()) setRevealed(true);
    }}>Показать текст с помощью</Button>}
    <div aria-live="polite">{(answered || revealed) && <p lang="ro">{item.audio}</p>}</div>
  </div>;
}

export function audioChoiceLanguage(item: AudioItem) {
  return item.audio && item.choicesInRomanian === false ? 'ru' : 'ro';
}
