import {ASSISTED_RETRY_DAYS,DAY_MS,spacedDueAfterCorrect} from './review-schedules.ts';
import type {WordReviewMode,WordReviewState} from './types.ts';

const day=DAY_MS;

export function wordReviewKey(wordId:string,mode:WordReviewMode){return `${wordId}:${mode}`}

export function scheduleWordPractice(prior:WordReviewState|undefined,correct:boolean,assisted:boolean,at:string):WordReviewState{
 const attempts=(prior?.attempts??0)+1;
 const timestamp = Date.parse(at);
 const priorDue = prior ? Date.parse(prior.due) : undefined;
 // Restoring an older event after newer work still records the attempt, without rewinding the due date.
 if (prior && timestamp < Date.parse(prior.lastAt)) return {...prior, attempts};
 if (prior && priorDue !== undefined && correct && !assisted && timestamp < priorDue) {
  return {...prior, lastAt: at, attempts};
 }
 const check = assisted ? prior?.lastIndependentCheck : {at, correct};
 const metadata = check ? {attempts, lastIndependentCheck: check} : {attempts};
 if(!correct)return {due:at,streak:0,lastAt:at,...metadata};
 if(assisted){
  const tomorrow=timestamp+ASSISTED_RETRY_DAYS*day;
  // A helper-assisted retry cannot push an existing due date later.
  const due = priorDue !== undefined && timestamp < priorDue ? Math.min(priorDue, tomorrow) : tomorrow;
  return {due:new Date(due).toISOString(),streak:0,lastAt:at,...metadata};
 }
 const streak=(prior?.streak??0)+1;
 const due=new Date(spacedDueAfterCorrect(timestamp,streak)).toISOString();
 return {due,streak,lastAt:at,...metadata};
}
