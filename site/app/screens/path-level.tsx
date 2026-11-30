'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ArrowRight } from 'lucide-react';
import {
  levelRows, pathStatusLabels, pathTargetId, resolvePathTarget, type PathRow, type PathSearchResult, type PathSection,
} from '../../lib/course/view-data/path.ts';
import type { Navigate } from '../components/CourseApp';
import type { StudyLevel } from '../../lib/course/deep-types.ts';
import { Panel } from '../ds/Panel.tsx';

export function PathLevel({ level, sections, nextId, navigate, jump: requestedJump, onJump, onManualExpand }: {
  level: StudyLevel;
  sections: PathSection[];
  nextId?: string;
  navigate: Navigate;
  jump?: PathSearchResult;
  onJump: (target: PathSearchResult) => void;
  onManualExpand: () => void;
}) {
  const [expanded, setExpanded] = useState<{ sectionId?: string; chapterId?: string }>();
  const jump = requestedJump && resolvePathTarget(requestedJump, sections);
  const targetId = jump?.target;
  const jumpSection = jump && (jump.sectionId ??
    sections.find(section => section.entries.some(entry => entry.chapter.id === jump.chapterId))?.id);
  const defaultSection = sections.find(section => section.entries.some(entry => entry.chapter.id === nextId))
    ?? sections[0];
  const openSection = jump ? jumpSection : expanded ? expanded.sectionId : defaultSection?.id;
  const openChapter = jump ? jump.chapterId : expanded ? expanded.chapterId : nextId;
  useEffect(() => {
    if (!targetId) return;
    if (requestedJump?.fallbackLevel && targetId === pathTargetId('level-' + level)) {
      onJump({ ...requestedJump, level: requestedJump.fallbackLevel, fallbackLevel: undefined });
      return;
    }
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest' });
  }, [level, onJump, requestedJump, targetId]);

  function expand(sectionId?: string, chapterId?: string) {
    setExpanded({ sectionId, chapterId });
    onManualExpand();
  }

  return <div className="rl-path-sections" aria-label={'Разделы ' + level}>
    {sections.map((section, i) => {
      const isOpen = section.id === openSection;
      const headingId = pathTargetId('section-' + section.id);
      const bodyId = pathTargetId('section-content-' + section.id);
      const done = section.entries.filter(entry => entry.chapter.status === 'done').length;
      return <Panel key={section.id} className="rl-path-section">
        <h2>
          <button type="button" id={headingId} aria-expanded={isOpen} aria-controls={bodyId}
            className="rl-path-disclosure" onClick={() => expand(isOpen ? undefined : section.id)}>
            <span><small>Раздел {i + 1} · {done} / {section.entries.length} глав зачтено</small>
              <strong>{section.title}</strong></span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
        </h2>
        <div id={bodyId} hidden={!isOpen}>
          {isOpen && <>
            <ol className="rl-path-chapters">
              {section.entries.map(({ chapter, rows }) => {
                const chapterOpen = chapter.id === openChapter;
                const current = chapter.id === nextId;
                const contentId = pathTargetId(chapter.id, 'details');
                return <li key={chapter.id} className="rl-path-chapter" data-current={current || undefined}
                  data-status={chapter.status}>
                  <button type="button" className="rl-path-disclosure" id={pathTargetId(chapter.id)}
                    aria-expanded={chapterOpen} aria-controls={contentId}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => expand(section.id, chapterOpen ? undefined : chapter.id)}>
                    <span className="rl-ds-number rl-path-chapter-number">{String(chapter.position).padStart(2, '0')}</span>
                    <span><strong>{chapter.title}</strong>
                      <small>{pathStatusLabels[chapter.status]}{current && ' · Следующая глава'}</small></span>
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  <div id={contentId} hidden={!chapterOpen} className="rl-path-chapter-content">
                    {chapterOpen && <>
                      {chapter.status === 'locked' && <div className="rl-path-prerequisites">
                        <p>Сначала пройди проверку этих глав</p>
                        <ul>{chapter.missing.map(required => <li key={required.id}>
                          <button type="button" onClick={() => onJump({
                            level: required.level, title: required.title, chapterId: required.id,
                            target: pathTargetId(required.id),
                          })}>{required.title}</button>
                        </li>)}</ul>
                      </div>}
                      <PathRows rows={rows} ownerId={chapter.id} navigate={navigate} locked={chapter.status === 'locked'} />
                    </>}
                  </div>
                </li>;
              })}
            </ol>
            <PathRows rows={section.end} ownerId={section.id} navigate={navigate} />
          </>}
        </div>
      </Panel>;
    })}
    <Panel id={pathTargetId('level-' + level)} tabIndex={-1}>
      <PathRows rows={levelRows(level)} ownerId={level} navigate={navigate} />
    </Panel>
  </div>;
}

function PathRows({ rows, ownerId, navigate, locked }: {
  rows: PathRow[];
  ownerId: string;
  navigate: Navigate;
  locked?: boolean;
}) {
  if (!rows.length) return null;
  return <ul className="rl-path-rows">{rows.map(row => {
    const primary = row.actions.length === 1 && row.actions[0].title === row.title ? row.actions[0] : undefined;
    const disabled = locked && (row.key === 'lesson' || row.key === 'check');
    return <li key={row.key} className="rl-path-row" id={pathTargetId(ownerId, row.key)} tabIndex={-1}>
      <div className="rl-path-row-heading">
        {primary ? <button type="button" disabled={disabled} onClick={() => navigate(primary.page, primary.id)}>
          {row.title}<ArrowRight size={16} aria-hidden="true" />
        </button> : <strong>{row.title}</strong>}
        {row.label && <small className="rl-path-label">{row.label}</small>}
      </div>
      {row.detail && <p>{row.detail}</p>}
      {!primary && <ul className="rl-path-links">
        {row.actions.map(action => <li key={action.id}>
          <button type="button" onClick={() => navigate(action.page, action.id)}>
            {action.title}<ArrowRight size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </li>;
  })}</ul>;
}
