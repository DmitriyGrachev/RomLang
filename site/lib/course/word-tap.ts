import {
  contextCardDraft, CUSTOM_CARD_LIMIT, lookupSentence,
  newCustomCardId, validateCardDraft, type CardCatalogEntry, type CardDraft,
} from './context-cards.ts';
import { normalizeRomanianWord, type createGlossaryMatcher, type RomanianGlossaryEntry } from './glossary-match.ts';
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
  meanings?: Readonly<Record<string, string>>,
): { text: string; word?: TapWord }[] {
  const mask = lessonAnswerMask(answers);
  let offset = 0;
  return matcher.romanianTextSegments(text, { chapterId, maskedWords: answers }).map(segment => {
    const start = offset;
    offset += segment.text.length;
    const surface = segment.text;
    // Extra meanings apply only to an unmasked line of the current workbook lesson.
    const key = normalizeRomanianWord(surface);
    const local = !answers.length && meanings && Object.hasOwn(meanings, key) ? meanings[key] : undefined;
    const entry: RomanianGlossaryEntry | undefined = local ? {word: surface, ru: local, note: ''} : segment.entry;
    if (!entry?.ru.trim() || mask.text(surface) !== surface || mask.text(entry.word) !== entry.word) {
      return { text: surface };
    }
    const sentence = lookupSentence(text, start, surface.length);
    const draft = contextCardDraft(entry, surface, sentence);
    if (draft.example.length > 1000 || mask.text(draft.example) !== draft.example) draft.example = '';
    const exampleRu = entry.context?.ro === draft.example ? entry.context.ru : '';
    const ru = shownMeaning(entry.ru);
    const meaning = entry.meaningKind === 'lemma' && entry.lemma ? `Форма слова «${entry.lemma}» — ${ru}` : ru;
    if (entry.meaningKind !== 'lemma' || entry.lemma) draft.ru = meaning;
    return { text: surface, word: {
      draft, meaning: mask.text(meaning), note: mask.text(shownNote(entry.note)),
      exampleRu: exampleRu.length <= 2000 ? mask.text(exampleRu) : '',
    } };
  });
}

export type TapGroup = { before: string; text: string; word?: TapWord; after: string };

/**
 * A word on the screen is a button, and the browser may break the line between a button and a full stop.
 * Punctuation without a space therefore goes into one unbreakable group with its word.
 */
export function tapGroups(segments: readonly { text: string; word?: TapWord }[]): TapGroup[] {
  const groups: TapGroup[] = [];
  for (const { text, word } of segments) {
    const previous = groups.at(-1);
    if (word) {
      const before = previous && !previous.word ? previous.text.match(/[^\s\p{L}\p{N}]+$/u)?.[0] ?? '' : '';
      if (previous && before) previous.text = previous.text.slice(0, -before.length);
      groups.push({ before, text, word, after: '' });
      continue;
    }
    const after = previous?.word ? text.match(/^[^\s\p{L}\p{N}]+/u)?.[0] ?? '' : '';
    if (previous && after) previous.after = after;
    groups.push({ before: '', text: text.slice(after.length), after: '' });
  }
  return groups.filter(group => group.word || group.text);
}

type PersonalWords = Pick<Snapshot, 'customCards' | 'savedWords'>;

function translationKey(text: string) {
  return shownMeaning(text).normalize('NFC').toLocaleLowerCase('ru').replace(/\s+/gu, ' ').trim();
}

type TapEntry = CardCatalogEntry & {lexiconId?: string};

const plainWords = (text: string) => ' ' + text.replace(/[^\p{L}\p{N}-]+/gu, ' ').trim() + ' ';

/** Every alternative of one translation appears in the other, perhaps with a longer explanation. */
function covers(card: string, shown: string) {
  const known = card.split('; ').map(plainWords);
  return shown.split('; ').map(plainWords).every(part => known.some(own => own.includes(part) || part.includes(own)));
}

/** The pop-up can list the meanings of a card in another order or explain them at more length. */
function sameMeanings(card: string, shown: string) {
  return covers(card, shown) && (shown.includes('; ') || covers(shown, card));
}

export function tapCardId(draft: CardDraft, words: readonly TapEntry[], profile: PersonalWords) {
  const spelling = normalizeRomanianWord(draft.ro);
  const translation = translationKey(draft.ru);
  const personal = Object.values(profile.customCards).find(card => !card.deleted
    && normalizeRomanianWord(card.ro) === spelling && translationKey(card.ru) === translation);
  if (personal && profile.savedWords.includes(personal.id)) return personal.id;

  const exact: TapEntry[] = [];
  const expanded: TapEntry[] = [];
  const similar: TapEntry[] = [];
  for (const word of words) {
    if (normalizeRomanianWord(word.word) !== spelling) continue;
    const gloss = translationKey(word.ru);
    // Allow a dictionary explanation after the entire displayed translation.
    // A shared alternative («болят; тоска» vs «тоска») cannot identify the sense.
    if (gloss === translation) exact.push(word);
    else if (gloss.startsWith(translation + '; ')) expanded.push(word);
    else if (sameMeanings(gloss, translation)) similar.push(word);
  }
  const pool = [exact, expanded, similar].find(found => found.length) ?? [];
  const saved = pool.find(word => profile.savedWords.includes(word.id));
  if (saved) return saved.id;
  const match = pool[0];
  if (!match) return personal?.id;

  // Lesson aliases can include other senses. Keep only the verified cards.
  const linked = match.lexiconId ? pool.filter(word => word.lexiconId === match.lexiconId) : [match];
  const ids = linked.map(word => word.id);
  const group = lessonWordGroup(match.id, ids).filter(id => ids.includes(id));
  return preferredWord(group, profile);
}

type Send = (type: LearningEvent['type'], payload: LearningEvent['payload']) => void;

export function exposeTapWord(id: string, send: Send) {
  send('wordExposure', { wordId: id, mode: 'recognition' });
  send('wordExposure', { wordId: id, mode: 'recall' });
}

export function saveTapWord(word: TapWord, id: string | undefined, profile: PersonalWords, send: Send) {
  const { draft, exampleRu } = word;
  id ??= tapCardId(draft, [], profile);
  if (id && profile.savedWords.includes(id)) return;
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
