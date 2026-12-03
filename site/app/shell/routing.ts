export type Location = { page: string; id?: string };
export type NavPage = 'today' | 'course' | 'review' | 'dictionary' | 'progress' | 'reference';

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

  if (page === 'route') return { page: 'course', id };
  if (page === 'textbook' || page === 'deep-reference') return { page: 'reference' };
  return { page, id };
}

export function navPage(page: string): NavPage {
  switch (page) {
    case 'today':
    case 'progress':
    case 'dictionary':
    case 'reference':
    case 'review':
      return page;
    case 'legacy-reference':
    case 'grammar-guide':
      return 'reference';
    case 'cards':
    case 'words':
      return 'dictionary';
    case 'training':
    case 'legacy-training':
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
