import type {Example, WordEntry} from './types.ts';

export type LexPos = 'noun' | 'verb' | 'adj' | 'adv' | 'pron' | 'num' | 'prep' | 'conj' | 'interj' | 'part' | 'expr';
export type LexLevel = 'A0' | 'A1' | 'A2' | 'B1' | 'B2';
export type LexTheme =
  | 'people' | 'family' | 'body-health' | 'home' | 'food' | 'shopping-money' | 'city-transport' | 'travel'
  | 'time-calendar' | 'numbers-measure' | 'work' | 'study' | 'nature-weather' | 'feelings-character'
  | 'communication' | 'leisure-sport' | 'culture-media' | 'society-law' | 'science-tech' | 'abstract' | 'grammar-words';

export const LEX_POS: readonly LexPos[] = ['noun', 'verb', 'adj', 'adv', 'pron', 'num', 'prep', 'conj', 'interj', 'part', 'expr'];
export const LEX_LEVELS: readonly LexLevel[] = ['A0', 'A1', 'A2', 'B1', 'B2'];
export const LEX_THEMES: readonly LexTheme[] = [
  'people', 'family', 'body-health', 'home', 'food', 'shopping-money', 'city-transport', 'travel',
  'time-calendar', 'numbers-measure', 'work', 'study', 'nature-weather', 'feelings-character',
  'communication', 'leisure-sport', 'culture-media', 'society-law', 'science-tech', 'abstract', 'grammar-words',
];

export type LexEntry = {
  /** New lemma: `LX.<level>.<4 digits>`. Enrichment of an existing card: that card's id. */
  id: string;
  lemma: string;
  stress: string;
  ru: string;
  pos: LexPos;
  level: LexLevel;
  theme: LexTheme;
  noun?: {gender: 'm' | 'f' | 'n'; plural: string; definite: string};
  verb?: {conjugation: 'I' | 'II' | 'III' | 'IV'; eu: string; el: string; participle: string; reflexive?: 'se' | 'și'};
  adj?: {f: string; mpl: string; fpl: string} | {invariable: true};
  example: Example;
  note?: string;
  chapterIds?: string[];
  /** Other cards with the same lemma (enrichment only): they receive the same empty stress, pos and forms as `id`. */
  alsoIds?: string[];
};

export const POS_LABEL: Record<LexPos, string> = {
  noun: 'существительное', verb: 'глагол', adj: 'прилагательное', adv: 'наречие', pron: 'местоимение',
  num: 'числительное', prep: 'предлог', conj: 'союз', interj: 'междометие', part: 'частица', expr: 'выражение',
};

const GENDER_LABEL = {m: 'м. р.', f: 'ж. р.', n: 'ср. р.'} as const;

/** Readable grammar line built from the typed fields (Russian labels, Romanian forms). */
export function lexiconForms(entry: LexEntry): string {
  if (entry.noun) {
    const {gender, plural, definite} = entry.noun;
    return `${GENDER_LABEL[gender]}; мн. ч. ${plural}; с артиклем ${definite}`;
  }
  if (entry.verb) {
    const {conjugation, eu, el, participle, reflexive} = entry.verb;
    const [euClitic, elClitic] = reflexive === 'se' ? ['mă ', 'se '] : reflexive === 'și' ? ['îmi ', 'își '] : ['', ''];
    return `${conjugation} спр.; eu ${euClitic}${eu}, el ${elClitic}${el}; причастие ${participle}`;
  }
  if (entry.adj) {
    if ('invariable' in entry.adj) return 'не изменяется';
    return `ж. р. ${entry.adj.f}; мн. ч. ${entry.adj.mpl}, ${entry.adj.fpl}`;
  }
  return '';
}

/**
 * Client dictionary shards (and the `Level` type) exist only for A1-B2, so A0 words live in the A1 shard.
 * The entry keeps its own `level`; a dedicated A0 shard is a UI/bundle change for a later stage.
 */
const cardShard = (level: LexLevel) => (level === 'A0' ? 'A1' : level);

/** Card `word`: verbs show the infinitive marker ("a desena", "a se trezi"), matching all existing verb cards. */
export function cardWord(entry: LexEntry): string {
  if (entry.pos !== 'verb') return entry.lemma;
  const marker = entry.verb?.reflexive === 'se' ? 'a se ' : entry.verb?.reflexive === 'și' ? 'a și ' : 'a ';
  return marker + entry.lemma;
}

/** Build the card shape the rest of the app already understands. */
export function lexiconToWordEntry(entry: LexEntry): WordEntry {
  return {
    id: entry.id,
    word: cardWord(entry),
    stress: entry.stress,
    ru: entry.ru,
    en: '',
    pos: POS_LABEL[entry.pos],
    forms: lexiconForms(entry),
    examples: [entry.example],
    productive: entry.example.ro,
    lessonId: entry.chapterIds?.[0] ?? 'LX',
    moduleId: `${cardShard(entry.level)}.LX.${entry.theme}`,
  };
}

const isEmpty = (value: unknown) => typeof value !== 'string' || !value.trim();
/** Academy cards carry this filler instead of a real part of speech; it counts as missing. */
export const POS_PLACEHOLDER = 'слово / выражение';

/**
 * Overlay the lexicon on the card dictionary.
 * - existing id: only empty stress / forms and empty or placeholder pos are filled; id, word, ru, examples, lessonId, moduleId stay;
 * - `LX.*` id: appended as a new card (must be new);
 * - `alsoIds` get the same enrichment as `id`;
 * - any other id must already exist, otherwise the content is broken and we throw.
 */
export function mergeLexicon(dictionary: WordEntry[], lexicon: LexEntry[]): WordEntry[] {
  const merged = [...dictionary];
  const index = new Map(merged.map((word, i) => [word.id, i]));
  const seen = new Set<string>();
  const added: WordEntry[] = [];
  const claim = (id: string) => {
    if (seen.has(id)) throw new Error(`Duplicate lexicon id ${id}`);
    seen.add(id);
  };
  for (const entry of lexicon) {
    claim(entry.id);
    const at = index.get(entry.id);
    if (entry.id.startsWith('LX.')) {
      if (entry.alsoIds?.length) throw new Error(`Lexicon entry ${entry.id} adds a new card and cannot have alsoIds`);
      if (at !== undefined) throw new Error(`Lexicon id ${entry.id} already exists in the dictionary`);
      added.push(lexiconToWordEntry(entry));
      continue;
    }
    const derived = lexiconToWordEntry(entry);
    for (const id of entry.alsoIds ?? []) claim(id);
    for (const id of [entry.id, ...(entry.alsoIds ?? [])]) {
      const target = index.get(id);
      if (target === undefined) throw new Error(`Lexicon enrichment targets unknown card ${id}`);
      const card = {...merged[target]};
      merged[target] = card;
      if (isEmpty(card.stress)) card.stress = derived.stress;
      if (isEmpty(card.pos) || card.pos === POS_PLACEHOLDER) card.pos = derived.pos;
      if (isEmpty(card.forms)) card.forms = derived.forms;
    }
  }
  return [...merged, ...added];
}
