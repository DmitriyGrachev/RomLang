import {legacyDueAfterAnswer} from './review-schedules.ts';
import type {Grade} from './types.ts';
const oldLetters: Record<string,string> = {'ş':'ș', 'Ş':'Ș', 'ţ':'ț', 'Ţ':'Ț'};

export function normalizeRomanianDiacritics(text: string) {
  return text.normalize('NFC').replace(/[şŞţŢ]/gu, letter => oldLetters[letter]);
}

function typography(text: string) {
  return normalizeRomanianDiacritics(text)
    .replace(/[’‘]/gu, "'").replace(/[‐‑]/gu, '-').replace(/\s+/gu, ' ').trim();
}

const punctuation = /[.,!?;:"„”«»…]+/gu;

export function normalize(text: string) {
  return typography(text).toLocaleLowerCase('ro').replace(punctuation, '').trim();
}

function normalizePhrase(text: string) {
  const value = typography(text).toLocaleLowerCase('ro');
  // В «1,2 lei» запятая меняет сумму, в «12 lei.» точка завершает фразу.
  return value.replace(punctuation, (marks, index) =>
    /[.,]/u.test(marks) && /\d/u.test(value[index - 1]) && /\d/u.test(value[index + marks.length])
      ? marks : '').trim();
}

export function fold(text: string) {
  return normalize(text).normalize('NFD').replace(/\p{M}/gu, '');
}

// Allow plain keyboard equivalents only where the learner omitted a Romanian mark.
// Replacing one written mark with another (fâcut / făcut) changes the form.
export function omitsRomanianMarks(entered: string, expected: string) {
  const enteredLetters = [...entered];
  const expectedLetters = [...expected];
  return enteredLetters.length === expectedLetters.length && expectedLetters.every((letter, i) =>
    letter === enteredLetters[i] || (/[ăâîșț]/iu.test(letter) && letter.normalize('NFD')[0] === enteredLetters[i]));
}

export function grade(answer: string, item: {answers: string[]; wordId?: string; choices?: readonly unknown[]; strictSpelling?: boolean}): Grade {
  function compare(value: string) {
    if (item.choices?.length) return typography(value);
    if (item.strictSpelling) return typography(value).toLocaleLowerCase('ro');
    if (item.wordId?.startsWith('phrase.A0.')) return normalizePhrase(value);
    return normalize(value);
  }
  const entered = compare(answer);
  const exact = item.answers.find(key => compare(key) === entered);
  if (entered && exact) return {correct:true, spelling:false, canonical:exact};
  if (entered && !item.strictSpelling && !item.choices?.length) {
    const omitted = item.answers.find(key => omitsRomanianMarks(entered, compare(key)));
    if (omitted) return {correct:true, spelling:true, canonical:omitted};
  }
  return {correct:false, spelling:false, canonical:item.answers[0] ?? ''};
}
export function scheduleReview(streak:number,correct:boolean,now:string){return {due:new Date(legacyDueAfterAnswer(Date.parse(now),streak,correct)).toISOString(),streak:correct?streak+1:0}}
export function sessionPlan(minutes:60|75|90){const times=minutes===60?[8,12,12,12,12,4]:minutes===90?[10,20,20,17,18,5]:[10,15,15,15,15,5];return ['Повторение','Теория','Практика','Чтение','Письмо','Разбор ошибок'].map((label,i)=>({label,minutes:times[i]}))}
export function canFastPass(id:string,ids:string[],s:import('./types.ts').Snapshot){const p=s.productions[id];return !!s.completed[id]&&!!p&&!p.modelViewed&&ids.length>=8&&ids.filter(x=>{const a=s.attempts[x]?.[0];return a?.correct&&!a.assisted}).length/ids.length>=.85}
export function initialExerciseAnswer(item:{type:string;choices?:string[]},draft:string){return ['choice','read'].includes(item.type)&&item.choices?.length&&!item.choices.includes(draft)?'':draft}
