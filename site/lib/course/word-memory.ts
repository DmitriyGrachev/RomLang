import {addDays,ASSISTED_RETRY_DAYS,MIN_REST_MS,spacedDays,stillHelps,studyDayStart,studyDue} from './review-schedules.ts';
import {bucharestDay} from './daily-event.ts';
import type {LearningEvent, Snapshot, WordReviewMode, WordReviewState} from './types.ts';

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
    return stillHelps(snapshot.wordExposures[wordReviewKey(wordId, direction)], now);
  });
  return entries.some(({at, id, audio}) => {
    if (!stillHelps(at, now) || (audio && mode === 'recognition')) return false;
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

/** An answer given on the exact 24-hour schedule may be continued at any hour of the day it is due. */
function opensAt({due, lastAt}: WordReviewState) {
 const at = Date.parse(due);
 return Math.min(at, Math.max(studyDayStart(bucharestDay(at)!), Date.parse(lastAt) + MIN_REST_MS));
}

export function scheduleWordPractice(
 prior: WordReviewState | undefined, correct: boolean, assisted: boolean, at: string, byStudyDay = false,
): WordReviewState {
 const later = byStudyDay ? studyDue : addDays;
 const attempts=(prior?.attempts??0)+1;
 const timestamp = Date.parse(at);
 const priorDue = prior ? byStudyDay ? opensAt(prior) : Date.parse(prior.due) : undefined;
 // Restoring an older event after newer work still records the attempt, without rewinding the due date.
 if (prior && timestamp < Date.parse(prior.lastAt)) return {...prior, attempts};
 if (prior && priorDue !== undefined && correct && !assisted && timestamp < priorDue) {
  if (!byStudyDay) return {...prior, lastAt: at, attempts};
  // Practice shortly before the due day still leaves eight hours to forget before the next check.
  const due = new Date(Math.max(Date.parse(prior.due), timestamp + MIN_REST_MS)).toISOString();
  return {...prior, due, lastAt: at, attempts};
 }
 const check = assisted ? prior?.lastIndependentCheck : {at, correct};
 const metadata = check ? {attempts, lastIndependentCheck: check} : {attempts};
 if(!correct)return {due:at,streak:0,lastAt:at,...metadata};
 if(assisted){
  const tomorrow = later(timestamp, ASSISTED_RETRY_DAYS);
  // A helper-assisted retry cannot push an existing due date later.
  const due = priorDue !== undefined && timestamp < priorDue ? Math.min(priorDue, tomorrow) : tomorrow;
  return {due:new Date(due).toISOString(),streak:0,lastAt:at,...metadata};
 }
 const streak=(prior?.streak??0)+1;
 const due = new Date(later(timestamp, spacedDays(streak))).toISOString();
 return {due,streak,lastAt:at,...metadata};
}
