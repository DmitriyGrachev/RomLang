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

export const LEX_THEME_LABELS: Record<LexTheme, string> = {
  people: 'Люди',
  family: 'Семья',
  'body-health': 'Тело и здоровье',
  home: 'Дом',
  food: 'Еда',
  'shopping-money': 'Покупки и деньги',
  'city-transport': 'Город и транспорт',
  travel: 'Путешествия',
  'time-calendar': 'Время и календарь',
  'numbers-measure': 'Числа и меры',
  work: 'Работа',
  study: 'Учёба',
  'nature-weather': 'Природа и погода',
  'feelings-character': 'Чувства и характер',
  communication: 'Общение',
  'leisure-sport': 'Досуг и спорт',
  'culture-media': 'Культура и медиа',
  'society-law': 'Общество и право',
  'science-tech': 'Наука и технологии',
  abstract: 'Абстрактные понятия',
  'grammar-words': 'Служебные слова',
};

export type LexEntry = {
  /** New lemma: `LX.<level>.<4 digits>`. Enrichment of an existing card: that card's id. */
  id: string;
  lemma: string;
  stress: string;
  /** For nouns usually learnt in the plural, keep the singular lemma in the dictionary. */
  cardPluralStress?: string;
  ru: string;
  pos: LexPos;
  level: LexLevel;
  theme: LexTheme;
  noun?: {gender: 'm' | 'f' | 'n'; plural: string; definite: string; /** No usable plural: `plural` may be empty and is left out of the grammar line. */ uncountable?: true; singularOnly?: true};
  verb?: {conjugation: 'I' | 'II' | 'III' | 'IV'; eu: string; el: string; participle: string; reflexive?: 'se' | 'și'; /** Only 3rd-person forms: `eu` may be empty and is left out of the grammar line. */ impersonal?: true};
  adj?: {f: string; mpl: string; fpl: string} | {invariable: true};
  example: Example;
  note?: string;
  chapterIds?: string[];
  /** Other cards with the same lemma (enrichment only): they receive the same empty stress, pos and forms as `id`. */
  alsoIds?: string[];
  /**
   * Other inflected forms that existing cards hold (definite plural «regulile», other persons «confirmăm»).
   * A card whose word is one of these counts as a form card of the lemma, like the forms in the grammar block.
   */
  cardForms?: string[];
  /** The existing card holds only another form or sense of the lemma, so this entry adds a card for the plain word. */
  ownCard?: string;
  /** A linked card may teach a different sense, e.g. a measure vs a road sign. */
  cardSenses?: Record<string, Pick<LexEntry, 'pos' | 'ru' | 'example' | 'note' | 'noun' | 'verb' | 'adj'>>;
};

export const POS_LABEL: Record<LexPos, string> = {
  noun: 'существительное', verb: 'глагол', adj: 'прилагательное', adv: 'наречие', pron: 'местоимение',
  num: 'числительное', prep: 'предлог', conj: 'союз', interj: 'междометие', part: 'частица', expr: 'выражение',
};

const GENDER_LABEL = {m: 'м. р.', f: 'ж. р.', n: 'ср. р.'} as const;

export function formatLexiconGrammar(entry: LexEntry): string {
  const parts = [entry.stress];
  if (entry.noun) {
    const { gender, plural, uncountable } = entry.noun;
    parts.push(GENDER_LABEL[gender], entry.noun.singularOnly ? 'только ед. ч.' : uncountable ? 'обычно в ед. ч.' : `мн. ч. ${plural}`);
  }
  if (entry.verb) {
    const { conjugation, participle, reflexive, impersonal } = entry.verb;
    parts.push(`${conjugation} спр.`);
    if (reflexive) parts.push(reflexive);
    if (impersonal) parts.push('только 3 л.');
    parts.push(verbPersons(entry.verb), `прич. ${participle}`);
  }
  if (entry.adj) {
    const adj = entry.adj;
    parts.push('invariable' in adj
      ? 'неизм.'
      : `ж. р. ${adj.f}, м. мн. ${adj.mpl}, ж. мн. ${adj.fpl}`);
  }
  return parts.filter(Boolean).join(' · ');
}

function verbPersons({ eu, el, reflexive, impersonal }: NonNullable<LexEntry['verb']>): string {
  const [euClitic, elClitic] = reflexive === 'se' ? ['mă ', 'se '] : reflexive === 'și' ? ['îmi ', 'își '] : ['', ''];
  if (impersonal) return elClitic + el;
  const third = `el ${elClitic}${el}`;
  return eu ? `eu ${euClitic}${eu}, ${third}` : third;
}

/** Readable grammar line built from the typed fields (Russian labels, Romanian forms). */
export function lexiconForms(entry: LexEntry): string {
  if (entry.noun) {
    const {gender, plural, definite, uncountable} = entry.noun;
    return uncountable || !plural ? `${GENDER_LABEL[gender]}; с артиклем ${definite}` : `${GENDER_LABEL[gender]}; мн. ч. ${plural}; с артиклем ${definite}`;
  }
  if (entry.verb) {
    const {conjugation, participle} = entry.verb;
    return `${conjugation} спр.; ${verbPersons(entry.verb)}; причастие ${participle}`;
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
  if (entry.cardPluralStress && entry.noun?.plural) return entry.noun.plural;
  if (entry.pos !== 'verb') return entry.lemma;
  const marker = entry.verb?.reflexive === 'se' ? 'a se ' : entry.verb?.reflexive === 'și' ? 'a-și ' : 'a ';
  return marker + entry.lemma;
}

/** Build the card shape the rest of the app already understands. */
export function lexiconToWordEntry(entry: LexEntry): WordEntry {
  return {
    id: entry.id,
    word: cardWord(entry),
    stress: entry.cardPluralStress ?? entry.stress,
    ru: entry.ru,
    en: '',
    pos: POS_LABEL[entry.pos],
    forms: lexiconForms(entry),
    examples: [entry.example],
    productive: entry.example.ro,
    lessonId: entry.chapterIds?.[0] ?? 'LX',
    moduleId: `${cardShard(entry.level)}.LX.${entry.theme}`,
    level: entry.level,
    theme: entry.theme,
    lexGrammar: formatLexiconGrammar(entry),
    lexLemma: entry.verb?.reflexive ? cardWord(entry) : entry.lemma,
    lexiconId: entry.id,
    ...(entry.note ? {lexNote: entry.note} : {}),
  };
}

/** NFC, lower case, cedilla -> comma-below, leading «a » / «a se » removed: how a card word is compared with a lemma. */
export const lexLemmaKey = (value: string) => value.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').trim().split(' / ')[0]
  .replace(/^a\s+(?:se\s+)?(?=\S)/u, '').replace(/\s+/g, ' ');

export const lexiconLookupKey = (word: string) => lexLemmaKey(word.replace(/^a(?:\s+|-)și\s+/iu, ''));

/** Keys of the inflected forms the entry lists (verb eu/el/participle, noun plural/definite, adjective f/mpl/fpl). */
export function entryFormKeys(entry: LexEntry): string[] {
  const forms = [entry.noun?.plural, entry.noun?.definite, entry.verb?.eu, entry.verb?.el, entry.verb?.participle];
  if (entry.adj && !('invariable' in entry.adj)) forms.push(entry.adj.f, entry.adj.mpl, entry.adj.fpl);
  forms.push(...(entry.cardForms ?? []));
  return forms.filter((form): form is string => typeof form === 'string' && form.trim() !== '').map(lexLemmaKey);
}

/** True when the card word is not the lemma itself but one of the entry's own forms (e.g. «citesc» for «citi»). */
export const cardHoldsForm = (cardWord: string, entry: LexEntry) =>
  lexLemmaKey(cardWord) !== lexLemmaKey(entry.lemma) && entryFormKeys(entry).includes(lexLemmaKey(cardWord));

export function lexiconSense(entry: LexEntry, cardId: string): LexEntry {
  const sense = entry.cardSenses?.[cardId];
  if (!sense) return entry;
  const {id, lemma, stress, level, theme} = entry;
  return {id, lemma, stress, level, theme, ...sense};
}

const isEmpty = (value: unknown) => typeof value !== 'string' || !value.trim();
/** Academy cards carry this filler instead of a real part of speech; it counts as missing. */
export const POS_PLACEHOLDER = 'слово / выражение';

/**
 * Overlay the lexicon on the card dictionary.
 * - existing id: only empty stress / forms and empty or placeholder pos are filled; id, word, ru, examples, lessonId, moduleId stay;
 * - `LX.*` id: appended as a new card (must be new);
 * - `alsoIds` get the same enrichment as `id`; a card whose word is a form of the lemma gets pos and forms only, never stress;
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
    for (const id of entry.alsoIds ?? []) claim(id);
    for (const id of [entry.id, ...(entry.alsoIds ?? [])]) {
      const target = index.get(id);
      if (target === undefined) throw new Error(`Lexicon enrichment targets unknown card ${id}`);
      const derived = lexiconToWordEntry(lexiconSense(entry, id));
      const card = {...merged[target]};
      merged[target] = card;
      // The entry's stress belongs to the lemma; a card that holds another form of it keeps its own (possibly empty) stress.
      const holdsLemma = lexLemmaKey(card.word) === lexLemmaKey(entry.lemma);
      if (isEmpty(card.stress) && holdsLemma) card.stress = derived.stress;
      if (isEmpty(card.pos) || card.pos === POS_PLACEHOLDER) card.pos = derived.pos;
      if (isEmpty(card.forms)) card.forms = derived.forms;
      card.level = entry.level;
      card.theme = entry.theme;
      card.lexGrammar = derived.lexGrammar;
      card.lexLemma = derived.lexLemma;
      card.lexiconId = derived.lexiconId;
      // The dictionary only downloads its level. Carry the extra usage details
      // with that word. Only the first pair is available by default in a round.
      if (derived.lexNote) card.lexNote = derived.lexNote;
      if (derived.ru !== card.ru) card.lexTranslation = derived.ru;
      const example = derived.examples[0];
      const first = card.examples[0];
      if (first?.ro !== example.ro || first.ru !== example.ru) card.lexExample = example;
    }
  }
  return [...merged, ...added];
}
