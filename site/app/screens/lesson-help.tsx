import {useEffect, useState} from 'react';
import {loadSearch} from '../../lib/course/content-client.ts';
import type {DeepChapter, DeepExercise} from '../../lib/course/deep-types.ts';
import {RomanianText} from '../ds/RomanianText.tsx';

const romanianWord = /[\p{Script=Latin}\p{M}]+(?:[-’'][\p{Script=Latin}\p{M}]+)*/gu;
const wordKey = (word: string) => word.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț');

export function LessonPrompt({text}: {text: string}) {
  const parts = text.split(/([\p{Script=Latin}\p{M}][^\p{Script=Cyrillic}\n]*)/gu);
  return <>{parts.map((part, index) => index % 2 ? <RomanianText key={index}>{part}</RomanianText> : part)}</>;
}

type Meaning = {ru: string; note?: string; lemma?: string; meaningKind?: string};

export function LessonLanguageHelp({chapter, exercise}: {chapter: DeepChapter; exercise: DeepExercise}) {
  const [dictionary, setDictionary] = useState<Map<string, Meaning>>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    void Promise.all([loadSearch('glossary'), loadSearch('language')]).then(([glossary, language]) => {
      if (!current) return;
      const meanings = new Map<string, Meaning>();
      for (const entry of language.words) {
        const key = wordKey(entry.word);
        const prior = meanings.get(key);
        if (!prior || entry.scope === chapter.id || (prior.meaningKind === 'lemma' && entry.meaningKind !== 'lemma')) {
          meanings.set(key, entry);
        }
      }
      for (const entry of glossary) meanings.set(wordKey(entry.word), entry);
      for (const entry of chapter.vocabulary ?? []) meanings.set(wordKey(entry.ro), entry);
      setDictionary(meanings);
    }, () => { if (current) setError(true); });
    return () => { current = false; };
  }, [chapter.id, chapter.vocabulary, retry]);

  const visible = [exercise.prompt, exercise.context ?? '', ...(exercise.choices ?? [])].join(' ');
  const words = new Map(Array.from(visible.matchAll(romanianWord), ([word]) => [wordKey(word), word]));
  const local = new Map(chapter.vocabulary?.map(entry => [wordKey(entry.ro), entry]));
  const definitions = [...words].flatMap(([key, word]) => {
    const meaning = dictionary?.get(key) ?? local.get(key);
    return meaning ? [{key, word, meaning}] : [];
  });

  return <div className="rl-lesson-hint">
    {exercise.translation && <p>{exercise.translation}</p>}
    {definitions.length > 0 && <dl className="rl-lesson-vocabulary">
      {definitions.map(({key, word, meaning}) => <div key={key}>
        <dt><RomanianText>{word}</RomanianText></dt>
        <dd>{meaning.ru}{meaning.note && <p>{meaning.note}</p>}</dd>
      </div>)}
    </dl>}
    {error ? <p>Не удалось загрузить словарь. <button type="button" onClick={() => {
      setError(false);
      setRetry(value => value + 1);
    }}>Повторить загрузку</button></p> : !dictionary ? <p role="status">Загружаем слова…</p>
      : !definitions.length && <p>Для слов в этом задании нет словарных подсказок.</p>}
  </div>;
}
