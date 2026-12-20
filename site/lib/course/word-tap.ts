import {
  contextCardDraft, CUSTOM_CARD_LIMIT, findMatchingCard, lookupSentence,
  newCustomCardId, validateCardDraft, type CardCatalogEntry, type CardDraft,
} from './context-cards.ts';
import { normalizeRomanianWord, type createGlossaryMatcher } from './glossary-match.ts';
import { preferredWord, lessonWordGroup } from './lesson-words.ts';
import { lessonAnswerMask } from './lesson-word-help.ts';
import { shownMeaning, shownNote } from './word-meaning.ts';
import type { LearningEvent, Snapshot } from './types.ts';

export type TapWord = {
  draft: CardDraft;
  meaning: string;
  note: string;
  exampleRu: string;
};

export function tapSegments(
  matcher: ReturnType<typeof createGlossaryMatcher>, text: string, chapterId: string,
  answers: readonly string[] = [],
): { text: string; word?: TapWord }[] {
  const mask = lessonAnswerMask(answers);
  let offset = 0;
  return matcher.romanianTextSegments(text, { chapterId, maskedWords: answers }).map(segment => {
    const start = offset;
    offset += segment.text.length;
    const { entry, text: surface } = segment;
    if (!entry?.ru.trim() || mask.text(surface) !== surface || mask.text(entry.word) !== entry.word) {
      return { text: surface };
    }
    const sentence = lookupSentence(text, start, surface.length);
    const draft = contextCardDraft(entry, surface, sentence);
    if (draft.example.length > 1000 || mask.text(draft.example) !== draft.example) draft.example = '';
    const exampleRu = entry.context?.ro === draft.example ? entry.context.ru : '';
    const ru = shownMeaning(entry.ru);
    const meaning = entry.meaningKind === 'lemma' && entry.lemma ? `Форма слова «${entry.lemma}» — ${ru}` : ru;
    return { text: surface, word: {
      draft, meaning: mask.text(meaning), note: mask.text(shownNote(entry.note)),
      exampleRu: exampleRu.length <= 2000 ? mask.text(exampleRu) : '',
    } };
  });
}

type PersonalWords = Pick<Snapshot, 'customCards' | 'savedWords'>;

function meanings(text: string) {
  return text.toLowerCase().split(/\s*(?:;|\/|,)\s*/u)
    .map(part => part.replace(/\s*\([^()]*\)/gu, '').trim()).filter(Boolean);
}

type TapEntry = CardCatalogEntry & {lexiconId?: string};

export function tapCardId(draft: CardDraft, words: readonly TapEntry[], profile: PersonalWords) {
  const spelling = normalizeRomanianWord(draft.ro);
  const candidates = words.filter(word => normalizeRomanianWord(word.word) === spelling);
  const alternatives = new Set(meanings(draft.ru));
  const exact = candidates.filter(word => word.ru === draft.ru);
  const related = candidates.filter(word => meanings(word.ru).some(part => alternatives.has(part)));
  const pool = exact.length ? exact : related.length ? related : candidates;
  const match = pool.find(word => profile.savedWords.includes(word.id)) ?? pool[0];
  if (!match) return findMatchingCard(draft, [], profile.customCards)?.id;
  const linked = match.lexiconId ? words.filter(word => word.lexiconId === match.lexiconId) : [match];
  return preferredWord(lessonWordGroup(match.id, linked.map(word => word.id)), profile);
}

type Send = (type: LearningEvent['type'], payload: LearningEvent['payload']) => void;

export function exposeTapWord(id: string, send: Send) {
  send('wordExposure', { wordId: id, mode: 'recognition' });
  send('wordExposure', { wordId: id, mode: 'recall' });
}

export function saveTapWord(word: TapWord, id: string | undefined, profile: PersonalWords, send: Send) {
  if (id && profile.savedWords.includes(id)) return;
  const { draft, exampleRu } = word;
  if (!id) {
    if (validateCardDraft(draft).length) throw new Error('Проверь длину слова и перевода.');
    if (Object.values(profile.customCards).filter(card => !card.deleted).length >= CUSTOM_CARD_LIMIT) {
      throw new Error('В твоём списке уже 1000 своих карточек.');
    }
    id = newCustomCardId();
    send('customCard', { action: 'upsert', cardId: id, ...draft });
    exposeTapWord(id, send);
  }
  send('word', {
    wordId: id, saved: true,
    ...(draft.example ? { context: { ro: draft.example, ru: exampleRu } } : {}),
  });
}

export function personalFirst<T extends { id: string }>(rows: readonly T[], ids: ReadonlySet<string>) {
  const mine: T[] = [];
  const rest: T[] = [];
  for (const row of rows) (ids.has(row.id) ? mine : rest).push(row);
  return [...mine, ...rest];
}

export function tapPanelPosition(
  trigger: { left: number; top: number; bottom: number },
  panel: { width: number; height: number },
  bounds: { left: number; top: number; right: number; bottom: number },
) {
  const below = trigger.bottom + 10;
  const above = trigger.top - panel.height - 10;
  const y = below + panel.height <= bounds.bottom ? below : above;
  return {
    left: Math.max(bounds.left, Math.min(trigger.left, bounds.right - panel.width)),
    top: Math.max(bounds.top, Math.min(y, bounds.bottom - panel.height)),
  };
}
