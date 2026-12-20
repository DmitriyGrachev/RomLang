import {grade} from './engine.ts';
import type {ExerciseItem} from './types.ts';

/** A radio's position stays fixed while drafting, receiving feedback or restoring the round. */
export function orderedOptions<T>(options: readonly T[], seed: string): T[] {
  const result = [...options];
  let state = 2166136261;
  for (const character of seed) state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    const j = Math.floor((state / 4294967296) * (i + 1));
    [result[i],result[j]] = [result[j],result[i]];
  }
  return result;
}

export function orderedTokens<T extends Pick<ExerciseItem, 'tokens' | 'answers'>>(item: T, seed: string) {
  const tokens = orderedOptions(item.tokens ?? [], seed);
  if (!grade(tokens.join(' '), item).correct) return tokens;
  // A permutation can land on the key, including when several tokens are identical.
  for (let i = 0; i < tokens.length - 1; i++) {
    for (let j = i + 1; j < tokens.length; j++) {
      const swapped = [...tokens];
      [swapped[i],swapped[j]] = [swapped[j],swapped[i]];
      if (!grade(swapped.join(' '), item).correct) return swapped;
    }
  }
  return tokens;
}

/** Leave several intervening tasks before reusing a response revealed by feedback. */
export function spacePracticeAnswers<T>(items: readonly T[], answersOf: (item:T) => readonly string[]): T[] {
  const remaining = items.map(item => ({item, keys: answersOf(item).map(key => key.toLocaleLowerCase('ro').trim())}));
  const lastSeen = new Map<string,number>();
  const frequency = new Map<string,number>();
  for (const {keys} of remaining) for (const key of keys) frequency.set(key,(frequency.get(key) ?? 0)+1);
  const result: T[] = [];
  while (remaining.length) {
    let pick = 0;
    let bestScore = -1;
    for (let i = 0; i < remaining.length; i++) {
      const distance = Math.min(4, ...remaining[i].keys.map(key => result.length - (lastSeen.get(key) ?? -4)));
      // Use frequent keys early so their remaining copies do not accumulate at the end.
      const repeats = Math.max(0, ...remaining[i].keys.map(key => frequency.get(key)!));
      const score = distance * (items.length + 1) + repeats;
      if (score > bestScore) {
        pick = i;
        bestScore = score;
      }
    }
    const [{item, keys}] = remaining.splice(pick,1);
    for (const key of keys) {lastSeen.set(key,result.length);frequency.set(key,frequency.get(key)!-1);}
    result.push(item);
  }
  return result;
}
