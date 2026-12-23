// Validator for content/lexicon/*.json (spec: docs/superpowers/specs/2026-12-06-t1-lexicon.md).
// Usage: node --experimental-strip-types scripts/validate-lexicon.mjs [--dir <lexicon dir>]
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {POS_LABEL, POS_PLACEHOLDER, cardHoldsForm, cardWord, lexiconForms, lexiconSense} from '../lib/course/lexicon.ts';
import {LEVELS, isSingleWord, lemmaKey, loadBaseDictionary, loadDeepChapters, loadLexiconFiles, plain} from './lexicon-shared.mjs';

export const POS = ['noun', 'verb', 'adj', 'adv', 'pron', 'num', 'prep', 'conj', 'interj', 'part', 'expr'];
export const THEMES = [
  'people', 'family', 'body-health', 'home', 'food', 'shopping-money', 'city-transport', 'travel',
  'time-calendar', 'numbers-measure', 'work', 'study', 'nature-weather', 'feelings-character',
  'communication', 'leisure-sport', 'culture-media', 'society-law', 'science-tech', 'abstract', 'grammar-words',
];
const GENDERS = ['m', 'f', 'n'];
const CONJUGATIONS = ['I', 'II', 'III', 'IV'];

// Prefixes after which a word-internal "î" is legitimate (1993 spelling keeps î at the morpheme boundary).
const I_PREFIXES = ['ne', 're', 'pre', 'co', 'dez', 'des', 'sub', 'supra', 'inter', 'contra', 'auto', 'semi', 'vice', 'non', 'ante', 'post', 'anti', 'mini', 'multi', 'ultra', 'pan', 'bine', 'prea'];
// Roots that begin with î (stems). An internal î is accepted only as prefix + one of these roots.
const I_ROOTS = ['încred', 'încep', 'început', 'încerc', 'întâmpin', 'închiri', 'închid', 'îngrij', 'înțele', 'întoarc', 'întorc', 'înain', 'înapoi', 'încălz', 'închei', 'înscri', 'înlocui', 'îndrept', 'întrerup', 'întreb', 'înveli', 'învăț', 'înțeg', 'împădur'];
// Whole words that legitimately break the rule. Extend deliberately, one word at a time.
const AI_EXCEPTIONS = new Set(['neîncredere', 'reîntoarcere', 'reîncepe', 'neîntrerupt', 'preîncălzire', 'bineînțeles', 'coîntreprinzător']);

const cyrillic = /\p{Script=Cyrillic}/u;
const latin = /\p{Script=Latin}/u;
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;
const acuteCount = value => (value.normalize('NFD').match(/́/g) ?? []).length;
const stripAcute = value => value.normalize('NFD').replace(/́/g, '').normalize('NFC');
const romanianWords = text => text.normalize('NFC').match(/[\p{L}]+/gu) ?? [];
// A consonant followed by final i can mark palatalization or a full vowel.
// Keep the exception to known monosyllables, including when a verb shares the spelling.
const nonSyllabicFinalI = new Set([
  'azi', 'bani', 'căci', 'cinci', 'deci', 'luni', 'marți', 'meci', 'mușchi', 'nici',
  'ochi', 'ori', 'pomi', 'unchi', 'vechi', 'zori',
]);
function vowelGroups(word, pos) {
  const spelling = stripAcute(word).toLowerCase();
  if (spelling === 'mouse' || spelling === 'site') return 1; // Pronounced [maus] and [saĭt], with a silent final e.
  const syllabic = pos !== 'verb' && nonSyllabicFinalI.has(spelling) ? spelling.slice(0, -1) : spelling;
  return (plain(syllabic).match(/[aeiouăâî]+/g) ?? []).length;
}

/** Flags spelling that violates the 1993 â/î rule. Conservative: returns messages, never guesses a fix. */
export function checkAcircumflex(text) {
  const problems = [];
  for (const word of romanianWords(text)) {
    const lower = word.toLowerCase();
    if (AI_EXCEPTIONS.has(lower)) continue;
    if (/^sînt(?:em|eți)?$/.test(lower)) { problems.push('«'+word+'»: use «sunt/suntem/sunteți» (u, not î)'); continue; }
    if (lower.startsWith('â')) problems.push(`«${word}»: «â» at the start of a word, use «î»`);
    else if (lower.endsWith('â')) problems.push(`«${word}»: «â» at the end of a word, use «î»`);
    const inner = lower.slice(1, -1);
    if (inner.includes('î')) {
      // A prefix only licenses the î that starts the root; any other inner î is still checked.
      const prefix = I_PREFIXES.find(p => I_ROOTS.some(root => lower.startsWith(p + root)));
      const prefixed = prefix !== undefined && !lower.slice(prefix.length + 1, -1).includes('î');
      if (!prefixed) problems.push(`«${word}»: «î» inside a word; use «â» or add an exception if it follows a prefix`);
    }
  }
  return problems;
}

const romanianFields = entry => {
  const grammar = [entry.noun?.plural, entry.noun?.definite, entry.verb?.eu, entry.verb?.el, entry.verb?.participle, entry.adj?.f, entry.adj?.mpl, entry.adj?.fpl];
  return [entry.lemma, entry.stress, entry.example?.ro, ...grammar, ...(Array.isArray(entry.cardForms) ? entry.cardForms : [])].filter(nonEmpty);
};

/** Stem used to find the lemma or one of its forms in the example. */
const stemOf = form => {
  const word = plain(form);
  if (word.length <= 3) return word;
  return word.slice(0, word.length <= 5 ? word.length - 1 : word.length - 2);
};

function exampleContains(entry) {
  const example = plain(entry.example.ro);
  if (entry.pos === 'expr' || !isSingleWord(lemmaKey(entry.lemma))) return example.includes(plain(lemmaKey(entry.lemma)));
  const tokens = example.match(/[a-z]+(?:-[a-z]+)*/g) ?? [];
  const forms = [lemmaKey(entry.lemma), entry.noun?.plural, entry.noun?.definite, entry.verb?.eu, entry.verb?.el, entry.verb?.participle, entry.adj?.f, entry.adj?.mpl, entry.adj?.fpl].filter(nonEmpty);
  return forms.some(form => {
    const stem = stemOf(form);
    const short = plain(form).length <= 3;
    return tokens.some(token => (short ? token === stem : token.startsWith(stem)));
  });
}

/** A combining acute (U+0301) must follow a vowel letter directly; precomposed á é í ó ú are fine. */
export function checkAcutePlacement(stress) {
  const problems = [];
  const text = stress.normalize('NFD');
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '\u0301') continue;
    let j = i - 1;
    while (j >= 0 && (text[j] === '\u0306' || text[j] === '\u0302')) j--; // breve / circumflex sit between the base vowel and the acute
    if (j < 0 || !/[aeiouAEIOU]/.test(text[j])) problems.push(`stress «${stress}»: the acute must stand on a vowel`);
  }
  return problems;
}

export function checkStress(entry, error) {
  const {lemma, pos, stress} = entry;
  if (stripAcute(stress) !== lemma.normalize('NFC')) error(`stress «${stress}» without the acute must equal the lemma «${lemma}»`);
  const words = stress.normalize('NFC').split(/\s+/).filter(Boolean);
  const single = words.length === 1;
  if (single && stress.includes("-")) {
    // Hyphenated compound: every part of two or more syllables carries its own acute.
    for (const part of stress.normalize("NFC").split("-")) {
      const groups = vowelGroups(part, pos);
      const marks = acuteCount(part);
      if (groups >= 2 && marks !== 1) error(`stress «${stress}»: the part «${stripAcute(part)}» needs exactly one acute (found ${marks})`);
      if (groups < 2 && marks > 1) error(`stress «${stress}»: more than one acute in «${stripAcute(part)}»`);
    }
  } else if (single) {
    const groups = vowelGroups(stress, pos);
    const marks = acuteCount(stress);
    if (groups >= 2 && marks !== 1) error(`stress «${stress}»: a polysyllabic word needs exactly one acute (found ${marks})`);
    if (groups < 2 && marks > 1) error(`stress «${stress}»: more than one acute`);
  } else {
    if (acuteCount(stress) < 1) error(`stress «${stress}»: an expression needs at least one acute`);
    for (const word of words) if (acuteCount(word) > 1) error(`stress «${stress}»: more than one acute in «${stripAcute(word)}»`);
  }
}

function validateUsage(entry, error) {
  if (entry.cardPluralStress !== undefined && (!nonEmpty(entry.cardPluralStress) || entry.pos !== 'noun'
    || stripAcute(entry.cardPluralStress) !== entry.noun?.plural || acuteCount(entry.cardPluralStress) !== 1)) {
    error('cardPluralStress must mark the stress of the noun plural');
  }
  if (!nonEmpty(entry.example?.ro) || !nonEmpty(entry.example?.ru)) error('missing example.ro / example.ru');
  else {
    if (!latin.test(entry.example.ro) || cyrillic.test(entry.example.ro)) error('example.ro must be Romanian (Latin script only)');
    if (!cyrillic.test(entry.example.ru)) error('example.ru must be a Russian translation');
  }
  if (nonEmpty(entry.ru)) {
    if (!cyrillic.test(entry.ru)) error('ru must be Russian');
    if (entry.ru.split(';').length > 3) error('ru: at most 3 meanings separated by «; »');
  }
  if (entry.note !== undefined && !nonEmpty(entry.note)) error('note must be non-empty when present');
  // Spelling.
  for (const text of romanianFields(entry)) {
    if (/[şţŞŢ]/u.test(text)) error(`cedilla ş/ţ in «${text}»; use comma-below ș/ț`);
    if (cyrillic.test(text)) error(`Cyrillic inside a Romanian field «${text}»`);
    for (const problem of checkAcircumflex(stripAcute(text))) error(problem);
  }
  if (entry.lemma !== entry.lemma.normalize('NFC').trim()) error('lemma is not NFC-trimmed');
  if (/^a\s/i.test(entry.lemma) && entry.pos === 'verb') error('verb lemma is written without «a»');

  for (const problem of checkAcutePlacement(entry.stress ?? '')) error(problem);
  checkStress(entry, error);
  checkGrammarFields(entry, error);
  if (entry.example?.ro && !exampleContains(entry)) error(`example «${entry.example.ro}» does not contain the lemma or one of its forms`);
}

function checkGrammarFields(entry, error) {
  const {pos} = entry;
  const required = (field, ok) => { if (!ok) error(`${pos} needs a valid «${field}» block`); };
  if (pos === 'noun') {
    const n = entry.noun;
    if (n?.singularOnly !== undefined && (n.singularOnly !== true || n.uncountable !== true || n.plural !== '')) {
      error('singularOnly needs an uncountable noun without a plural');
    }
    required('noun', n && GENDERS.includes(n.gender) && (n.uncountable === true || nonEmpty(n.plural)) && nonEmpty(n.definite) && (n.uncountable === undefined || n.uncountable === true));
  } else if (entry.noun) error('«noun» is allowed only for nouns');
  if (pos === 'verb') {
    const v = entry.verb;
    required('verb', v && CONJUGATIONS.includes(v.conjugation) && (v.impersonal === true || nonEmpty(v.eu)) && (v.impersonal === undefined || v.impersonal === true) && nonEmpty(v.el) && nonEmpty(v.participle) && (v.reflexive === undefined || ['se', 'și'].includes(v.reflexive)));
  } else if (entry.verb) error('«verb» is allowed only for verbs');
  if (pos === 'adj') {
    const a = entry.adj;
    required('adj', a && (a.invariable === true || (nonEmpty(a.f) && nonEmpty(a.mpl) && nonEmpty(a.fpl))));
  } else if (entry.adj) error('«adj» is allowed only for adjectives');
}

/**
 * files: [{name, data}] from content/lexicon; baseDictionary: cards before the overlay;
 * chapterIds: Set of existing deep chapter ids (optional).
 */
export function validateLexicon({files, baseDictionary, chapterIds}) {
  const errors = [];
  const warnings = [];
  const warningKinds = {};
  const infos = [];
  const entries = [];
  const baseById = new Map(baseDictionary.map(card => [card.id, card]));
  const enrichments = cardEnrichments(files.flatMap(({data}) =>
    Array.isArray(data) ? data : Array.isArray(data?.entries) ? data.entries : []
  ));
  const baseLemmas = new Set(baseDictionary.map(card => lemmaKey(enrichments.get(card.id)?.lemma ?? card.word)));
  const seenIds = new Set();
  const seenLemmas = new Map();
  const plainLemmas = new Map();
  let enrichedCount = 0;
  const basePlain = new Map(baseDictionary.map(card => [plain(lemmaKey(card.word)), card.word]));

  for (const {name, data} of files) {
    const stem = name.replace(/\.json$/, '');
    const isEnrichmentBatch = /^cards-\d{2}$/.test(stem);
    const batchLevel = /^(A0|A1|A2|B1|B2)-\d{2}$/.exec(stem)?.[1];
    const isArrayFile = isEnrichmentBatch || batchLevel !== undefined;
    const fileLevel = isEnrichmentBatch ? undefined : batchLevel ?? stem;
    if (fileLevel && !LEVELS.includes(fileLevel)) { errors.push(`${name}: expected a level, <level>-NN or cards-NN`); continue; }
    if (!isArrayFile && data?.level !== fileLevel) errors.push(`${name}: "level" must be ${fileLevel}`);
    const list = isArrayFile ? data : data?.entries;
    if (!Array.isArray(list)) { errors.push(isArrayFile ? `${name}: must be an array of entries` : `${name}: "entries" must be an array`); continue; }
    list.forEach((entry, index) => {
      const label = `${name}[${index}] ${entry?.id ?? '?'}`;
      const error = message => errors.push(`${label}: ${message}`);
      const warn = (message, kind = 'other') => {
        warnings.push(`${label}: ${message}`);
        (warningKinds[kind] ??= []).push(`${label}: ${message}`);
      };
      // A card matches the entry when its word is the lemma or one of the entry's own forms.
      const cardMatches = (card, role) => {
        if (lemmaKey(card.word) === lemmaKey(entry.lemma)) return true;
        if (cardHoldsForm(card.word, lexiconSense(entry, card.id))) { infos.push(`${label}: ${role} card ${card.id} holds form «${card.word}» of lemma «${entry.lemma}»`); return true; }
        return false;
      };
      entries.push({...entry, file: stem});
      if (!entry || typeof entry !== 'object') return error('entry must be an object');

      // Closed lists and required fields.
      if (!POS.includes(entry.pos)) error(`pos «${entry.pos}» is not in the closed list`);
      if (!LEVELS.includes(entry.level)) error(`level «${entry.level}» is not in the closed list`);
      if (!THEMES.includes(entry.theme)) error(`theme «${entry.theme}» is not in the closed list`);
      if (fileLevel && entry.level !== fileLevel) error(`level «${entry.level}» does not match the file ${fileLevel}`);
      for (const field of ['id', 'lemma', 'stress', 'ru']) if (!nonEmpty(entry[field])) error(`missing «${field}»`);
      if (entry.chapterIds !== undefined) {
        if (!Array.isArray(entry.chapterIds) || !entry.chapterIds.every(nonEmpty)) error('chapterIds must be an array of strings');
        else if (chapterIds) for (const id of entry.chapterIds) if (!chapterIds.has(id)) error(`unknown chapter ${id}`);
      }
      if (!nonEmpty(entry.id) || !nonEmpty(entry.lemma) || !POS.includes(entry.pos)) return;

      // Ids.
      if (seenIds.has(entry.id)) error('duplicate id');
      seenIds.add(entry.id);
      const isNew = entry.id.startsWith('LX.');
      if (isEnrichmentBatch && isNew) error('cards-NN files hold enrichments of existing cards, not new LX entries');
      if (batchLevel && !isNew) error('new-lemma batch requires an LX id');
      if (entry.alsoIds !== undefined) {
        if (!Array.isArray(entry.alsoIds) || !entry.alsoIds.every(nonEmpty)) error('alsoIds must be an array of strings');
        else if (isNew) error('alsoIds is allowed only on enrichments of existing cards');
        else for (const id of entry.alsoIds) {
          if (id === entry.id) { error(`alsoIds repeats the entry id ${id}`); continue; }
          if (seenIds.has(id)) error(`alsoIds ${id} already appears in another entry`);
          seenIds.add(id);
          const other = baseById.get(id);
          if (!other) error(`alsoIds ${id} does not exist in the current dictionary`);
          else if (!cardMatches(other, 'alsoIds')) error(`alsoIds ${id}: card word «${other.word}» has a different lemma than «${entry.lemma}»`);
        }
      }
      if (entry.cardForms !== undefined) {
        if (!Array.isArray(entry.cardForms) || !entry.cardForms.every(nonEmpty)) error('cardForms must be an array of non-empty strings');
        else {
          const heldBy = [entry.id, ...(entry.alsoIds ?? [])].map(id => baseById.get(id)?.word).filter(nonEmpty).map(lemmaKey);
          for (const form of entry.cardForms) if (!heldBy.includes(lemmaKey(form))) error(`cardForms «${form}» is not the word of the entry's card or of one of its alsoIds`);
        }
      }
      if (isNew) {
        const match = /^LX\.(A0|A1|A2|B1|B2)\.(\d{4})$/.exec(entry.id);
        if (!match) error('new ids must look like LX.<level>.<4 digits>');
        else if (match[1] !== entry.level) error(`id level ${match[1]} does not match level ${entry.level}`);
        if (baseById.has(entry.id)) error('id already exists in the card dictionary');
        const nearCard = basePlain.get(plain(lemmaKey(entry.lemma)));
        if (nearCard && !baseLemmas.has(lemmaKey(entry.lemma))) warn(`lemma «${entry.lemma}» matches card «${nearCard}» once diacritics are ignored`, 'near homograph');
        if (entry.ownCard !== undefined) {
          // The linked card holds only another form or sense («mașina», «a se vedea»), so the plain lemma gets its own card.
          const linked = baseById.get(entry.ownCard);
          if (!linked) error(`ownCard ${JSON.stringify(entry.ownCard)} does not exist in the current dictionary`);
          else if (lemmaKey(enrichments.get(linked.id)?.lemma ?? linked.word) !== lemmaKey(entry.lemma)) error(`ownCard ${linked.id} belongs to another lemma`);
          else if (linked.word === cardWord(entry)) error(`card ${linked.id} already holds «${linked.word}»`);
        } else if (baseLemmas.has(lemmaKey(entry.lemma))) error(`lemma «${entry.lemma}» already has a card; enrich it by its id instead of adding a new one`);
      } else {
        const card = baseById.get(entry.id);
        if (!card) error('enrichment id does not exist in the current dictionary');
        else if (!cardMatches(card, 'main')) error(`lemma «${entry.lemma}» differs from card word «${card.word}» and is not one of the entry's forms`);
        else if (POS.includes(entry.pos)) {
          enrichedCount += 1;
          const filled = (value, placeholder) => nonEmpty(value) && value !== placeholder;
          if (filled(card.stress) && card.stress !== entry.stress && !cardHoldsForm(card.word, entry)) warn(`card stress «${card.stress}» differs from entry «${entry.stress}» and is kept`, 'card stress differs');
          if (filled(card.pos, POS_PLACEHOLDER) && card.pos !== POS_LABEL[entry.pos]) warn(`card pos «${card.pos}» differs from entry «${POS_LABEL[entry.pos]}» and is kept`, 'card pos differs');
          const forms = lexiconForms(entry);
          if (filled(card.forms) && forms && card.forms !== forms) warn(`card forms «${card.forms}» differ from entry «${forms}» and are kept`, 'card forms text differs');
        }
      }

      // Duplicates of lemma + pos inside the lexicon.
      const key = `${lemmaKey(entry.lemma)}|${entry.pos}`;
      if (entry.ownCard === undefined && seenLemmas.has(key)) error(`duplicate lemma+pos, already used by ${seenLemmas.get(key)}`);
      else if (entry.ownCard === undefined) {
        const near = plainLemmas.get(`${plain(lemmaKey(entry.lemma))}|${entry.pos}`);
        if (near) warn(`lemma «${entry.lemma}» matches «${near.lemma}» (${near.id}) once diacritics are ignored; check that they are real homographs`, 'near homograph');
        seenLemmas.set(key, entry.id);
        plainLemmas.set(`${plain(lemmaKey(entry.lemma))}|${entry.pos}`, {id: entry.id, lemma: entry.lemma});
      }

      validateUsage(entry, error);
      if (entry.cardSenses !== undefined) {
        if (!entry.cardSenses || typeof entry.cardSenses !== 'object' || Array.isArray(entry.cardSenses)) {
          return error('cardSenses must be a mapping of linked cards');
        }
        for (const [id, sense] of Object.entries(entry.cardSenses)) {
          if (!Array.isArray(entry.alsoIds) || !entry.alsoIds.includes(id)) error('unlinked sense ' + id);
          if (!sense || !POS.includes(sense.pos) || !nonEmpty(sense.ru) ||
            Object.keys(sense).some(key => !['pos','ru','example','note','noun','verb','adj'].includes(key))) {
            error('invalid sense ' + id);
            continue;
          }
          validateUsage(lexiconSense(entry, id), message => error(id + ': ' + message));
        }
      }
    });
  }
  if (enrichedCount) warnings.unshift(`${enrichedCount} enrichment entries: original cards retain their translations and examples alongside the separate dictionary notes`);
  return {errors, warnings, warningKinds, infos, entries};
}

const count = (items, pick) => {
  const result = {};
  for (const item of items) result[pick(item)] = (result[pick(item)] ?? 0) + 1;
  return result;
};
const table = counts => Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('  ') || '-';

function cardEnrichments(entries) {
  const enrichmentsById = new Map();
  for (const entry of entries) {
    if (!nonEmpty(entry?.id) || !nonEmpty(entry.lemma) || entry.id.startsWith('LX.')) continue;
    enrichmentsById.set(entry.id, entry);
    if (Array.isArray(entry.alsoIds)) for (const id of entry.alsoIds) enrichmentsById.set(id, entry);
  }
  return enrichmentsById;
}

export function lemmaTotals(baseDictionary, entries) {
  const enrichmentsById = cardEnrichments(entries);
  const single = new Map();
  const expressions = new Set();
  const byLevel = Object.fromEntries(LEVELS.map(level => [level, 0]));
  const add = (word, level, forceExpression) => {
    const key = lemmaKey(word);
    if (!key) return;
    if (forceExpression || !isSingleWord(key)) expressions.add(key);
    else if (!single.has(key) || LEVELS.includes(level) &&
      (!LEVELS.includes(single.get(key)) || LEVELS.indexOf(level) < LEVELS.indexOf(single.get(key)))) single.set(key, level);
  };
  for (const card of baseDictionary) {
    const enrichment = enrichmentsById.get(card.id);
    add(enrichment?.lemma ?? card.word, card.moduleId?.split('.')[0], enrichment?.pos === 'expr');
  }
  for (const entry of entries) add(entry.lemma, entry.level, entry.pos === 'expr');
  for (const key of expressions) single.delete(key);
  for (const level of single.values()) if (LEVELS.includes(level)) byLevel[level] += 1;
  return {single: single.size, expressions: expressions.size, byLevel};
}

function main() {
  const args = process.argv.slice(2);
  const dirArg = args[args.indexOf('--dir') + 1];
  const dir = args.includes('--dir') && dirArg ? path.resolve(dirArg) : undefined;
  const files = loadLexiconFiles(dir);
  const baseDictionary = loadBaseDictionary();
  const chapterIds = new Set(loadDeepChapters().map(chapter => chapter.id));
  const {errors, warnings, warningKinds, infos, entries} = validateLexicon({files, baseDictionary, chapterIds});
  const totals = lemmaTotals(baseDictionary, entries);
  const newLemmas = entries.filter(entry => entry.id.startsWith('LX.'));
  console.log(`lexicon entries: ${entries.length} (new ${newLemmas.length}, enrichments ${entries.length - newLemmas.length})`);
  console.log(`by level: ${table(count(entries, entry => entry.level))}`);
  console.log(`by theme: ${table(count(entries, entry => entry.theme))}`);
  console.log(`by pos:   ${table(count(entries, entry => entry.pos))}`);
  console.log(`unique lemmas (cards + lexicon): ${totals.single} single words, ${totals.expressions} expressions`);
  console.log(`unique single-word lemmas by level: ${table(totals.byLevel)}`);
  if (infos.length) {
    console.log(`\ncards that hold a form of the lemma: ${infos.length}`);
    for (const message of infos.slice(0, 10)) console.log(`  - ${message}`);
    if (infos.length > 10) console.log(`  ... and ${infos.length - 10} more`);
  }
  if (warnings.length) {
    console.log(`\nwarnings (${warnings.length}, do not fail the check), by kind:`);
    for (const [kind, list] of Object.entries(warningKinds)) console.log(`  ${kind}: ${list.length}`);
    for (const [kind, list] of Object.entries(warningKinds)) {
      console.log(`\n  [${kind}] first ${Math.min(10, list.length)} of ${list.length}:`);
      for (const message of list.slice(0, 10)) console.log(`    - ${message}`);
    }
  }
  if (errors.length) {
    console.error(`\nlexicon check failed (${errors.length}):`);
    for (const message of errors.slice(0, 200)) console.error(`  - ${message}`);
    process.exit(1);
  }
  console.log('lexicon check passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
