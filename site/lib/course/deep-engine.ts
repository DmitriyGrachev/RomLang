import {coverageLink} from './coverage-material.ts';
import {bucharestDay} from './daily-study.ts';
import {writingAssignment} from './deep-writing.ts';
import {omitsRomanianMarks} from './engine.ts';
import {currentPracticeRevision} from './practice-progress.ts';
import type {DeepChapter,DeepExercise,StudyEvidence,StudyEvaluation} from './deep-types.ts';
export const DEEP_VERSION='3.0.0';
export const studyIssueCategories={spelling:'Написание',form:'Форма слова',syntax:'Построение фразы',vocabulary:'Выбор слова',cohesion:'Связность',register:'Регистр и тон'};
const DAY=86_400_000;
export function normalizeDeep(value:string){return value.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').replace(/\s+/g,' ').trim().replace(/[.!?]+$/,'').trim()}
export function gradeDeepAnswer(answer:string,item:Pick<DeepExercise,'answers'|'kind'|'caseSensitive'|'punctuationSensitive'>):{status:'correct'|'spelling'|'incorrect'|'pending';canonical:string}{
 if(item.kind==='explain')return {status:'pending',canonical:''};
 const normalize=(s:string)=>{let n=s.normalize('NFC').replaceAll('ş','ș').replaceAll('ţ','ț').replaceAll('Ş','Ș').replaceAll('Ţ','Ț').replace(/[’‘]/g,"'").replace(/[‐‑]/g,'-').replace(/\s+/g,' ').trim();if(!item.caseSensitive&&item.kind!=='choice')n=n.toLocaleLowerCase('ro');if(!item.punctuationSensitive&&item.kind!=='choice')n=n.replace(/[.!?]+$/,'').trim();return n};
 const value=normalize(answer);const canonical=item.answers.find(a=>normalize(a)===value);
 if(value&&canonical)return {status:'correct',canonical};
 const missing=item.kind==='choice'?undefined:item.answers.find(a=>omitsRomanianMarks(value,normalize(a)));
 return {status:value&&missing?'spelling':'incorrect',canonical:missing??item.answers[0]??''};
}
function readText(value:unknown,max:number,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new Error('Проверьте текст ответа');return value}

function hasStudyHelp(chapterHistory: StudyEvidence[], targetId: string) {
 return chapterHistory.some(e => e.action === 'help' && e.targetId === targetId);
}

export function validateStudyPayload(p:Record<string,unknown>,chapters:Map<string,DeepChapter>,history:StudyEvidence[],at:string):Record<string,unknown>{
 const chapterId=readText(p.chapterId,100,true);const chapter=chapters.get(chapterId);if(!chapter)throw new Error('Неизвестная глава');
 const chapterVersion=p.chapterVersion===undefined?DEEP_VERSION:readText(p.chapterVersion,24,true);
 if(!/^\d+\.\d+\.\d+$/.test(chapterVersion))throw new Error('Некорректная версия главы');
 const prior=history.filter(e=>e.chapterId===chapterId);
 const scenario=p.scenario===undefined?'main':p.scenario;
 if(scenario!=='main'&&scenario!=='transfer')throw new Error('Неизвестная ситуация');
 const base={chapterId,chapterVersion,action:p.action,assisted:p.assisted===true,skill:'grammar'};
 const helped=(targetId:string)=>p.assisted===true||hasStudyHelp(prior,targetId);
 if(p.action==='view')return {...base,...(p.viewIntent==='reference'||p.viewIntent==='study'?{viewIntent:p.viewIntent}:{})};
 // Reading is an explicit learner acknowledgement. It is never an assessment.
 if(p.action==='read')return {...base,assisted:false,viewIntent:'study'};
 if(p.action==='draft'){
  if(p.skill!=='writing'&&p.skill!=='speaking')throw new Error('Неизвестный тип черновика');
  return {...base,answer:readText(p.answer,20000),scenario,skill:p.skill};
 }
 if(p.action==='help'){
  const targetId=readText(p.targetId,150,true);
  const known=chapter.exercises.some(e=>e.id===targetId)||['listen.main','listen.transfer','writing.main','writing.transfer','speaking.main','speaking.transfer'].some(s=>targetId===chapterId+'.'+s);
  if(!known)throw new Error('Неизвестная подсказка');
  return {...base,targetId,assisted:true};
 }
 if(p.action==='attempt'){
  const exercise=chapter.exercises.find(e=>e.id===p.exerciseId);if(!exercise)throw new Error('Неизвестное задание этой главы');
  const answer=readText(p.answer,4000,true);const result=gradeDeepAnswer(answer,exercise);
  const objective=chapter.objectives.find(o=>o.id===exercise.objectiveId);if(!objective)throw new Error('Нет учебной цели задания');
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
   if(typeof revision!=='number'||!Number.isInteger(revision)||revision<(exercise.practiceRevision??1)||revision>current)
    throw new Error('Некорректная версия тренировки');
   if(current>1)practiceRevision=revision;
  }
  return {...base,answer,exerciseId:exercise.id,objectiveId:objective.id,familyId:exercise.familyId,mode:exercise.mode,skill:objective.skill,
   ...(practiceRevision===undefined?{}:{practiceRevision}),
   ...(p.studyIntent==='review'?{studyIntent:'review'}:{}),...(reassessment?{reassessment:true}:{}),
   assisted:reassessment?p.assisted===true:helped(exercise.id),novel:checks.length===0,status:chapterVersion===DEEP_VERSION?result.status:'pending'};
 }
 if(p.action==='writing'||p.action==='speaking'){
  const answer=readText(p.answer,20000,true);const recordingId=p.recordingId===undefined?undefined:readText(p.recordingId,80,true);
  if(recordingId&&!/^[a-zA-Z0-9_-]+$/.test(recordingId))throw new Error('Некорректная запись');
  return {...base,answer,scenario,skill:p.action,status:'submitted',assisted:helped(`${chapterId}.${p.action}.${scenario}`),...(recordingId?{recordingId}:{})};
 }
 if(p.action==='listening'){
  const questions=scenario==='main'?chapter.listening.questions:chapter.listening.transferQuestions;
  if(!Array.isArray(p.answers)||p.answers.length!==questions.length)throw new Error('Ответьте на все вопросы аудирования');
  const answers=p.answers.map(a=>readText(a,1000,true));
  const score=answers.reduce((n,a,i)=>n+(gradeDeepAnswer(a,{kind:'gap',answers:questions[i].answers}).status==='correct'?1:0),0);
  return {...base,answers,answer:JSON.stringify(answers),scenario,skill:'listening',score,total:questions.length,status:'submitted',assisted:helped(`${chapterId}.listen.${scenario}`),mode:'synthetic',novel:!prior.some(e=>e.action==='listening'&&e.scenario===scenario)};
 }
 if(p.action==='feedback'){
  const targetId=readText(p.targetId,100,true);const target=prior.find(e=>e.id===targetId&&(e.action==='writing'||e.action==='speaking'));
  if(!target)throw new Error('Не найдена работа для обратной связи');
  const raw=p.evaluation as StudyEvaluation|undefined;
  if(!raw||!['self','teacher-reported'].includes(raw.source))throw new Error('Укажите источник оценки');
  const rubric=target.action==='writing'?writingAssignment(chapter,target.scenario??'main').rubric:chapter.speaking.rubric;
  if(!raw.scores||typeof raw.scores!=='object'||Array.isArray(raw.scores))throw new Error('Нужны оценки по критериям');
  const scores:Record<string,number>={};
  for(const r of rubric){const n=raw.scores[r.key];if(!Number.isInteger(n)||n<0||n>4)throw new Error('Оценка каждого критерия — от 0 до 4');scores[r.key]=n;}
  if(raw.issues!==undefined&&(!Array.isArray(raw.issues)||raw.issues.length>12))throw new Error('Можно добавить до 12 разборов фрагментов');
  const issues=(raw.issues??[]).map(issue=>{if(!issue||!Object.hasOwn(studyIssueCategories,issue.category))throw new Error('Выбери тип ошибки');return {category:issue.category,fragment:readText(issue.fragment,2000,true),correction:readText(issue.correction,2000,true),why:readText(issue.why,3000,true)}});
  return {...base,targetId,skill:target.skill,status:'submitted',evaluation:{source:raw.source,scores,comment:readText(raw.comment,6000),issues}};
 }
 if(p.action==='review'){
  const answer=readText(p.answer,4000,true);
  if(p.objectiveId!==undefined){
   const objectiveId=readText(p.objectiveId,150,true);
   const prompt=coverageLink(objectiveId).transferPrompt;
   if(!chapter.objectives.some(o=>o.id===objectiveId)||!prompt)throw new Error('Для этой цели нет отдельного письменного задания');
   return {...base,objectiveId,prompt,answer,skill:'writing',scenario:'transfer',status:'submitted'};
  }
  const targetId=p.targetId===undefined?undefined:readText(p.targetId,150,true);
  if(targetId&&!chapter.exercises.some(e=>e.id===targetId))throw new Error('Неизвестное задание для разбора');
  return {...base,answer,status:'submitted',...(targetId?{targetId}:{})};
 }
 throw new Error('Неизвестное учебное действие');
}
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
 const retentionDays=new Map<string,StudyEvidence>();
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
   const day=e.at.slice(0,10);
   if(!retentionDays.has(day))retentionDays.set(day,e);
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
 allowRetentionFallback?: () => boolean,
) {
 const review = objectiveReview(items, progress);
 if (!review || !chapter) return review;

 const checks = chapter.exercises.filter(e => e.objectiveId === id && e.mode === review.mode);
 if (!checks.length) return;
 const times = checks.map(e => familiarCheckAt(e, history));
 if (times.every(t => t !== undefined)) {
  review.at = Math.max(review.at, Math.min(...times));
  if (review.mode === 'control' && progress.readyAt !== undefined && progress.readyAt < review.at) {
   const freshDelayed = chapter.exercises.some(e => e.objectiveId === id && e.mode === 'retention' && familiarCheckAt(e, history) === undefined);
   if (freshDelayed && (allowRetentionFallback?.() ?? true)) {
    return {at: progress.readyAt, mode: 'retention' as const};
   }
  }
 }
 return review;
}

export function objectiveReviewSchedules(chapter: DeepChapter, history: StudyEvidence[], now: number) {
 const attempts = orderedAttempts(history, chapter.id);
 const byGoal = attemptsByGoal(attempts);
 const seen = new Set(attempts.map(e => e.familyId));
 return chapter.objectives.flatMap(({id}) => {
  const items = byGoal.get(id);
  if (!items) return [];
  const progress = goalEvidence(items);
  const {maintenanceAnchor} = progress;
  const exercises = chapter.exercises.filter(e => e.objectiveId === id);
  const select = (mode: 'control' | 'retention') => selectReviewExercise(exercises, mode, history, items, seen, progress, now);
  const review = scheduledObjectiveReview(id, items, history, chapter, progress, () => select('retention')?.canEarnCredit === true);
  if (!review) return [];
  return [{
   id,
   review,
   selection: select(maintenanceAnchor ? 'retention' : review.mode),
   failed: progress.eligible.at(-1) === progress.lastFailed && progress.lastFailed !== undefined,
   maintenanceAnchor,
   evidence: progress.eligible,
  }];
 });
}

function firstReview(chapterId:string,history:StudyEvidence[],chapter?:DeepChapter){
 const scheduled=[...attemptsByGoal(orderedAttempts(history,chapterId))].flatMap(([id,items])=>{
  const review=scheduledObjectiveReview(id,items,history,chapter);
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

function retentionChecks(
 exercises: DeepExercise[], history: StudyEvidence[], attempts: StudyEvidence[], seen: Set<string | undefined>, now: number,
) {
 const candidates = exercises.filter(item => item.mode === 'retention');
 const fresh = candidates.filter(item => !seen.has(item.familyId));
 if (fresh.length) {
  const latest = attempts.filter(e => e.mode === 'retention' && (e.novel || e.reassessment)).at(-1);
  const recovery = latest && (latest.status !== 'correct' || latest.assisted) && fresh.find(item => item.recovery);
  return {delayed: recovery || fresh[0]};
 }

 // Once the pool has been seen, rotate across distinct families after cooldown.
 const ordered = exercises.filter(item => item.mode !== 'practice' && seen.has(item.familyId))
  .map(item => ({item, available: familiarCheckAt(item, history)!}))
  .sort((a, b) => a.available - b.available);
 const delayed = ordered.find(e => e.item.mode === 'retention');
 const control = ordered.find(e => e.item.mode === 'control');
 return {
  delayed: delayed?.item ?? candidates.find(item => !item.recovery),
  warmup: control && delayed && control.available <= now && delayed.available <= now ? control.item : undefined,
 };
}

function selectReviewExercise(
 exercises: DeepExercise[], mode: 'control' | 'retention', history: StudyEvidence[],
 attempts: StudyEvidence[], seen: Set<string | undefined>, progress: ReturnType<typeof goalEvidence>, now: number,
) {
 const canEarnCredit = (item: DeepExercise) => {
  if (item.kind === 'explain' || (item.mode === 'retention' && !(now >= (progress.readyAt ?? Infinity)))) return false;
  const familiarAt = familiarCheckAt(item, history);
  if (familiarAt !== undefined) return now >= familiarAt;
  return !hasStudyHelp(history, item.id);
 };
 if (mode === 'retention') {
  const {delayed} = retentionChecks(exercises, history, attempts, seen, now);
  return delayed && {exercise: delayed, canEarnCredit: canEarnCredit(delayed)};
 }

 const controls = exercises.filter(item => item.mode === 'control');
 const creditable = controls.filter(canEarnCredit);
 const failed = progress.eligible.at(-1) === progress.lastFailed ? progress.lastFailed : undefined;
 const exercise = creditable.find(item => item.id === failed?.exerciseId) ?? creditable[0] ?? controls[0];
 return exercise && {exercise, canEarnCredit: creditable.length > 0};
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
