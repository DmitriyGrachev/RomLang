import {omitsRomanianMarks} from './engine.ts';
import type {DeepExercise,StudyEvidence} from './deep-types.ts';
import {GRADING_RULES} from './grading-rules.ts';

export const DEEP_VERSION='3.0.0';
export const studyIssueCategories={spelling:'Написание',form:'Форма слова',syntax:'Построение фразы',vocabulary:'Выбор слова',cohesion:'Связность',register:'Регистр и тон'};
export function normalizeDeep(value:string){return value.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').trim()}
export type DeepAnswerKey = Pick<DeepExercise,
 'answers' | 'kind' | 'caseSensitive' | 'punctuationSensitive' | 'acceptMissingMarks'> & {id?: string};

export function normalizeForAnswerKey(s: string, item: DeepAnswerKey) {
 let normalized = s.normalize('NFC').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').replaceAll('Ş', 'Ș').replaceAll('Ţ', 'Ț')
  .replace(/[’‘]/g, "'").replace(/[‐‑]/g, '-').replace(/\s+/g, ' ').trim();
 if (!item.caseSensitive && item.kind !== 'choice') normalized = normalized.toLocaleLowerCase('ro');
 if (!item.punctuationSensitive && item.kind !== 'choice') normalized = normalized.replace(/[.!?]+$/, '').trim();
 return normalized;
}

function spellingVariant(value: string, item: DeepAnswerKey) {
 if (item.kind === 'choice') return;
 return item.answers.find(answer => omitsRomanianMarks(value, normalizeForAnswerKey(answer, item)));
}

// Restore only commas at matching word boundaries, never decimal separators.
function commaVariant(value: string, expected: string, item: DeepAnswerKey) {
 if (!item.id?.startsWith('G.A0.') || item.kind === 'choice' || item.kind === 'explain'
     || item.punctuationSensitive || !expected.includes(', ')) return;
 const words = value.split(' ');
 const target = expected.split(' ');
 if (words.length !== target.length) return;
 let count = 0;
 for (let i = 0; i < target.length - 1; i++) {
  if (target[i].endsWith(',') && !words[i].endsWith(',')) {
   words[i] += ',';
   count++;
  }
 }
 if (!count) return;
 const restored = words.join(' ');
 if (restored === expected) return {count, marks: false};
 if (omitsRomanianMarks(restored, expected)) return {count, marks: true};
}

// Here the mark is the answer: the words alone still say the original statement.
const questionMarkTasks: ReadonlySet<string> = new Set([
 'G.A0.01.practice.11', 'G.A0.01.control.05', 'G.A1.01.control.03', 'G.A1.01.retention.02',
 'G.A1.10.control.05', 'G.A1.12.control.03', 'G.A1.12.retention.02',
]);
// These two asked for the mark later. Earlier answers without it stay accepted on import.
const laterQuestionMarkTasks: ReadonlySet<string> = new Set(['G.B2.21.control.09', 'G.B2.22.retention.06']);
const needsQuestionMark = (id: string, rules: unknown) => questionMarkTasks.has(id)
 || (laterQuestionMarkTasks.has(id) && typeof rules === 'number' && rules >= 13);
const finalMarks: Readonly<Record<string, string>> = {
 '.': 'Пропущена точка в конце.',
 '?': 'Пропущен вопросительный знак в конце.',
 '!': 'Пропущен восклицательный знак в конце.',
};

// A statement can end in a period even when the example uses an exclamation
// mark. Never infer a question from a period or let a command add emphasis
// to an explicitly requested statement. Standalone punctuation demos have no ID.
function finalMarkVariant(value: string, answers: readonly string[], item: DeepAnswerKey, rules: unknown) {
 if (!item.id || item.caseSensitive || item.kind === 'explain' || needsQuestionMark(item.id, rules)) return;
 // The first checks in these 12 phrase lessons used to require a typed reply.
 // Accept an otherwise exact saved draft without its last mark on import.
 if (item.kind === 'choice') {
  if (!/^G\.A0\.(?:09|1\d|20)\.control\.01$/u.test(item.id)) return;
  for (const canonical of answers) {
   const expected = normalizeForAnswerKey(canonical, item);
   const note = finalMarks[expected.slice(-1)];
   if (note && value && value === expected.slice(0, -1)) return {canonical, note, marks: false};
  }
  return;
 }
 if (!item.punctuationSensitive) return;
 const words = value.replace(/\.$/u, '');
 if (!/[\p{L}\p{N}]$/u.test(words)) return;
 const swapped = words !== value;
 const matches = answers.flatMap(canonical => {
  const expected = normalizeForAnswerKey(canonical, item);
  const mark = expected.slice(-1);
  const note = swapped ? (mark === '!' ? 'В конце образца стоит восклицательный знак.' : undefined) : finalMarks[mark];
  const exact = words + mark === expected;
  if (!note || value === expected || (!exact && !omitsRomanianMarks(words + mark, expected))) return [];
  return [{canonical, note, marks: !exact}];
 });
 return matches.find(match => !match.marks) ?? matches[0];
}

/** What an accepted answer still lacks in writing: a comma or the last mark. */
export function punctuationSlip(answer: string, item: DeepAnswerKey, receipt?: Pick<StudyEvidence, 'status' | 'canonical' | 'rules' | 'exerciseId'>) {
 // Imported attempts keep their edition stamp. Show a note for the saved accepted pair only.
 if (!receipt || receipt.exerciseId !== item.id || !receipt.canonical
     || (receipt.status !== 'correct' && receipt.status !== 'spelling')) return;
 const value = normalizeForAnswerKey(answer, item);
 const comma = commaVariant(value, normalizeForAnswerKey(receipt.canonical, item), item);
 const final = comma ? undefined : finalMarkVariant(value, [receipt.canonical], item, receipt.rules);
 const match = comma ?? final;
 if (!match) return;
 const note = final ? final.note : comma?.count === 1 ? 'Пропущена запятая.' : 'Пропущены запятые.';
 return match.marks ? note + ' Обрати внимание и на диакритику.' : note;
}

export function gradeDeepAnswer(answer:string,item:DeepAnswerKey,rules:unknown=GRADING_RULES):{status:'correct'|'spelling'|'incorrect'|'pending';canonical:string}{
 if(item.kind==='explain')return {status:'pending',canonical:''};
 const value=normalizeForAnswerKey(answer,item);const canonical=item.answers.find(a=>normalizeForAnswerKey(a,item)===value);
 if(value&&canonical)return {status:'correct',canonical};
 const missing=spellingVariant(value,item);
 if (value && missing) {
  return {status: item.acceptMissingMarks === true ? 'correct' : 'spelling', canonical: missing};
 }
 for (const candidate of item.answers) {
  if (!candidate.includes(',')) continue;
  const match = commaVariant(value, normalizeForAnswerKey(candidate, item), item);
  if (match) return {status: match.marks && !item.acceptMissingMarks ? 'spelling' : 'correct', canonical: candidate};
 }
 const unfinished = finalMarkVariant(value, item.answers, item, rules);
 if (unfinished) {
  return {status: unfinished.marks && !item.acceptMissingMarks ? 'spelling' : 'correct', canonical: unfinished.canonical};
 }
 return {status:'incorrect',canonical:item.answers[0]??''};
}

export function studyAnswerFeedback(answer: string, item: DeepExercise, receipt: StudyEvidence): ReturnType<typeof gradeDeepAnswer> {
 const {status} = receipt;
 if (status === undefined || status === 'submitted') return gradeDeepAnswer(answer, item);
 if (status === 'pending') return {status, canonical: ''};
 let canonical = receipt.canonical;
 if (canonical === undefined && status === 'correct') canonical = item.answers.find(candidate => candidate === answer);
 if (canonical === undefined && status === 'spelling') canonical = spellingVariant(normalizeForAnswerKey(answer, item), item);
 return {status, canonical: canonical ?? item.answers[0] ?? ''};
}
