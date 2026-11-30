import glossaryData from '../../content/romanian-glossary.json' with {type: 'json'};
import courseLanguageIndex from '../../content/course-language-index.json' with {type:'json'};

import {createGlossaryMatcher, type RomanianGlossaryEntry} from './glossary-match.ts';

export {normalizeRomanianWord} from './glossary-match.ts';
export type {RomanianGlossaryEntry, RomanianPhraseMatch, RomanianTextOptions, RomanianTextSegment} from './glossary-match.ts';

export const romanianGlossary: readonly RomanianGlossaryEntry[] = Object.freeze(
  glossaryData.map(entry => Object.freeze(entry)),
);

export const {lookupRomanianWord, findRomanianPhraseMatches, visibleLanguageSupport, romanianTextSegments} =
  createGlossaryMatcher(romanianGlossary, courseLanguageIndex);
