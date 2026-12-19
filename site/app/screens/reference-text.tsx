import type { GrammarArticle } from '../../lib/course/grammar-tables/types.ts';
import { lazy, Suspense, useState, useEffect, type MouseEvent } from 'react';
import type { Navigate } from '../components/CourseApp';
import { RomanianText } from '../ds/RomanianText.tsx';
import { pageHref } from '../shell/routing.ts';

const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

export function MixedText({ text }: { text: string }) {
  return text.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

export function referenceLink(navigate: Navigate, page: string, id?: string) {
  return {
    href: pageHref(page, id),
    onClick(event: MouseEvent<HTMLAnchorElement>) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
          event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(page, id);
    },
  };
}

const GrammarSystemGuide = lazy(() => import('../components/GrammarSystemGuide.tsx'));

export function GrammarGuide({navigate}: {navigate: Navigate}) {
  return <Suspense fallback={<p role="status">Загружаем обзор…</p>}>
    <GrammarSystemGuide embedded navigate={navigate} />
  </Suspense>;
}

type Source = {title: string; url: string; note: string};

export function GrammarSource({source}: {source?: Source}) {
  if (!source) return null;
  return <p>Источник · <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> {source.note}</p>;
}

type Rule = GrammarArticle & {source?: Source};

export function ChapterSources({chapterId}: {chapterId: string}) {
  const [rules, setRules] = useState<Rule[]>([]);
  useEffect(() => {
    let active = true;
    import('../../lib/course/grammar-tables/catalog.ts').then(({grammarSections}) => {
      if (!active) return;
      const articles: Rule[] = grammarSections.flatMap(group => group.articles);
      setRules(articles.filter(article => article.chapterId === chapterId && article.source));
    }).catch(() => {
      // The chapter's own references remain available offline.
    });
    return () => { active = false; };
  }, [chapterId]);
  if (!rules.length) return null;
  return <section>
    <h4>Правила из справочника</h4>
    {rules.map(rule => <div key={rule.id}>
      <a href={pageHref('grammar-tables', rule.id)} target="_blank" rel="noreferrer">{rule.title}</a>
      <GrammarSource source={rule.source} />
    </div>)}
  </section>;
}
