'use client';

import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { loadIndex, loadRoute, loadSearch } from '../../lib/course/content-client.ts';
import { suggestedCourseSituations } from '../../lib/course/course-search.ts';
import { russianCount } from '../../lib/course/curriculum.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import {
  referenceMaterials, referenceResultId, referenceSearchIndex, searchReference,
} from '../../lib/course/view-data/reference.ts';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { pageHref } from '../shell/routing.ts';
import './reference.css';

const loadMaterials = async () => {
  const [index, route] = await Promise.all([loadIndex(), loadRoute()]);
  return { rows: referenceMaterials(index, route), chapters: route.chapters.length };
};
const loadSearchIndex = async () => {
  const [textbook, situations] = await Promise.all([loadSearch('textbook'), loadSearch('situations')]);
  return { chapters: referenceSearchIndex(textbook), academy: situations.academy };
};
const searchLevels = ['A0', 'A1', 'A2', 'B1', 'B2'] as const;
const materialLevels = searchLevels.slice(1);
const materialKinds = { lesson: 'Урок', academy: 'Текст', life: 'Ситуация' };
const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

function MixedText({ text }: { text: string }) {
  return text.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

function useReferenceContent<T>(load: (() => Promise<T>) | undefined) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; value?: T; failed?: true }>();
  useEffect(() => {
    if (!load) return;
    let active = true;
    load().then(
      value => { if (active) setResult({ attempt, value }); },
      () => { if (active) setResult({ attempt, failed: true }); },
    );
    return () => { active = false; };
  }, [load, attempt]);
  return {
    ...(result?.attempt === attempt ? result : undefined),
    retry: () => setAttempt(current => current + 1),
  };
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return <div className="rl-reference-error">
    <p role="alert">{message}</p>
    <Button onClick={retry}>Повторить загрузку</Button>
  </div>;
}

export default function ReferencePage({ navigate }: { navigate: Navigate }) {
  const [query, setQuery] = useState('');
  const [searchStarted, setSearchStarted] = useState(false);
  const [searchLevel, setSearchLevel] = useState<StudyLevel | 'all'>('all');
  const [materialLevel, setMaterialLevel] = useState<StudyLevel>('A1');
  const search = useReferenceContent(searchStarted ? loadSearchIndex : undefined);
  const materials = useReferenceContent(loadMaterials);
  const searching = Boolean(query.trim());
  const { results, suggestions } = useMemo(() => search.value && searching ? {
    results: searchReference(search.value.chapters, query, searchLevel),
    suggestions: suggestedCourseSituations(query.slice(0, 200), searchLevel, search.value.academy),
  } : { results: [], suggestions: [] }, [search.value, searching, query, searchLevel]);
  const resultCount = results.length + suggestions.length;
  const rows = materials.value?.rows.filter(row => row.level === materialLevel);

  function openResult(page: string, id: string) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(page, id);
    };
  }

  return <section className="rl-ds rl-reference" aria-labelledby="rl-reference-heading">
    <h1 id="rl-reference-heading">Справочник</h1>
    <div role="search" className="rl-reference-search">
      <div className="rl-reference-fields">
        <label>
          Поиск по учебнику
          <input className="rl-ds-input" type="search" value={query} maxLength={200}
            placeholder="Например, te-am или согласование"
            onFocus={() => setSearchStarted(true)}
            onChange={event => {
              setSearchStarted(true);
              setQuery(event.target.value);
            }} />
        </label>
        <label>
          Уровень поиска
          <select className="rl-ds-input" value={searchLevel}
            onChange={event => setSearchLevel(event.target.value as StudyLevel | 'all')}>
            <option value="all">Все уровни</option>
            {searchLevels.map(level => <option key={level}>{level}</option>)}
          </select>
        </label>
      </div>
      <p role="status" aria-atomic="true" className="rl-reference-meta">
        {searchStarted && !search.failed && (search.value
          ? searching && (resultCount
            ? russianCount(resultCount, ['результат', 'результата', 'результатов'])
            : 'Совпадений нет.')
          : 'Загружаем поиск по учебнику…')}
      </p>
      {search.failed && <LoadError message="Не удалось загрузить поиск по учебнику." retry={search.retry} />}
      {resultCount > 0 && <ul className="rl-reference-results" aria-label="Результаты поиска">
        {suggestions.map(({ page, id, level, title, description }) => <li key={id}>
          <a className="rl-ds-button" href={pageHref(page, id)} onClick={openResult(page, id)}>
            <span className="rl-reference-meta">{level} · Жизненная ситуация</span>
            <strong><MixedText text={title} /></strong>
            <span><MixedText text={description} /></span>
          </a>
        </li>)}
        {results.map(result => {
          const id = referenceResultId(result);
          return <li key={result.chapter.id}>
            <a className="rl-ds-button" href={pageHref('learn', id)} onClick={openResult('learn', id)}>
              <span className="rl-reference-meta">{result.chapter.level}</span>
              <strong><MixedText text={result.chapter.title} /></strong>
              {result.matchedIn && <span className="rl-reference-meta"><MixedText text={result.matchedIn} /></span>}
              {result.snippet && <span><MixedText text={result.snippet} /></span>}
            </a>
          </li>;
        })}
      </ul>}
    </div>

    <p className="rl-reference-note">Учиться по справочнику не нужно. Прежние уроки, тексты для чтения и жизненные ситуации
      уже встроены в главы пути — каждая глава показывает свои. Здесь полный список, чтобы найти материал и перейти к его главе.</p>

    <Panel className="rl-reference-heading">
      <div>
        <h2>Грамматика A0–B2</h2>
        <p>Полные статьи {materials.value ? `${materials.value.chapters} глав` : 'глав'}.
          Из урока открываются кнопкой «Полное объяснение».</p>
      </div>
      <Button onClick={() => navigate('course')}>Перейти к пути</Button>
    </Panel>

    <div className="rl-reference-levels" role="group" aria-label="Уровень материалов">
      {materialLevels.map(level => <Button key={level} aria-pressed={materialLevel === level}
        onClick={() => setMaterialLevel(level)}>{level}</Button>)}
    </div>
    <Panel variant="solid">
      <div className="rl-reference-heading">
        <h2>Дополнительная практика и где она в пути</h2>
        {rows && <span className="rl-reference-meta" role="status">
          {russianCount(rows.length, ['материал', 'материала', 'материалов'])} · {materialLevel}
        </span>}
      </div>
      {materials.failed
        ? <LoadError message="Не удалось загрузить список материалов." retry={materials.retry} />
        : !rows
          ? <p className="rl-reference-status" role="status">Загружаем список материалов…</p>
          : rows.length ? <ul className="rl-reference-materials">
            {rows.map(row => <li key={row.page + ':' + row.id}>
              <span className="rl-reference-meta">{materialKinds[row.page]}</span>
              <strong><MixedText text={row.title} /></strong>
              <span className="rl-reference-meta">
                {row.page === 'life'
                  ? <>В разделе «<MixedText text={row.section.title} />»</>
                  : <>В главе «<MixedText text={row.chapter.title} />»</>}
              </span>
              <Button aria-label={`Открыть «${row.title}»`} onClick={() => navigate(row.page, row.id)}>Открыть</Button>
            </li>)}
          </ul> : <p className="rl-reference-status">На этом уровне дополнительных материалов нет.</p>}
    </Panel>
  </section>;
}
