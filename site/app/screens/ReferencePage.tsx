/// <reference types="vite/client" />
'use client';

import { useEffect, useMemo, useState } from 'react';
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
import { ChapterReading, ReadingDialog } from './lesson-reading.tsx';
import { LessonExample, ReadingContents } from './lesson-article.tsx';
import { textbookAnchor } from '../../lib/course/textbook.ts';
import GrammarSystemGuide from '../components/GrammarSystemGuide.tsx';
import { MixedText, referenceLink } from './reference-text.tsx';
import './reference.css';

const loadMaterials = async () => {
  const [index, route] = await Promise.all([loadIndex(), loadRoute()]);
  const titles = new Map(index.deep.map(item => [item.id, item.title]));
  return { rows: referenceMaterials(index, route), chapters: route.chapters.length, titles };
};
const loadSearchIndex = async () => {
  const [textbook, situations] = await Promise.all([loadSearch('textbook'), loadSearch('situations')]);
  return { chapters: referenceSearchIndex(textbook), academy: situations.academy };
};
const searchLevels = ['A0', 'A1', 'A2', 'B1', 'B2'] as const;
const materialLevels = searchLevels.slice(1);
const materialKinds = { lesson: 'Урок', academy: 'Текст', life: 'Ситуация' };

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

type MapTopic = {
  title: string;
  body: string[];
  examples: {ro: string; ru: string}[];
  chapterId: string;
};

async function loadMap() {
  const modules = import.meta.glob('../../lib/course/romanian-map.ts');
  const load = modules['../../lib/course/romanian-map.ts'];
  if (!load) throw new Error('Карта недоступна');
  const {romanianMap} = await load() as {romanianMap: MapTopic[]};
  return romanianMap;
}

export function RomanianMap({topics, read}: {topics: MapTopic[]; read: (id: string) => void}) {
  const items = topics.map(({title}, i) => ({title, key: 'map-' + i}));
  return <>
    <h2>Карта румынского</h2>
    <ReadingContents items={items} />
    {topics.map(({title, body, examples, chapterId}, i) => <section key={items[i].key}>
      <h3 id={textbookAnchor(items[i].key)} tabIndex={-1}>{title}</h3>
      {body.map((text, j) => <p key={j}><MixedText text={text} /></p>)}
      {examples.map((example, j) => <LessonExample key={j} example={example} />)}
      <Button onClick={() => read(chapterId)}>Читать главу {chapterId.slice(2)}</Button>
    </section>)}
  </>;
}

export default function ReferencePage({ navigate, initialId }: { navigate: Navigate; initialId?: string }) {
  const [guide, setGuide] = useState<'romanian-map' | 'grammar-guide' | undefined>(
    initialId === 'romanian-map' || initialId === 'grammar-guide' ? initialId : undefined,
  );
  const [reading, setReading] = useState(guide ? undefined : initialId);
  const map = useReferenceContent(guide === 'romanian-map' ? loadMap : undefined);

  function closeReader() {
    if (initialId && (!guide || !reading)) navigate('reference', undefined, {replace: true});
    if (reading) setReading(undefined);
    else setGuide(undefined);
  }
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

  return <section className="rl-ds rl-reference" aria-labelledby="rl-reference-heading">
    <div className="rl-reference-heading">
      <h1 id="rl-reference-heading">Справочник</h1>
      <a className="rl-ds-button" data-variant="primary" {...referenceLink(navigate, 'grammar-tables')}>
        Таблицы грамматики
      </a>
    </div>
    <div className="rl-reference-heading">
      <Button onClick={() => setGuide('romanian-map')}>Карта румынского</Button>
      <Button onClick={() => setGuide('grammar-guide')}>Как устроена грамматика</Button>
    </div>
    {guide && <ReadingDialog title={guide === 'romanian-map' ? 'Карта румынского' : 'Как устроена грамматика'}
      returnLabel="Вернуться в справочник" onClose={closeReader}>
      {guide === 'grammar-guide'
        ? <GrammarSystemGuide embedded navigate={(page, id) => page === 'deep' && id ? setReading(id) : navigate(page, id)} />
        : map.failed ? <LoadError message="Не удалось загрузить карту." retry={map.retry} />
          : map.value ? <RomanianMap topics={map.value} read={setReading} />
            : <p role="status">Загружаем карту…</p>}
    </ReadingDialog>}
    {reading && <ChapterReading id={reading} navigate={navigate} chapterTitles={materials.value?.titles}
      returnLabel={guide === 'romanian-map' ? 'Вернуться к карте' : guide ? 'Вернуться к обзору' : 'Вернуться в справочник'}
      onClose={closeReader} />}
    <div role="search" aria-label="Поиск по учебнику" className="rl-reference-search">
      <div className="rl-reference-fields">
        <label>
          Поиск по учебнику
          <input className="rl-ds-input" type="search" aria-describedby="rl-reference-search-status" value={query} maxLength={200}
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
      <p id="rl-reference-search-status" role="status" aria-atomic="true" className="rl-reference-meta">
        {searchStarted && !search.failed && (search.value
          ? searching && (resultCount
            ? russianCount(resultCount, ['результат', 'результата', 'результатов'])
            : 'Совпадений нет.')
          : 'Загружаем поиск по учебнику…')}
      </p>
      {search.failed && <LoadError message="Не удалось загрузить поиск по учебнику." retry={search.retry} />}
      {resultCount > 0 && <ul className="rl-reference-results" aria-label="Результаты поиска">
        {suggestions.map(({ page, id, level, title, description }) => <li key={id}>
          <a className="rl-ds-button" {...referenceLink(navigate, page, id)}>
            <span className="rl-reference-meta">{level} · Жизненная ситуация</span>
            <strong><MixedText text={title} /></strong>
            <span><MixedText text={description} /></span>
          </a>
        </li>)}
        {results.map(result => {
          const id = referenceResultId(result);
          return <li key={result.chapter.id}>
            <a className="rl-ds-button" {...referenceLink(() => setReading(id), 'reference', id)}>
              <span className="rl-reference-meta">{result.chapter.level}</span>
              <strong><MixedText text={result.chapter.title} /></strong>
              {result.matchedIn && <span className="rl-reference-meta"><MixedText text={result.matchedIn} /></span>}
              {result.snippet && <span><MixedText text={result.snippet} /></span>}
            </a>
          </li>;
        })}
      </ul>}
    </div>

    <p className="rl-reference-note">В таблицах можно найти форму слова и сравнить примеры. Поиск по учебнику
      ведёт к объяснениям в главах. Ниже собраны уроки, тексты и ситуации из курса.</p>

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
