import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {Volume2, VolumeX} from 'lucide-react';
import {useRomanianVoice} from '../../lib/course/lesson-sound.ts';
import {useLessonSound} from './lesson-audio.tsx';
import type {WordTap} from '../ds/WordTap.tsx';
import type {ComponentProps} from 'react';
import {loadSearch} from '../../lib/course/content-client.ts';
import type {DeepExercise} from '../../lib/course/deep-types.ts';
import {createGlossaryMatcher} from '../../lib/course/glossary-match.ts';
import {lessonAnswerMask} from '../../lib/course/lesson-word-help.ts';
import {shownMeaning, shownNote} from '../../lib/course/word-meaning.ts';
import type {WordEntry} from '../../lib/course/types.ts';
import {lookupLexiconGrammar} from '../../lib/course/word-lookup.ts';
import {RomanianText} from '../ds/RomanianText.tsx';

export type LessonTap = Omit<ComponentProps<typeof WordTap>, 'text'>;

// The dictionary also uses loadLessonLanguage. Load its interactive UI after hydration
// so rendering a lesson never depends on the popup chunk or its styles.
export function LessonWords(props: ComponentProps<typeof WordTap>) {
  const [Tap, setTap] = useState<typeof WordTap>();
  useEffect(() => {
    let current = true;
    void import('../ds/WordTap.tsx').then(({WordTap}) => {
      if (current) setTap(() => WordTap);
    }, () => { /* Keep the original text available offline. */ });
    return () => { current = false; };
  }, []);
  return Tap ? <Tap {...props} /> : <>{props.text}</>;
}

export function LessonPrompt({text, tap}: {text: string; tap?: LessonTap}) {
  const parts = text.split(/([\p{Script=Latin}\p{M}][^\p{Script=Cyrillic}\n]*)/gu);
  return <>{parts.map((part, index) => index % 2 ? <RomanianText key={index}>{tap ? <LessonWords {...tap} text={part} /> : part}</RomanianText> : part)}</>;
}

type Matcher = ReturnType<typeof createGlossaryMatcher>;
type Language = Awaited<ReturnType<typeof loadSearch<'language'>>>;
type Glossary = Awaited<ReturnType<typeof loadSearch<'glossary'>>>;
let cached: {language: Language; glossary: Glossary; matcher: Matcher} | undefined;

export async function loadLessonLanguage() {
  const [glossary, language] = await Promise.all([loadSearch('glossary'), loadSearch('language')]);
  if (cached?.language !== language || cached.glossary !== glossary) {
    cached = {language, glossary, matcher: createGlossaryMatcher(glossary, language)};
  }
  return cached.matcher;
}

type Help = ReturnType<Matcher['visibleLanguageSupport']> & {translation?: string};

export function lessonLanguageHelp(exercise: DeepExercise, chapterId: string, matcher?: Matcher): Help | undefined {
  const {translation, prompt, context, choices} = exercise;
  const support = matcher?.visibleLanguageSupport([prompt, context ?? '', ...choices ?? []], chapterId)
    ?? {words: [], phrases: []};
  if (support.words.length || support.phrases.length || translation) return {...support, translation};
}

export function LessonLanguageHelp({help, dictionary, exercise, options = []}: {
  help: Help;
  options?: readonly string[];
  dictionary?: readonly WordEntry[];
  exercise?: Pick<DeepExercise, 'kind' | 'choices' | 'answers'>;
}) {
  const mask = lessonAnswerMask([...(exercise?.answers ?? []), ...(exercise?.choices ?? []), ...options]);
  return <div className="rl-lesson-hint">
    {help.translation && <p>{mask.text(help.translation)}</p>}
    {help.phrases.length > 0 && <dl className="rl-lesson-vocabulary" aria-label="Перевод фраз">
      {help.phrases.map(({ro, ru}) => <div key={ro}>
        <dt><RomanianText>{ro}</RomanianText></dt>
        <dd>{mask.text(ru)}</dd>
      </div>)}
    </dl>}
    {help.words.length > 0 && <dl className="rl-lesson-vocabulary" aria-label="Значения слов">
      {help.words.map(({surface, entry}) => {
        const grammar = dictionary && lookupLexiconGrammar(entry, dictionary);
        const note = shownNote(entry.note);
        return <div key={surface}>
          <dt><RomanianText>{surface}</RomanianText></dt>
          <dd>{mask.text(shownMeaning(entry.ru))}{entry.meaningKind === 'lemma' && entry.lemma && <p>Форма слова «{mask.text(entry.lemma)}»</p>}
            {grammar && <p>{mask.grammar(grammar)}</p>}
            {note && <p className="ro-lookup-note">{mask.text(note)}</p>}
          </dd>
        </div>;
      })}
    </dl>}
  </div>;
}

/** Keep the shared shell's focus handling, shortcut scope and progress bar. */
export function LessonControls({children, onVoice, feedbackRef, stepId}: {
  stepId?: string;
  children: ReactNode;
  onVoice: (available: boolean) => void;
  feedbackRef: {current: ReturnType<typeof useLessonSound>['feedback'] | null};
}) {
  const marker = useRef<HTMLSpanElement>(null);
  const [header, setHeader] = useState<HTMLElement | null>(null);
  const voice = useRomanianVoice();
  const {enabled, toggle, feedback} = useLessonSound(stepId);
  useLayoutEffect(() => {
    const top = marker.current?.closest('.rl-ds-lesson-grid')?.querySelector<HTMLElement>('.rl-ds-lesson-top');
    if (top) setHeader(top);
  }, []);
  useLayoutEffect(() => { onVoice(voice); }, [onVoice, voice]);
  useLayoutEffect(() => {
    feedbackRef.current = feedback;
    return () => { feedbackRef.current = null; };
  }, [feedbackRef, feedback]);
  const Icon = enabled ? Volume2 : VolumeX;
  const controls = <>
    {children}
    <button type="button" className="rl-lesson-sound" aria-label="Звук" aria-pressed={enabled} onClick={toggle}>
      <Icon aria-hidden="true" size={20} /><span>Звук</span>
    </button>
  </>;
  return <><span hidden ref={marker} />{header ? createPortal(controls, header) : controls}</>;
}
