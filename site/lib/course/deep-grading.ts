import {omitsRomanianMarks} from './engine.ts';
import type {DeepExercise} from './deep-types.ts';

export const DEEP_VERSION='3.0.0';
export const studyIssueCategories={spelling:'Написание',form:'Форма слова',syntax:'Построение фразы',vocabulary:'Выбор слова',cohesion:'Связность',register:'Регистр и тон'};
export function normalizeDeep(value:string){return value.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').trim()}
export function gradeDeepAnswer(answer:string,item:Pick<DeepExercise,'answers'|'kind'|'caseSensitive'|'punctuationSensitive'>):{status:'correct'|'spelling'|'incorrect'|'pending';canonical:string}{
 if(item.kind==='explain')return {status:'pending',canonical:''};
 const normalize=(s:string)=>{let n=s.normalize('NFC').replaceAll('ş','ș').replaceAll('ţ','ț').replaceAll('Ş','Ș').replaceAll('Ţ','Ț').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').replace(/\s+/g,' ').trim();if(!item.caseSensitive&&item.kind!=='choice')n=n.toLocaleLowerCase('ro');if(!item.punctuationSensitive&&item.kind!=='choice')n=n.replace(/[.!?]+$/,'').trim();return n};
 const value=normalize(answer);const canonical=item.answers.find(a=>normalize(a)===value);
 if(value&&canonical)return {status:'correct',canonical};
 const missing=item.kind==='choice'?undefined:item.answers.find(a=>omitsRomanianMarks(value,normalize(a)));
 return {status:value&&missing?'spelling':'incorrect',canonical:missing??item.answers[0]??''};
}
