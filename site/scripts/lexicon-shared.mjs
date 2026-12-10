// Shared helpers for validate-lexicon.mjs and lexicon-baseline.mjs.
// Run through `node --experimental-strip-types` (imports academy.ts / depth.ts).
import fs from 'node:fs';
import path from 'node:path';
import {academyWords} from '../lib/course/academy.ts';
import {depthContent} from '../lib/course/depth.ts';

export const siteRoot = path.resolve(import.meta.dirname, '..');
export const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];

/** NFC, lower case, cedilla -> comma-below. */
export const normalize = value => String(value ?? '').normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').trim();

/** Strip a leading infinitive marker so verb cards ("a merge") and lexicon lemmas ("merge") compare equal. */
export const lemmaKey = value => normalize(value).split(' / ')[0].replace(/^a\s+(?:se\s+)?(?=\S)/u, '').replace(/\s+/g, ' ');

/** Remove diacritics (ă â î ș ț and the stress acute) for tolerant matching. */
export const plain = value => normalize(value).normalize('NFD').replace(/\p{M}/gu, '');

export const isSingleWord = key => !/\s/.test(key);

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));

/** Card dictionary as it is before the lexicon overlay (what data.ts passes to mergeLexicon). */
export function loadBaseDictionary(root = siteRoot) {
  const levelWords = ['A1', 'A2', 'B1', 'B2'].flatMap(level => [
    ...readJson(path.join(root, 'content', `${level}.json`)).dictionary,
    ...depthContent.find(content => content.level === level).dictionary,
  ]);
  return [...levelWords, ...academyWords];
}

/** Chapters of the main course: id, level and the `vocabulary` rows. */
export function loadDeepChapters(root = siteRoot) {
  return LEVELS.flatMap(level => readJson(path.join(root, 'content', 'deep', `${level}.json`)));
}

export function loadLexiconFiles(dir = path.join(siteRoot, 'content', 'lexicon')) {
  const isLevelFile = name => LEVELS.includes(path.basename(name, '.json'));
  return fs.readdirSync(dir).filter(name => name.endsWith('.json')).sort((a, b) =>
    Number(isLevelFile(b)) - Number(isLevelFile(a)) || a.localeCompare(b, 'en', {numeric: true})
  ).map(name => ({name, data: readJson(path.join(dir, name))}));
}
