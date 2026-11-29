import {grade,omitsRomanianMarks} from './engine.ts';
import type {Grade} from './types.ts';

export type EndingAnswerKey = {answers: string[]};

export function gradeEndingAnswer(answer:string,card:EndingAnswerKey):Grade{
 const word=answer.trim().replace(/[.!?]+$/u,'').trim();
 const result=grade(word,{answers:card.answers,strictSpelling:true});
 if(result.correct)return result;
 const lower=word.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț');
 const near=card.answers.find(expected=>omitsRomanianMarks(lower,expected.toLocaleLowerCase('ro')));
 return near?{correct:false,spelling:true,canonical:near}:result;
}
