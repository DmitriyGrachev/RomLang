import type {DeepChapter,StudyEvidence} from './deep-types.ts';
import type {LearningEvent, Snapshot} from './types.ts';
import {DEEP_VERSION,nextStudyReview,objectiveProgress,studyReviewMode} from './deep-engine.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import type {LearningEnvelope} from './learning-state.ts';

export const DAILY_TARGETS=[5,10,15] as const;
export const DAILY_STUDY_TIME_ZONE='Europe/Bucharest';
export type DailyTarget=typeof DAILY_TARGETS[number];
export type ActivityDay={date:string;total:number;deep:number;legacy:number;words:number;endings:number};
export type DailyActivity={today:ActivityDay;week:ActivityDay[];streak:number;activeDaysThisWeek:number};
type ActivitySnapshot=Partial<Pick<Snapshot,'events'|'study'|'attempts'|'wordAttempts'>>;
export type StudyContinuation={chapter:DeepChapter;theoryOpened:boolean;entry:'theory'|'practice';practiceAnswered:number;practiceTotal:number;practiceComplete:boolean;independentObjectives:number;objectiveTotal:number};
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

const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_STUDY_TIME_ZONE, calendar: 'gregory', era: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit',
});
export function bucharestDay(value:Date|string|number):string|undefined{
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.valueOf()))return;
 const parts=calendar.formatToParts(date);
 const get=(type:'year'|'month'|'day'|'era')=>parts.find(part=>part.type===type)!.value;
 const year = get('era') === 'BC' ? 1 - Number(get('year')) : Number(get('year'));
 const isoYear = year >= 0 && year <= 9999
   ? String(year).padStart(4, '0')
   : (year < 0 ? '-' : '+') + String(Math.abs(year)).padStart(6, '0');
 return `${isoYear}-${get('month')}-${get('day')}`;
}

// These are calendar labels, not elapsed 24-hour intervals. A Bucharest day can
// have 23 or 25 hours; shifting the label in UTC keeps both DST changes correct.
export function shiftCalendarDay(day: string, offset: number): string | undefined {
  const date = new Date(Date.parse(day) + offset * 86_400_000);
  if (Number.isFinite(date.valueOf())) return date.toISOString().split('T')[0];
}

type ActivityKind = 'deep' | 'legacy' | 'words' | 'endings';
type ActivityKey = [kind: ActivityKind, key: string];
const identifier = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;

function studyActivityKey(payload: {action?: unknown; chapterId?: unknown; exerciseId?: unknown; scenario?: unknown}): ActivityKey | undefined {
  const chapter = identifier(payload.chapterId);
  if (!chapter) return;
  if (payload.action === 'attempt') {
    const exercise = identifier(payload.exerciseId);
    if (exercise) return ['deep', chapter + '|' + exercise];
  } else if (['writing', 'speaking', 'listening'].includes(String(payload.action))) {
    const scenario = payload.scenario === 'transfer' ? 'transfer' : 'main';
    return ['deep', chapter + '|submission:' + payload.action + ':' + scenario];
  }
}

function wordActivityKey(wordId: unknown, mode: unknown): ActivityKey | undefined {
  const word = identifier(wordId);
  if (word && (mode === 'recognition' || mode === 'recall')) return ['words', word + '|' + mode];
}

export function dailyEventKey(event: LearningEvent): ActivityKey | undefined {
  const {payload} = event;
  switch (event.type) {
    case 'study': return studyActivityKey(payload);
    case 'wordReview': return wordActivityKey(payload.wordId, payload.mode);
    case 'attempt': {
      const id = identifier(payload.exerciseId);
      if (id) return ['legacy', id];
      break;
    }
    case 'endingReview': {
      const id = identifier(payload.cardId);
      if (id && identifier(payload.answer)) return ['endings', id];
      break;
    }
  }
}

export function dailyRetentionStart(latestDay: string): string | undefined {
  // Keep the seven-day view and an extra day for a watermark just after midnight.
  return shiftCalendarDay(latestDay, -7);
}

export function dailyStudyActivity(snapshot:ActivitySnapshot,now=new Date(),projection?:Pick<LearningEnvelope,'derived'|'watermark'>):DailyActivity{
 const today=bucharestDay(now);
 if(!today)throw new RangeError('Некорректная дата занятия');
 const todayTime=Date.parse(today);
 type Bucket={deep:Set<string>;legacy:Set<string>;words:Set<string>;endings:Set<string>};
 const days=new Map<string,Bucket>();
 const dates=new Map<string,string|undefined>();
 const add=(at:string,kind:keyof Bucket,key:string)=>{
  if(!key)return;
  if(!dates.has(at))dates.set(at,bucharestDay(at));
  const day=dates.get(at);
  if(!day||Date.parse(day)>todayTime)return;
  let bucket=days.get(day);
  if(!bucket){bucket={deep:new Set(),legacy:new Set(),words:new Set(),endings:new Set()};days.set(day,bucket)}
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
   days.set(day,{deep:new Set(bucket.deep),legacy:new Set(bucket.legacy),words:new Set(bucket.words),endings:new Set(bucket.endings)});
  }
 }else{
  for (const event of snapshot.events ?? []) addKey(event.at, dailyEventKey(event));
  for (const event of snapshot.study ?? []) addKey(event.at, studyActivityKey(event));
  for(const [id,attempts] of Object.entries(snapshot.attempts??{}))for(const attempt of attempts)add(attempt.at,'legacy',id);
  for (const [id, attempts] of Object.entries(snapshot.wordAttempts ?? {})) {
   for (const attempt of attempts) addKey(attempt.at, wordActivityKey(attempt.wordId || id, attempt.mode));
  }
 }

 const activityFor=(date:string):ActivityDay=>{
  const bucket=days.get(date);
  const deep=bucket?.deep.size??0;const legacy=bucket?.legacy.size??0;const words=bucket?.words.size??0;
  const endings=bucket?.endings.size??0;
  return {date,total:deep+legacy+words+endings,deep,legacy,words,endings};
 };
 const todayActivity=activityFor(today);
 const week=Array.from({length:7},(_,index)=>shiftCalendarDay(today,index-6))
  .filter(day=>day!==undefined).map(activityFor);
 let day=todayActivity.total?today:shiftCalendarDay(today,-1);
 let streak=0;
 while(day&&activityFor(day).total){streak++;day=shiftCalendarDay(day,-1)}
 const latest=projection?.watermark&&bucharestDay(projection.watermark.at);
 const boundary=latest&&dailyRetentionStart(latest);
 if(boundary&&day===shiftCalendarDay(boundary,-1))streak+=projection.derived.streakBefore;
 return {today:todayActivity,week,streak,activeDaysThisWeek:week.filter(item=>item.total>0).length};
}

function chapterState(chapter:DeepChapter,history:StudyEvidence[]):StudyContinuation{
 const relevant=history.filter(event=>event.chapterId===chapter.id&&event.chapterVersion===DEEP_VERSION);
 const practice=chapterPracticeProgress(chapter,relevant,DEEP_VERSION);
 const theoryOpened=relevant.some(event=>event.action==='view'||event.action==='read');
 const objectives=objectiveProgress(chapter,history);
 return {
  chapter,theoryOpened,entry:theoryOpened?'practice':'theory',
  ...practice,
  independentObjectives:objectives.filter(objective=>objective.independent).length,
  objectiveTotal:objectives.length,
 };
}

export function studyContinuation(chapters:readonly DeepChapter[],history:readonly StudyEvidence[]):StudyContinuation|undefined{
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
 const evidence=[...history];
 for(let index=anchor;index<chapters.length;index++){
  const state=chapterState(chapters[index],evidence);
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
  const at=nextStudyReview(chapter.id,evidence,chapter);
  if(at&&Date.parse(at)<=now.getTime())due.push({chapter,due:at,mode:studyReviewMode(chapter.id,evidence,now.getTime(),chapter)});
 }
 return due.sort((a,b)=>Date.parse(a.due)-Date.parse(b.due));
}
