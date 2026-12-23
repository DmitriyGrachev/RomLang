import {lexiconLookupKey} from '../lib/course/lexicon.ts';

// The dictionary keeps some words in the form a lesson uses («pantofi»). Its own translation fits that form.
const meaning = word => word.lexTranslation && lexiconLookupKey(word.word) === lexiconLookupKey(word.lexLemma ?? '')
  ? word.lexTranslation : word.ru;

/**
 * Everything a card of a word set shows. The word and its translation come from the dictionary, so review asks about
 * the same word. A set may bring its own example when the dictionary one is too hard for a card.
 */
export function wordSetCard(word, picture, example = word.lexExample ?? word.examples[0]) {
  return {
    ro: word.word, ru: meaning(word), picture,
    ...(word.lexGrammar ? {grammar: word.lexGrammar} : {}),
    example: {ro: example.ro, ru: example.ru},
  };
}

export function wordSetCards({words, examples = {}}, dictionary) {
  return Object.fromEntries(Object.entries(words)
    .map(([id, picture]) => [id, wordSetCard(dictionary.get(id), picture, examples[id])]));
}

export const firstMeaning = word => meaning(word).toLowerCase().replace(/\(.*?\)/g, '').split(/[;,]/)[0].trim();

/** Pictures by word ID for review and the dictionary, also for other cards of the same word with the same meaning. */
export function wordPictures(sets, dictionary) {
  const groups = Map.groupBy(dictionary.values(), word => word.lexiconId ?? word.id);
  const pictures = {};
  for (const {words} of sets) {
    for (const [id, picture] of Object.entries(words)) {
      const word = dictionary.get(id);
      pictures[id] = picture;
      for (const other of groups.get(word.lexiconId ?? id) ?? []) {
        if (other.id !== id && firstMeaning(other) === firstMeaning(word)) pictures[other.id] ??= picture;
      }
    }
  }
  return pictures;
}
