import {loadSearch} from '../../lib/course/content-client.ts';
import type {DeepExercise} from '../../lib/course/deep-types.ts';
import {createGlossaryMatcher} from '../../lib/course/glossary-match.ts';
import {lessonAnswerMask} from '../../lib/course/lesson-word-help.ts';
import type {WordEntry} from '../../lib/course/types.ts';
import {lookupLexiconGrammar} from '../../lib/course/word-lookup.ts';
import {RomanianText} from '../ds/RomanianText.tsx';

export function LessonPrompt({text}: {text: string}) {
  const parts = text.split(/([\p{Script=Latin}\p{M}][^\p{Script=Cyrillic}\n]*)/gu);
  return <>{parts.map((part, index) => index % 2 ? <RomanianText key={index}>{part}</RomanianText> : part)}</>;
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

export function LessonLanguageHelp({help, dictionary, exercise}: {
  help: Help;
  dictionary?: readonly WordEntry[];
  exercise?: Pick<DeepExercise, 'kind' | 'choices' | 'answers'>;
}) {
  const mask = lessonAnswerMask((exercise?.kind === 'choice' ? exercise.choices : exercise?.answers) ?? []);
  return <div className="rl-lesson-hint">
    {help.translation && <p>{help.translation}</p>}
    {help.phrases.length > 0 && <dl className="rl-lesson-vocabulary" aria-label="Перевод фраз">
      {help.phrases.map(({ro, ru}) => <div key={ro}>
        <dt><RomanianText>{ro}</RomanianText></dt>
        <dd>{ru}</dd>
      </div>)}
    </dl>}
    {help.words.length > 0 && <dl className="rl-lesson-vocabulary" aria-label="Значения слов">
      {help.words.map(({surface, entry}) => {
        const grammar = dictionary && lookupLexiconGrammar(entry, dictionary);
        return <div key={surface}>
          <dt><RomanianText>{surface}</RomanianText></dt>
          <dd>{entry.ru}{entry.meaningKind === 'lemma' && entry.lemma && <p>Значение основы «{mask.text(entry.lemma)}»</p>}
            {grammar && <p>{mask.grammar(grammar)}</p>}
            {entry.note && <p className="ro-lookup-note">{mask.text(entry.note)}</p>}
          </dd>
        </div>;
      })}
    </dl>}
  </div>;
}
