// Run from site with node --experimental-strip-types. No learner logs or personal data.
import assert from 'node:assert/strict';
import {deepChapters} from '../../../lib/course/deep.ts';
import {gradeDeepAnswer, DEEP_VERSION} from '../../../lib/course/deep-grading.ts';
import {GRADING_RULES} from '../../../lib/course/grading-rules.ts';
import {answerNote, authoredNotes} from '../../../lib/course/answer-notes/index.ts';
import {editProbes} from './edit-probes.mjs';

const edits = new Map(editProbes(deepChapters).map(p => [p.id, p.entered]));
const authored = Map.groupBy(authoredNotes, row => row[0]);
const coverage = {};
const categories = {};
const sources = {};
const chapters = new Set();
const tally = (name, covered) => {
  const stat = coverage[name] ??= {recognized: 0, tested: 0};
  stat.tested++;
  if (covered) stat.recognized++;
};

for (const chapter of deepChapters) {
  for (const item of chapter.exercises) {
    if (item.kind === 'explain') continue;
    const receipt = {action: 'attempt', chapterId: chapter.id, rules: GRADING_RULES,
      chapterVersion: DEEP_VERSION, exerciseId: item.id};
    function check(answer) {
      const {status, canonical} = gradeDeepAnswer(answer, item);
      return answerNote(chapter, item, {...receipt, answer, status, canonical: status === 'incorrect' ? undefined : canonical});
    }
    const covered = new Set();
    for (const [, input, key, kind] of authored.get(item.id) ?? []) {
      assert.equal(item.answers[0], key);
      assert.equal(check(input)?.source, 'author', item.id);
      categories[kind] = (categories[kind] ?? 0) + 1;
      covered.add(input);
    }

    // Independent of the note tables: enumerate the actual choices and unedited text.
    for (const answer of item.choices ?? []) {
      if (gradeDeepAnswer(answer, item).status !== 'incorrect') continue;
      const note = check(answer);
      tally('distractors', note);
      if (note) covered.add(answer);
    }
    if (edits.has(item.id)) {
      const input = edits.get(item.id);
      const note = check(input);
      tally('unedited', note);
      sources[note?.source ?? 'fallback'] = (sources[note?.source ?? 'fallback'] ?? 0) + 1;
      if (note) covered.add(input);
    }
    // Change the person in the twelve single-subject gaps of this snapshot.
    // These are a separate set of probes, not a way of enlarging the item count.
    const short = item.id.slice(2);
    const paradigm =
      /^A1\.01\.practice\.0[12567]$/u.test(short) ? ['sunt','ești','este','suntem','sunteți'] :
      /^A1\.02\.practice\.0[1278]$|^B1\.24\.retention\.o1\.1$/u.test(short) ? ['am','ai','are','avem','aveți','au'] :
      /^A1\.21\.practice\.01$|^A2\.08\.practice\.o1\.1$/u.test(short) ? ['am','ai','a','ați','au'] : [];
    for (const form of paradigm) {
      if (item.answers.includes(form)) continue;
      assert.equal(gradeDeepAnswer(form, item).status, 'incorrect', item.id);
      tally('personSwap', check(form)?.kind === 'person');
    }
    // Count items with a contrast even without relying on keyboard slips.
    if (covered.size) chapters.add(chapter.id);
    tally('itemsWithAuthorOrUnedited', covered.size);
    if (['gap','transform'].includes(item.kind)) tally('gapOrTransform', covered.size);

    const marks = new Set();
    const punctuation = new Set();
    for (const answer of item.answers) {
      assert.equal(check(answer), undefined, item.id);
      tally('validKeys', true);
      const plain = answer.replace(/[ăâîșț]/giu, ch => ch.normalize('NFD')[0]);
      if (gradeDeepAnswer(plain, item).status === 'spelling') marks.add(plain);
      if (item.punctuationSensitive && item.kind !== 'choice' && /\p{L}[.!?]$/u.test(answer)) {
        const bare = answer.slice(0, -1);
        if (gradeDeepAnswer(bare, item).status === 'incorrect') punctuation.add(bare);
      }
    }
    for (const answer of marks) tally('omittedRomanianMarks', check(answer)?.source === 'diacritics');
    for (const answer of punctuation) tally('missingFinalMark', check(answer));
    for (const input of ['здесь другая фраза', 'xyz 9110', item.answers[0] + ' xyz']) {
      assert.equal(check(input), undefined, item.id);
      tally('unknownKeptGeneric', true);
    }
  }
}

for (const stat of Object.values(coverage)) stat.percent = +(stat.recognized / stat.tested * 100).toFixed(2);
assert.equal(coverage.unedited.tested, edits.size);
assert.equal(coverage.unedited.recognized, edits.size);
assert.equal(coverage.personSwap.tested, 53);
assert.equal(coverage.personSwap.recognized, coverage.personSwap.tested);
assert.equal(coverage.distractors.recognized, coverage.distractors.tested);
assert.equal(coverage.omittedRomanianMarks.recognized, coverage.omittedRomanianMarks.tested);
console.log({chapters: chapters.size, authorPairs: authoredNotes.length, categories, sources, coverage});
