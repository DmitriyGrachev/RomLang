'use client';

import { useEffect, useMemo, useState } from 'react';
import { ContentLoadError, loadSearch } from '../../lib/course/content-client.ts';
import { connectionMessage } from '../../lib/course/learning-transport.ts';
import { loadPath, pathDestination, pathProgress, pathSections, pathTargetId, resolvePathTarget, searchPath, type PathAction, type PathSection, type PathReturn, type PathSearchResult } from '../../lib/course/view-data/path.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { ChapterTitle, PathLevel } from './path-level.tsx';
import { Button } from '../ds/Button.tsx';
import { replacePathReturn } from '../shell/routing.ts';
import { useModal } from '../ds/useModal.ts';
import './path.css';
import './path-route.css';

const loadReader = () => import('./lesson-reading.tsx');

export function PathReading({ load = loadReader, ...props }: {
  load?: typeof loadReader;
  id: string;
  navigate: Navigate;
  chapterTitles: ReadonlyMap<string, string>;
  onClose: () => void;
}) {
  const reader = usePathContent(load);
  const dialog = useModal(!reader.value);
  const returnLabel = 'Вернуться к пути';
  if (reader.value) return <reader.value.ChapterReading {...props} returnLabel={returnLabel} />;
  return <dialog ref={dialog} className="rl-ds rl-path-error" aria-label="Полное объяснение"
    style={{margin: 'auto', padding: '1rem', background: 'var(--rl-ds-surface)', color: 'var(--rl-ds-ink)'}}
    onCancel={event => {
      event.preventDefault();
      props.onClose();
    }}>
    <Button onClick={props.onClose}>{returnLabel}</Button>
    {'error' in reader ? <>
      <p role="alert">Не удалось открыть объяснение.</p>
      <Button onClick={reader.retry}>Повторить загрузку</Button>
    </> : <p role="status">Открываем объяснение…</p>}
  </dialog>;
}

export function withReading(section: PathSection): PathSection {
  const title = 'Читать объяснение';
  const entries = section.entries.map(({ chapter, rows }) => {
    const reading = { key: 'explanation', title, actions: [{ title, page: 'reading', id: chapter.id }] };
    return { chapter, rows: [...rows.slice(0, 1), reading, ...rows.slice(1)] };
  });
  return { ...section, entries };
}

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

function LoadError({ error, retry, syncError }: { error: unknown; retry: () => void; syncError: boolean }) {
  let message = 'Не удалось загрузить материалы курса.';
  if (error instanceof ContentLoadError) {
    if (error.kind === 'missing') message = 'Материалы курса временно недоступны.';
    if (error.kind === 'network' && error.cause instanceof TypeError) {
      message = syncError ? 'Когда связь восстановится, повтори загрузку материалов.' : connectionMessage();
    }
  }
  return <div className="rl-path-error">
    <p role="alert">{message}</p>
    <Button onClick={retry}>Повторить загрузку</Button>
  </div>;
}

const loadPathSearch = () => loadSearch('textbook');

export default function PathPage({ learning, navigate, levelId }: PathPageProps) {
  const content = usePathContent(loadPath);
  useEffect(() => {
    try {
      const storage = window.sessionStorage;
      const obsoleteKeys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
        .filter((key): key is string => key?.startsWith('romlang:path-position:') === true);
      for (const key of obsoleteKeys) storage.removeItem(key);
    } catch {
      // Some browsers disable session storage.
    }
  }, []);
  return <section className="rl-ds rl-path" aria-labelledby="rl-path-heading">
    <h1 id="rl-path-heading">Путь</h1>
    {content.value
      ? <LoadedPath key={learning.accountScope} {...content.value} learning={learning} navigate={navigate} levelId={levelId} />
      : content.error
        ? <LoadError error={content.error} retry={content.retry} syncError={learning.status === 'error'} />
        : <p role="status">Загружаем путь курса…</p>}
  </section>;
}

function LoadedPath({ index, route, today, learning, navigate, levelId }: PathPageProps & Awaited<ReturnType<typeof loadPath>>) {
  const history = learning.snapshot.study;
  const { levels, next } = useMemo(() => pathProgress(index, route, today, history), [index, route, today, history]);
  const [reading, setReading] = useState<string>();
  const [query, setQuery] = useState('');
  const [searchStarted, setSearchStarted] = useState(false);
  const [visit, setVisit] = useState<{ revision: number; restore: boolean; jump?: PathSearchResult }>({
    revision: 0, restore: true,
  });
  useEffect(() => {
    function returnToPath() {
      setVisit(current => ({ revision: current.revision + 1, restore: true }));
    }
    window.addEventListener('popstate', returnToPath);
    return () => window.removeEventListener('popstate', returnToPath);
  }, []);
  const level = levels.find(item => item.id === levelId)
    ?? levels.find(item => item.id === next?.level)
    ?? levels.at(-1);
  const activeLevel = level?.id;
  const search = usePathContent(searchStarted ? loadPathSearch : undefined);
  const sections = useMemo(() => level ? pathSections(level.id, level.chapters, index, route).map(withReading) : [], [level, index, route]);
  // Search spans every level; sections come from the projection only, so this loads no chapters.
  const allSections = useMemo(() => levels.flatMap(item => pathSections(item.id, item.chapters, index, route)), [levels, index, route]);
  const results = useMemo(() => activeLevel && search.value && query.trim()
    ? searchPath(query, search.value, activeLevel, allSections, index)
    : [], [activeLevel, query, search.value, allSections, index]);

  function selectResult(result: PathSearchResult) {
    let target = resolvePathTarget(result, allSections.filter(section => section.level === result.level));
    if (result.fallbackLevel && target.target === pathTargetId('level-' + result.level)) {
      const fallbackLevel = result.fallbackLevel;
      target = resolvePathTarget({ ...result, level: fallbackLevel }, allSections.filter(section => section.level === fallbackLevel));
    }
    replacePathReturn();
    setVisit(current => ({ revision: current.revision + 1, restore: false, jump: target }));
    setQuery('');
    navigate('course', target.level, { replace: true });
  }

  function selectLevel(id: StudyLevel, button: HTMLButtonElement) {
    button.focus({ preventScroll: true });
    if (id !== activeLevel) {
      setVisit(current => ({ revision: current.revision + 1, restore: false }));
    }
    navigate('course', id, { replace: true });
  }

  function openAction(action: PathAction, position: PathReturn) {
    if (action.page === 'reading') {
      setReading(action.id);
      return;
    }
    const target = pathDestination(action, index, learning.snapshot, Date.now());
    if (level && level.id !== levelId) {
      navigate('course', level.id, { replace: true });
    }
    if ('events' in target && target.events) {
      for (const event of target.events) learning.send(event.type, event.payload);
    }
    replacePathReturn(position);
    navigate(target.page, target.id);
  }

  if (!level) return <p>Главы пока недоступны.</p>;
  return <>
    {reading && <PathReading id={reading} navigate={navigate}
      chapterTitles={new Map(index.deep.map(item => [item.id, item.title]))}
      onClose={() => {
        setReading(undefined);
        // Crossing the desktop breakpoint can replace the opener while the dialog is open.
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          const row = document.getElementById(pathTargetId(reading, 'explanation'));
          (row?.querySelector('button') ?? document.getElementById(pathTargetId(reading)))?.focus();
        });
      }} />}
    <div className="rl-path-search" role="search">
      <label htmlFor="rl-path-query">Поиск по курсу</label>
      <input className="rl-ds-input" id="rl-path-query" type="search" value={query} maxLength={200}
        placeholder="Тема, форма или материал"
        onFocus={() => setSearchStarted(true)} onChange={event => setQuery(event.target.value)} />
      {query.trim() && <div className="rl-path-results">
        {search.error ? <LoadError error={search.error} retry={search.retry} syncError={learning.status === 'error'} />
          : !search.value ? <p role="status">Загружаем поиск…</p>
            : results.length ? <ul aria-label="Результаты поиска">
              {results.map(result => <li key={result.target}>
                <button type="button" onClick={() => selectResult(result)}>
                  <strong>{result.chapterTitle ? <ChapterTitle title={result.title} /> : result.title}</strong>
                  <small>{result.level}{result.context && ' · ' + result.context}</small>
                </button>
              </li>)}
            </ul> : <p role="status">Совпадений нет.</p>}
      </div>}
    </div>

    <div className="rl-path-grid">
      <nav aria-label="Уровни курса" className="rl-path-levels">
        {levels.map(item => <button key={item.id} type="button" aria-current={item.id === level.id ? 'true' : undefined}
          onClick={event => selectLevel(item.id, event.currentTarget)}>
          <strong>{item.id}</strong>
          <small>{item.requiredTotal
            ? <>Формы закреплены · <span className="rl-ds-number">{item.completed} / {item.requiredTotal}</span></>
            : 'По желанию'}</small>
        </button>)}
      </nav>
      <PathLevel key={level.id + ':' + visit.revision} level={level.id} sections={sections} nextId={next?.id}
        accountScope={learning.accountScope} levelId={levelId} onAction={openAction} restore={visit.restore}
        jump={visit.jump?.level === level.id ? visit.jump : undefined} onJump={selectResult} />
    </div>
  </>;
}
