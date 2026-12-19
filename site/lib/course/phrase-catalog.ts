import phrases from '../../content/lexicon/phrases/A0.json' with {type: 'json'};
import type {WordRecallItem} from './types.ts';

export const phraseMap = new Map(phrases.map(card => [card.id, card]));
export const phraseRecall = new Map<string, WordRecallItem>(phrases.map(({id, ro, ru, note}) =>
  [id, {wordId: id, prompt: [ru, note].filter(Boolean).join(' · '), answers: [ro], note}]));

export function chapterPhraseIds(id: string) {
  return phrases.filter(card => card.chapters.includes(id)).map(card => card.id);
}
