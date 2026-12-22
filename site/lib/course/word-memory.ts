import {ASSISTED_RETRY_DAYS,DAY_MS,spacedDueAfterCorrect} from './review-schedules.ts';
import type {LearningEvent, Snapshot, WordReviewMode, WordReviewState} from './types.ts';

const day=DAY_MS;

export function wordReviewKey(wordId:string,mode:WordReviewMode){return `${wordId}:${mode}`}

// V2 snapshots omit events. A single maximum cannot answer a delayed review at T
// after its own reveal (or a later device's reveal) has already been accepted.
type PhraseExposure = {id: string; at: number; audio: boolean};
type PhraseMemory = Pick<Snapshot, 'wordExposures'> & {
  phraseExposures?: Record<string, PhraseExposure[]>;
};

// Only new A0 events use paired IDs. Both halves keep the normal event payload.
export const phraseAnswerId = (revealId: string) => revealId + '.answer';
export const phraseSolutionId = (answerId: string) => answerId + '.solution';
export const isPhraseAudio = (event: LearningEvent) => event.type === 'wordExposure'
  && event.payload.mode === 'recall' && String(event.payload.wordId).startsWith('phrase.A0.')
  && event.id.startsWith('audio.');

export function recordPhraseExposure(snapshot: PhraseMemory, wordId: string, event: LearningEvent) {
  const at = Date.parse(event.at);
  const audio = isPhraseAudio(event);
  const history = snapshot.phraseExposures ??= {};
  const entries = history[wordId] ??= [];
  // An older cached envelope may have only a maximum, including recall-only comparisons.
  if (!entries.length) {
    const previous = Math.max(...(['recognition', 'recall'] as const).map(mode =>
      snapshot.wordExposures[wordReviewKey(wordId, mode)] ?? -Infinity));
    if (Number.isFinite(previous)) entries.push({id: '', at: previous, audio: false});
  }
  entries.push({id: event.id, at, audio});
  for (const mode of ['recognition', 'recall'] as const) {
    if (audio && mode === 'recognition') continue;
    const key = wordReviewKey(wordId, mode);
    snapshot.wordExposures[key] = Math.max(snapshot.wordExposures[key] ?? 0, at);
  }
}

export function hasPhraseHelp(
  snapshot: PhraseMemory, wordId: string, mode: WordReviewMode, now: number, answerId?: string,
) {
  const entries = snapshot.phraseExposures?.[wordId];
  if (!entries) return (['recognition', 'recall'] as const).some(direction => {
    const at = snapshot.wordExposures[wordReviewKey(wordId, direction)];
    return at <= now && now - at < DAY_MS;
  });
  return entries.some(({at, id, audio}) => {
    if (at > now || now - at >= DAY_MS || (audio && mode === 'recognition')) return false;
    if (at !== now || !answerId || !id) return true;
    return mode === 'recognition' ? answerId !== phraseAnswerId(id) : id !== phraseSolutionId(answerId);
  });
}

/**
 * When the opposite card last showed this phrase. The writing card only ever adds its solution, every other
 * exposure comes from the listening card. Old envelopes keep the time without an ID, so there a card's own
 * answer is recognized by its time.
 */
export function pairedPhraseExposure(
  snapshot: PhraseMemory, wordId: string, mode: WordReviewMode, ownAnswerAt?: string,
) {
  const answeredAt = ownAnswerAt ? Date.parse(ownAnswerAt) : undefined;
  const entries = snapshot.phraseExposures?.[wordId]
    ?? [{id: '', at: snapshot.wordExposures[wordReviewKey(wordId, 'recall')] ?? -Infinity}];
  let latest = -Infinity;
  for (const {id, at} of entries) {
    const solution = id.endsWith(phraseSolutionId(''));
    if (mode === 'recognition' ? solution : !solution && at !== answeredAt) latest = Math.max(latest, at);
  }
  return latest;
}

export function copyPhraseMemory(snapshot: PhraseMemory) {
  return snapshot.phraseExposures ? {phraseExposures: Object.fromEntries(
    Object.entries(snapshot.phraseExposures).map(([id, entries]) => [id, [...entries]]),
  )} : {};
}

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
