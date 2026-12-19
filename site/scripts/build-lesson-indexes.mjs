// Run from site with node --experimental-strip-types scripts/build-lesson-indexes.mjs
// Compact IDs only. Examples, exercise text and dialogues stay in the content bundles.
import {readFileSync, writeFileSync} from 'node:fs';
import {chapters, loadDictionary, read} from './validate-lesson-words.mjs';
import {retiredIds} from '../lib/course/retired-ids.ts';

const lessons = read('lesson-words');
const words = loadDictionary();
const groups = new Map();
for (const {id, lexiconId} of words.values()) {
  const key = lexiconId ?? id;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(id);
}
const members = {};
const revisions = {};
for (const c of chapters.values()) {
  if (c.level === 'A0' && c.profile !== 'phrase') continue;
  const practice = c.exercises.filter(x => x.mode === 'practice' && !retiredIds.has(x.id) && !x.id.endsWith('.recovery'));
  members[c.id] = practice.map(x => x.id);
  for (const {id, practiceRevision} of practice) {
    if (practiceRevision > 1) (revisions['$' + practiceRevision] ??= []).push(id);
  }
}
Object.assign(members, revisions);
members.$aliases = [];
const introduced = new Set();
for (const id of Object.values(lessons).flat()) {
  const key = words.get(id)?.lexiconId ?? id;
  const group = groups.get(key);
  if (!group || introduced.has(key)) throw Error('Missing or repeated word: ' + id);
  introduced.add(key);
  if (group.length > 1) members.$aliases.push([id, ...group.filter(word => word !== id)].join(' '));
}
const topics = read('topics').map(({id, title, after, dialogue, words}) => ({id, title, after, dialogue, words}));
for (const [file, value] of Object.entries({'lesson-members': members, 'lesson-word-index': lessons, 'topic-index': topics})) {
  const url = new URL('../lib/course/' + file + '.json', import.meta.url);
  const bytes = JSON.stringify(value) + '\n';
  if (!process.argv.includes('--check')) writeFileSync(url, bytes);
  else if (readFileSync(url, 'utf8').replace(/\r\n/g, '\n') !== bytes) {
    throw Error('Update ' + file + '.json with node --experimental-strip-types scripts/build-lesson-indexes.mjs');
  }
}
console.log('Indexed ' + introduced.size + ' words, ' + members.$aliases.length + ' groups, ' + topics.length + ' topics');
