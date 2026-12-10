'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadDictionary, loadIndex, loadToday } from '../../lib/course/content-client.ts';
import { LEX_LEVELS, LEX_THEMES, LEX_THEME_LABELS, type LexLevel, type LexTheme } from '../../lib/course/lexicon.ts';
import { dictionaryInCatalogOrder } from '../../lib/course/word-lookup.ts';
import { wordReviewKey } from '../../lib/course/word-memory.ts';
import {
  collectDictionaryRows, dictionaryChapter, dictionaryDateTime, dictionaryDeadlines,
  dictionaryDueLabel, dictionaryFacets, dictionaryLevel, dictionaryLevels, dictionaryTopics, dictionaryWordLevel,
  filterDictionaryRows,
  type DictionaryFilter, type DictionaryRow,
} from '../../lib/course/view-data/dictionary.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { DrawerPanel } from '../ds/DrawerPanel.tsx';
import { Panel } from '../ds/Panel.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { SayButton } from '../ds/SayButton.tsx';
import './dictionary.css';

const pageSize = 100;
const filters: Record<DictionaryFilter, string> = {
  all: 'Все',
  saved: 'Сохранённые',
  custom: 'Мои карточки',
  due: 'К повторению',
};
const emptyWords: Awaited<ReturnType<typeof loadDictionary>>['words'] = [];

async function loadWords() {
  const shards = await Promise.all(dictionaryLevels.map(loadDictionary));
  return dictionaryInCatalogOrder(shards.map(shard => shard.words));
}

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

export default function DictionaryPage({ learning, navigate, initialId }: Props) {
  const { study, customCards, savedWords, wordReviews } = learning.snapshot;
  const [revision, setRevision] = useState(0);
  const [chapterRevision, setChapterRevision] = useState(0);
  const [levelChoice, setLevelChoice] = useState<LexLevel | 'all'>();
  const [theme, setTheme] = useState<LexTheme>();
  const [topicChoice, setTopicChoice] = useState<string>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DictionaryFilter>('all');
  const [limit, setLimit] = useState(pageSize);
  const [selectedId, setSelectedId] = useState(initialId);
  const [now, setNow] = useState(Date.now);
  const index = useContent(loadIndex, revision);
  const projection = useContent(loadToday, chapterRevision);
  const wordOwners = index?.value?.fragmentOwners.words;
  const linkedLevel = initialId && wordOwners && Object.hasOwn(wordOwners, initialId)
    ? wordOwners[initialId]
    : undefined;
  const course = projection?.value;
  const customOnly = filter === 'custom';
  const dictionary = useContent(customOnly ? undefined : loadWords, revision);
  const words = dictionary?.value ?? emptyWords;
  const linkedWord = initialId ? words.find(word => word.id === initialId) : undefined;
  const initialLevel = (linkedWord && dictionaryWordLevel(linkedWord)) ?? linkedLevel
    ?? dictionaryLevels.find(level => initialId?.startsWith(level + '.'));
  const level = levelChoice ?? initialLevel ?? (filter === 'all' && course ? dictionaryLevel(course, study) : 'all');
  const topics = useMemo(() => dictionaryTopics(words, index?.value), [words, index?.value]);
  const levelTopics = useMemo(() => {
    if (level === 'all') return topics;
    const ids = new Set(words.filter(word => dictionaryWordLevel(word) === level).map(word => word.moduleId));
    return topics.filter(topic => ids.has(topic.id));
  }, [level, topics, words]);
  const requestedTopic = topicChoice ?? initialId;
  const moduleId = levelTopics.some(topic => topic.id === requestedTopic) ? requestedTopic : undefined;
  const rows = useMemo(() => collectDictionaryRows(words, customCards), [words, customCards]);
  const filtered = useMemo(() => filterDictionaryRows(rows, { savedWords, wordReviews }, { query, filter, moduleId }, now),
    [rows, savedWords, wordReviews, query, filter, moduleId, now]);
  const { matches: results, levels, themes } = useMemo(() =>
    dictionaryFacets(filtered, level === 'all' || customOnly ? undefined : level, customOnly ? undefined : theme),
  [filtered, level, theme, customOnly]);
  const selected = rows.find(row => row.id === selectedId);
  const failed = dictionary?.failed;
  const ready = customOnly || !!dictionary?.value;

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
      <Button onClick={() => navigate('cards')}>Свои карточки и импорт</Button>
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
            setTopicChoice('');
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
        {(Object.keys(filters) as DictionaryFilter[]).map(item => <Button key={item}
          aria-pressed={item === filter} onClick={() => {
            setFilter(item);
            setLimit(pageSize);
          }}>{filters[item]}</Button>)}
      </div>
      {levelTopics.length > 0 && <label className="rl-dictionary-options">
        Модуль
        <select className="rl-ds-input" value={moduleId ?? ''} onChange={event => {
          setTopicChoice(event.target.value);
          setLimit(pageSize);
        }}>
          <option value="">Все модули</option>
          {levelTopics.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
        </select>
      </label>}
    </div>
    {ready ? results.length ? <>
      <Panel variant="solid" className="rl-dictionary-table">
        <table aria-label="Слова и карточки">
          <thead><tr><th scope="col">Румынский</th><th scope="col">Перевод</th><th scope="col">Повторить</th></tr></thead>
          <tbody>{results.slice(0, limit).map(row => {
            const due = dictionaryDeadlines(row.id, wordReviews);
            const tooltip = `Узнавание: ${dictionaryDateTime(due.recognition)}\nВспоминание: ${dictionaryDateTime(due.recall)}`;
            return <tr key={row.id} onClick={() => setSelectedId(row.id)}>
              <td><div className="rl-dictionary-word">
                <Button className="rl-dictionary-open" aria-haspopup="dialog"
                  onClick={() => setSelectedId(row.id)}><RomanianText>{row.word}</RomanianText></Button>
                <span onClick={event => event.stopPropagation()}><SayButton text={row.word} label={`Послушать: ${row.word}`} /></span>
              </div></td>
              <td>{row.ru}</td>
              <td title={tooltip}>{dictionaryDueLabel(due.earliest, now)}</td>
            </tr>;
          })}</tbody>
        </table>
      </Panel>
      {results.length > limit && <Button onClick={() => setLimit(current => current + pageSize)}>Показать ещё</Button>}
    </> : <p role="status">Нет подходящих слов.</p> : failed
      ? <div>
        <p role="alert">Не удалось загрузить словарь.</p>
        <Button onClick={() => {
          if (dictionary?.failed) setRevision(current => current + 1);
          if (projection?.failed) setChapterRevision(current => current + 1);
        }}>Повторить загрузку</Button>
      </div>
      : <p role="status">Загружаем словарь…</p>}
    <DrawerPanel open={!!selected} title={selected && <RomanianText>{selected.word}</RomanianText>}
      onClose={() => setSelectedId(undefined)} closeLabel="Закрыть">
      {selected && <WordDetail key={selected.id} word={selected} learning={learning} navigate={navigate}
        chapterId={course && dictionaryChapter(course, selected.lessonId)}
        retryChapter={selected.lessonId && projection?.failed
          ? () => setChapterRevision(current => current + 1) : undefined} />}
    </DrawerPanel>
  </section>;
}

function WordDetail({ word, learning, navigate, chapterId, retryChapter }: Omit<Props, 'initialId'> & {
  word: DictionaryRow;
  chapterId?: string;
  retryChapter?: () => void;
}) {
  const { snapshot, send } = learning;
  const saved = snapshot.savedWords.includes(word.id);
  const reviews = dictionaryDeadlines(word.id, snapshot.wordReviews);
  const recent = snapshot.wordAttempts[word.id]?.slice(-5).reverse();
  return <div className="rl-dictionary-detail">
    <div className="rl-dictionary-word">
      {!word.lexGrammar && word.stress && <RomanianText>{word.stress}</RomanianText>}
      <SayButton text={word.word} label={`Послушать: ${word.word}`} />
    </div>
    {word.pos && <p>{word.pos}</p>}
    {word.lexGrammar && <p>{word.lexGrammar}</p>}
    <p>{word.ru}</p>
    {word.en && <p lang="en">{word.en}</p>}
    <Button variant={saved ? 'secondary' : 'primary'} onClick={() => send('word', { wordId: word.id, saved: !saved })}>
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
    {word.productive && <section>
      <h3>Попробуй употребить самостоятельно</h3>
      <p><RomanianText>{word.productive}</RomanianText></p>
    </section>}
    <section>
      <h3>История повторений</h3>
      <dl>
        <dt>Узнавание RO → RU</dt>
        <dd>{dictionaryDateTime(reviews.recognition)} · Попыток: {snapshot.wordReviews[wordReviewKey(word.id, 'recognition')]?.attempts ?? 0}</dd>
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
