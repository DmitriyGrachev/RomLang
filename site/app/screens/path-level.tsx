'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import {
  levelRows, pathStatusLabels, pathTargetId, readPathPosition, savePathPosition,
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

export function PathLevel({ level, sections, nextId, accountScope = null, onAction, jump, onJump, onManualExpand }: {
  level: StudyLevel;
  sections: PathSection[];
  nextId?: string;
  accountScope?: string | null;
  onAction: (action: PathAction) => void;
  jump?: PathSearchResult;
  onJump: (target: PathSearchResult) => void;
  onManualExpand: () => void;
}) {
  const [expanded, setExpanded] = useState(() => readPathPosition(accountScope, level));
  const restoreTarget = useRef(expanded?.target);
  const jumpSection = jump && (jump.sectionId ??
    sections.find(section => section.entries.some(entry => entry.chapter.id === jump.chapterId))?.id);
  const defaultSection = sections.find(section => section.entries.some(entry => entry.chapter.id === nextId))
    ?? sections[0];
  const openSection = jump ? jumpSection : expanded ? expanded.sectionId : defaultSection?.id;
  const openChapter = jump ? jump.chapterId : expanded ? expanded.chapterId :
    defaultSection?.entries.find(entry => entry.chapter.id === nextId)?.chapter.id;
  useEffect(() => {
    if (jump) {
      restoreTarget.current = undefined;
      savePathPosition(accountScope, level, { sectionId: jumpSection, chapterId: jump.chapterId, target: jump.target });
      const target = document.getElementById(jump.target);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
      return;
    }
    const targetId = restoreTarget.current;
    if (!targetId) return;
    // History traversal restores its saved scroll position after popstate.
    const frame = window.requestAnimationFrame(() => {
      restoreTarget.current = undefined;
      document.getElementById(targetId)?.scrollIntoView({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [accountScope, jump, jumpSection, level]);

  function expand(position: PathPosition) {
    setExpanded(position);
    savePathPosition(accountScope, level, position);
    onManualExpand();
  }

  function openAction(action: PathAction) {
    const target = jump?.target ?? expanded?.target ??
      (openChapter ? pathTargetId(openChapter) : pathTargetId(openSection ? 'section-' + openSection : 'level-' + level));
    savePathPosition(accountScope, level, { sectionId: openSection, chapterId: openChapter, target });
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
            className="rl-path-disclosure" onClick={() => expand({ sectionId: isOpen ? undefined : section.id, target: headingId })}>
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
                      chapterId: chapterOpen ? undefined : chapter.id,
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
  onAction: (action: PathAction) => void;
}) {
  if (!rows.length) return null;
  return <ul className="rl-path-rows">{rows.map(row => {
    const primary = row.actions.length === 1 && row.actions[0].title === row.title ? row.actions[0] : undefined;
    return <li key={row.key} className="rl-path-row" id={pathTargetId(ownerId, row.key)} tabIndex={-1}>
      <div className="rl-path-row-heading">
        {primary ? <button type="button" onClick={() => onAction(primary)}>
          <span><ChapterTitle title={row.title} /></span><ArrowRight size={16} aria-hidden="true" />
        </button> : <strong><ChapterTitle title={row.title} /></strong>}
        {row.label && <small className="rl-path-label">{row.label}</small>}
      </div>
      {row.detail && <p>{row.detail}</p>}
      {!primary && <ul className="rl-path-links">
        {row.actions.map(action => <li key={action.id}>
          <button type="button" onClick={() => onAction(action)}>
            <span><ChapterTitle title={action.title} /></span><ArrowRight size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </li>;
  })}</ul>;
}
