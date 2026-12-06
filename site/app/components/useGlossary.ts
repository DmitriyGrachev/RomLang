'use client';

import {useEffect, useSyncExternalStore} from 'react';
import {loadSearch} from '../../lib/course/content-client';
import {createGlossaryRuntime, type GlossaryMatcher} from '../../lib/course/glossary-runtime';

const runtime = createGlossaryRuntime(() => loadSearch('language'));
const noMatcher = () => null;

/** Start loading the language index without waiting for it. Safe to call repeatedly. */
export function preloadGlossary() {
  runtime.load().catch(() => undefined);
}

/** The matcher, or null while the language index is still loading (render plain text then). */
export function useGlossary(): GlossaryMatcher | null {
  const matcher = useSyncExternalStore(runtime.subscribe, runtime.get, noMatcher);
  useEffect(() => {
    if (!matcher) preloadGlossary();
  }, [matcher]);
  return matcher;
}
