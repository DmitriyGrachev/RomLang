'use client';

import { useEffect, useMemo, useState } from 'react';
import { russianCount } from '../../lib/course/curriculum.ts';
import { grammarEntry, grammarSections, searchGrammar } from '../../lib/course/grammar-tables/catalog.ts';
import type { GrammarArticle } from '../../lib/course/grammar-tables/types.ts';
import { textbookAnchor } from '../../lib/course/textbook.ts';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { GrammarSource, MixedText, referenceLink } from './reference-text.tsx';
import './grammar-tables.css';

function Article({ article, navigate }: { article: GrammarArticle; navigate: Navigate }) {
  const { title, chapterId, summary, example, tables } = article;
  return <article className="rl-grammar-article">
    <h1><MixedText text={title} /></h1>
    <p><MixedText text={summary} /></p>
    <GrammarSource source={article.source} />
    {article.additionalSources?.map((source, i) => <GrammarSource key={i} source={source} />)}
    {tables.map(({ caption, columns, rows, note }, i) => <div key={i}>
      <table>
        <caption><MixedText text={caption} /></caption>
        <thead><tr>{columns.map((column, j) =>
          <th key={j} scope="col"><MixedText text={column} /></th>)}</tr></thead>
        <tbody>{rows.map(([heading, ...cells], j) => <tr key={j}>
          <th scope="row"><MixedText text={heading} /></th>
          {cells.map((cell, k) => <td key={k}>
            <span className="rl-grammar-label" aria-hidden="true"><MixedText text={columns[k + 1]} /></span>
            <span><MixedText text={cell} /></span>
          </td>)}
        </tr>)}</tbody>
      </table>
      {note && <p className="rl-grammar-note"><MixedText text={note} /></p>}
    </div>)}
    <div className="rl-grammar-example">
      <RomanianText>{example.ro}</RomanianText>
      <p>{example.ru}</p>
    </div>
    <div className="rl-grammar-actions">
      <a className="rl-ds-button" {...referenceLink(navigate, 'learn', chapterId + '~' + textbookAnchor('meaning'))}>
        Глава {chapterId.slice(2)}
      </a>
      <a className="rl-ds-button" data-variant="primary" {...referenceLink(navigate, 'deep-practice', chapterId)}>
        Практика главы
      </a>
    </div>
  </article>;
}

function initialFilter() {
  const saved: { query?: unknown; section?: unknown } | undefined =
    typeof window !== 'undefined' ? window.history.state?.grammarFilter : undefined;
  return {
    query: typeof saved?.query === 'string' ? saved.query.slice(0, 200) : '',
    section: grammarSections.find(group => group.title === saved?.section)?.title ?? '',
  };
}

export default function GrammarTablesPage({ id, navigate }: { id?: string; navigate: Navigate }) {
  const [{ query, section }, setFilter] = useState(initialFilter);
  // The list and the reader share a mounted screen, including on Back and Forward.
  useEffect(() => {
    const restore = () => setFilter(initialFilter());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);
  useEffect(() => {
    const saved = initialFilter();
    if (saved.query === query && saved.section === section) return;
    const { history } = window;
    history.replaceState({ ...history.state, grammarFilter: { query, section } }, '');
  }, [query, section]);
  const results = useMemo(() => searchGrammar(query, section), [query, section]);
  const selected = id && grammarEntry(id);
  const filtered = Boolean(section || query.trim());

  if (selected) return <section className="rl-ds rl-grammar">
    <nav aria-label="Грамматика" className="rl-grammar-actions">
      <a {...referenceLink(navigate, 'grammar-tables')}>← {filtered ? 'К результатам' : 'Все таблицы'}</a>
      <span>{selected.section}</span>
    </nav>
    <Article article={selected.article} navigate={navigate} />
  </section>;

  return <section className="rl-ds rl-grammar" aria-labelledby="rl-grammar-title">
    <a className="rl-grammar-back" {...referenceLink(navigate, 'reference')}>← Справочник</a>
    <h1 id="rl-grammar-title">Таблицы грамматики</h1>
    {id && <p role="alert">Такой статьи нет. Выберите тему из списка.</p>}
    <div role="search" className="rl-grammar-fields">
      <label>Слово, форма или правило
        <input type="search" className="rl-ds-input" maxLength={200} value={query}
          placeholder="Например, suntem или артикль" onChange={event => {
            const value = event.target.value;
            setFilter(previous => ({ ...previous, query: value }));
          }} />
      </label>
      <label>Раздел
        <select className="rl-ds-input" value={section} onChange={event => {
          const value = event.target.value;
          setFilter(previous => ({ ...previous, section: value }));
        }}>
          <option value="">Все разделы</option>
          {grammarSections.map(group => <option key={group.title}>{group.title}</option>)}
        </select>
      </label>
    </div>
    <div className="rl-grammar-actions">
      <p role="status" aria-atomic="true">{results.length
        ? russianCount(results.length, ['статья', 'статьи', 'статей'])
        : 'Совпадений нет. Измените запрос или выберите другой раздел.'}</p>
      {filtered && <Button onClick={() => setFilter({ query: '', section: '' })}>Сбросить</Button>}
    </div>
    {filtered ? <ul className="rl-grammar-results">
      {results.map(({ article, section, match }) => <li key={article.id}>
        <a {...referenceLink(navigate, 'grammar-tables', article.id)}>
          <small>{section} · {article.chapterId.slice(2)}</small>
          <strong><MixedText text={article.title} /></strong>
          {match && match !== article.title && match !== section && <span><MixedText text={match} /></span>}
        </a>
      </li>)}
    </ul> : <div className="rl-grammar-contents">
      {grammarSections.map(group => <section key={group.title}>
        <h2>{group.title}</h2>
        <ul>{group.articles.map(article => <li key={article.id}>
          <a {...referenceLink(navigate, 'grammar-tables', article.id)}>
            <span><MixedText text={article.title} /></span>
            <small>{article.chapterId.slice(2)}</small>
          </a>
        </li>)}</ul>
      </section>)}
    </div>}
  </section>;
}
