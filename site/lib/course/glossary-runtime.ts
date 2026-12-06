import glossaryData from '../../content/romanian-glossary.json' with {type: 'json'};
import {createGlossaryMatcher, type RomanianGlossaryEntry} from './glossary-match.ts';

/** The course language index (about 4 MB) is not part of the first load. It arrives as a content bundle. */
export type LanguageIndex = Parameters<typeof createGlossaryMatcher>[1];
export type GlossaryMatcher = ReturnType<typeof createGlossaryMatcher>;

export const clientGlossary: readonly RomanianGlossaryEntry[] = Object.freeze(
  glossaryData.map(entry => Object.freeze(entry)),
);

/**
 * One shared, cached matcher. Until the index has loaded, `get()` returns null and callers
 * render plain text; afterwards listeners are told once and re-render with highlights.
 */
export function createGlossaryRuntime(loadIndex: () => Promise<LanguageIndex>) {
  let matcher: GlossaryMatcher | null = null;
  let pending: Promise<GlossaryMatcher> | null = null;
  const listeners = new Set<() => void>();

  function load(): Promise<GlossaryMatcher> {
    if (matcher) return Promise.resolve(matcher);
    pending ??= loadIndex().then(
      index => {
        matcher = createGlossaryMatcher(clientGlossary, index);
        listeners.forEach(listener => listener());
        return matcher;
      },
      error => {
        // A failed load may be retried by the next caller.
        pending = null;
        throw error;
      },
    );
    return pending;
  }

  return {
    load,
    get: () => matcher,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
