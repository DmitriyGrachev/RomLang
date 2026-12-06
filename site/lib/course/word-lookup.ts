import type {Level, WordEntry} from './types.ts';

export const dictionaryLevels: readonly Level[] = ['A1', 'A2', 'B1', 'B2'];

/**
 * Rebuilds the order of the bundled `dictionary` (every level's own words, then the academy words, then the appended lexicon words)
 * from the per-level dictionary shards. findMatchingCard returns the first identity match, so the
 * order decides which card a repeated word resolves to.
 */
export function dictionaryInCatalogOrder(shards: readonly (readonly WordEntry[])[]): WordEntry[] {
  const words = shards.flat();
  const isAcademy = (word: WordEntry) => word.moduleId.split('.')[1] === 'ACA';
  const isLexicon = (word: WordEntry) => word.id.startsWith('LX.');
  return [...words.filter(word => !isAcademy(word) && !isLexicon(word)), ...words.filter(isAcademy), ...words.filter(isLexicon)];
}

type LoadDictionary = (level: Level) => Promise<{words: WordEntry[]}>;

/** Loads all four dictionary shards once. A failed load is forgotten so the next lookup retries. */
export function createWordLookup(loadDictionary: LoadDictionary) {
  let pending: Promise<WordEntry[]> | undefined;
  return function loadWords(): Promise<WordEntry[]> {
    pending ??= Promise.all(dictionaryLevels.map(level => loadDictionary(level)))
      .then(shards => dictionaryInCatalogOrder(shards.map(shard => shard.words)))
      .catch(error => { pending = undefined; throw error; });
    return pending;
  };
}
