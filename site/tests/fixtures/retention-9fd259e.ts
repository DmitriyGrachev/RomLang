// Frozen scheduling oracle from 9fd259e. The extracted functions use local
// calls throughout. Only the attempt branch and the no-saved-draft case
// are needed here. Keep this independent of the production scheduler.
import {DAILY_STUDY_TIME_ZONE, shiftCalendarDay} from '../../lib/course/daily-event.ts';
import {MAINTENANCE_STEPS_DAYS} from '../../lib/course/review-schedules.ts';
import {gradeDeepAnswer} from '../../lib/course/deep-grading.ts';
import {contentReferenceError} from '../../lib/course/content-reference.ts';
import {chapterPracticeProgress, currentPracticeRevision} from '../../lib/course/practice-progress.ts';
import type {StudyProgressChapter} from '../../lib/course/study-navigation.ts';
import type {ReviewSource, ReviewItem, ReviewKind} from '../../lib/course/review-queue.ts';
import type {StudyValidationChapter} from '../../lib/course/study-validation.ts';
import {bucharestDay} from '../../lib/course/daily-event.ts';
import {DEEP_VERSION} from '../../lib/course/deep-grading.ts';
import {DAY_MS,FAMILIAR_CHECK_DAYS,OBJECTIVE_RETENTION_READY_DAYS,OBJECTIVE_RETRY_DAYS,objectiveIntervalDays} from '../../lib/course/review-schedules.ts';
import type {DeepChapter,DeepExercise,StudyEvidence} from '../../lib/course/deep-types.ts';

type ObjectiveChapter = {id: string; objectives: readonly Pick<DeepChapter['objectives'][number], 'id' | 'label'>[]};
type CheckChapter = {exercises: readonly Pick<DeepExercise, 'id' | 'objectiveId' | 'familyId' | 'mode'>[]};

const DAY=DAY_MS;
function orderedAttempts(history:readonly StudyEvidence[],chapterId:string){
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
 const readyAt=baseline?Date.parse(baseline.at)+OBJECTIVE_RETENTION_READY_DAYS*DAY:undefined;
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

export function objectiveProgress(chapter:ObjectiveChapter,history:readonly StudyEvidence[]){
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
 const interval=objectiveIntervalDays(retentionDays.size);
 const mode=readyAt!==undefined?'retention' as const:'control' as const;
 return {at:Date.parse(last.at)+(independent?interval:OBJECTIVE_RETRY_DAYS)*DAY,mode};
}

export function familiarCheckAt(item:Pick<DeepExercise,'id'|'familyId'>,history:readonly StudyEvidence[]):number|undefined{
 const attempted=history.some(e=>e.chapterVersion===DEEP_VERSION&&e.action==='attempt'&&e.familyId===item.familyId);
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
 items: StudyEvidence[],
 history: readonly StudyEvidence[],
 chapter?: CheckChapter,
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

export function objectiveReviewSchedules(chapter: ObjectiveChapter & CheckChapter, history: readonly StudyEvidence[]) {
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

function firstReview(chapterId:string,history:readonly StudyEvidence[],chapter?:CheckChapter){
 const scheduled=[...attemptsByGoal(orderedAttempts(history,chapterId))].flatMap(([id,items])=>{
  const {review,retentionFallback}=scheduledObjectiveReview(id,items,history,chapter);
  if(retentionFallback)return [retentionFallback];
  return review?[review]:[];
 });
 return scheduled.sort((a,b)=>a.at-b.at)[0];
}

export function nextStudyReview(chapterId:string,history:readonly StudyEvidence[],chapter?:CheckChapter):string|undefined{
 const first=firstReview(chapterId,history,chapter);
 return first?new Date(first.at).toISOString():undefined;
}

export function studyReviewMode(chapterId:string,history:readonly StudyEvidence[],now=Date.now(),chapter?:CheckChapter):'practice'|'control'|'retention'{
 const review=firstReview(chapterId,history,chapter);
 return review?.mode==='retention'&&review.at>now?'practice':review?.mode??'control';
}
export function retentionReadyAt(chapterId:string,objectiveId:string,history:readonly StudyEvidence[]):number|undefined{
 return goalEvidence(orderedAttempts(history,chapterId).filter(e=>e.objectiveId===objectiveId)).readyAt;
}

export function retentionSeries(chapter:DeepChapter,history:readonly StudyEvidence[],now=Date.now()){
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

export function chapterLearningState(chapter:StudyProgressChapter,history:readonly StudyEvidence[]){
 const relevant=history.filter(event=>event.chapterId===chapter.id&&event.chapterVersion===DEEP_VERSION);
 const objectives=objectiveProgress(chapter,history);
 const objectiveTotal=objectives.length;
 const independentObjectives=objectives.filter(objective=>objective.independent).length;
 const retainedObjectives=objectives.filter(objective=>objective.retained).length;
 return {
  theoryOpened:relevant.some(event=>event.action==='view'||event.action==='read'),
  theoryRead:relevant.some(event=>event.action==='read'),
  ...chapterPracticeProgress(chapter,relevant,DEEP_VERSION),
  independentObjectives,retainedObjectives,objectiveTotal,
  independent:objectiveTotal>0&&independentObjectives===objectiveTotal,
  retained:objectiveTotal>0&&retainedObjectives===objectiveTotal,
 };
}

export function chapterCheckTarget(
  chapterId: string, history: readonly StudyEvidence[], now: number | Date,
  // Required: without the chapter's exercise metadata the engine cannot see exhausted control
  // and would send the learner back to familiar control items instead of a due retention check.
  chapter: NonNullable<Parameters<typeof studyReviewMode>[3]>,
): {page: 'deep-practice'; id: string} {
  const mode = studyReviewMode(chapterId, history, Number(now), chapter);
  return {page: 'deep-practice', id: chapterId + (mode === 'retention' ? '~retention' : '~control')};
}

export function completedChapterCount(
  chapters: readonly Parameters<typeof objectiveProgress>[0][],
  history: readonly StudyEvidence[],
  now: Date | number,
): number {
  const cutoff = Number(now);
  const byChapter = new Map<string, StudyEvidence[]>();
  for (const event of history) {
    if (event.chapterVersion !== DEEP_VERSION || event.action !== 'attempt' || !(Date.parse(event.at) <= cutoff)) continue;
    const events = byChapter.get(event.chapterId);
    if (events) events.push(event);
    else byChapter.set(event.chapterId, [event]);
  }
  return chapters.filter(chapter => {
    const events = byChapter.get(chapter.id);
    if (!events || !chapter.objectives.length) return false;
    return objectiveProgress(chapter, events).every(objective => objective.retained);
  }).length;
}

export type ChapterDisplayStatus = 'unseen' | 'viewed' | 'studying' | 'credited' | 'pending-delayed-check';

export function chapterDisplayStatus(
  chapter: StudyProgressChapter & Parameters<typeof objectiveReviewSchedules>[0], history: readonly StudyEvidence[],
): ChapterDisplayStatus {
  const state = chapterLearningState(chapter, history);
  if (state.retained) return 'credited';
  if (objectiveReviewSchedules(chapter, history).some(schedule =>
    schedule.review.mode === 'retention' || schedule.retentionFallback)) return 'pending-delayed-check';
  if (state.independent) return 'credited';
  if (state.theoryRead || state.practiceAnswered || history.some(event =>
    event.chapterId === chapter.id && event.chapterVersion === DEEP_VERSION && event.action === 'attempt')) return 'studying';
  return state.theoryOpened ? 'viewed' : 'unseen';
}

export function hasStudyHelpTarget(chapter: Pick<StudyValidationChapter, 'id' | 'exercises'>, targetId: string): boolean {
  return chapter.exercises.some(exercise => exercise.id === targetId) ||
    ['listen.main', 'listen.transfer', 'writing.main', 'writing.transfer', 'speaking.main', 'speaking.transfer']
      .some(suffix => targetId === `${chapter.id}.${suffix}`);
}

function readText(value:unknown,max:number,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new Error('Проверьте текст ответа');return value}
export function validateStudyPayload(p:Record<string,unknown>,chapters:Map<string,StudyValidationChapter>,history:StudyEvidence[],at:string,transferPrompt:(id:string)=>string|undefined,contentError=contentReferenceError,replay=false):Record<string,unknown>{
 const chapterId=readText(p.chapterId,100,true);const chapter=chapters.get(chapterId);if(!chapter)throw contentError(chapterId,'Неизвестная глава');
 const chapterVersion=p.chapterVersion===undefined?DEEP_VERSION:readText(p.chapterVersion,24,true);
 if(!/^\d+\.\d+\.\d+$/.test(chapterVersion))throw new Error('Некорректная версия главы');
 // Feedback resolves a stored submission. Other history lookups only inform new evidence.
 const prior=replay&&p.action!=='feedback'?[]:history.filter(e=>e.chapterId===chapterId);
 const scenario=p.scenario===undefined?'main':p.scenario;
 if(scenario!=='main'&&scenario!=='transfer')throw new Error('Неизвестная ситуация');
 const base={chapterId,chapterVersion,action:p.action,assisted:p.assisted===true,skill:'grammar'};
 const helped=(targetId:string)=>p.assisted===true||prior.some(e=>e.action==='help'&&e.targetId===targetId);
 if(p.action==='view')return {...base,...(p.viewIntent==='reference'||p.viewIntent==='study'?{viewIntent:p.viewIntent}:{})};
 // Reading is an explicit learner acknowledgement. It is never an assessment.
 if(p.action==='read')return {...base,assisted:false,viewIntent:'study'};
 if(p.action==='draft'){
  if(p.skill!=='writing'&&p.skill!=='speaking')throw new Error('Неизвестный тип черновика');
  return {...base,answer:readText(p.answer,20000),scenario,skill:p.skill};
 }
 if(p.action==='help'){
  const targetId=readText(p.targetId,150,true);
  if(!hasStudyHelpTarget(chapter,targetId))throw contentError(targetId,'Неизвестная подсказка');
  return {...base,targetId,assisted:true};
 }
 if(p.action==='attempt'){
  const exercise=chapter.exercises.find(e=>e.id===p.exerciseId);if(!exercise){
   if(typeof p.exerciseId!=='string'||!p.exerciseId.trim()||p.exerciseId.length>150)throw new Error('Неизвестное задание этой главы');
   throw contentError(p.exerciseId,'Неизвестное задание этой главы');
  }
  const answer=readText(p.answer,4000,true);
  const result=replay?{status:p.status,canonical:p.canonical}:gradeDeepAnswer(answer,exercise);
  const status=chapterVersion===DEEP_VERSION?result.status:'pending';
  const objective=chapter.objectives.find(o=>o.id===exercise.objectiveId);if(!objective)throw contentError(exercise.objectiveId,'Нет учебной цели задания');
  const checks=prior.filter(e=>e.chapterVersion===chapterVersion&&e.familyId===exercise.familyId&&e.action==='attempt');
  const lastExposure=prior.filter(e=>e.chapterVersion===chapterVersion&&((e.action==='attempt'&&e.familyId===exercise.familyId)||(e.action==='help'&&e.targetId===exercise.id)));
  // A familiar task can support a spaced recheck only after three weeks without seeing it.
  const reassessment=exercise.mode!=='practice'&&checks.length>0&&lastExposure.every(e=>Date.parse(at)-Date.parse(e.at)>=21*DAY);
  let practiceRevision:number|undefined;
  if(exercise.mode==='practice'){
   const current=currentPracticeRevision(chapter);
   // Saved events already carry courseVersion. Older exports and offline queues
   // predate practiceRevision and must retain the series originally answered.
   const revision=p.practiceRevision??(p.courseVersion===undefined?current:1);
   if(typeof revision!=='number'||!Number.isInteger(revision)||revision<1)throw new Error('Некорректная версия тренировки');
   if(revision>current)throw contentError(exercise.id,'Некорректная версия тренировки');
   if(revision<(exercise.practiceRevision??1))throw contentError(exercise.id,'Некорректная версия тренировки','constraint');
   if(current>1)practiceRevision=revision;
  }
  return {...base,answer,exerciseId:exercise.id,objectiveId:objective.id,familyId:exercise.familyId,mode:exercise.mode,skill:objective.skill,
   ...(practiceRevision===undefined?{}:{practiceRevision}),
   ...((status==='correct'||status==='spelling')&&typeof result.canonical==='string'?{canonical:result.canonical}:{}),
   ...(p.studyIntent==='review'?{studyIntent:'review'}:{}),...(reassessment?{reassessment:true}:{}),
   assisted:reassessment?p.assisted===true:helped(exercise.id),novel:checks.length===0,status};
 }
 throw new Error('Unsupported fixture action');
}
type Mode=DeepExercise['mode'];
export type PracticeDraft={version:string;mode:Mode;ids:string[];index:number;answer:string;help:boolean;wordHelp:boolean;receipt:string;retrying?:boolean;choiceRun?:number};

export function practiceItems(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number){
 const items=mode==='retention'?retentionSeries(chapter,history,now):chapter.exercises.filter(e=>e.mode===mode);
 return objectiveId?items.filter(e=>e.objectiveId===objectiveId):items;
}

export function readPracticeDraft(scope:string|null,route:string,chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number):PracticeDraft{
 const fresh:PracticeDraft={version:DEEP_VERSION,mode,ids:practiceItems(chapter,mode,history,objectiveId,now).map(e=>e.id),index:0,answer:'',help:false,wordHelp:false,receipt:''};
 return fresh;
}
export const maintenanceSteps = MAINTENANCE_STEPS_DAYS;
const dayMs = DAY_MS;
const zoneOffset = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_STUDY_TIME_ZONE,
  timeZoneName: 'longOffset',
});

function calendarDays(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

function bucharestMidnight(day: string): string {
  const offset = zoneOffset.formatToParts(new Date(day)).find(part => part.type === 'timeZoneName')!.value;
  return new Date(`${day}T00:00:00${offset.slice(3)}`).toISOString();
}

function dueItem(
  kind: ReviewKind, refId: string, due: string, now: number, estSeconds: number,
  reason: ReviewItem['reason'], scheduleKey = refId,
): ReviewItem[] {
  if (!(Date.parse(due) <= now)) return [];
  const overdueDays = calendarDays(bucharestDay(due)!, bucharestDay(now)!);
  return [{key: `${kind}:${scheduleKey}`, kind, refId, due, overdueDays, estSeconds, reason}];
}

function nextMaintenance(anchor: StudyEvidence, evidence: StudyEvidence[]): string | undefined {
  const anchorDay = bucharestDay(anchor.at)!;
  const repeat = maintenanceSteps[2];
  let offset: number = maintenanceSteps[0];
  for (const check of evidence) {
    if (check.mode !== 'retention' || check.status !== 'correct') continue;
    const days = calendarDays(anchorDay, bucharestDay(check.at)!);
    if (days < offset) continue;
    offset = maintenanceSteps.find(step => step > days) ?? (Math.floor(days / repeat) + 1) * repeat;
  }
  const day = shiftCalendarDay(anchorDay, offset);
  if (day) return bucharestMidnight(day);
}

function creditablePractice(
  chapter: DeepChapter, id: string, mode: 'control' | 'retention', history: StudyEvidence[],
  now: number, accountScope: string | null,
) {
  const route = `${chapter.id}~${mode}~${id}`;
  const draft = readPracticeDraft(accountScope, route, chapter, mode, history, id, now);
  const exerciseId = draft.ids[draft.index];
  const simulated = [...history];
  const chapters = new Map([[chapter.id, chapter]]);
  const at = new Date(now).toISOString();
  for (let index = draft.index; index < draft.ids.length; index++) {
    const item = chapter.exercises.find(item => item.id === draft.ids[index])!;
    const resumed = index === draft.index;
    if (resumed && history.some(e => e.id === draft.receipt && e.exerciseId === item.id && e.answer === draft.answer)) continue;
    if (draft.mode === 'retention') {
      const ready = retentionReadyAt(chapter.id, id, simulated);
      if (ready === undefined || now < Math.max(ready, familiarCheckAt(item, simulated) ?? 0)) continue;
    }
    const answer = item.answers[0];
    if (!answer?.trim()) continue;
    // A warm-up or a saved assisted attempt can affect credit for the next task.
    // The validator only needs the transfer prompt lookup for feedback.
    const payload = validateStudyPayload({
      chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer,
      assisted: resumed && (draft.help || draft.wordHelp || draft.retrying === true),
    }, chapters, simulated, at, () => undefined);
    const attempt = {...payload, id: `~queue:${index}`, at} as StudyEvidence;
    simulated.push(attempt);
    if (item.mode === mode && attempt.status === 'correct'
      && objectiveProgress(chapter, simulated).find(goal => goal.id === id)?.evidence.includes(attempt)) {
      return {route, exerciseId};
    }
  }
}

type ScheduleChapter = Parameters<typeof objectiveReviewSchedules>[0];
type ScheduledCheck = {
  mode: 'control' | 'retention';
  due: string;
  reason: ReviewItem['reason'];
};

export function objectiveQueueSchedules<T extends ScheduleChapter>(
  chapters: ReadonlyMap<string, T>, study: readonly StudyEvidence[], now: number,
) {
  const historyByChapter = new Map<string, StudyEvidence[]>();
  for (const event of study) {
    if (event.action !== 'attempt' && event.action !== 'help') continue;
    const history = historyByChapter.get(event.chapterId);
    if (history) history.push(event);
    else historyByChapter.set(event.chapterId, [event]);
  }
  return [...historyByChapter].flatMap(([chapterId, history]) => {
    const chapter = chapters.get(chapterId);
    if (!chapter) return [];
    // Keep clock-skewed events for scheduling without delaying an accepted failure.
    const scheduledHistory = history.map(event => Date.parse(event.at) > now
      ? {...event, at: new Date(now).toISOString()}
      : event);
    const goals = objectiveReviewSchedules(chapter, scheduledHistory).map((schedule) => {
      const {id, review, retentionFallback, failed, maintenanceAnchor, evidence} = schedule;
      const checks: ScheduledCheck[] = [];
      if (maintenanceAnchor) {
        const due = nextMaintenance(maintenanceAnchor, evidence);
        if (due) checks.push({mode: 'retention', due, reason: 'maintenance'});
      } else {
        const reason = failed ? 'failed-recently' : 'due';
        for (const check of [retentionFallback, review]) {
          if (check) checks.push({mode: check.mode, due: new Date(check.at).toISOString(), reason});
        }
      }
      return {id, checks, lastCheck: evidence.at(-1)?.at};
    });
    return [{chapter, history, goals}];
  });
}

export const objectiveSource: ReviewSource = {
  kind: 'objective',
  items(snapshot, now, catalog, accountScope = null) {
    if (!catalog.studyChapters) return [];
    return objectiveQueueSchedules(catalog.studyChapters, snapshot.study, now).flatMap(({chapter, history, goals}) =>
      goals.flatMap(({id, checks}) => {
        for (const {mode, due, reason} of checks) {
          const items = dueItem('objective', id, due, now, 60, reason);
          if (!items.length) continue;
          const selection = creditablePractice(chapter, id, mode, history, now, accountScope);
          if (selection) return items.map(item => ({...item, ...selection}));
        }
        return [];
      }),
    );
  },
};
