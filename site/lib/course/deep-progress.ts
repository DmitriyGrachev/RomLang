import {DEEP_VERSION} from './deep-grading.ts';
import {DAY_MS,FAMILIAR_CHECK_DAYS} from './review-schedules.ts';
import {retentionSchedule} from './retention-schedule.ts';
import type {DeepChapter,DeepExercise,StudyEvidence} from './deep-types.ts';

type ObjectiveChapter = {id: string; objectives: readonly Pick<DeepChapter['objectives'][number], 'id' | 'label'>[]};
type CheckChapter = {exercises: readonly Pick<DeepExercise, 'id' | 'objectiveId' | 'familyId' | 'mode'>[]};

const DAY=DAY_MS;
function orderedAttempts(history:readonly StudyEvidence[],chapterId:string){
 const unique=new Map(history.filter(e=>e.chapterId===chapterId&&e.chapterVersion===DEEP_VERSION&&e.action==='attempt').map(e=>[e.id,e]));
 return [...unique.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
}

export function objectiveProgress(chapter:ObjectiveChapter,history:readonly StudyEvidence[]){
 const relevant=orderedAttempts(history,chapter.id);
 return chapter.objectives.map(o=>{
  const all=relevant.filter(e=>e.objectiveId===o.id);
  const {independent,retained,accuracy,eligible,helped}=retentionSchedule(all,undefined,history);
  const assisted=all.some(e=>(e.assisted||helped.has(e))&&e.status==='correct');
  return {id:o.id,label:o.label,attempts:all.length,assisted,independent,retained,accuracy,evidence:eligible};
 });
}

export function familiarCheckAt(item:Pick<DeepExercise,'id'|'familyId'>,history:readonly StudyEvidence[]):number|undefined{
 const attempt = history.find(e => e.chapterVersion === DEEP_VERSION && e.action === 'attempt' && e.familyId === item.familyId);
 if (!attempt) return;
 const items = orderedAttempts(history, attempt.chapterId).filter(e => e.objectiveId === attempt.objectiveId);
 return familyAvailableAt(item, history, retentionSchedule(items, undefined, history).early);
}

function familyAvailableAt(item: Pick<DeepExercise, 'id' | 'familyId'>, history: readonly StudyEvidence[], early: ReadonlySet<string>) {
 const attempted=history.some(e=>e.chapterVersion===DEEP_VERSION&&e.action==='attempt'&&e.familyId===item.familyId&&!early.has(e.id));
 if(!attempted)return;
 const exposures=history.filter(e=>e.chapterVersion===DEEP_VERSION&&
  (e.action==='attempt'&&e.familyId===item.familyId||e.action==='help'&&e.targetId===item.id));
 return Math.max(...exposures.map(e=>Date.parse(e.at)))+FAMILIAR_CHECK_DAYS*DAY;
}

function attemptsByGoal(attempts: StudyEvidence[]) {
 const byGoal=new Map<string,StudyEvidence[]>();
 for(const e of attempts){
  if(!e.objectiveId)continue;
  const goal=byGoal.get(e.objectiveId)??[];goal.push(e);byGoal.set(e.objectiveId,goal);
 }
 return byGoal;
}

function scheduledObjectiveReview(
 id: string,
 progress: ReturnType<typeof retentionSchedule>,
 history: readonly StudyEvidence[],
 chapter?: CheckChapter,
) {
 if (!progress.review || !chapter) return {review: progress.review};
 const review = {...progress.review};

 const checks = chapter.exercises.filter(e => e.objectiveId === id && e.mode === review.mode);
 if (!checks.length) return {review: undefined};
 const times = checks.map(e => familyAvailableAt(e, history, progress.early));
 if (times.every(t => t !== undefined)) {
  review.at = Math.max(review.at, Math.min(...times));
  if (review.mode === 'control' && progress.readyAt !== undefined && progress.readyAt < review.at) {
   const freshDelayed = chapter.exercises.some(e => e.objectiveId === id && e.mode === 'retention' && familyAvailableAt(e, history, progress.early) === undefined);
   if (freshDelayed) {
    return {review, retentionFallback: {at: progress.readyAt, mode: 'retention' as const}};
   }
  }
 }
 return {review};
}

export function objectiveReviewSchedules(chapter: ObjectiveChapter & CheckChapter, history: readonly StudyEvidence[], now?: number) {
 const attempts = orderedAttempts(history, chapter.id);
 const byGoal = attemptsByGoal(attempts);
 return chapter.objectives.flatMap(({id}) => {
  const items = byGoal.get(id);
  if (!items) return [];
  const progress = retentionSchedule(items, now, history);
  const {maintenanceAnchor} = progress;
  const {review, retentionFallback} = scheduledObjectiveReview(id, progress, history, chapter);
  if (!review) return [];
  return [{
   id,
   review,
   retentionFallback,
   failed: progress.eligible.at(-1) === progress.lastFailed && progress.lastFailed !== undefined,
   maintenanceAnchor,
   evidence: progress.eligible,
  }];
 });
}

function firstReview(chapterId:string,history:readonly StudyEvidence[],chapter?:CheckChapter,now?:number){
 const scheduled=[...attemptsByGoal(orderedAttempts(history,chapterId))].flatMap(([id,items])=>{
  const {review,retentionFallback}=scheduledObjectiveReview(id,retentionSchedule(items,now,history),history,chapter);
  if(retentionFallback)return [retentionFallback];
  return review?[review]:[];
 });
 return scheduled.sort((a,b)=>a.at-b.at)[0];
}

export function nextStudyReview(chapterId:string,history:readonly StudyEvidence[],chapter?:CheckChapter,now?:number):string|undefined{
 const first=firstReview(chapterId,history,chapter,now);
 return first?new Date(first.at).toISOString():undefined;
}

export function studyReviewMode(chapterId:string,history:readonly StudyEvidence[],now=Date.now(),chapter?:CheckChapter):'practice'|'control'|'retention'{
 const review=firstReview(chapterId,history,chapter,now);
 return review?.mode==='retention'&&review.at>now?'practice':review?.mode??'control';
}
export function retentionReadyAt(chapterId:string,objectiveId:string,history:readonly StudyEvidence[],now?:number):number|undefined{
 return retentionSchedule(orderedAttempts(history,chapterId).filter(e=>e.objectiveId===objectiveId),now,history).readyAt;
}

export function retentionAccess(chapter: DeepChapter, item: DeepExercise, history: readonly StudyEvidence[], now: number) {
 const items = orderedAttempts(history, chapter.id).filter(e => e.objectiveId === item.objectiveId);
 const progress = retentionSchedule(items, now, history);
 const {review} = scheduledObjectiveReview(item.objectiveId, progress, history, chapter);
 const due = !progress.legacyOnly && review?.mode === 'retention' ? review.at : progress.readyAt;
 const familiarAt = familyAvailableAt(item, history, progress.early);
 // On a training card show the objective's deadline, not the training card's cooldown.
 const readyAt = due === undefined || item.mode === 'practice' ? due : Math.max(due, familiarAt ?? due);
 return {readyAt, familiarAt, available: readyAt !== undefined && readyAt <= now};
}

export function retentionSeries(chapter:DeepChapter,history:readonly StudyEvidence[],now=Date.now()){
 const relevant=orderedAttempts(history,chapter.id);
 const legacySeries = relevant.length > 0 && relevant.every(e => (e.schedulePolicy ?? 1) < 2);
 const result:DeepExercise[]=[];
 for(const objective of chapter.objectives){
  const items = relevant.filter(e=>e.objectiveId===objective.id);
  const {readyAt, early, helped, legacyOnly} = retentionSchedule(items, now, history);
  if (!legacySeries && (readyAt === undefined || readyAt > now)) continue;
  const seen = new Set(items.filter(e => !early.has(e.id)).map(e => e.familyId));
  const candidates=chapter.exercises.filter(e=>e.objectiveId===objective.id&&e.mode==='retention');
  const latest=items.filter(e=>e.mode==='retention'&&!early.has(e.id)&&(e.novel||e.reassessment)).at(-1);
  const needsParallel=latest&&(latest.status!=='correct'||latest.assisted||helped.has(latest));
  const fresh=candidates.filter(e=>!seen.has(e.familyId));
  if(fresh.length)result.push((needsParallel&&fresh.find(e=>e.recovery))||fresh[0]);
  else {
   // Once this objective's whole pool has been seen, rotate across distinct
   // families. Reading feedback or reopening the task restarts its cooldown.
   const rest=chapter.exercises.filter(e=>e.objectiveId===objective.id&&['retention','control'].includes(e.mode));
   const ordered=rest.filter(e=>seen.has(e.familyId)).map(e=>({item:e,available:familyAvailableAt(e,history,early)!}))
    .sort((a,b)=>a.available-b.available);
   const delayed=ordered.find(e=>e.item.mode==='retention');
   const control=ordered.find(e=>e.item.mode==='control');
   if(control&&delayed&&control.available<=now&&delayed.available<=now)result.push(control.item);
   if(delayed&&(legacyOnly||delayed.available<=now))result.push(delayed.item);
  }
 }
 return result;
}
