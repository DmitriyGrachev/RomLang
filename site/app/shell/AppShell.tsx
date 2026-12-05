import { ArrowLeft, BookOpen, ChartColumn, House, Map, RotateCcw, Search } from 'lucide-react';
import { Fragment, useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button';
import { SkyBackdrop } from '../ds/SkyBackdrop';
import { TodayDate } from './TodayDate';
import { navPage, pageHref, shouldExitLesson, type NavPage } from './routing';

const items = [
  { page: 'today', label: 'Сегодня', Icon: House },
  { page: 'course', label: 'Путь', Icon: Map },
  { page: 'review', label: 'Повторение', Icon: RotateCcw },
  { page: 'dictionary', label: 'Словарь', Icon: BookOpen },
  { page: 'progress', label: 'Прогресс', Icon: ChartColumn },
  { page: 'reference', label: 'Справочник', Icon: Search },
] as const;

type AppShellProps = {
  page: string;
  modalLesson: boolean;
  sync: string | null;
  reviewCount: number;
  savedWordCount: number;
  navigate: Navigate;
  onExitLesson: () => void;
  children: ReactNode;
  saveStatus: ReactNode;
  signInHref: string | null;
  legacyFocus: boolean;
};

export function AppShell({
  page, modalLesson, sync, reviewCount, savedWordCount, navigate, onExitLesson, children, saveStatus, signInHref, legacyFocus,
}: AppShellProps) {
  const lesson = page === 'learn';
  const shellExit = lesson && !modalLesson;
  const main = useRef<HTMLElement>(null);
  const nav = useRef<HTMLElement>(null);
  const active = navPage(page);
  const counts: Partial<Record<NavPage, number>> = { review: reviewCount, dictionary: savedWordCount };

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
          <TodayDate />
          <div className="rl-shell-account rl-topbar-account">{saveStatus}{signIn}</div>
        </header>
      )}
      {!lesson && (
        <nav ref={nav} className="rl-shell-nav rl-ds" aria-label="Основные разделы">
          {items.map(({ page: destination, label, Icon }) => (
            <Fragment key={destination}>
              {destination === 'reference' && <span className="rl-dock-sep" aria-hidden="true" />}
              <a
                className={'rl-shell-link' + (destination === 'reference' ? ' rl-dock-reference' : '')}
                href={pageHref(destination, undefined, sync)}
                aria-label={destination === 'reference' ? label : undefined}
                aria-current={active === destination ? 'page' : undefined}
                onClick={event => follow(event, destination)}
              >
                <span className="rl-shell-icon"><Icon size={18} aria-hidden="true" /></span>
                <span className="rl-shell-label">{label}</span>
                {counts[destination] !== undefined && (
                  <span className="rl-shell-count rl-ds-number" data-zero={counts[destination] === 0 || undefined}>{counts[destination]}</span>
                )}
              </a>
            </Fragment>
          ))}
        </nav>
      )}
      <div className="rl-shell-content" onFocus={event => {
        const bar = nav.current;
        const target = event.target;
        if (bar && event.currentTarget.contains(target) && getComputedStyle(bar).position === 'fixed' &&
          target.getBoundingClientRect().bottom > bar.getBoundingClientRect().top) {
          target.scrollIntoView({ block: 'nearest' });
        }
      }}>
        <main ref={main} id="main" className="main-content" tabIndex={-1}>
          {shellExit && (
            <div className="rl-shell-exit rl-ds">
              <Button onClick={onExitLesson}><ArrowLeft size={16} aria-hidden="true" /> Назад</Button>
              <div className="rl-shell-account">{saveStatus}{signIn}</div>
            </div>
          )}
          {/* Screens outside the design system keep their own styles; the solid surface keeps them readable on the sky. */}
          {modalLesson ? children : <div className="rl-legacy-surface">{children}</div>}
        </main>
      </div>
    </div>
  );
}
