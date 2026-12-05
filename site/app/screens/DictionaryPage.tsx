'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadDictionary, loadToday } from '../../lib/course/content-client.ts';
import type { Level } from '../../lib/course/types.ts';
import {
  collectDictionaryRows, dictionaryChapter, dictionaryDateTime, dictionaryDeadlines,
  dictionaryDueLabel, dictionaryLevel, dictionaryLevels, filterDictionaryRows,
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
  const [levelChoice, setLevelChoice] = useState<Level>();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DictionaryFilter>('all');
  const [limit, setLimit] = useState(pageSize);
  const [selectedId, setSelectedId] = useState(initialId);
  const [now, setNow] = useState(Date.now);
  const projection = useContent(loadToday, revision);
  const initialLevel = dictionaryLevels.find(level => initialId?.startsWith(level + '.'));
  const course = projection?.value;
  const level = useMemo(() => levelChoice ?? initialLevel ?? (course && dictionaryLevel(course, study)),
    [levelChoice, initialLevel, course, study]);
  const customOnly = filter === 'custom';
  const loadWords = useMemo(() => level && !customOnly ? () => loadDictionary(level) : undefined,
    [level, customOnly]);
  const shard = useContent(loadWords, revision);
  const words = shard?.value?.words ?? emptyWords;
  const moduleId = levelChoice === undefined && filter !== 'custom'
    && words.some(word => word.moduleId === initialId) ? initialId : undefined;
  const rows = useMemo(() => collectDictionaryRows(words, customCards), [words, customCards]);
  const results = useMemo(() => filterDictionaryRows(rows, { savedWords, wordReviews }, { query, filter, moduleId }, now),
    [rows, savedWords, wordReviews, query, filter, moduleId, now]);
  const selected = rows.find(row => row.id === selectedId);
  const failed = shard?.failed || (!level && projection?.failed);
  const ready = filter === 'custom' || !!shard?.value;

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
      <div className="rl-dictionary-options" role="group" aria-label="Уровень словаря">
        {dictionaryLevels.map(item => <Button key={item} aria-pressed={item === level}
          onClick={() => {
            setLevelChoice(item);
            setSelectedId(undefined);
            setLimit(pageSize);
          }}>{item}</Button>)}
      </div>
      <div className="rl-dictionary-options" role="group" aria-label="Фильтр словаря">
        {(Object.keys(filters) as DictionaryFilter[]).map(item => <Button key={item}
          aria-pressed={item === filter} onClick={() => {
            setFilter(item);
            setLimit(pageSize);
          }}>{filters[item]}</Button>)}
      </div>
      {moduleId && <div className="rl-dictionary-options">
        <span>Модуль {moduleId}</span>
        <Button onClick={() => setLevelChoice(level)}>Слова всего уровня</Button>
      </div>}
    </div>
    {ready ? results.length ? <>
      <Panel className="rl-dictionary-table">
        <table aria-label="Слова и карточки">
          <thead><tr><th scope="col">Румынский</th><th scope="col">Перевод</th><th scope="col">Повторить</th></tr></thead>
          <tbody>{results.slice(0, limit).map(row => {
            const due = dictionaryDeadlines(row.id, wordReviews);
            const tooltip = `Узнавание: ${dictionaryDateTime(due.recognition)}\nВспоминание: ${dictionaryDateTime(due.recall)}`;
            return <tr key={row.id} onClick={() => setSelectedId(row.id)}>
              <td><div className="rl-dictionary-word">
                <Button className="rl-dictionary-open" aria-haspopup="dialog"
                  onClick={() => setSelectedId(row.id)}><RomanianText>{row.word}</RomanianText></Button>
                <span onClick={event => event.stopPropagation()}><SayButton text={row.word} /></span>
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
        <Button onClick={() => setRevision(current => current + 1)}>Повторить загрузку</Button>
      </div>
      : <p role="status">Загружаем словарь…</p>}
    <DrawerPanel open={!!selected} title={selected && <RomanianText>{selected.word}</RomanianText>}
      onClose={() => setSelectedId(undefined)}>
      {selected && <WordDetail key={selected.id} word={selected} learning={learning} navigate={navigate}
        chapterId={projection?.value && dictionaryChapter(projection.value, selected.lessonId)} />}
    </DrawerPanel>
  </section>;
}

function WordDetail({ word, learning, navigate, chapterId }: Omit<Props, 'initialId'> & {
  word: DictionaryRow;
  chapterId?: string;
}) {
  const { snapshot, send } = learning;
  const saved = snapshot.savedWords.includes(word.id);
  const reviews = dictionaryDeadlines(word.id, snapshot.wordReviews);
  const recent = snapshot.wordAttempts[word.id]?.slice(-5).reverse();
  return <div className="rl-dictionary-detail">
    <div className="rl-dictionary-word">
      {word.stress && <RomanianText>{word.stress}</RomanianText>}
      <SayButton text={word.word} />
    </div>
    {word.pos && <p>{word.pos}</p>}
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
        <div className="rl-dictionary-word"><RomanianText>{ro}</RomanianText><SayButton text={ro} /></div>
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
        <dt>Узнавание RO → RU</dt><dd>{dictionaryDateTime(reviews.recognition)}</dd>
        <dt>Вспоминание RU → RO</dt><dd>{dictionaryDateTime(reviews.recall)}</dd>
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
  </div>;
}
