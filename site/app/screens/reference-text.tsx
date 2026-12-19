import { useState, useEffect, type MouseEvent } from 'react';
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

type Source = {title: string; url: string; note: string};

export function GrammarSource({source}: {source?: Source}) {
  if (!source) return null;
  return <p>Источник · <a href={source.url} target="_blank" rel="noreferrer">{source.title}</a> {source.note}</p>;
}

async function loadRuleLookup() {
  const [{ grammarEntry }, { ruleIdsForMaterial }] = await Promise.all([
    import('../../lib/course/grammar-tables/catalog.ts'),
    import('../../lib/course/grammar-tables/registry.ts'),
  ]);
  return { grammarEntry, ruleIdsForMaterial };
}

export function ChapterSources({chapterId}: {chapterId: string}) {
  const [lookup, setLookup] = useState<Awaited<ReturnType<typeof loadRuleLookup>>>();
  useEffect(() => {
    let active = true;
    loadRuleLookup().then(value => {
      if (active) setLookup(value);
    }).catch(() => {
      // The chapter's own references remain available offline.
    });
    return () => { active = false; };
  }, []);
  if (!lookup) return null;
  const rules = lookup.ruleIdsForMaterial(chapterId).flatMap(id => {
    const article = lookup.grammarEntry(id)?.article;
    return article ? [article] : [];
  });
  if (!rules.length) return null;
  return <section>
    <h4>Правила из справочника</h4>
    {rules.map(rule => <div key={rule.id}>
      <a href={pageHref('grammar-tables', rule.id)} target="_blank" rel="noreferrer">{rule.title}</a>
      <GrammarSource source={rule.source} />
      {rule.additionalSources?.map((source, i) => <GrammarSource key={i} source={source} />)}
    </div>)}
  </section>;
}
