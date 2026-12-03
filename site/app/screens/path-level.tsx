'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import {
  clearPathPosition, levelRows, pathReturnTargets, pathScrollDelta, pathStatusLabels, pathTargetId,
  readPathPosition, savePathPosition, validatePathPosition,
  type PathAction, type PathPosition, type PathRow, type PathSearchResult, type PathSection,
} from '../../lib/course/view-data/path.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import { Panel } from '../ds/Panel.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';

// The titles use Latin script for Romanian forms, as does the glossary tokenizer.
const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

export function ChapterTitle({ title }: { title: string }) {
  return title.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

export function PathLevel({ level, sections, nextId, accountScope = null, onAction, restore = true, jump, onJump }: {
  level: StudyLevel;
  sections: PathSection[];
  nextId?: string;
  accountScope?: string | null;
  onAction: (action: PathAction) => void;
  restore?: boolean;
  jump?: PathSearchResult;
  onJump: (target: PathSearchResult) => void;
}) {
  const [stored] = useState(() => readPathPosition(accountScope, level));
  const [remembered] = useState(() => validatePathPosition(stored, level, sections));
  const [searchPosition] = useState(() => jump && validatePathPosition(jump, level, sections));
  const [expanded, setExpanded] = useState(searchPosition ?? remembered);
  const defaultSection = sections.find(section => section.entries.some(entry => entry.chapter.id === nextId))
    ?? sections[0];
  const openSection = expanded ? expanded.sectionId : defaultSection?.id;
  const openChapter = expanded ? expanded.chapterId :
    defaultSection?.entries.find(entry => entry.chapter.id === nextId)?.chapter.id ?? null;
  useEffect(() => {
    if (stored !== undefined && !remembered) clearPathPosition(accountScope, level);
    if (jump) {
      if (searchPosition) savePathPosition(accountScope, level, searchPosition);
      const target = document.getElementById(jump.target);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (!restore || !remembered) return;
    // History traversal restores its saved scroll position after popstate.
    const frame = window.requestAnimationFrame(() => {
      for (const { id, top } of pathReturnTargets(remembered)) {
        const target = document.getElementById(id);
        if (!target?.getClientRects().length) continue;
        const nav = document.querySelector('.rl-shell-nav');
        const visibleBottom = nav && getComputedStyle(nav).position === 'fixed'
          ? nav.getBoundingClientRect().top : window.innerHeight;
        const delta = pathScrollDelta(target.getBoundingClientRect(), visibleBottom, top);
        if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
        target.focus({ preventScroll: true });
        return;
      }
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [accountScope, jump, level, remembered, restore, searchPosition, stored]);

  function expand(position: PathPosition) {
    setExpanded(position);
    savePathPosition(accountScope, level, position);
  }

  function openAction(action: PathAction, target: string, top: number) {
    savePathPosition(accountScope, level, { sectionId: openSection, chapterId: openChapter, target, top });
    onAction(action);
  }

  return <div className="rl-path-sections" aria-label={'Разделы ' + level}>
    {sections.map((section, i) => {
      const isOpen = section.id === openSection;
      const headingId = pathTargetId('section-' + section.id);
      const bodyId = pathTargetId('section-content-' + section.id);
      const done = section.entries.filter(entry => entry.chapter.credited).length;
      return <Panel key={section.id} className="rl-path-section">
        <h2>
          <button type="button" id={headingId} aria-expanded={isOpen} aria-controls={bodyId}
            className="rl-path-disclosure" onClick={() => expand({
              sectionId: isOpen ? undefined : section.id, chapterId: null, target: headingId,
            })}>
            <span><small>Раздел {i + 1}{section.entries.length > 0 && ` · ${done} / ${section.entries.length} глав зачтено`}</small>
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
                return <li key={chapter.id} className="rl-path-chapter" data-current={current || undefined}
                  data-credited={chapter.credited || undefined}>
                  <button type="button" className="rl-path-disclosure" id={pathTargetId(chapter.id)}
                    aria-expanded={chapterOpen} aria-controls={contentId}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => expand({
                      sectionId: section.id,
                      chapterId: chapterOpen ? null : chapter.id,
                      target: pathTargetId(chapter.id),
                    })}>
                    <span className="rl-ds-number rl-path-chapter-number">{String(chapter.position).padStart(2, '0')}</span>
                    <span><strong><ChapterTitle title={chapter.title} /></strong>
                      <small>{pathStatusLabels[chapter.status]}{current && ' · Следующая глава'}</small></span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  <div id={contentId} hidden={!chapterOpen} className="rl-path-chapter-content">
                    {chapterOpen && <>
                      {chapter.missing.length > 0 && <div className="rl-path-prerequisites">
                        <p>Рекомендуем сначала:</p>
                        <ul>{chapter.missing.map(required => <li key={required.id}>
                          <button type="button" onClick={() => onJump({
                            level: required.level, title: required.title, chapterId: required.id,
                            target: pathTargetId(required.id),
                          })}><ChapterTitle title={required.title} /></button>
                        </li>)}</ul>
                      </div>}
                      <PathRows rows={rows} ownerId={chapter.id} onAction={openAction} />
                    </>}
                  </div>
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
