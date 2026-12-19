'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent, type ReactNode } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import {
  levelRows, pathNodeState, pathReturnTargets, pathScrollDelta, pathTargetId,
  resolvePathVisit, validatePathPosition,
  type PathAction, type PathPosition, type PathReturn, type PathRow, type PathSearchResult, type PathSection,
} from '../../lib/course/view-data/path.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import { Panel } from '../ds/Panel.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { replacePathReturn } from '../shell/routing.ts';

// The titles use Latin script for Romanian forms, as does the glossary tokenizer.
const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

export function ChapterTitle({ title }: { title: string }) {
  return title.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

// Two-column route + chapter card from 1024px; below it the chapter opens inline.
const desktopQuery = '(min-width: 1024px)';
const hasMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';
function subscribeDesktop(notify: () => void) {
  if (!hasMatchMedia()) return () => {};
  const query = window.matchMedia(desktopQuery);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
const desktopSnapshot = () => hasMatchMedia() && window.matchMedia(desktopQuery).matches;
function useDesktopRoute() {
  return useSyncExternalStore(subscribeDesktop, desktopSnapshot, () => false);
}

export function PathLevel({ level, levelId, sections, nextId, accountScope = null, onAction, restore = false, jump, onJump }: {
  level: StudyLevel;
  levelId?: string;
  sections: PathSection[];
  nextId?: string;
  accountScope?: string | null;
  onAction: (action: PathAction, position: PathReturn) => void;
  restore?: boolean;
  jump?: PathSearchResult;
  onJump: (target: PathSearchResult) => void;
}) {
  const [entry] = useState(() => {
    const state: unknown = restore && typeof window !== 'undefined' ? window.history.state : null;
    return { state, ...resolvePathVisit(state, accountScope, level, levelId, sections) };
  });
  const [expanded, setExpanded] = useState<Pick<PathPosition, 'sectionId' | 'chapterId'> | undefined>(
    () => jump ? validatePathPosition(jump, level, sections) : entry.position,
  );
  const defaultSection = sections.find(section => section.entries.some(entry => entry.chapter.id === nextId))
    ?? sections[0];
  const desktop = useDesktopRoute();
  const settled = useRef(false);
  const focusCard = useRef(false);
  const lastChapter = useRef<string | null>(null);
  const wasDesktop = useRef(desktop);
  const openSection = expanded ? expanded.sectionId : defaultSection?.id;
  const openChapter = expanded ? expanded.chapterId :
    defaultSection?.entries.find(entry => entry.chapter.id === nextId)?.chapter.id ?? null;
  useEffect(() => {
    if (settled.current) return;
    if (entry.discard && window.history.state === entry.state) replacePathReturn();
    if (jump) {
      const target = document.getElementById(jump.target);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
      settled.current = true;
      return;
    }
    if (!restore) return;
    // History traversal restores its saved scroll position after popstate.
    const frame = window.requestAnimationFrame(() => {
      for (const { id, top } of entry.position ? pathReturnTargets(entry.position) : []) {
        const target = document.getElementById(id);
        if (!target?.getClientRects().length) continue;
        const nav = document.querySelector('.rl-shell-nav');
        const visibleBottom = nav && getComputedStyle(nav).position === 'fixed'
          ? nav.getBoundingClientRect().top : window.innerHeight;
        const delta = pathScrollDelta(target.getBoundingClientRect(), visibleBottom, top);
        if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
        target.focus({ preventScroll: true });
        settled.current = true;
        return;
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
      settled.current = true;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [entry, jump, restore, desktop]);

  // Opening a chapter by hand on desktop moves focus into the card; initial load and restore never do.
  useEffect(() => {
    if (!focusCard.current || !desktop || !openChapter) return;
    focusCard.current = false;
    document.getElementById(pathTargetId(openChapter, 'details'))?.focus({ preventScroll: true });
  }, [desktop, openChapter]);

  // Crossing 1024px unmounts the block that held focus; hand it back to the chapter button.
  useEffect(() => {
    if (wasDesktop.current === desktop) return;
    wasDesktop.current = desktop;
    const active = document.activeElement;
    if ((!active || active === document.body) && lastChapter.current)
      document.getElementById(pathTargetId(lastChapter.current))?.focus({ preventScroll: true });
  }, [desktop]);

  function trackFocus(event: FocusEvent) {
    lastChapter.current = (event.target as HTMLElement).closest<HTMLElement>('[data-chapter]')?.dataset.chapter ?? null;
  }

  function openAction(action: PathAction, target: string, offset: number) {
    onAction(action, { accountScope, level, sectionId: openSection, chapterId: openChapter, target, offset });
  }

  const openEntry = desktop ? sections.flatMap(section => section.entries).find(entry => entry.chapter.id === openChapter) : undefined;
  const card: ReactNode = openEntry && <aside id={pathTargetId(openEntry.chapter.id, 'details')} className="rl-path-card" tabIndex={-1} data-chapter={openEntry.chapter.id}
    aria-label={'Глава ' + openEntry.chapter.position}>
    <Panel>
      <header>
        <small>Глава {openEntry.chapter.position} · {openEntry.chapter.statusLabel}</small>
        <h3><ChapterTitle title={openEntry.chapter.title} /></h3>
      </header>
      <ChapterBody rows={openEntry.rows} chapter={openEntry.chapter} onJump={onJump} onAction={openAction} />
    </Panel>
  </aside>;
  const body = <div className="rl-path-sections" aria-label={'Разделы ' + level}>
    {sections.map((section, i) => {
      const isOpen = section.id === openSection;
      const headingId = pathTargetId('section-' + section.id);
      const bodyId = pathTargetId('section-content-' + section.id);
      const done = section.entries.filter(entry => entry.chapter.credited).length;
      return <Panel key={section.id} className="rl-path-section">
        <h2>
          <button type="button" id={headingId} aria-expanded={isOpen} aria-controls={bodyId}
            className="rl-path-disclosure" onClick={() => setExpanded({
              sectionId: isOpen ? undefined : section.id, chapterId: null,
            })}>
            <span><small>{section.optional ? 'По желанию' : 'Раздел ' + (i + 1)}{section.entries.length > 0 && ` · ${done} / ${section.entries.length} глав зачтено`}</small>
              <strong>{section.title}</strong></span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        </h2>
        <div id={bodyId} hidden={!isOpen}>
          {isOpen && <>
            {section.entries.length > 0 && <ol className="rl-path-chapters">
              {section.entries.map(({ chapter, rows }) => {
                const chapterOpen = chapter.id === openChapter;
                const current = chapter.id === nextId;
                const contentId = pathTargetId(chapter.id, 'details');
                const content = chapterOpen && <ChapterBody rows={rows} chapter={chapter} onJump={onJump} onAction={openAction} />;
                return <li key={chapter.id} className="rl-path-chapter" data-current={current || undefined}
                  data-credited={chapter.credited || undefined} data-node={pathNodeState(chapter, nextId)}>
                  <button type="button" className="rl-path-disclosure" id={pathTargetId(chapter.id)}
                    aria-expanded={chapterOpen} aria-controls={desktop && !chapterOpen ? undefined : contentId}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => {
                      if (desktop && !chapterOpen) focusCard.current = true;
                      setExpanded({ sectionId: section.id, chapterId: chapterOpen ? null : chapter.id });
                    }}>
                    <span className="rl-ds-number rl-path-chapter-number">{String(chapter.position).padStart(2, '0')}</span>
                    <span><strong><ChapterTitle title={chapter.title} /></strong>
                      <small>{chapter.statusLabel}{current && ' · Следующая глава'}</small></span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  {!desktop && <div id={contentId} hidden={!chapterOpen} className="rl-path-chapter-content" data-chapter={chapter.id}>
                    {content}
                  </div>}
                </li>;
              })}
            </ol>}
            <PathRows rows={section.end} ownerId={section.id} onAction={openAction} />
          </>}
        </div>
      </Panel>;
    })}
    <Panel id={pathTargetId('level-' + level)} tabIndex={-1}>
      <PathRows rows={levelRows(level)} ownerId={level} onAction={openAction} />
    </Panel>
  </div>;
  return <div className="rl-path-route" data-desktop={desktop || undefined} onFocusCapture={trackFocus}>
    {body}
    {card}
  </div>;
}

function ChapterBody({ chapter, rows, onJump, onAction }: {
  chapter: PathSection['entries'][number]['chapter'];
  rows: PathRow[];
  onJump: (target: PathSearchResult) => void;
  onAction: (action: PathAction, target: string, top: number) => void;
}) {
  return <>
    <p>{chapter.productive.work}<br />{chapter.productive.assessment}</p>
    {chapter.missing.length > 0 && <div className="rl-path-prerequisites">
      <p>Рекомендуем сначала:</p>
      <ul>{chapter.missing.map(required => <li key={required.id}>
        <button type="button" onClick={() => onJump({
          level: required.level, title: required.title, chapterId: required.id,
          target: pathTargetId(required.id),
        })}><ChapterTitle title={required.title} /></button>
      </li>)}</ul>
    </div>}
    <PathRows rows={rows} ownerId={chapter.id} onAction={onAction} />
  </>;
}

function PathRows({ rows, ownerId, onAction }: {
  rows: PathRow[];
  ownerId: string;
  onAction: (action: PathAction, target: string, top: number) => void;
}) {
  if (!rows.length) return null;
  return <ul className="rl-path-rows">{rows.map(row => {
    const primary = row.actions.length === 1 && row.actions[0].title === row.title ? row.actions[0] : undefined;
    const target = pathTargetId(ownerId, row.key);
    function follow(action: PathAction, button: HTMLButtonElement) {
      const row = button.closest('.rl-path-row')!;
      onAction(action, target, row.getBoundingClientRect().top);
    }
    return <li key={row.key} className="rl-path-row" id={target} tabIndex={-1}>
      <div className="rl-path-row-heading">
        {primary ? <button type="button" onClick={event => follow(primary, event.currentTarget)}>
          <span><ChapterTitle title={row.title} /></span><ArrowRight size={16} aria-hidden="true" />
        </button> : <strong><ChapterTitle title={row.title} /></strong>}
        {row.label && <small className="rl-path-label">{row.label}</small>}
      </div>
      {row.detail && <p>{row.detail}</p>}
      {!primary && <ul className="rl-path-links">
        {row.actions.map(action => <li key={action.id}>
          <button type="button" onClick={event => follow(action, event.currentTarget)}>
            <span><ChapterTitle title={action.title} /></span><ArrowRight size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </li>;
  })}</ul>;
}
