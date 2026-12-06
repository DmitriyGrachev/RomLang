import type {DeepExercise} from './deep-types.ts';

/**
 * Self-check helpers for `kind: 'explain'` exercises. Purely informational:
 * nothing here affects grading, events or mastery.
 */

const MAX_TERMS = 6;

// Function words prove nothing when the learner simply repeats the prompt.
const FUNCTION_WORDS = new Set([
  'sa', 'la', 'de', 'ca', 'nu', 'cu', 'pe', 'in', 'si', 'un', 'eu', 'tu', 'el', 'ea', 'noi', 'voi', 'ei', 'ele',
  'am', 'ai', 'al', 'ale', 'ce', 'se', 'ne', 'va', 'ma', 'te', 'le', 'li', 'ii', 'iti', 'mi', 'ti', 'ci',
  'din', 'pentru', 'prin', 'spre', 'sub', 'dar', 'sau', 'mai', 'cum', 'cel', 'cea', 'cei', 'cele', 'lui', 'unei', 'unui',
]);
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
  const prompt = item.prompt ?? '';
  // «Новая задача»: the learner writes their own sentences, so prompt words are not a model to match.
  if (/^\s*Новая задача/u.test(prompt)) return [];
  const inPrompt = new Set<string>();
  const lowercaseInPrompt = new Set<string>();
  for (const word of words(prompt)) {
    const key = foldRomanian(word);
    inPrompt.add(key);
    if (word[0] === word[0].toLocaleLowerCase('ro')) lowercaseInPrompt.add(key);
  }
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const word of words(item.explanation ?? '')) {
    const key = foldRomanian(word);
    if (key.length < 2 || seen.has(key) || !inPrompt.has(key) || FUNCTION_WORDS.has(key)) continue;
    seen.add(key);
    // A capital that only comes from the start of a sentence is not part of the form.
    terms.push(lowercaseInPrompt.has(key) ? word.toLocaleLowerCase('ro') : word);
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
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}]|\\p{Script=Latin}[-'])${escapeRegExp(folded)}(?![\\p{L}\\p{N}]|[-']\\p{Script=Latin})`, 'u');
    return {term, found: folded.length > 0 && pattern.test(text)};
  });
}
