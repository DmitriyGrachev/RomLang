import type {DeepChapter,StudyEvidence} from './deep-types.ts';
import type {Snapshot} from './types.ts';
import {activeMinutes, dialogueActivityKey} from './speaking-route.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {nextStudyReview,objectiveProgress,studyReviewMode} from './deep-progress.ts';
import {requiredPath} from './learner-path.ts';
import {chapterLearningState,type StudyProgressChapter} from './study-navigation.ts';
import type {LearningEnvelope} from './learning-state.ts';
import {bucharestDay, DAILY_MINUTES, dailyEventKey, dailyRetentionStart, shiftCalendarDay, studyActivityKey, wordActivityKey, type ActivityKey, type DailyMinutes} from './daily-event.ts';

export {bucharestDay, DAILY_MINUTES, dailyEventKey, dailyRetentionStart, DAILY_STUDY_TIME_ZONE, shiftCalendarDay, type DailyMinutes} from './daily-event.ts';

export const DAILY_TARGETS=[5,10,15] as const;
export type DailyTarget=typeof DAILY_TARGETS[number];
export type ActivityDay={date:string;total:number;deep:number;legacy:number;words:number;endings:number;dialogues?:number;workbook?:number};
export type DailyActivity={today:ActivityDay;week:ActivityDay[];streak:number;activeDaysThisWeek:number};
type ActivitySnapshot=Partial<Pick<Snapshot,'events'|'study'|'attempts'|'wordAttempts'|'dialogues'|'dialogueActivity'|'workbookActivity'>>;

export function dailyMinuteTarget(preferences?: {dailyMinutes?: unknown; minutes?: unknown}): DailyMinutes {
  return DAILY_MINUTES.find(value => value === preferences?.dailyMinutes) ?? 10;
}

export function dailyMinuteProgress(snapshot: Snapshot, now: number) {
  const target = dailyMinuteTarget(snapshot.preferences);
  const minutes = activeMinutes(snapshot, now);
  return {target, minutes, remaining: Math.max(0, target - minutes), reached: minutes >= target};
}
export type StudyContinuation<Chapter = DeepChapter>={chapter:Chapter;theoryOpened:boolean;entry:'theory'|'practice';practiceAnswered:number;practiceTotal:number;practiceComplete:boolean;independentObjectives:number;objectiveTotal:number};
export type StudyMilestones={openedChapters:number;practiceCompletedChapters:number;independentObjectives:number;retainedObjectives:number;chapterTotal:number;objectiveTotal:number};
export type DueStudyChapter={chapter:DeepChapter;due:string;mode:'practice'|'control'|'retention'};

export function dailyStudyTarget(preferences?:{dailyTarget?:unknown}):DailyTarget{
 const value=preferences?.dailyTarget;
 return value===5||value===10||value===15?value:10;
}

export function dailyWordDestination(due:{recall:number;recognition:number},cards:readonly {id:string;custom:boolean}[],savedWords:readonly string[],chapterId:string):{page:'cards'|'deep';id:string}{
 if(due.recall>0)return {page:'cards',id:'due~recall'};
 if(due.recognition>0)return {page:'cards',id:'due~recognition'};
 const saved=new Set(savedWords);
 if(cards.some(card=>saved.has(card.id)))return {page:'cards',id:'saved~recognition'};
 if(cards.some(card=>card.custom))return {page:'cards',id:'custom~recognition'};
 return {page:'deep',id:chapterId+'~textbook-vocabulary'};
}

export function dailyStudyActivity(snapshot:ActivitySnapshot,now=new Date(),projection?:Pick<LearningEnvelope,'derived'|'watermark'>):DailyActivity{
 const today=bucharestDay(now);
 if(!today)throw new RangeError('Некорректная дата занятия');
 const todayTime=Date.parse(today);
 type Bucket={deep:Set<string>;legacy:Set<string>;words:Set<string>;endings:Set<string>;dialogues:Set<string>;workbook:Set<string>};
 const days=new Map<string,Bucket>();
 const dates=new Map<string,string|undefined>();
 const add=(at:string,kind:keyof Bucket,key:string)=>{
  if(!key)return;
  if(!dates.has(at))dates.set(at,bucharestDay(at));
  addDay(dates.get(at), kind, key);
 };
 const addDay=(day:string|undefined,kind:keyof Bucket,key:string)=>{
  if(!day||Date.parse(day)>todayTime)return;
  let bucket=days.get(day);
  if(!bucket){bucket={deep:new Set(),legacy:new Set(),words:new Set(),endings:new Set(),dialogues:new Set(),workbook:new Set()};days.set(day,bucket)}
  bucket[kind].add(key);
 };
 const addKey = (at: string, key: ActivityKey | undefined) => {
  if (key) add(at, ...key);
 };

 // Raw history preserves work even when a later card edit resets its SRS
 // projection. Unioning projections also supports older in-memory snapshots.
 if(projection){
  for(const [day,bucket] of Object.entries(projection.derived.daily)){
   if(Date.parse(day)>todayTime)continue;
   // Timed steps are merged below so future answers do not count yet.
   const dialogues = bucket.dialogues?.filter(key => !snapshot.dialogueActivity?.[day]?.[key]);
   days.set(day,{deep:new Set(bucket.deep),legacy:new Set(bucket.legacy),words:new Set(bucket.words),endings:new Set(bucket.endings),dialogues:new Set(dialogues),workbook:new Set(bucket.workbook)});
  }
 }else{
  for (const event of snapshot.events ?? []) if (event.type !== 'dialogue') addKey(event.at, dailyEventKey(event));
  for (const event of snapshot.study ?? []) addKey(event.at, studyActivityKey(event));
  for(const [id,attempts] of Object.entries(snapshot.attempts??{}))for(const attempt of attempts)add(attempt.at,'legacy',id);
  for (const [id, attempts] of Object.entries(snapshot.wordAttempts ?? {})) {
   for (const attempt of attempts) addKey(attempt.at, wordActivityKey(attempt.wordId || id, attempt.mode));
  }
 }

 for (const [day, steps] of Object.entries(snapshot.dialogueActivity ?? {})) {
  if (Date.parse(day) > todayTime) continue;
  for (const [key, times] of Object.entries(steps)) {
   if (times.some(value => Number.isFinite(value) && value <= now.getTime())) addDay(day, 'dialogues', key);
  }
 }
 const addDialogue = (at: string, payload: {dialogueId?: unknown; step?: unknown}) => {
  const key = dialogueActivityKey(payload);
  if (key && Date.parse(at) <= now.getTime()) add(at, 'dialogues', key);
 };
 for (const event of snapshot.events ?? []) {
  if (event.type === 'dialogue') addDialogue(event.at, event.payload);
 }
 for (const item of Object.values(snapshot.dialogues ?? {})) addDialogue(item.at, item);

 const activityFor=(date:string):ActivityDay=>{
  const bucket=days.get(date);
  const deep=bucket?.deep.size??0;const legacy=bucket?.legacy.size??0;const words=bucket?.words.size??0;
  const endings=bucket?.endings.size??0;
  const dialogues=bucket?.dialogues.size??0;
  const workbook=bucket?.workbook.size??0;
  return {date,total:deep+legacy+words+endings+dialogues+workbook,deep,legacy,words,endings,
   ...(dialogues ? {dialogues} : {}),...(workbook ? {workbook} : {})};
 };
 const todayActivity=activityFor(today);
 const week=Array.from({length:7},(_,index)=>shiftCalendarDay(today,index-6))
  .filter(day=>day!==undefined).map(activityFor);
 let day=todayActivity.total?today:shiftCalendarDay(today,-1);
 let streak=0;
 const latest=projection?.watermark&&bucharestDay(projection.watermark.at);
 const boundary=latest&&dailyRetentionStart(latest);
 // Older dialogue positions can overlap the streak already folded into V2.
 const beforeWindow = boundary && shiftCalendarDay(boundary, -1);
 while(day && day !== beforeWindow && activityFor(day).total){streak++;day=shiftCalendarDay(day,-1)}
 if(beforeWindow && day === beforeWindow && projection) streak += projection.derived.streakBefore;
 return {today:todayActivity,week,streak,activeDaysThisWeek:week.filter(item=>item.total>0).length};
}

function chapterState<Chapter extends StudyProgressChapter>(chapter:Chapter,history:readonly StudyEvidence[]):StudyContinuation<Chapter>{
 const {theoryOpened,practiceAnswered,practiceTotal,practiceComplete,independentObjectives,objectiveTotal}=chapterLearningState(chapter,history);
 return {chapter,theoryOpened,entry:theoryOpened?'practice':'theory',practiceAnswered,practiceTotal,practiceComplete,independentObjectives,objectiveTotal};
}

export function studyContinuation<Chapter extends StudyProgressChapter>(chapters:readonly Chapter[],history:readonly StudyEvidence[]):StudyContinuation<Chapter>|undefined{
 chapters = requiredPath(chapters);
 if(!chapters.length)return;
 const indices=new Map(chapters.map((chapter,index)=>[chapter.id,index]));
 const ordered=[...history].filter(e=>e.chapterVersion===DEEP_VERSION&&indices.has(e.chapterId))
  .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
 const active=ordered.findLast(e=>{
  if(e.action==='read')return true;
  if(e.action==='view')return e.viewIntent==='study';
  if(e.action!=='attempt'||e.studyIntent==='review'||e.mode!=='practice')return false;
  return chapters[indices.get(e.chapterId)!].exercises.some(item=>item.id===e.exerciseId&&item.mode==='practice');
 });
 // Old views cannot identify a reference visit. Use them only when the learner
 // has never chosen a study location or submitted a practice answer.
 const legacy=ordered.filter(e=>e.action==='view'&&!e.viewIntent);
 const anchor=active?indices.get(active.chapterId)!:legacy.reduce((max,e)=>Math.max(max,indices.get(e.chapterId)!),0);
 for(let index=anchor;index<chapters.length;index++){
  const state=chapterState(chapters[index],history);
  const independent=state.objectiveTotal>0&&state.independentObjectives===state.objectiveTotal;
  // Completing assisted practice leaves a real next step: an independent check.
  if(!independent||index===chapters.length-1)return state;
 }
}

export function studyMilestones(chapters:readonly DeepChapter[],history:readonly StudyEvidence[]):StudyMilestones{
 const evidence=[...history];
 const states=chapters.map(chapter=>chapterState(chapter,evidence));
 return {
  openedChapters:states.filter(state=>state.theoryOpened).length,
  practiceCompletedChapters:states.filter(state=>state.practiceComplete).length,
  independentObjectives:states.reduce((count,state)=>count+state.independentObjectives,0),
  retainedObjectives:chapters.reduce((count,chapter)=>count+objectiveProgress(chapter,evidence).filter(objective=>objective.retained).length,0),
  chapterTotal:chapters.length,
  objectiveTotal:states.reduce((count,state)=>count+state.objectiveTotal,0),
 };
}

export function dueStudyChapters(chapters:readonly DeepChapter[],history:readonly StudyEvidence[],now=new Date()):DueStudyChapter[]{
 const evidence=[...history];
 const due:DueStudyChapter[]=[];
 for(const chapter of chapters){
  const at=nextStudyReview(chapter.id,evidence,chapter,now.getTime());
  if(at&&Date.parse(at)<=now.getTime())due.push({chapter,due:at,mode:studyReviewMode(chapter.id,evidence,now.getTime(),chapter)});
 }
 return due.sort((a,b)=>Date.parse(a.due)-Date.parse(b.due));
}
