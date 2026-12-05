import { ArrowLeft, BookOpen, ChartColumn, House, Library, Map, RotateCcw } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button';
import { RomanianText } from '../ds/RomanianText';
import { navPage, pageHref, shouldExitLesson, type NavPage } from './routing';

const items = [
  { page: 'today', label: 'Сегодня', Icon: House },
  { page: 'course', label: 'Путь', Icon: Map },
  { page: 'review', label: 'Повторение', Icon: RotateCcw },
  { page: 'dictionary', label: 'Словарь', Icon: BookOpen },
  { page: 'progress', label: 'Прогресс', Icon: ChartColumn },
  { page: 'reference', label: 'Справочник', Icon: Library },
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
      <a className="rl-shell-skip" href="#main" onClick={event => {
        event.preventDefault();
        main.current?.focus({ preventScroll: true });
        main.current?.scrollIntoView();
      }}>К содержимому</a>
      {!lesson && (
        <nav ref={nav} className="rl-shell-nav rl-ds" aria-label="Основные разделы">
          <a className="rl-shell-brand" href={pageHref('today', undefined, sync)} onClick={event => follow(event, 'today')}>
            <RomanianText>Română</RomanianText> <span>A0–B2</span>
          </a>
          {items.map(({ page: destination, label, Icon }) => (
            <a
              key={destination}
              className="rl-shell-link"
              href={pageHref(destination, undefined, sync)}
              aria-current={active === destination ? 'page' : undefined}
              onClick={event => follow(event, destination)}
            >
              <span className="rl-shell-icon"><Icon size={18} aria-hidden="true" /></span>
              <span>{label}</span>
              {counts[destination] !== undefined && <span className="rl-shell-count rl-ds-number">{counts[destination]}</span>}
            </a>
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
          {children}
        </main>
        {!lesson && <footer className="edition-footer rl-shell-footer">{signIn || saveStatus}</footer>}
      </div>
    </div>
  );
}
