import type {DeepExercise} from './deep-types.ts';

/**
 * Self-check helpers for `kind: 'explain'` exercises. Purely informational:
 * nothing here affects grading, events or mastery.
 */

const MAX_TERMS = 6;
const WORD = /\p{Script=Latin}+(?:['’‐‑-]\p{Script=Latin}+)*/gu;

/** Case-, diacritic- and cedilla-insensitive form used only for comparison. */
function foldRomanian(value: string): string {
  return value
    .normalize('NFC')
    .replaceAll('ş', 'ș').replaceAll('ţ', 'ț').replaceAll('Ş', 'Ș').replaceAll('Ţ', 'Ț')
    .replace(/[’‘]/g, "'")
    .replace(/[‐‑‒–]/g, '-')
    .toLocaleLowerCase('ro')
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function words(text: string): string[] {
  return text.normalize('NFC').match(WORD) ?? [];
}

/**
 * Romanian forms that occur both in the prompt and in the model answer,
 * in the spelling used by the model answer (at most six).
 */
export function explainKeyTerms(item: Pick<DeepExercise, 'prompt' | 'explanation'>): string[] {
  const inPrompt = new Set(words(item.prompt ?? '').map(foldRomanian));
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const word of words(item.explanation ?? '')) {
    const key = foldRomanian(word);
    if (key.length < 2 || seen.has(key) || !inPrompt.has(key)) continue;
    seen.add(key);
    terms.push(word);
    if (terms.length === MAX_TERMS) break;
  }
  return terms;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Which key terms occur in the learner's answer as whole words. */
export function explainCoverage(answer: string, terms: string[]): {term: string; found: boolean}[] {
  const text = foldRomanian(answer);
  return terms.map(term => {
    const folded = foldRomanian(term);
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}]|[\\p{L}][-'])${escapeRegExp(folded)}(?![\\p{L}\\p{N}]|[-'][\\p{L}])`, 'u');
    return {term, found: folded.length > 0 && pattern.test(text)};
  });
}
