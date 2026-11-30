'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ContentLoadError, loadChapter, loadIndex, loadLife, loadRoute, loadSearch,
} from '../../lib/course/content-client.ts';
import { pathProgress, pathSections, searchPath, type PathSearchResult } from '../../lib/course/view-data/path.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { PathLevel } from './path-level.tsx';
import { Button } from '../ds/Button.tsx';
import './path.css';

type PathPageProps = { learning: Learning; navigate: Navigate; levelId?: string };

function usePathContent<T>(load: (() => Promise<T>) | undefined) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{
    load: () => Promise<T>;
    request: number;
    value?: T;
    error?: unknown;
  }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    load().then(
      value => { if (active) setResult({ load, request, value }); },
      error => { if (active) setResult({ load, request, error }); },
    );
    return () => { active = false; };
  }, [load, request]);
  return {
    ...(result && result.load === load && result.request === request ? result : undefined),
    retry: () => setRequest(current => current + 1),
  };
}

function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  const message = error instanceof ContentLoadError && error.kind === 'missing'
    ? 'Материалы курса временно недоступны.'
    : 'Не удалось загрузить материалы курса.';
  return <div className="rl-path-error">
    <p role="alert">{message}</p>
    <Button onClick={retry}>Повторить загрузку</Button>
  </div>;
}

const loadPath = async () => {
  const route = await loadRoute();
  const index = await loadIndex();
  return { index, route };
};
const loadPathSearch = () => loadSearch('textbook');

export default function PathPage({ learning, navigate, levelId }: PathPageProps) {
  const content = usePathContent(loadPath);
  return <section className="rl-ds rl-path" aria-labelledby="rl-path-heading">
    <h1 id="rl-path-heading">Путь</h1>
    {content.value
      ? <LoadedPath key={levelId} {...content.value} learning={learning} navigate={navigate} levelId={levelId} />
      : content.error
        ? <LoadError error={content.error} retry={content.retry} />
        : <p role="status">Загружаем путь курса…</p>}
  </section>;
}

function LoadedPath({ index, route, learning, navigate, levelId }: PathPageProps & Awaited<ReturnType<typeof loadPath>>) {
  const history = learning.snapshot.study;
  const { levels, next } = useMemo(() => pathProgress(index, history), [index, history]);
  const [selected, setSelected] = useState<StudyLevel>();
  const [query, setQuery] = useState('');
  const [searchStarted, setSearchStarted] = useState(false);
  const [jump, setJump] = useState<PathSearchResult>();
  const level = levels.find(item => item.id === selected || (!selected && item.id === levelId))
    ?? levels.find(item => item.id === next?.level)
    ?? levels.at(-1);
  const activeLevel = level?.id;
  const loadLevel = useCallback(async () => {
    const [chapters, situations] = await Promise.all([
      Promise.all(index.deep.filter(chapter => chapter.level === activeLevel).map(chapter => loadChapter(chapter.id))),
      Promise.all(index.life.filter(situation => situation.level === activeLevel).map(situation => loadLife(situation.id))),
    ]);
    return { links: chapters.map(bundle => bundle.chapter), situations };
  }, [activeLevel, index]);
  const content = usePathContent(activeLevel ? loadLevel : undefined);
  const search = usePathContent(searchStarted ? loadPathSearch : undefined);
  const sections = useMemo(() => level && content.value
    ? pathSections(level.id, level.chapters, index, route, content.value.links, content.value.situations)
    : [], [level, index, route, content.value]);
  const results = useMemo(() => activeLevel && search.value && query.trim()
    ? searchPath(query, search.value, activeLevel, sections, index)
    : [], [activeLevel, query, search.value, sections, index]);

  const selectResult = useCallback((result: PathSearchResult) => {
    setSelected(result.level);
    setJump(result);
    setQuery('');
  }, []);

  if (!level) return <p>Главы пока недоступны.</p>;
  return <>
    <div className="rl-path-search" role="search">
      <label htmlFor="rl-path-query">Поиск по курсу</label>
      <input className="rl-ds-input" id="rl-path-query" type="search" value={query} maxLength={200}
        placeholder="Тема, форма или материал"
        onFocus={() => setSearchStarted(true)} onChange={event => setQuery(event.target.value)} />
      {query.trim() && <div className="rl-path-results">
        {search.error ? <LoadError error={search.error} retry={search.retry} />
          : !search.value ? <p role="status">Загружаем поиск…</p>
            : results.length ? <ul aria-label="Результаты поиска">
              {results.map(result => <li key={result.target}>
                <button type="button" onClick={() => selectResult(result)}>
                  <strong>{result.title}</strong>
                  <small>{result.level}{result.context && ' · ' + result.context}</small>
                </button>
              </li>)}
            </ul> : <p role="status">Совпадений нет.</p>}
      </div>}
    </div>

    <div className="rl-path-grid">
      <nav aria-label="Уровни курса" className="rl-path-levels">
        {levels.map(item => <button key={item.id} type="button" aria-current={item.id === level.id ? 'true' : undefined}
          onClick={() => { setSelected(item.id); setJump(undefined); }}>
          <strong>{item.id}</strong>
          <small><span className="rl-ds-number">{item.completed} / {item.chapters.length}</span> глав зачтено</small>
        </button>)}
      </nav>
      {content.value ? <PathLevel key={level.id} level={level.id} sections={sections} nextId={next?.id}
        navigate={navigate} jump={jump} onJump={selectResult} onManualExpand={() => setJump(undefined)} />
        : content.error ? <LoadError error={content.error} retry={content.retry} />
          : <p role="status">Загружаем разделы {level.id}…</p>}
    </div>
  </>;
}
