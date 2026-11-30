import {coverageLink} from './coverage-material.ts';
import {bucharestDay} from './daily-event.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {validateStudyPayload as validateStudy} from './study-validation.ts';
import type {DeepChapter,DeepExercise,StudyEvidence} from './deep-types.ts';

export {DEEP_VERSION,gradeDeepAnswer,normalizeDeep,studyAnswerFeedback,studyIssueCategories} from './deep-grading.ts';

export function validateStudyPayload(
  payload: Record<string, unknown>,
  chapters: Map<string, DeepChapter>,
  history: StudyEvidence[],
  at: string,
): Record<string, unknown> {
  return validateStudy(payload, chapters, history, at, id => coverageLink(id).transferPrompt);
}

export function listeningReceiptSummary(history: readonly StudyEvidence[], id: string) {
  const receipt = history.find(entry => entry.id === id && entry.action === 'listening');
  if (receipt?.score === undefined || receipt.total === undefined) return null;
  return {score: receipt.score, total: receipt.total, assisted: receipt.assisted};
}

const DAY=86_400_000;
function orderedAttempts(history:StudyEvidence[],chapterId:string){
 const unique=new Map(history.filter(e=>e.chapterId===chapterId&&e.chapterVersion===DEEP_VERSION&&e.action==='attempt').map(e=>[e.id,e]));
 return [...unique.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
}

function checkedEvidence(items:StudyEvidence[]){
 const seen=new Set<string>();
 return items.filter(e=>{
  if(!e.familyId||!['control','retention'].includes(e.mode??''))return false;
  const first=!seen.has(e.familyId);
  seen.add(e.familyId);
  return !e.assisted&&(e.status==='correct'||e.status==='incorrect'||e.status==='spelling')&&((first&&e.novel)||e.reassessment);
 });
}

function goalEvidence(items:StudyEvidence[]){
 const checked=checkedEvidence(items);
 const baseline=checked.find(e=>e.mode==='control'&&e.status==='correct');
 const readyAt=baseline?Date.parse(baseline.at)+DAY:undefined;
 const eligible=checked.filter(e=>e.mode==='control'||(readyAt!==undefined&&Date.parse(e.at)>=readyAt));
 let independent=false,retained=false,achieved=false,lastFailed:StudyEvidence|undefined;
 let lastCorrectFamily:string|undefined;
 const retentionDays=new Set<string>();
 const maintenanceDays = new Set<string>();
 let maintenanceAnchor: StudyEvidence | undefined;
 for(const e of eligible){
  if(e.status!=='correct'){
   independent=false;retained=false;lastFailed=e;lastCorrectFamily=undefined;retentionDays.clear();
   maintenanceDays.clear();
   maintenanceAnchor = undefined;
   continue;
  }
  // Previous independent demonstrations remain evidence. A failure requires a
  // different, unseen parallel task or two distinct spaced checks to recover.
  const parallel=lastFailed&&e.novel&&e.familyId!==lastFailed.familyId;
  if((lastCorrectFamily&&lastCorrectFamily!==e.familyId)||(achieved&&parallel))independent=true;
  if(independent)achieved=true;
  lastCorrectFamily=e.familyId;
  if(independent&&e.mode==='retention'){
   retained=true;
   retentionDays.add(e.at.slice(0,10));
   const maintenanceDay = bucharestDay(e.at);
   if (maintenanceDay && !maintenanceAnchor) {
    maintenanceDays.add(maintenanceDay);
    if (maintenanceDays.size === 3) maintenanceAnchor = e;
   }
  }
 }
 const recent=eligible.slice(-2);
 return {independent,retained,readyAt,eligible,retentionDays,maintenanceAnchor,lastFailed,accuracy:recent.length?recent.filter(e=>e.status==='correct').length/recent.length:0};
}

export function objectiveProgress(chapter:DeepChapter,history:StudyEvidence[]){
 const relevant=orderedAttempts(history,chapter.id);
 return chapter.objectives.map(o=>{
  const all=relevant.filter(e=>e.objectiveId===o.id);
  const {independent,retained,accuracy,eligible}=goalEvidence(all);
  const assisted=all.some(e=>e.assisted&&e.status==='correct');
  return {id:o.id,label:o.label,attempts:all.length,assisted,independent,retained,accuracy,evidence:eligible};
 });
}

function objectiveReview(items:StudyEvidence[],{eligible,retentionDays,readyAt,independent}:ReturnType<typeof goalEvidence>){
 const last=eligible.at(-1);
 if(!last){
  const first=items.find(e=>e.mode==='practice'&&!e.assisted&&e.status!=='pending');
  return first?{at:Date.parse(first.at)+(first.status==='correct'?DAY:0),mode:'control' as const}:undefined;
 }
 if(last.status!=='correct'){
  const mode=last.mode==='retention'?'retention' as const:'control' as const;
  return {at:Date.parse(last.at),mode};
 }
 const interval=[1,7,21][Math.min(retentionDays.size,2)];
 const mode=readyAt!==undefined?'retention' as const:'control' as const;
 return {at:Date.parse(last.at)+(independent?interval:1)*DAY,mode};
}

export function familiarCheckAt(item:DeepExercise,history:StudyEvidence[]):number|undefined{
 const attempted=history.some(e=>e.chapterVersion===DEEP_VERSION&&e.action==='attempt'&&e.familyId===item.familyId);
 if(!attempted)return;
 const exposures=history.filter(e=>e.chapterVersion===DEEP_VERSION&&
  (e.action==='attempt'&&e.familyId===item.familyId||e.action==='help'&&e.targetId===item.id));
 return Math.max(...exposures.map(e=>Date.parse(e.at)))+21*DAY;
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
 items: StudyEvidence[],
 history: StudyEvidence[],
 chapter?: DeepChapter,
 progress = goalEvidence(items),
) {
 const review = objectiveReview(items, progress);
 if (!review || !chapter) return {review};

 const checks = chapter.exercises.filter(e => e.objectiveId === id && e.mode === review.mode);
 if (!checks.length) return {review: undefined};
 const times = checks.map(e => familiarCheckAt(e, history));
 if (times.every(t => t !== undefined)) {
  review.at = Math.max(review.at, Math.min(...times));
  if (review.mode === 'control' && progress.readyAt !== undefined && progress.readyAt < review.at) {
   const freshDelayed = chapter.exercises.some(e => e.objectiveId === id && e.mode === 'retention' && familiarCheckAt(e, history) === undefined);
   if (freshDelayed) {
    return {review, retentionFallback: {at: progress.readyAt, mode: 'retention' as const}};
   }
  }
 }
 return {review};
}

export function objectiveReviewSchedules(chapter: DeepChapter, history: StudyEvidence[]) {
 const attempts = orderedAttempts(history, chapter.id);
 const byGoal = attemptsByGoal(attempts);
 return chapter.objectives.flatMap(({id}) => {
  const items = byGoal.get(id);
  if (!items) return [];
  const progress = goalEvidence(items);
  const {maintenanceAnchor} = progress;
  const {review, retentionFallback} = scheduledObjectiveReview(id, items, history, chapter, progress);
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

function firstReview(chapterId:string,history:StudyEvidence[],chapter?:DeepChapter){
 const scheduled=[...attemptsByGoal(orderedAttempts(history,chapterId))].flatMap(([id,items])=>{
  const {review,retentionFallback}=scheduledObjectiveReview(id,items,history,chapter);
  if(retentionFallback)return [retentionFallback];
  return review?[review]:[];
 });
 return scheduled.sort((a,b)=>a.at-b.at)[0];
}

export function nextStudyReview(chapterId:string,history:StudyEvidence[],chapter?:DeepChapter):string|undefined{
 const first=firstReview(chapterId,history,chapter);
 return first?new Date(first.at).toISOString():undefined;
}

export function studyReviewMode(chapterId:string,history:StudyEvidence[],now=Date.now(),chapter?:DeepChapter):'practice'|'control'|'retention'{
 const review=firstReview(chapterId,history,chapter);
 return review?.mode==='retention'&&review.at>now?'practice':review?.mode??'control';
}
export function retentionReadyAt(chapterId:string,objectiveId:string,history:StudyEvidence[]):number|undefined{
 return goalEvidence(orderedAttempts(history,chapterId).filter(e=>e.objectiveId===objectiveId)).readyAt;
}

export function retentionSeries(chapter:DeepChapter,history:StudyEvidence[],now=Date.now()){
 const relevant=orderedAttempts(history,chapter.id);
 const seen=new Set(relevant.map(e=>e.familyId));
 const result:DeepExercise[]=[];
 for(const objective of chapter.objectives){
  const candidates=chapter.exercises.filter(e=>e.objectiveId===objective.id&&e.mode==='retention');
  const ordinary=candidates.filter(e=>!e.recovery);
  const latest=relevant.filter(e=>e.objectiveId===objective.id&&e.mode==='retention'&&(e.novel||e.reassessment)).at(-1);
  const needsParallel=latest&&(latest.status!=='correct'||latest.assisted);
  const fresh=candidates.filter(e=>!seen.has(e.familyId));
  if(fresh.length)result.push((needsParallel&&fresh.find(e=>e.recovery))||fresh[0]);
  else {
   // Once this objective's whole pool has been seen, rotate across distinct
   // families. Reading feedback or reopening the task restarts its cooldown.
   const rest=chapter.exercises.filter(e=>e.objectiveId===objective.id&&['retention','control'].includes(e.mode));
   const ordered=rest.filter(e=>seen.has(e.familyId)).map(e=>({item:e,available:familiarCheckAt(e,history)!}))
    .sort((a,b)=>a.available-b.available);
   const delayed=ordered.find(e=>e.item.mode==='retention');
   const control=ordered.find(e=>e.item.mode==='control');
   if(control&&delayed&&control.available<=now&&delayed.available<=now)result.push(control.item);
   if(delayed)result.push(delayed.item);
   else if(ordinary.length)result.push(ordinary[0]);
  }
 }
 return result;
}
