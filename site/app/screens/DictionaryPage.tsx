'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadDictionary, loadIndex, loadToday } from '../../lib/course/content-client.ts';
import { LEX_LEVELS, LEX_THEMES, LEX_THEME_LABELS, lexiconLookupKey, type LexLevel, type LexTheme } from '../../lib/course/lexicon.ts';
import type { Level } from '../../lib/course/types.ts';
import { dictionaryInCatalogOrder } from '../../lib/course/word-lookup.ts';
import { learnedWordIds } from '../../lib/course/lesson-words.ts';
import { newWordSchedules } from '../../lib/course/phrase-schedules.ts';
import { exposeTapWord, personalFirst } from '../../lib/course/word-tap.ts';
import { wordReviewKey } from '../../lib/course/word-memory.ts';
import {
  collectDictionaryRows, dictionaryChapter, dictionaryDateTime, dictionaryDeadlines,
  dictionaryDueLabel, dictionaryFacets, dictionaryLevels, dictionaryTopics, dictionaryWordLevel,
  filterDictionaryRows,
  type DictionaryFilter, type DictionaryRow,
} from '../../lib/course/view-data/dictionary.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { DrawerPanel } from '../ds/DrawerPanel.tsx';
import { Panel } from '../ds/Panel.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import LexiconUsage from '../components/LexiconUsage.tsx';
import { SayButton } from '../ds/SayButton.tsx';
import { WordPicture } from './word-picture.tsx';
import './dictionary.css';

const pageSize = 100;
type Filter = DictionaryFilter | 'learned';
const filters: Record<Filter, string> = {
  saved: 'Мои слова',
  learned: 'Из пройденных уроков',
  all: 'Все слова',
  custom: 'Мои карточки',
  due: 'К повторению',
};
const loadA1 = () => loadDictionary('A1');
const loadA2 = () => loadDictionary('A2');
const loadB1 = () => loadDictionary('B1');
const loadB2 = () => loadDictionary('B2');

function useContent<T>(load: (() => Promise<T>) | undefined, revision: number) {
  const [result, setResult] = useState<{ load: typeof load; revision: number; value?: T; failed?: boolean }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    void load().then(
      value => { if (active) setResult({ load, revision, value }); },
      () => { if (active) setResult({ load, revision, failed: true }); },
    );
    return () => { active = false; };
  }, [load, revision]);
  return result?.load === load && result?.revision === revision ? result : undefined;
}

type Props = { learning: Learning; navigate: Navigate; initialId?: string };

export function DictionaryPage({ learning, navigate, initialId }: Props) {
  const { customCards, savedWords, wordReviews, wordAttempts } = learning.snapshot;
  const [retry, setRetry] = useState<Partial<Record<Level, number>>>({});
  const [chapterRevision, setChapterRevision] = useState(0);
  const [levelChoice, setLevelChoice] = useState<LexLevel | 'all'>();
  const [theme, setTheme] = useState<LexTheme>();
  const [topicChoice, setTopicChoice] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [limit, setLimit] = useState(pageSize);
  const [selectedId, setSelectedId] = useState(initialId);
  const [now, setNow] = useState(Date.now);
  const index = useContent(loadIndex, 0);
  const projection = useContent(loadToday, chapterRevision);
  const wordOwners = index?.value?.fragmentOwners.words;
  const linkedLevel = initialId && wordOwners && Object.hasOwn(wordOwners, initialId)
    ? wordOwners[initialId]
    : undefined;
  const course = projection?.value;
  const customOnly = filter === 'custom';
  const a1 = useContent(customOnly ? undefined : loadA1, retry.A1 ?? 0);
  const a2 = useContent(customOnly ? undefined : loadA2, retry.A2 ?? 0);
  const b1 = useContent(customOnly ? undefined : loadB1, retry.B1 ?? 0);
  const b2 = useContent(customOnly ? undefined : loadB2, retry.B2 ?? 0);
  const shards = { A1: a1, A2: a2, B1: b1, B2: b2 };
  const words = useMemo(() => dictionaryInCatalogOrder(
    [a1?.value, a2?.value, b1?.value, b2?.value].flatMap(shard => shard ? [shard.words] : []),
  ), [a1?.value, a2?.value, b1?.value, b2?.value]);
  const linkedWord = initialId ? words.find(word => word.id === initialId) : undefined;
  const initialLevel = (linkedWord && dictionaryWordLevel(linkedWord)) ?? linkedLevel;
  const topics = useMemo(() => dictionaryTopics(words, index?.value), [words, index?.value]);
  const moduleLink = !!initialId && !initialLevel && (
    words.some(word => word.moduleId === initialId) || index?.value?.modules.some(module => module.id === initialId)
  );
  const level = levelChoice ?? initialLevel ?? 'all';
  const moduleId = (topicChoice ?? (moduleLink ? initialId : undefined)) || undefined;
  const [, moduleKind, moduleTheme] = moduleId?.split('.') ?? [];
  const lexiconTheme = moduleKind === 'LX' ? LEX_THEMES.find(theme => theme === moduleTheme) : undefined;
  const moduleOption = lexiconTheme ? undefined : moduleId;
  const levelTopics = useMemo(() => {
    if (level === 'all') return topics;
    const ids = new Set(words.filter(word => dictionaryWordLevel(word) === level).map(word => word.moduleId));
    return topics.filter(topic => topic.id === moduleId || ids.has(topic.id));
  }, [level, moduleId, topics, words]);
  const rows = useMemo(() => collectDictionaryRows(words, customCards), [words, customCards]);
  const learned = useMemo(() => learnedWordIds(learning.snapshot, course?.chapters), [learning.snapshot, course]);
  const personal = useMemo(() => new Set([...savedWords, ...learned]), [savedWords, learned]);
  const included = filter === 'learned' ? learned : savedWords;
  const automatic = useMemo(() => {
    const catalog = { wordIds: new Set(course?.wordIds ?? Object.keys(wordOwners ?? {})), phraseChapters: course?.chapters };
    const { items } = newWordSchedules(learning.snapshot, catalog, now, true);
    return new Map(items.map(item => [item.id, Date.parse(item.due)]));
  }, [course, wordOwners, learning.snapshot, now]);
  const filtered = useMemo(() => filterDictionaryRows(rows, { savedWords: included, wordReviews, wordAttempts }, {
    query, filter: filter === 'learned' ? 'saved' : filter === 'due' ? 'all' : filter, moduleId: customOnly ? undefined : moduleId,
  }, now).filter(row => filter !== 'due' || (automatic.get(row.id) ?? dictionaryDeadlines(row.id, { wordReviews, wordAttempts }).earliest) <= now),
  [automatic, rows, included, wordReviews, wordAttempts, query, filter, moduleId, customOnly, now]);
  const { matches, levels, themes } = useMemo(() =>
    dictionaryFacets(filtered, level === 'all' || customOnly ? undefined : level, customOnly ? undefined : theme),
  [filtered, level, theme, customOnly]);
  const results = useMemo(() => personalFirst(matches, personal), [matches, personal]);
  const selected = rows.find(row => row.id === selectedId);
  const failedLevels = customOnly ? [] : dictionaryLevels.filter(level => shards[level]?.failed);
  const loading = !customOnly && dictionaryLevels.some(level => !shards[level]);
  const ready = customOnly || dictionaryLevels.some(level => shards[level]?.value);

  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  return <section className="rl-ds rl-dictionary" aria-labelledby="dictionary-heading">
    <header className="rl-dictionary-header">
      <h1 id="dictionary-heading">Словарь</h1>
      <div className="rl-dictionary-options">
        <Button variant="primary" onClick={() => navigate('sets')}>Слова в картинках</Button>
        <Button onClick={() => navigate('cards')}>Свои карточки и импорт</Button>
      </div>
    </header>
    <div className="rl-dictionary-controls">
      <input className="rl-ds-input" aria-label="Поиск в словаре" type="search" value={query}
        placeholder="Слово или перевод" onChange={event => {
          setQuery(event.target.value);
          setLimit(pageSize);
        }} />
      {!customOnly && <div className="rl-dictionary-options">
        <label>Уровень
          <select className="rl-ds-input" value={level} onChange={event => {
            setLevelChoice(event.target.value as LexLevel | 'all');
            setSelectedId(undefined);
            setLimit(pageSize);
          }}>
            <option value="all">Все уровни</option>
            {LEX_LEVELS.map(item => <option key={item} value={item}>{item} ({levels.get(item) ?? 0})</option>)}
          </select>
        </label>
        <label>Тема
          <select className="rl-ds-input" value={theme ?? ''} onChange={event => {
            setTheme((event.target.value || undefined) as LexTheme | undefined);
            setLimit(pageSize);
          }}>
            <option value="">Все темы</option>
            {LEX_THEMES.map(item => <option key={item} value={item}>
              {LEX_THEME_LABELS[item]} ({themes.get(item) ?? 0})
            </option>)}
          </select>
        </label>
      </div>}
      <div className="rl-dictionary-options" role="group" aria-label="Фильтр словаря">
        {(Object.keys(filters) as Filter[]).map(item => <Button key={item}
          aria-pressed={item === filter} onClick={() => {
            setFilter(item);
            setLimit(pageSize);
          }}>{filters[item]}</Button>)}
      </div>
      {!customOnly && lexiconTheme && <div className="rl-dictionary-options">
        <span>Подборка · {LEX_THEME_LABELS[lexiconTheme]}</span>
        <Button onClick={() => { setTopicChoice(''); setLimit(pageSize); }}>Сбросить подборку</Button>
      </div>}
      {!customOnly && (levelTopics.length > 0 || moduleOption) && <label className="rl-dictionary-options">
        Раздел курса
        <select className="rl-ds-input" value={moduleOption ?? ''} onChange={event => {
          setTopicChoice(event.target.value);
          setLimit(pageSize);
        }}>
          <option value="">Все разделы</option>
          {moduleOption && !levelTopics.some(topic => topic.id === moduleOption) && <option value={moduleOption}>{moduleOption}</option>}
          {levelTopics.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>}
    </div>
    {failedLevels.length > 0 && <div>
      <p role="alert">Не удалось загрузить уровни: {failedLevels.join(', ')}.</p>
      <Button onClick={() => setRetry(current => ({
        ...current,
        ...Object.fromEntries(failedLevels.map(level => [level, (current[level] ?? 0) + 1])),
      }))}>Повторить загрузку</Button>
    </div>}
    {loading && <p role="status">{ready ? 'Загружаем остальные уровни…' : 'Загружаем словарь…'}</p>}
    {ready && results.length > 0 && <>
      <Panel variant="solid" className="rl-dictionary-table">
        <table aria-label="Слова и карточки">
          <thead><tr><th scope="col">Румынский</th><th scope="col">Перевод</th><th scope="col">Повторить</th></tr></thead>
          <tbody>{results.slice(0, limit).map(row => {
            const due = dictionaryDeadlines(row.id, learning.snapshot);
            const first = automatic.get(row.id);
            const tooltip = `Узнавание: ${dictionaryDateTime(first ?? due.recognition)}\nВспоминание: ${dictionaryDateTime(due.recall)}`;
            return <tr key={row.id} onClick={() => setSelectedId(row.id)}>
              <td><div className="rl-dictionary-word">
                <Button className="rl-dictionary-open" aria-haspopup="dialog"
                  onClick={() => setSelectedId(row.id)}><RomanianText>{row.word}</RomanianText></Button>
                <span onClick={event => event.stopPropagation()}><SayButton text={row.word} label={`Послушать: ${row.word}`} /></span>
              </div></td>
              <td>{row.ru}{personal.has(row.id) && <div><small>{savedWords.includes(row.id) ? 'В моих словах' : 'Из урока'}</small></div>}</td>
              <td title={tooltip}>{dictionaryDueLabel(first ?? due.earliest, now)}</td>
            </tr>;
          })}</tbody>
        </table>
      </Panel>
      {results.length > limit && <Button onClick={() => setLimit(current => current + pageSize)}>Показать ещё</Button>}
    </>}
    {ready && !loading && !results.length && <p role="status">Нет подходящих слов.</p>}
    <DrawerPanel open={!!selected} title={selected && <RomanianText>{selected.word}</RomanianText>}
      onClose={() => setSelectedId(undefined)} closeLabel="Закрыть">
      {selected && <WordDetail key={selected.id} word={selected} learning={learning} navigate={navigate}
        first={automatic.get(selected.id)} chapterId={course && dictionaryChapter(course, selected.lessonId)}
        retryChapter={selected.lessonId && projection?.failed
          ? () => setChapterRevision(current => current + 1) : undefined} />}
    </DrawerPanel>
  </section>;
}

function WordDetail({ word, learning, navigate, first, chapterId, retryChapter }: Omit<Props, 'initialId'> & {
  word: DictionaryRow;
  first?: number;
  chapterId?: string;
  retryChapter?: () => void;
}) {
  const { snapshot, send } = learning;
  const saved = snapshot.savedWords.includes(word.id);
  const reviews = dictionaryDeadlines(word.id, snapshot);
  const recent = snapshot.wordAttempts[word.id]?.slice(-5).reverse();
  const inflected = word.lexLemma && lexiconLookupKey(word.word) !== lexiconLookupKey(word.lexLemma);
  return <div className="rl-dictionary-detail">
    <WordPicture id={word.id} />
    <div className="rl-dictionary-word">
      {(!word.lexGrammar || inflected) && word.stress && <RomanianText>{word.stress}</RomanianText>}
      <SayButton text={word.word} label={`Послушать: ${word.word}`} />
    </div>
    {word.pos && <p>{word.pos}</p>}
    {word.lexGrammar && <p>{inflected && 'Словарная форма: '}{word.lexGrammar}</p>}
    <p>{word.ru}</p>
    {word.en && <p lang="en">{word.en}</p>}
    <Button variant={saved ? 'secondary' : 'primary'} onClick={() => {
      // The translation is on screen, so the first review waits a day.
      if (!saved) exposeTapWord(word.id, send);
      send('word', { wordId: word.id, saved: !saved });
    }}>
      {saved ? 'Убрать' : 'Сохранить в повторение'}
    </Button>
    {word.forms && <section>
      <h3>Формы и употребление</h3>
      <p><RomanianText>{word.forms}</RomanianText></p>
    </section>}
    {word.examples.length > 0 && <section>
      <h3>В контексте</h3>
      {word.examples.map(({ ro, ru }, index) => <div key={index}>
        <div className="rl-dictionary-word"><RomanianText>{ro}</RomanianText><SayButton text={ro} label={`Послушать: ${ro}`} /></div>
        {ru && <p>{ru}</p>}
      </div>)}
    </section>}
    {word.lexiconId && <LexiconUsage word={word} />}
    {word.productive && <section>
      <h3>Попробуй употребить самостоятельно</h3>
      <p><RomanianText>{word.productive}</RomanianText></p>
    </section>}
    <section>
      <h3>История повторений</h3>
      <dl>
        <dt>Узнавание RO → RU</dt>
        <dd>{dictionaryDateTime(first ?? reviews.recognition)} · Попыток: {snapshot.wordReviews[wordReviewKey(word.id, 'recognition')]?.attempts ?? 0}</dd>
        <dt>Вспоминание RU → RO</dt>
        <dd>{dictionaryDateTime(reviews.recall)} · Попыток: {snapshot.wordReviews[wordReviewKey(word.id, 'recall')]?.attempts ?? 0}</dd>
      </dl>
      {recent?.length ? <ol>{recent.map((attempt, index) => <li key={attempt.at + index}>
        <div>{attempt.mode === 'recognition'
          ? (attempt.correct ? 'Помню (самооценка)' : 'Не помню (самооценка)')
          : (attempt.correct ? 'Верно' : 'Ошибка')}
        {attempt.spelling && ' · диакритика'}{attempt.assisted && ' · с подсказкой'}</div>
        {attempt.mode === 'recall' && <div>
          {attempt.answer ? <RomanianText>{attempt.answer}</RomanianText> : 'Ответ открыт'}
          {attempt.canonical && <> · <RomanianText>{attempt.canonical}</RomanianText></>}
        </div>}
        <small>{dictionaryDateTime(Date.parse(attempt.at))}</small>
      </li>)}</ol> : <p>Пока нет ответов.</p>}
    </section>
    <label className="rl-dictionary-note">
      Моя заметка
      <textarea className="rl-ds-input" rows={3} value={snapshot.notes[word.id] ?? ''}
        onChange={event => send('note', { wordId: word.id, text: event.target.value })} />
    </label>
    {chapterId && <Button onClick={() => navigate('learn', chapterId)}>Открыть главу</Button>}
    {retryChapter && <Button variant="secondary" onClick={retryChapter}>Повторить загрузку данных главы</Button>}
  </div>;
}

export default DictionaryPage;
