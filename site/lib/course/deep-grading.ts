import {omitsRomanianMarks} from './engine.ts';
import type {DeepExercise,StudyEvidence} from './deep-types.ts';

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

export function commaFeedback(answer: string, item: DeepAnswerKey, receipt?: Pick<StudyEvidence, 'status' | 'canonical' | 'rules' | 'exerciseId'>) {
 // Imported attempts keep their edition stamp. Show a note for the saved accepted pair only.
 if (!receipt || receipt.exerciseId !== item.id || !receipt.canonical
     || (receipt.status !== 'correct' && receipt.status !== 'spelling')) return;
 const match = commaVariant(normalizeForAnswerKey(answer, item), normalizeForAnswerKey(receipt.canonical, item), item);
 if (!match) return;
 const note = match.count === 1 ? 'Пропущена запятая.' : 'Пропущены запятые.';
 return match.marks ? note + ' Обрати внимание и на диакритику.' : note;
}

export function gradeDeepAnswer(answer:string,item:DeepAnswerKey):{status:'correct'|'spelling'|'incorrect'|'pending';canonical:string}{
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
