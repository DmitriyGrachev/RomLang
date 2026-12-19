import type {DeepChapter, DeepExercise, StudyEvidence} from '../deep-types.ts';
import {DEEP_VERSION, normalizeForAnswerKey} from '../deep-grading.ts';
import {GRADING_RULES} from '../grading-rules.ts';
import {omitsRomanianMarks} from '../engine.ts';
import {answerSentence, otherAnswerVariants, punctuationFeedback} from '../exercise-feedback.ts';
import {importAnswerKey} from '../editions.ts';
import type {AnswerNote, NoteKind} from './types.ts';
import {choiceA0} from './choiceA0.ts';
import {choiceA1} from './choiceA1.ts';
import {choiceB} from './choiceB.ts';
import {choiceA0Dialogs} from './choiceA0Dialogs.ts';
import {choiceAdditions} from './choiceAdditions.ts';
import {basics} from './basics.ts';
import {a1} from './a1.ts';
import {a2forms} from './a2forms.ts';
import {a2usage} from './a2usage.ts';
import {b1} from './b1.ts';
import {b2} from './b2.ts';
import {edits} from './edits.ts';

export const authoredNotes: readonly AnswerNote[] = [
  ...choiceA0, ...choiceA1, ...choiceB, ...basics, ...a1, ...a2forms, ...a2usage, ...b1, ...b2, ...edits,
  ...choiceA0Dialogs, ...choiceAdditions,
];
const notesById = new Map<string, AnswerNote[]>();
for (const note of authoredNotes) {
  const group = notesById.get(note[0]) ?? [];
  group.push(note);
  notesById.set(note[0], group);
}

type Chapter = Pick<DeepChapter, 'id' | 'pitfalls'>;
type Detail = {
  source: 'author' | 'pitfall' | 'diacritics' | 'punctuation' | 'person' | 'edit';
  kind: NoteKind;
  message: string;
};

function missingMarks(entered: string, expected: string): Detail | undefined {
  if (!omitsRomanianMarks(entered, expected)) return;
  const words = entered.split(' ');
  const changes = expected.split(' ').flatMap((word, i) => {
    if (word === words[i]) return [];
    const given = [...words[i]];
    const letters = [...word].flatMap((letter, j) => letter === given[j] ? [] : [given[j] + ' → ' + letter]);
    return [word + ' (' + letters.join(', ') + ')'];
  });
  return {source: 'diacritics', kind: 'orthography',
    message: 'В показанном варианте восстанови диакритику в ' + changes.slice(0, 3).join(', ') + (changes.length > 3 ? ' и далее по образцу.' : '.')};
}

const subjects = ['eu', 'tu', 'el', 'ea', 'noi', 'voi', 'dumneavoastră', 'ei', 'ele'];
const presentBeing = ['sunt', 'ești', 'este', 'este', 'suntem', 'sunteți', 'sunteți', 'sunt', 'sunt'];
const presentHaving = ['am', 'ai', 'are', 'are', 'avem', 'aveți', 'aveți', 'au', 'au'];
const perfectAuxiliary = ['am', 'ai', 'a', 'a', 'am', 'ați', 'ați', 'au', 'au'];

// Only an explicit initial subject followed immediately by a single verb slot.
function personMismatch(item: DeepExercise, entered: string): Detail | undefined {
  if (item.kind !== 'gap' || item.answers.length !== 1 || item.caseSensitive) return;
  const frame = answerSentence(item, '___').toLocaleLowerCase('ro');
  const subject = frame.match(/^(\p{L}+) (?:nu )?___(?=\s|[.!?,]|$)/u)?.[1];
  if (!subject || frame.split('___').length !== 2) return;
  const expected = normalizeForAnswerKey(item.answers[0], item);
  // Lexical a avea and the perfect auxiliary differ (noi avem vs noi am).
  // Only identify them in verified frames, never from am or ai alone.
  const paradigm = /^(?:G\.A1\.02|G\.B1\.24)\./u.test(item.id) ? presentHaving
    : /___ (?:lucrat|cumpărat) /u.test(frame) ? perfectAuxiliary : presentBeing;
  if (paradigm[subjects.indexOf(subject)] !== expected) return;
  const form = paradigm.find(word => entered === word || (frame.startsWith(subject + ' ___') && entered === subject + ' ' + word)
    || entered === normalizeForAnswerKey(frame.replace('___', word), item));
  if (!form || form === expected) return;
  const other = subjects.filter((_, i) => paradigm[i] === form).join(', ');
  const role = paradigm === perfectAuxiliary ? 'В прошедшем времени вспомогательная форма ' : 'Форма ';
  return {source: 'person', kind: 'person',
    message: role + form + ' подходит для ' + other + '. Здесь подлежащее ' + subject + ', поэтому в пропуске нужно ' + expected + '.'};
}

// The original error must still be present verbatim. Never infer a grammatical
// cause from the difference alone. The following exercise explanation gives it.
function unchangedEdit(item: DeepExercise, entered: string): Detail | undefined {
  const line = item.prompt.split('\n').at(-1)!;
  const parts = line.match(/^([^«»]*)«([\p{Script=Latin}\d% -]+)»([^«»]*)$/u);
  if (!parts) return;
  const [, before, wrong, after] = parts;
  const normalize = (s: string) => normalizeForAnswerKey(s, item);
  let replacement: string | undefined;
  if (item.id.startsWith('G.B2.') && /только|выделен|замен|фрагмент/iu.test(item.prompt) && entered === normalize(wrong)) {
    // These B2 prompts request only the replacement, not the surrounding sentence.
    replacement = item.answers[0];
  } else if (entered === normalize(before + wrong + after)) {
    const key = item.answers[0];
    if (key.startsWith(before) && key.endsWith(after)) {
      replacement = key.slice(before.length, key.length - after.length).trim();
    }
  }
  if (!replacement || normalize(replacement) === normalize(wrong)) return;
  return {source: 'edit', kind: 'form',
    message: 'В ответе сохранился исходный фрагмент «' + wrong + '». Здесь его можно заменить на «' + replacement + '».'};
}

export function attemptAlternatives(
  chapter: Pick<DeepChapter, 'id' | 'editionIndex'>,
  item: DeepExercise,
  canonical: string,
  receipt?: StudyEvidence,
): string[] {
  if (receipt?.action !== 'attempt' || receipt.chapterId !== chapter.id || receipt.exerciseId !== item.id) return [];
  const key = importAnswerKey(chapter, item, receipt.rules);
  return key ? otherAnswerVariants({...item, kind: key.kind, answers: key.answers}, canonical) : [];
}

/** Optional presentation of a confirmed attempt. Never grade it again or alter its receipt. */
export function answerNote(chapter: Chapter, item: DeepExercise, receipt?: StudyEvidence): Detail | undefined {
  if (receipt?.action !== 'attempt' || receipt.chapterId !== chapter.id || receipt.exerciseId !== item.id
    || receipt.chapterVersion !== DEEP_VERSION
    || (receipt.rules !== 5 && receipt.rules !== 6 && receipt.rules !== 7 && receipt.rules !== 8 && receipt.rules !== 9 && receipt.rules !== 10 && receipt.rules !== GRADING_RULES)
    || (receipt.status !== 'incorrect' && receipt.status !== 'spelling')
    || item.kind === 'explain' || !item.answers.length || !receipt.answer) return;

  const normalize = (s: string) => normalizeForAnswerKey(s, item);
  const entered = normalize(receipt.answer);
  const keys = item.answers.map(normalize);
  if (!entered || keys.includes(entered)) return;
  if (receipt.status === 'spelling') {
    if (item.kind === 'choice' || !receipt.canonical || !item.answers.includes(receipt.canonical)) return;
    return missingMarks(entered, normalize(receipt.canonical));
  }
  if (receipt.canonical !== undefined && receipt.canonical !== item.answers[0]) return;
  if (item.kind === 'choice') {
    if (!item.choices?.some(choice => normalize(choice) === entered)) return;
  } else if (keys.some(key => omitsRomanianMarks(entered, key))) return;

  const authored = notesById.get(item.id)?.filter(([, wrong, expected]) =>
    expected === item.answers[0] && normalize(wrong) === entered);
  if (authored?.length === 1) {
    const [, , , kind, message] = authored[0];
    return {source: 'author', kind, message};
  }
  if (item.kind === 'choice' || authored?.length) return;
  const mark = punctuationFeedback(item, receipt.answer);
  if (mark) return {source: 'punctuation', kind: 'orthography', message: mark};
  if (item.kind === 'edit') {
    // A neighbouring task may contrast a question with the same declarative
    // sentence, even in a lesson that otherwise accepts either final mark.
    const literal = (text: string) => normalizeForAnswerKey(text, {...item, punctuationSensitive: true});
    const submitted = literal(receipt.answer);
    const pitfalls = chapter.pitfalls.filter(p => {
      const wrong = p.wrong.replace(/ \([^()]*\p{Script=Cyrillic}[^()]*\)$/u, '');
      return literal(wrong) === submitted && item.answers.some(key => literal(key) === literal(p.right));
    });
    if (pitfalls.length === 1 && pitfalls[0].why !== item.explanation) {
      return {source: 'pitfall', kind: 'form', message: pitfalls[0].why};
    }
    return unchangedEdit(item, entered);
  }
  return personMismatch(item, entered);
}
