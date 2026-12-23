"use client";

import {useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState} from 'react';
import {playCourseAudio, stopCourseAudio} from '../../lib/course/audio-playback.ts';
import {isReplayKey, playSignal, soundEnabled, toggleSound, watchSound} from '../../lib/course/lesson-sound.ts';
import {SayButton} from '../ds/SayButton.tsx';
import {Button} from '../ds/Button.tsx';
import type {DeepExercise, StudyEvidence} from '../../lib/course/deep-types.ts';
import {normalizeForAnswerKey, punctuationSlip} from '../../lib/course/deep-grading.ts';
import {omitsRomanianMarks} from '../../lib/course/engine.ts';

function useSoundSetting() {
  const [enabled, setEnabled] = useState(soundEnabled);
  useEffect(() => watchSound(() => setEnabled(soundEnabled())), []);
  return enabled;
}

export function useLessonSound(stepId?: string) {
  const enabled = useSoundSetting();
  const [message, setMessage] = useState('');
  const cancel = useRef<() => void>(undefined);
  const silence = useRef<() => void>(undefined);
  const release = useCallback(() => {
    cancel.current?.();
    silence.current?.();
    cancel.current = silence.current = undefined;
  }, []);
  useLayoutEffect(() => {
    window.addEventListener('pagehide', release);
    return () => {
      window.removeEventListener('pagehide', release);
      release();
    };
  }, [release, stepId]);

  const stop = useCallback(() => {
    release();
    stopCourseAudio();
    setMessage('');
  }, [release]);
  const toggle = useCallback(() => {
    toggleSound();
    if (!soundEnabled()) stop();
  }, [stop]);

  const play = useCallback((text: string, slow = false, role?: number) => {
    stop();
    if (!text.trim()) return;
    cancel.current = playCourseAudio({
      cues: [{text}], browserOnly: true, role, rate: slow ? 0.75 : 1,
      onFallback: setMessage,
    });
  }, [stop]);

  /** Reads a card that has just appeared. It stays silent when the lesson sound is off. */
  const say = useCallback((text: string) => {
    if (!soundEnabled() || !text.trim()) return;
    stop();
    cancel.current = playCourseAudio({
      cues: [{text}], browserOnly: true, automatic: true, rate: 1,
      onFallback: setMessage,
    });
  }, [stop]);

  const feedback = useCallback((correct: boolean, text?: string) => {
    if (!soundEnabled()) return;
    stop();
    silence.current = playSignal(correct);
    if (!text?.trim()) return;
    cancel.current = playCourseAudio({
      cues: [{text}], browserOnly: true, automatic: true, rate: 1,
      onFallback: setMessage,
    });
  }, [stop]);

  return {enabled, toggle, play, say, stop, feedback, message};
}

export function hasLessonAudio(item: DeepExercise) {
  return Boolean(item.audio);
}

type LessonAudioProps = {
  item: Pick<DeepExercise, 'id' | 'audio'>;
  answered: boolean;
  busy?: boolean;
  enabled?: boolean;
  onHelp?: () => Promise<boolean>;
  onPlayback?: (played: boolean) => void;
  onDefer?: () => void;
};

export function LessonAudio(props: LessonAudioProps) {
  const {id, audio} = props.item;
  return <LessonAudioPlayer key={JSON.stringify([id, audio])} {...props} />;
}

function LessonAudioPlayer({item, answered, busy, enabled, onHelp, onPlayback, onDefer}: LessonAudioProps) {
  const [failure, setFailure] = useState('');
  const [revealed, setRevealed] = useState(false);
  const preference = useSoundSetting();
  const auto = enabled ?? preference;
  const root = useRef<HTMLDivElement>(null);
  const cancel = useRef<() => void>(undefined);
  const attempted = useRef(false);
  const [playing, setPlaying] = useState<number>();
  const {id, audio} = item;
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
  const play = (rate: number, automatic = false) => {
    if (!audio) return;
    attempted.current = true;
    setFailure('');
    cancel.current?.();
    setPlaying(rate);
    cancel.current = playCourseAudio({
      cues: [{text: audio}], browserOnly: true, automatic, rate,
      ...playback,
      onStop: () => setPlaying(undefined),
    });
  };

  const replay = useEffectEvent((automatic: boolean) => play(1, automatic));

  useEffect(() => () => cancel.current?.(), []);

  useEffect(() => {
    if (!audio || answered || !auto) {
      cancel.current?.();
      return;
    }
    // Отложенный старт переживает повторную установку эффектов в StrictMode.
    const timer = setTimeout(() => {
      if (!attempted.current && soundEnabled()) replay(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [id, audio, answered, auto]);

  useEffect(() => {
    if (!audio) return;
    function repeat(event: KeyboardEvent) {
      const player = root.current;
      if (!player || !isReplayKey(event) || player.closest('[hidden], [inert], [aria-hidden="true"]')) return;
      const target = typeof Element !== 'undefined' && event.target instanceof Element ? event.target : null;
      const dialog = target?.closest('dialog, [role="dialog"]');
      if (dialog && !dialog.contains(player)) return;
      // В старых уроках поле ответа в соседней форме.
      if (target?.closest('input, textarea, [contenteditable="true"], form')
        && !player.parentElement?.contains(target) && !target.closest('form')?.contains(player)) return;
      event.preventDefault();
      replay(false);
    }
    window.addEventListener('keydown', repeat);
    return () => window.removeEventListener('keydown', repeat);
  }, [audio]);

  if (!audio) return null;
  const control = (rate: number, label: string) => (
    <SayButton text={audio} rate={rate} label={label} {...playback}
      shortcut={rate === 1} playing={playing === rate}
      onRequest={() => playing === rate ? cancel.current?.() : play(rate)} />
  );
  return <div ref={root} className="rl-ds rl-lesson-listen">
    <span>{control(1, 'Послушать в обычном темпе')} <span className="rl-lesson-shortcut">Ctrl + Пробел</span></span>
    <span>{control(0.75, 'Послушать медленно')} Медленнее</span>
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
  const punctuation = receipt?.answer && punctuationSlip(receipt.answer, item, receipt);
  if (punctuation) return <p>{punctuation}</p>;
  if (receipt?.status !== 'correct' || !receipt.canonical || !receipt.answer) return null;
  const entered = normalizeForAnswerKey(receipt.answer, item);
  const expected = normalizeForAnswerKey(receipt.canonical, item);
  return entered !== expected && omitsRomanianMarks(entered, expected)
    ? <p>В ответе пропущена диакритика. Запомни написание с румынскими буквами.</p> : null;
}
