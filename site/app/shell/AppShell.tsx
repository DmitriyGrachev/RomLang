import { ArrowLeft, BookOpen, House, Map, MessageCircle, RotateCcw, Search, Star } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button';
import { SkyBackdrop } from '../ds/SkyBackdrop';
import { russianCount } from '../../lib/course/curriculum.ts';
import './navigation.css';
import { navPage, pageHref, readLocation, shouldExitLesson, type NavPage } from './routing';

const items = [
  { page: 'today', label: 'Сегодня', Icon: House },
  { page: 'course', label: 'Путь', Icon: Map },
  { page: 'talk', label: 'Говорить', Icon: MessageCircle },
  { page: 'review', label: 'Повторить', Icon: RotateCcw },
  { page: 'dictionary', label: 'Слова', Icon: BookOpen },
] as const;

type AppShellProps = {
  page: string;
  modalLesson: boolean;
  sync: string | null;
  reviewCount: number;
  days?: { count: number; minimum: boolean };
  navigate: Navigate;
  onExitLesson: () => void;
  children: ReactNode;
  saveStatus: ReactNode;
  signInHref: string | null;
  legacyFocus: boolean;
};

export function AppShell({
  page, modalLesson, sync, reviewCount, days, navigate, onExitLesson, children, saveStatus, signInHref, legacyFocus,
}: AppShellProps) {
  const lesson = page === 'learn';
  const shellExit = lesson && !modalLesson;
  const main = useRef<HTMLElement>(null);
  const restoredPath = useRef<unknown>(null);
  const themed = page === 'life' || page === 'diagnostic';
  useEffect(() => {
    function resetPathPane() {
      if (readLocation(window.location.search).page !== 'course') return;
      restoredPath.current = null;
      // Start at the top even if the old row is no longer available.
      main.current?.parentElement?.scrollTo({ top: 0, behavior: 'instant' });
    }
    window.addEventListener('popstate', resetPathPane);
    return () => window.removeEventListener('popstate', resetPathPane);
  }, []);
  const active = navPage(page);
  const dayLabel = days
    ? (days.minimum && days.count ? '≥' : '') + russianCount(days.count, ['день', 'дня', 'дней'])
    : 'Прогресс';

  useEffect(() => {
    if (!shellExit) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const target = event.composedPath().find(node => node instanceof HTMLElement);
      const dialogOpen = !!document.querySelector('dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]');
      if (!shouldExitLesson(event, target, dialogOpen)) return;
      event.preventDefault();
      onExitLesson();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [shellExit, onExitLesson]);

  function follow(event: MouseEvent<HTMLAnchorElement>, destination: NavPage) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(destination);
  }

  const signIn = signInHref && <a href={signInHref} target="_top">Войти для сохранения прогресса</a>;

  return (
    <div className={'app-shell rl-app-shell' + (lesson || legacyFocus ? ' app-focus' : '')} data-lesson={lesson}>
      <SkyBackdrop />
      <a className="rl-shell-skip" href="#main" onClick={event => {
        event.preventDefault();
        main.current?.focus({ preventScroll: true });
        main.current?.scrollIntoView();
      }}>К содержимому</a>
      {!lesson && (
        <header className="rl-topbar rl-ds">
          <a className="rl-shell-brand" href={pageHref('today', undefined, sync)} onClick={event => follow(event, 'today')}>
            <span className="rl-shell-dots" aria-hidden="true"><b /><b /><b /></span>
            <span className="rl-shell-logo" lang="ro">română</span>
          </a>
          <nav className="rl-main-links" aria-label="Основные разделы">
            {items.map(({ page: destination, label, Icon }) => (
              <a key={destination}
                href={pageHref(destination, undefined, sync)}
                aria-current={active === destination ? 'page' : undefined}
                onClick={event => follow(event, destination)}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
                {destination === 'review' && reviewCount > 0 && (
                  <span className="rl-review-badge">{reviewCount}</span>
                )}
              </a>
            ))}
          </nav>
          <div className="rl-shell-tools">
            <a href={pageHref('progress', undefined, sync)} onClick={event => follow(event, 'progress')}
              aria-current={active === 'progress' ? 'page' : undefined}
              aria-label={days ? 'Прогресс. Дни занятий — ' + dayLabel : 'Прогресс'}>
              <Star className="rl-days-star" size={18} aria-hidden="true" />{dayLabel}
            </a>
            <a href={pageHref('reference', undefined, sync)} onClick={event => follow(event, 'reference')}
              aria-current={active === 'reference' ? 'page' : undefined}>
              <Search size={18} aria-hidden="true" />Найти
            </a>
          </div>
        </header>
      )}
      <div className="rl-shell-content" onFocus={event => {
        // Path history restores focus with preventScroll. On phones the pane owns the scroll.
        const pane = event.currentTarget;
        const target = event.target;
        if (page !== 'course' || !pane.contains(target) || getComputedStyle(pane).overflowY !== 'auto') return;
        const bounds = pane.getBoundingClientRect();
        const rect = target.getBoundingClientRect();
        // PathLevel validates the history entry and focuses its target after layout.
        // Restore its viewport offset once, within the space between the two bars.
        const saved = window.history.state?.pathReturn;
        if (saved && saved !== restoredPath.current && saved.target === target.id && Number.isFinite(saved.offset)) {
          restoredPath.current = saved;
          const top = Math.max(bounds.top, Math.min(saved.offset, bounds.bottom - rect.height));
          pane.scrollBy({top: rect.top - top, behavior: 'instant'});
          return;
        }
        if (rect.top < bounds.top || rect.bottom > bounds.bottom) target.scrollIntoView({block: 'nearest'});
      }}>
        <main ref={main} id="main" className="main-content" tabIndex={-1}>
          {!lesson && <div className="rl-shell-account rl-sync-state">{saveStatus}{signIn}</div>}
          {shellExit && (
            <div className="rl-shell-exit rl-ds">
              <Button onClick={onExitLesson}><ArrowLeft size={16} aria-hidden="true" /> Назад</Button>
              <div className="rl-shell-account">{saveStatus}{signIn}</div>
            </div>
          )}
          {/* Screens outside the design system keep their own styles; the solid surface keeps them readable on the sky. */}
          {modalLesson || ['talk', 'topic', 'sets', 'extra', 'workbook', 'check', 'deep-practice'].includes(page) ? children : (
            <div className={themed ? 'rl-themed-surface' : 'rl-legacy-surface'}>{children}</div>
          )}
        </main>
      </div>
    </div>
  );
}
