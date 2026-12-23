import { withPathReturn, type PathReturn } from '../../lib/course/view-data/path.ts';

export type Location = { page: string; id?: string };
export type NavPage = 'today' | 'talk' | 'course' | 'review' | 'dictionary' | 'progress' | 'reference';

export function shouldExitLesson(
  event: Pick<KeyboardEvent, 'key' | 'defaultPrevented' | 'isComposing' | 'repeat'>,
  target: Pick<HTMLElement, 'isContentEditable' | 'matches'> | undefined,
  dialogOpen: boolean,
): boolean {
  return event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !event.repeat &&
    !dialogOpen && !target?.isContentEditable && !target?.matches('input, textarea, select');
}

export function readLocation(search: string): Location {
  const query = new URLSearchParams(search);
  const page = query.get('page') || 'today';
  const id = query.get('id') || undefined;

  if ((page === 'learn' || page === 'deep') && /^(practice|control|retention)$/.test(id?.split('~')[1] ?? '')) {
    return { page: 'check', id };
  }
  if (page === 'route') return { page: 'course', id };
  if (page === 'textbook' || page === 'deep-reference') return { page: 'reference' };
  // B10: the old word trainer and the old practice menu duplicated Cards and the practice hub.
  if (page === 'words') return { page: 'cards' };
  if (page === 'legacy-training') return { page: 'training' };
  return { page, id };
}

export function navPage(page: string): NavPage {
  switch (page) {
    case 'today':
    case 'talk':
    case 'progress':
    case 'dictionary':
    case 'reference':
    case 'review':
      return page;
    case 'legacy-reference':
    case 'grammar-guide':
    case 'grammar-tables':
      return 'reference';
    case 'legacy-progress':
      return 'progress';
    case 'cards':
    case 'sets':
      return 'dictionary';
    case 'training':
    case 'legacy-review':
    case 'endings':
    case 'clinic':
      return 'review';
    default:
      return 'course';
  }
}

export function pageHref(page: string, id?: string, sync?: string | null): string {
  const query = new URLSearchParams({ page });
  if (id) query.set('id', id);
  if (sync === 'v1') query.set('sync', sync);
  return '?' + query;
}

/**
 * The chapter a `?page=learn` address opens in the step-by-step lesson. Older addresses may carry
 * `~study`; any other suffix is a textbook anchor, so that address stays on the full chapter page.
 */
export function lessonChapterId(id: string | undefined): string | undefined {
  const [chapterId, anchor, ...rest] = (id ?? '').split('~');
  return chapterId && rest.length === 0 && (anchor === undefined || anchor === 'study') ? chapterId : undefined;
}

/** Skill screens opened from a path row get a way back to the path (browser history restores its position). */
export function showPathBack(page: string, fromPage?: string): boolean {
  return (page === 'listening' || page === 'speaking' || page === 'portfolio') && fromPage === 'course';
}

export function lessonReturnLabel(fromPage?: string): string {
  if (fromPage === 'course') return 'Вернуться к пути';
  if (fromPage === 'today') return 'Вернуться к Сегодня';
  return 'Закрыть урок';
}

export function writeLocation(
  history: Pick<History, 'state' | 'pushState' | 'replaceState'>,
  from: Location,
  to: Location,
  sync: string | null,
  replace = false,
) {
  const href = pageHref(to.page, to.id, sync);
  if (replace || (from.page === 'learn' && to.page === 'learn')) {
    const changedLevel = from.page === 'course' && to.page === 'course' && from.id !== to.id;
    history.replaceState(changedLevel ? withPathReturn(history.state) : history.state, '', href);
  } else {
    const grammarFilter = from.page === 'grammar-tables' && to.page === 'grammar-tables'
      ? history.state?.grammarFilter : undefined;
    history.pushState(grammarFilter ? { from, grammarFilter } : { from }, '', href);
  }
}

export function replacePathReturn(position?: PathReturn) {
  const { history, location } = window;
  const current: unknown = history.state;
  const state = withPathReturn(current, position);
  if (state !== current) history.replaceState(state, '', location.href);
}
