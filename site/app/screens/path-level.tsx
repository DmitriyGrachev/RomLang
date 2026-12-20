'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type FocusEvent } from 'react';
import { ArrowRight, BookOpen, Check, Hand, Ear, ShoppingCart, Coins, DoorOpen, Users, Bus,
  Coffee, CalendarDays, HeartPulse, Building2, Phone, Volume2, MessageCircle, MapPin, Clock,
  Pencil, Briefcase, FileText, BookMarked, Languages, MessagesSquare, GraduationCap, ListChecks,
  Gift, Train, CloudSun, Shirt, House, Music, Dog, Palette, Apple, Brush, type LucideIcon } from 'lucide-react';
import {
  levelRows, lessonLabel, pathCaption, pathGroups, taskCount, pathReturnTargets, pathScrollDelta, pathTargetId,
  resolvePathVisit, validatePathPosition,
  type PathAction, type PathPosition, type PathReturn, type PathRow, type PathSearchResult, type PathSection,
} from '../../lib/course/view-data/path.ts';
import type { StudyLevel } from '../../lib/course/deep-types.ts';

import { RomanianText } from '../ds/RomanianText.tsx';
import { replacePathReturn } from '../shell/routing.ts';

// The titles use Latin script for Romanian forms, as does the glossary tokenizer.
const romanianRun = /(?<![\p{L}\p{N}])([\p{Script=Latin}\p{M}]+(?:[ ,:/’'‐‑-]+[\p{Script=Latin}\p{M}]+)*)(?![\p{L}\p{N}])/u;

export function ChapterTitle({ title }: { title: string }) {
  return title.split(romanianRun).map((part, index) => index % 2
    ? <RomanianText key={index}>{part}</RomanianText>
    : part);
}

const desktopQuery = '(min-width: 901px)';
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

export function PathLevel({ mode = 'fast', level, levelId, sections, nextId, accountScope = null, onAction, restore = false, jump, onJump }: {
  mode?: 'fast' | 'full';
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
  const entries = sections.flatMap(section => section.entries).sort((a, b) => a.chapter.position - b.chapter.position);
  const groups = pathGroups(entries.map(item => item.chapter), mode);
  const ordered = [...groups.main, ...groups.later, ...groups.sounds];
  const desktop = useDesktopRoute();
  const settled = useRef(false);
  const focusCard = useRef(false);
  const lastChapter = useRef<string | null>(null);
  const wasDesktop = useRef(desktop);
  const selected = ordered.find(c => c.id === expanded?.chapterId)
    ?? ordered.find(c => c.id === nextId)
    ?? groups.main.find(c => !c.lesson?.done) ?? ordered[0];
  const openChapter = selected?.id;
  const openSection = selected?.sectionId;
  useEffect(() => {
    if (settled.current) return;
    if (entry.discard && window.history.state === entry.state) replacePathReturn();
    const destination = jump?.target ?? entry.position?.target;
    const element = destination && document.getElementById(destination);
    if (element) {
      for (let parent = element.parentElement; parent; parent = parent.parentElement) {
        if (parent.tagName === 'DETAILS') parent.setAttribute('open', '');
      }
    }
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

  // An inline card above the new selection disappears on mobile, moving the row.
  useEffect(() => {
    if (!focusCard.current || !openChapter) return;
    focusCard.current = false;
    document.getElementById(pathTargetId(openChapter))?.scrollIntoView({ block: 'nearest' });
    if (!desktop) return;
    document.getElementById(pathTargetId(openChapter, 'details'))?.focus({ preventScroll: true });
  }, [desktop, openChapter]);

  // Crossing 901px unmounts the block that held focus; hand it back to the chapter button.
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
    const section = sections.find(item => item.end.some(row => pathTargetId(item.id, row.key) === target));
    onAction(action, {
      accountScope, level, sectionId: section?.id ?? openSection,
      chapterId: section ? null : openChapter ?? null, target, offset,
    });
  }

  const openEntry = entries.find(item => item.chapter.id === openChapter);
  const card = openEntry && <aside key={openEntry.chapter.id} id={pathTargetId(openEntry.chapter.id, 'details')} className="rl-p-card rl-p-info"
    tabIndex={-1} data-chapter={openEntry.chapter.id} aria-label="Выбранный урок">
    <p>{lessonLabel(ordered.map(item => item.id), openEntry.chapter.id)}</p>
    <h2><ChapterTitle title={pathCaption(openEntry.chapter).title} /></h2>
    <ChapterBody {...openEntry} onJump={onJump} onAction={openAction} />
  </aside>;

  function lessons(list: typeof ordered) {
    return list.map(chapter => {
      const current = chapter.id === openChapter;
      const { title, hint } = pathCaption(chapter);
      const lesson = chapter.lesson;
      const done = lesson?.done;
      const Icon = done && !current ? Check : lessonIcon(chapter.id, title);
      const rows = entries.find(item => item.chapter === chapter)!.rows;
      const topic = rows.find(row => row.key === 'topic');
      const TopicIcon = topicIcon(chapter.id);
      const start = rows.find(row => row.key === 'lesson')?.actions[0];
      return <div key={chapter.id} data-chapter={chapter.id}>
        <div className="rl-p-lesson" data-selected={current || undefined} data-done={done || undefined}>
          <button type="button" className="rl-p-pick" id={pathTargetId(chapter.id)}
            aria-pressed={current} aria-controls={current ? pathTargetId(chapter.id, 'details') : undefined}
            aria-current={chapter.id === nextId ? 'step' : undefined}
            onClick={() => {
              if (!current) focusCard.current = true;
              setExpanded({ sectionId: chapter.sectionId, chapterId: chapter.id });
            }}>
            <span className="rl-p-pic"><Icon aria-hidden="true" size={23} /></span>
            <span><b><ChapterTitle title={title} /></b>
              <small>{done ? 'Пройден' : <ChapterTitle title={hint} />}</small>
            </span>
          </button>
          {current && start ? <button type="button" className="rl-p-start"
            onClick={event => openAction(start, pathTargetId(chapter.id), event.currentTarget.closest('.rl-p-lesson')!.getBoundingClientRect().top)}>
            {done ? 'Повторить' : lesson?.answered || chapter.status !== 'unseen' ? 'Продолжить' : 'Начать'}
          </button> : lesson && <span className="rl-p-time">{lesson.minutes} мин</span>}
        </div>
        {current && !desktop && card}
        {topic && <button className="rl-p-topic" type="button" id={pathTargetId(chapter.id, topic.key)}
          onClick={event => onAction(topic.actions[0], {
            accountScope, level, sectionId: chapter.sectionId, chapterId: chapter.id,
            target: event.currentTarget.id, offset: event.currentTarget.getBoundingClientRect().top,
          })}>
          <TopicIcon size={18} aria-hidden="true" />{topic.title}
          <small>{lesson?.topicDone ? 'Пройдено' : 'По желанию'}</small>
        </button>}
      </div>;
    });
  }

  return <div className="rl-p-grid" onFocusCapture={trackFocus}>
    <div className="rl-p-card rl-p-list">
      {lessons(groups.main)}
      {!!groups.later.length && <><h2>Остальные уроки перед B1</h2>{lessons(groups.later)}</>}
      {!!groups.sounds.length && <><h2>Звуки и чтение · по желанию</h2>{lessons(groups.sounds)}</>}
      <details>
        <summary>Разделы и проверки</summary>
        {sections.map(section => <div key={section.id}>
          <h3 id={pathTargetId('section-' + section.id)} tabIndex={-1}>{section.title}</h3>
          <PathRows rows={section.end} ownerId={section.id} onAction={openAction} />
        </div>)}
        <div id={pathTargetId('level-' + level)} tabIndex={-1}>
          <PathRows rows={levelRows(level)} ownerId={level} onAction={openAction} />
        </div>
      </details>
    </div>
    {desktop && card}
  </div>;
}

function ChapterBody({ chapter, rows, onJump, onAction }: {
  chapter: PathSection['entries'][number]['chapter'];
  rows: PathRow[];
  onJump: (target: PathSearchResult) => void;
  onAction: (action: PathAction, target: string, top: number) => void;
}) {
  const { lesson, productive } = chapter;
  const parts: Record<string, string> = {
    lesson: lesson ? lesson.answered + ' из ' + taskCount(lesson.total) : '',
    talk: lesson?.talked ? 'Пройден' : '2 минуты',
    check: chapter.credited || chapter.status === 'pending-delayed-check'
      ? chapter.statusLabel : lesson?.check ? taskCount(lesson.check) : 'Без подсказок',
  };
  const more = rows.filter(row => !['lesson', 'talk', 'check', 'topic', 'explanation', 'extra', 'workbook'].includes(row.key));
  function link(row: PathRow) {
    const id = pathTargetId(chapter.id, row.key);
    const explanation = row.key === 'explanation';
    return <div key={row.key} id={id} tabIndex={-1}>
      <button type="button" className={explanation ? 'rl-p-read' : 'rl-p-link'}
        onClick={event => onAction(row.actions[0], id, event.currentTarget.getBoundingClientRect().top)}>
        {explanation ? <><BookOpen size={19} aria-hidden="true" />Полное объяснение</> : row.title}
      </button>
    </div>;
  }
  return <>
    <ul className="rl-p-parts">
      {rows.filter(row => Object.hasOwn(parts, row.key)).map(row => {
        const id = pathTargetId(chapter.id, row.key);
        return <li key={row.key} id={id} tabIndex={-1}>
          <button type="button" onClick={event => onAction(row.actions[0], id, event.currentTarget.getBoundingClientRect().top)}>
            <b>{row.title}</b><span>{parts[row.key]}</span>
          </button>
        </li>;
      })}
    </ul>
    {rows.filter(row => row.key === 'explanation' || row.key === 'extra' || row.key === 'workbook').map(link)}
    {!!(more.length || chapter.missing.length || productive.work || productive.assessment) && <details key={chapter.id}>
      <summary>Ещё к уроку</summary>
      {productive.work && <p>{productive.work}</p>}
      {productive.assessment && <p>{productive.assessment}</p>}
      {!!chapter.missing.length && <div>Если трудно, начни с этих уроков
        {chapter.missing.map(required => <button key={required.id} className="rl-p-link" type="button"
          onClick={() => onJump({level: required.level, title: required.title, chapterId: required.id, target: pathTargetId(required.id)})}>
          <ChapterTitle title={pathCaption(required).title} />
        </button>)}
      </div>}
      <PathRows rows={more} ownerId={chapter.id} onAction={onAction} />
    </details>}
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

const topicIcons: Record<string, LucideIcon> = {
  'A1.02': Users, 'A1.05': House, 'A1.06': Palette, 'A1.10': Briefcase, 'A1.11': Brush,
  'A1.15': Apple, 'A1.16': CloudSun, 'A1.17': Bus, 'A1.22': Music, 'A1.23': HeartPulse,
  'A2.02': Shirt, 'A2.26': Dog, 'A2.31': Gift,
};

function topicIcon(id: string) {
  return topicIcons[id.slice(2)] ?? BookMarked;
}

const everydayIcons = [Hand, Ear, ShoppingCart, Coins, DoorOpen, Users, Bus, Coffee, CalendarDays, HeartPulse, Building2, Phone];
const lessonIcons: [RegExp, LucideIcon][] = [
  [/знаком|человек|чуж|люд|собеседник|семь/i, Users],
  [/врач|самочувств/i, HeartPulse], [/день|дат|план|вчера|завтра/i, CalendarDays],
  [/покуп|магазин|купить/i, ShoppingCart], [/количеств|цифр|сумм/i, Coins],
  [/врем|раньше|давно|момент|срок/i, Clock], [/дорог|маршрут|где|мест/i, MapPin],
  [/поезд/i, Train], [/позвон/i, Phone], [/поздрав/i, Gift], [/аренд/i, House],
  [/слов|букв/i, Languages], [/письм|напиши|эссе|отредакт/i, Pencil],
  [/текст|рассказ|источни|прочитай/i, FileText], [/проект|учёб/i, GraduationCap],
  [/делов|работ|решени/i, Briefcase], [/проверь|вывод|перечисли/i, ListChecks],
  [/вопрос|разговор|ответ|просьб|договорись|передай/i, MessagesSquare],
  [/скажи|расскажи|объясни|назови|уточни|опиши|попроси/i, MessageCircle],
];

function lessonIcon(id: string, title: string) {
  if (id.startsWith('G.A0.')) return everydayIcons[Number(id.slice(-2)) - 9] ?? Volume2;
  return lessonIcons.find(([pattern]) => pattern.test(title))?.[1] ?? BookOpen;
}
