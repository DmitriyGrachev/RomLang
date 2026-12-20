'use client';

import { useEffect, useMemo, useState } from 'react';
import { NotebookPen, ChevronRight } from 'lucide-react';
import { workbookCount } from '../../lib/course/workbook-index.ts';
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
import { lessonCompletions } from '../../lib/course/lesson-words.ts';
import members from '../../lib/course/lesson-members.json' with {type: 'json'};
import { speakingRoutePlan } from '../../lib/course/next-action.ts';
import { browserLocalStorage } from '../../lib/course/backup.ts';
import { planSkips } from '../../lib/course/reading-place.ts';
import { preferredRoute } from '../../lib/course/learner-path.ts';
import { pathGroups, pathLesson } from '../../lib/course/view-data/path.ts';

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
    {!content.value && <h1 id="rl-path-heading">Путь</h1>}
    {content.value
      ? <LoadedPath key={learning.accountScope} {...content.value} learning={learning} navigate={navigate} levelId={levelId} />
      : content.error
        ? <LoadError error={content.error} retry={content.retry} syncError={learning.status === 'error'} />
        : <p role="status">Загружаем путь курса…</p>}
  </section>;
}

function LoadedPath({ index, route, today, learning, navigate, levelId }: PathPageProps & Awaited<ReturnType<typeof loadPath>>) {
  const { snapshot } = learning;
  const mode = preferredRoute(snapshot.preferences);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) setNow(Date.now());
    });
    return () => { active = false; };
  }, [snapshot]);
  const { levels, next } = useMemo(() => {
    const completed = lessonCompletions(snapshot);
    const progress = pathProgress(index, route, today, snapshot.study, now);
    const ids = progress.levels.flatMap(item => item.chapters.map(chapter => chapter.id));
    const { chapterId } = speakingRoutePlan(snapshot, ids, {
      completed, now, skipped: planSkips(learning.accountScope, browserLocalStorage()),
    });
    const levels = progress.levels.map(item => {
      const chapters = item.chapters.map(chapter => ({
        ...chapter, lesson: pathLesson(chapter, snapshot, completed, members, now),
      }));
      const { main } = pathGroups(chapters, mode);
      return { id: item.id, chapters, total: main.length, passed: main.filter(c => c.lesson.done).length };
    });
    return { levels, next: index.deep.find(item => item.id === chapterId) };
  }, [index, route, today, snapshot, mode, now, learning.accountScope]);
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

  if (!level) return <h1 id="rl-path-heading">Уроки пока недоступны.</h1>;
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
    <style>{pathStyles}</style>
    <div className="rl-p-head">
      <h1 id="rl-path-heading">Путь</h1>
      <div className="rl-p-seg" role="group" aria-label="Какой путь показать">
        {(['fast', 'full'] as const).map(value => <button key={value} type="button" aria-pressed={mode === value}
          onClick={() => {
            if (value === mode) return;
            replacePathReturn();
            setVisit(current => ({ revision: current.revision + 1, restore: false }));
            learning.send('preference', { ...snapshot.preferences, route: value });
          }}>{value === 'fast' ? 'Быстрый путь' : 'Весь курс'}</button>)}
      </div>
    </div>
    <nav aria-label="Уровни курса" className="rl-p-levels">
      {levels.map(item => <button key={item.id} type="button" aria-current={item.id === level.id ? 'true' : undefined}
        onClick={event => selectLevel(item.id, event.currentTarget)}>
        {item.id} <small>{item.passed} из {item.total}</small>
      </button>)}
    </nav>
    <p className="rl-p-note">{mode === 'fast'
      ? 'Сначала уроки, без которых трудно говорить. Остальные никуда не денутся: их можно пройти потом.'
      : 'Все уроки подряд, от первой фразы до B2.'}</p>
    <button className="rl-path-workbook" type="button" onClick={() => navigate('workbook', level.id)}>
      <NotebookPen size={21} aria-hidden="true" />
      <strong>Рабочая тетрадь</strong>
      <span>{level.id} · {workbookCount(level.id)} уроков</span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>
    <div>
      <PathLevel mode={mode} key={mode + level.id + ':' + visit.revision} level={level.id} sections={sections} nextId={next?.id}
        accountScope={learning.accountScope} levelId={levelId} onAction={openAction} restore={visit.restore}
        jump={visit.jump?.level === level.id ? visit.jump : undefined} onJump={selectResult} />
    </div>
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

  </>;
}

const pathStyles = `
.rl-path {background:transparent;overflow-wrap:anywhere}
.rl-p-head {display:flex;justify-content:space-between;align-items:center;gap:20px;flex-wrap:wrap;margin-bottom:16px}
.rl-p-head h1 {font:600 32px/1.2 var(--rl-ds-display);margin:0}
.rl-p-seg {display:inline-flex;background:var(--rl-ds-sunken);border-radius:14px;padding:4px}
.rl-p-seg button {border-radius:11px;padding:9px 18px;font-weight:600;min-height:42px}
.rl-p-seg [aria-pressed=true] {background:var(--rl-ds-surface);box-shadow:0 2px 8px rgb(24 32 70/.12)}
.rl-p-levels {display:flex;gap:10px;margin-bottom:20px;flex-wrap:wrap}
.rl-p-levels button {border-radius:99px;padding:8px 18px;background:var(--rl-ds-surface);font-weight:600;min-height:40px}
.rl-p-levels small {opacity:.8;font-size:14px;margin-left:6px;font-weight:500;color:inherit}
.rl-p-levels [aria-current],.rl-p-lesson .rl-p-start {background:var(--rl-ds-action);color:var(--rl-ds-action-ink)}
.rl-p-note,.rl-p-time,.rl-p-parts span,.rl-p-info>p,.rl-p-link {color:var(--rl-ds-ink-2)}
.rl-p-grid {display:grid;grid-template-columns:minmax(0,1.55fr) minmax(280px,1fr);gap:22px;align-items:start;margin-top:20px}
.rl-p-card {background:var(--rl-ds-surface);border-radius:24px;box-shadow:0 18px 44px rgb(24 32 70/.09),0 2px 6px rgb(24 32 70/.05);padding:26px;min-width:0}
.rl-p-list {padding:14px}
.rl-p-list>h2 {margin:20px 12px 8px;font-size:18px;font-weight:700}
.rl-p-lesson,.rl-p-pick {display:grid;gap:16px;align-items:center}
.rl-p-lesson {grid-template-columns:minmax(0,1fr) auto;padding:0 18px;border-radius:20px}
.rl-p-pick {grid-template-columns:54px minmax(0,1fr);padding:13px 0}
.rl-p-pic {width:54px;height:54px;border-radius:17px;display:grid;place-items:center;background:var(--rl-ds-sunken);color:var(--rl-ds-ink-2)}
.rl-p-lesson[data-done] .rl-p-pic {background:var(--rl-ds-green-soft);color:var(--rl-ds-green-text)}
.rl-p-lesson b {display:block;font-size:17px}
.rl-p-lesson small {font-size:14px}
.rl-p-lesson[data-selected] {background:var(--rl-ds-blue-soft);padding:7px 18px;margin:6px 0}
.rl-p-lesson[data-selected] .rl-p-pic {background:var(--rl-ds-blue);color:var(--rl-ds-blue-ink)}
.rl-p-lesson[data-selected] b {font-size:20px}
.rl-path .rl-p-start {border-radius:16px;font-weight:700;font-size:17px;padding:15px 26px;min-height:54px;text-align:center}
.rl-p-topic {display:flex;align-items:center;gap:10px;background:var(--rl-ds-sunken);padding:9px 14px;border-radius:14px;margin:6px 0 10px 24px;max-width:calc(100% - 24px);font-size:15px;font-weight:600}
.rl-p-topic svg,.rl-p-read svg {flex:none}
.rl-p-info {position:sticky;top:16px;max-height:calc(100dvh - 40px);overflow:auto}
.rl-p-info>p {font-size:15px;font-weight:600;margin:0}
.rl-p-info h2 {font-size:21px;font-weight:700;margin:0}
.rl-p-parts {display:grid;gap:10px;margin:16px 0;padding:0;list-style:none}
.rl-p-parts button {display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--rl-ds-line);padding-bottom:10px;width:100%;flex-wrap:wrap}
.rl-p-read {display:inline-flex;align-items:center;gap:9px;border:1px solid var(--rl-ds-line-2);background:var(--rl-ds-surface);border-radius:14px;font-weight:600;padding:11px 18px;min-height:46px}
.rl-p-read:hover {border-color:var(--rl-ds-ink)}
.rl-p-link {display:block;margin-top:14px;padding:6px 0;text-decoration:underline;text-underline-offset:4px;font-weight:500}
.rl-p-card summary {cursor:pointer;font-weight:600;padding:12px 0}
.rl-p-card details {margin-top:12px}
.rl-p-card h3 {font-weight:600;margin-top:16px}
.rl-path-search {margin-top:24px}
.rl-p-grid [id] {scroll-margin-block:16px 90px}
@media(max-width:900px){
  .rl-p-grid {grid-template-columns:minmax(0,1fr)}
  .rl-p-info {position:static;max-height:none;overflow:visible;padding:20px;margin-bottom:14px}
}
@media(max-width:560px){
  .rl-p-head h1 {font-size:24px}
  .rl-p-seg button {padding-inline:10px}
  .rl-p-levels {gap:6px}
  .rl-p-levels button {padding-inline:10px}
  .rl-p-lesson,.rl-p-lesson[data-selected] {grid-template-columns:minmax(0,1fr);gap:0;padding:0 8px}
  .rl-p-pick {grid-template-columns:48px minmax(0,1fr);gap:12px;padding:12px 0}
  .rl-p-pic {width:48px;height:48px}
  .rl-p-start {grid-column:1/-1;margin-bottom:12px}
  .rl-p-time {display:none}
  .rl-p-topic {margin-left:0;max-width:100%;flex-wrap:wrap}
  .rl-p-info {padding:14px}
  .rl-p-parts button {gap:4px 10px;min-height:42px}
}
`;
