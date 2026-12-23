'use client';

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { loadDictionaryWords } from '../../lib/course/word-lookup.ts';
import { exposeTapWord, saveTapWord, tapCardId, tapGroups, tapPanelPosition, tapSegments, type TapWord } from '../../lib/course/word-tap.ts';
import type { Learning } from '../components/useLearning';
import { loadLessonLanguage } from '../screens/lesson-help.tsx';
import { SayButton } from './SayButton.tsx';

type Props = {
  text: string;
  chapterId: string;
  learning: Learning;
  onHelp?: () => void;
  mask?: string[];
  meanings?: Readonly<Record<string, string>>;
};

export function WordTap({ text, chapterId, learning, onHelp, mask, meanings }: Props) {
  const [matcher, setMatcher] = useState<Awaited<ReturnType<typeof loadLessonLanguage>>>();
  useEffect(() => {
    let active = true;
    void loadLessonLanguage().then(value => {
      if (active) setMatcher(value);
    }).catch(() => { /* Keep the original text readable offline. */ });
    return () => { active = false; };
  }, [chapterId]);

  const groups = useMemo(() => matcher && tapGroups(tapSegments(matcher, text, chapterId, mask, meanings)),
    [matcher, text, chapterId, mask, meanings]);
  if (!groups) return <>{text}</>;
  return <>{groups.map(({ before, text: part, word, after }, index) => {
    if (!word) return part;
    const key = JSON.stringify([index, learning.accountScope, chapterId, text, mask]);
    const trigger = <Trigger key={key} word={word} learning={learning} onHelp={onHelp} surface={part} />;
    return before || after ? <span key={key} className="rl-tap-group">{before}{trigger}{after}</span> : trigger;
  })}</>;
}

type TriggerProps = Pick<Props, 'learning' | 'onHelp'> & { word: TapWord; surface: string };

function Trigger({ word, learning, onHelp, surface }: TriggerProps) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const id = useId();

  useLayoutEffect(() => {
    const button = trigger.current;
    const popup = panel.current;
    if (!open || !button || !popup) return;
    popup.showPopover?.();
    const viewport = window.visualViewport;
    function position() {
      if (!button || !popup) return;
      const rect = button.getBoundingClientRect();
      const left = (viewport?.offsetLeft ?? 0) + 8;
      const top = (viewport?.offsetTop ?? 0) + 8;
      const right = left + (viewport?.width ?? document.documentElement.clientWidth) - 16;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 16;
      popup.style.maxWidth = Math.max(0, right - left) + 'px';
      popup.style.maxHeight = Math.max(0, bottom - top) + 'px';
      const point = tapPanelPosition(rect, popup.getBoundingClientRect(), { left, top, right, bottom });
      popup.style.left = point.left + 'px';
      popup.style.top = point.top + 'px';
    }
    function dismiss(event: Event) {
      if (event.target instanceof Node && !button?.contains(event.target) && !popup?.contains(event.target)) {
        setOpen(false);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button?.focus({ preventScroll: true });
    }
    position();
    popup.focus({ preventScroll: true });
    const observer = new ResizeObserver(position);
    observer.observe(popup);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    viewport?.addEventListener('resize', position);
    viewport?.addEventListener('scroll', position);
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return <>
    <button ref={trigger} type="button" className="rl-tap" lang="ro"
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={event => {
        event.stopPropagation();
        if (!open) onHelp?.();
        setOpen(!open);
      }}>{surface}</button>
    {open && <span ref={panel} id={id} role="dialog" popover="manual" lang="ru"
      aria-label={'Перевод слова ' + word.draft.ro} tabIndex={-1} className="rl-tap-panel rl-ds"
      onClick={event => event.stopPropagation()}>
      <span className="rl-tap-head">
        <b lang="ro">{word.draft.ro}</b>
        <SayButton text={word.draft.ro} />
        <button type="button" aria-label="Закрыть" onClick={() => {
          setOpen(false);
          trigger.current?.focus({ preventScroll: true });
        }}>×</button>
      </span>
      <Translation learning={learning} word={word} />
    </span>}
  </>;
}

function Translation({ learning, word }: Pick<TriggerProps, 'learning' | 'word'>) {
  const [words, setWords] = useState<Awaited<ReturnType<typeof loadDictionaryWords>>>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const exposed = useRef<string | undefined>(undefined);
  const saving = useRef(false);
  const { snapshot, send, status } = learning;
  const ready = learning.accountScope !== null && status !== 'loading' && status !== 'signin' && learning.hasSnapshot;

  useEffect(() => {
    let active = true;
    void loadDictionaryWords().then(value => {
      if (active) setWords(value);
    }, () => {
      if (active) setError('Не удалось загрузить словарь.');
    });
    return () => { active = false; };
  }, [retry]);

  const id = useMemo(() => words && tapCardId(word.draft, words, snapshot), [word, words, snapshot]);
  const saved = !!id && snapshot.savedWords.includes(id);
  useLayoutEffect(() => {
    if (!ready || !id || exposed.current === id || saving.current) return;
    try {
      exposeTapWord(id, send);
      exposed.current = id;
    } catch {
      let active = true;
      queueMicrotask(() => {
        if (active) setError('Не удалось записать показ перевода.');
      });
      return () => { active = false; };
    }
  }, [id, send, ready, retry]);

  return <>
    <span className="rl-tap-body" aria-live="polite">
      {!words && !error ? 'Загружаем словарь…' : <>
        {word.meaning}
        {word.note && <span>{word.note}</span>}
        {word.draft.example && <span lang="ro">{word.draft.example}</span>}
      </>}
    </span>
    {error && <span role="alert">{error}</span>}
    {!ready && <span role="status">{status === 'loading' ? 'Загружаем твои слова…' : 'Войди, чтобы сохранить слово.'}</span>}
    <button className="rl-tap-save" type="button" disabled={!ready || (!error && (!words || saved))}
      onClick={() => {
        if (error) {
          setError('');
          setRetry(value => value + 1);
          return;
        }
        if (!words || saved || saving.current) return;
        saving.current = true;
        try {
          saveTapWord(word, id, snapshot, send);
        } catch (problem) {
          saving.current = false;
          setError(problem instanceof Error ? problem.message : 'Не удалось сохранить слово.');
        }
      }}>{error ? 'Попробовать ещё раз' : saved ? 'В моих словах' : '+ В мои слова'}</button>
  </>;
}
