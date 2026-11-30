import { ArrowLeft, BookOpen, ChartColumn, House, Library, Map, RotateCcw } from 'lucide-react';
import { useEffect, type MouseEvent, type ReactNode } from 'react';
import type { Navigate } from '../components/CourseApp';
import { Button } from '../ds/Button';
import { RomanianText } from '../ds/RomanianText';
import { navPage, pageHref, type NavPage } from './routing';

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
  sync: string | null;
  reviewCount: number;
  savedWordCount: number;
  navigate: Navigate;
  onExitLesson: () => void;
  children: ReactNode;
  footer: ReactNode;
  legacyFocus: boolean;
};

export function AppShell({
  page, sync, reviewCount, savedWordCount, navigate, onExitLesson, children, footer, legacyFocus,
}: AppShellProps) {
  const lesson = page === 'learn';
  const active = navPage(page);
  const counts: Partial<Record<NavPage, number>> = { review: reviewCount, dictionary: savedWordCount };

  useEffect(() => {
    if (!lesson) return;
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat || document.querySelector('dialog[open]')) return;
      event.preventDefault();
      onExitLesson();
    }
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [lesson, onExitLesson]);

  function follow(event: MouseEvent<HTMLAnchorElement>, destination: NavPage) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(destination);
  }

  return (
    <div className={'app-shell rl-app-shell' + (lesson || legacyFocus ? ' app-focus' : '')} data-lesson={lesson}>
      <a className="rl-shell-skip" href="#main">К содержимому</a>
      {!lesson && (
        <nav className="rl-shell-nav rl-ds" aria-label="Основные разделы">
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
      <div className="rl-shell-content">
        <main id="main" className="main-content" tabIndex={-1}>
          {lesson && (
            <div className="rl-shell-exit">
              <Button onClick={onExitLesson}><ArrowLeft size={16} aria-hidden="true" /> Назад</Button>
            </div>
          )}
          {children}
        </main>
        {!lesson && footer}
      </div>
    </div>
  );
}
