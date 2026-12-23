import {gradeEndingAnswer,type EndingAnswerKey} from './ending-grading.ts';
import {contentReferenceError} from './content-reference.ts';
import {grade,scheduleReview} from './engine.ts';
import {DAY_MS,stillHelps,usesStudyDays} from './review-schedules.ts';
import {transferWritingRubric,type WritingCriteriaSchema} from './writing.ts';
import {courseVersion} from './version.ts';
import {bucharestDay, DAILY_MINUTES, dailyEventKey, dailyRetentionStart, dialogueActivityKey} from './daily-event.ts';
import {dialoguePayload} from './dialogue-ids.ts';
import {applyWorkbook, workbookPayload} from './workbook-record.ts';
import {followsExpiredTimer, MAX_CLOCK_SKEW} from './learning-event.ts';
import {GRADING_RULES} from './grading-rules.ts';
import {hasPhraseHelp,recordPhraseExposure,scheduleWordPractice,wordReviewKey} from './word-memory.ts';
import {validateStudyPayload,type StudyValidationChapter} from './study-validation.ts';
import {validateExamPayload,applyExamEvent} from './exam-engine.ts';
import type {ExamPaper,ExamProfile} from './exam-types.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {LearningEvent,Snapshot,ExerciseItem,Mission,WordRecallItem,WordReviewMode,WritingScenario,Grade} from './types.ts';
type ExerciseKey = Pick<ExerciseItem,'answers'|'strictSpelling'|'tag'|'skill'> & {choices?: readonly unknown[]};
type MissionPath = {variants: {nodes: {id: string; options: Pick<Mission['variants'][number]['nodes'][number]['options'][number],'good'|'next'>[]}[]}[]};

export type Catalog = {
  assertPreloaded?: (events: readonly LearningEvent[]) => void;
  pendingOnly?: true;
  contentError?: typeof contentReferenceError;
  examPapers?: Map<string, ExamPaper>;
  examProfile?: ExamProfile;
  examProfiles?: Map<string, ExamProfile>;
  studyChapters?: Map<string, StudyValidationChapter>;
  exercises: Map<string, ExerciseKey>;
  lessonIds: Set<string>;
  wordIds: Set<string>;
  missions: Map<string, MissionPath>;
  lessonExercises: Map<string, string[]>;
  productionCriteria?: Map<string, number>;
  wordRecall?: Map<string, Pick<WordRecallItem,'answers'>>;
  writingTasks?: Map<string, number | WritingCriteriaSchema>;
  checkpointIds?: Set<string>;
  endingCards?: Map<string, EndingAnswerKey>;
  transferPrompt?: (id: string) => string | undefined;
};

export type GradingCatalog = Catalog & Required<Pick<Catalog,'endingCards'|'transferPrompt'>>;
export class LazyCatalogReplayUnsupported extends Error {
  constructor() {
    super('Stored events require the full catalog. Use the server snapshot for pending validation.');
    this.name = 'LazyCatalogReplayUnsupported';
  }
}

export function emptySnapshot():Snapshot{return {exams:{},study:[],checkpointExposures:{},wordExposures:{},customCards:{},writing:{},events:[],attempts:{},wordAttempts:{},wordReviews:{},endingReviews:{},drafts:{},cursors:{},productions:{},completed:{},savedWords:[],wordContexts:{},notes:{},preferences:{minutes:75,level:'A1'},missions:{},realLife:{},xp:0,reviews:{},assistance:{}}}
function text(v:unknown,max=5000){if(typeof v!=='string'||v.length>max)throw new Error('Некорректный текст');return v}
function known(v:unknown,ids:Set<string>|Map<string,unknown>,label:string,error:typeof contentReferenceError){const s=text(v,100);if(!ids.has(s))throw error(s,`Неизвестное ${label}`);return s}
function knownWord(v: unknown, c: GradingCatalog, s: Snapshot) {
 const id = text(v, 100);
 if (!c.wordIds.has(id) && (!Object.hasOwn(s.customCards, id) || s.customCards[id].deleted)) {
  const error = id.startsWith('custom.') ? contentReferenceError : c.contentError ?? contentReferenceError;
  throw error(id, 'Неизвестное слово');
 }
 return id;
}
export function validateEvent(e:LearningEvent,c:GradingCatalog,s:Snapshot,context:boolean | 'receipt' | 'import'=false,contentRefreshed=false):LearningEvent{
 const replay = context === true;
 // A saved answer keeps the help window of its own rules.
 const helps = (shownAt: number | undefined) => {
  const now = Date.parse(e.at);
  if (!replay || usesStudyDays(e.payload?.rules)) return stillHelps(shownAt, now);
  return shownAt !== undefined && shownAt <= now && now - shownAt < DAY_MS;
 };
 if(replay&&c.pendingOnly)throw new LazyCatalogReplayUnsupported();
 if(!e||typeof e!=='object'||typeof e.id!=='string'||!/^[a-zA-Z0-9_.:-]{1,100}$/.test(e.id))throw new Error('Некорректный ID события');
 const limit = Date.now() + MAX_CLOCK_SKEW;
 if(!Number.isFinite(Date.parse(e.at))||(Date.parse(e.at)>limit&&!followsExpiredTimer(e,s.exams,limit)))throw new Error('Некорректная дата');
 const p=e.payload;if(!p||typeof p!=='object'||Array.isArray(p))throw new Error('Некорректное событие');
 c.assertPreloaded?.([e]);
 const contentError=c.contentError??contentReferenceError;
 let q:Record<string,unknown>={};
 switch(e.type){
 case 'study':q=validateStudyPayload(p,c.studyChapters??new Map(),s.study,e.at,c.transferPrompt,contentError,context);break;
 case 'exam':
  if(!c.examProfile)throw contentError('examProfile','Профиль экзамена недоступен');
  q=validateExamPayload(p,c.examPapers??new Map(),c.examProfile,s.exams,e.at,c.examProfiles,contentError,context==='import'?'receipt':context,e.id);
  break;
 case 'customCard':{
  const cardId=text(p.cardId,100);
  if(!/^custom\.[a-zA-Z0-9_.:-]+$/.test(cardId))throw new Error('Некорректный ID своей карточки');
  if(c.wordIds.has(cardId))throw contentError(cardId,'Некорректный ID своей карточки','constraint');
  if(p.action==='delete'){
   if(!s.customCards[cardId])throw new Error('Неизвестная своя карточка');
   q={action:'delete',cardId};
  }else if(p.action==='upsert'){
   const ro=text(p.ro,200).trim();const ru=text(p.ru,400).trim();const example=text(p.example??'',1000).trim();
   if(!ro||!ru)throw new Error('Заполните румынское слово и перевод');
   if((!s.customCards[cardId]||s.customCards[cardId].deleted)&&Object.values(s.customCards).filter(card=>!card.deleted).length>=1000)throw new Error('Можно добавить не более 1000 своих карточек');
   q={action:'upsert',cardId,ro,ru,example};
  }else throw new Error('Некорректное действие карточки');
  break;
 }
 case 'writing':{
  const taskId=known(p.taskId,c.writingTasks??new Map(),'письменное задание',contentError);
  if(p.action!=='draft'&&p.action!=='revision')throw new Error('Некорректное действие письма');
  const scenario=p.scenario??'main';
  if(scenario!=='main'&&scenario!=='transfer')throw new Error('Некорректная ситуация письма');
  const value=text(p.text,20000);
  const schema=c.writingTasks!.get(taskId)!;
  const count=typeof schema==='number'?(scenario==='main'?schema:transferWritingRubric.length):schema[scenario];
  if(!Array.isArray(p.criteria)||p.criteria.some(index=>!Number.isInteger(index)||index<0)||new Set(p.criteria).size!==p.criteria.length)throw new Error('Некорректные критерии письма');
  if(p.criteria.some(index=>index>=count))throw contentError(taskId,'Некорректные критерии письма','constraint');
  if(scenario==='main' && typeof schema!=='number' && schema.scaled && new Set(p.criteria.map(index=>Math.floor(index/3))).size!==p.criteria.length)throw contentError(taskId,'Выберите одну оценку для каждого критерия','constraint');
  if(typeof p.modelViewed!=='boolean')throw new Error('Некорректная отметка образца');
  if(p.action==='revision'&&!value.trim())throw new Error('Введите текст версии');
  q={taskId,scenario,action:p.action,text:value,criteria:[...p.criteria],modelViewed:p.modelViewed||s.writing[taskId]?.modelViewed===true};
  break;
 }
 case 'checkpointExposure':q={exerciseId:known(p.exerciseId,c.checkpointIds??new Set(),'контрольное задание',contentError)};break;
 case 'wordExposure':{
  const wordId=knownWord(p.wordId,c,s);
  if(p.mode!=='recognition'&&p.mode!=='recall')throw new Error('Некорректный режим показа слова');
  q={wordId,mode:p.mode};break;
 }
 case 'attempt':{const id=known(p.exerciseId,c.exercises,'задание',contentError);const answer=text(p.answer,2000);q={exerciseId:id,answer,assisted:p.assisted===true||s.assistance[id]===true||s.assistance[id.split('.e')[0]]===true,result:replay?p.result:grade(answer,c.exercises.get(id)!),tag:c.exercises.get(id)!.tag,skill:c.exercises.get(id)!.skill};break;}
 case 'assist':q={key:known(p.key,c.exercises.has(String(p.key))?c.exercises:c.lessonIds,'тема или задание',contentError)};break;
 case 'draft':q={key:known(p.key,c.exercises,'задание',contentError),text:text(p.text,2000)};break;
 case 'cursor':{const id=known(p.lessonId,c.lessonIds,'урок',contentError);const n=Number(p.index);if(!Number.isInteger(n)||n<0)throw new Error('Некорректный шаг');if(n>(c.lessonExercises.get(id)?.length??0)+2)throw contentError(id,'Некорректный шаг','constraint');q={lessonId:id,index:n};break;}
 case 'production': {
  const id = known(p.lessonId, c.lessonIds, 'урок', contentError);
  const value = text(p.text, 12000);
  const count = c.productionCriteria?.get(id) ?? 3;
  const criteria = Array.isArray(p.criteria)
   ? p.criteria.filter(x => Number.isInteger(x) && Number(x) >= 0)
   : [];
  if (c.pendingOnly && !contentRefreshed && criteria.some(x => x >= count)) {
   throw contentError(id, 'Некорректные критерии самостоятельной практики', 'constraint');
  }
  q = {lessonId: id, text: value, criteria: [...new Set(criteria.filter(x => x < count))],
   modelViewed: p.modelViewed === true || s.productions[id]?.modelViewed === true, spoken: p.spoken === true};
  break;
 }
 case 'finish':{
  const id=known(p.lessonId,c.lessonIds,'урок',contentError);
  const items=c.lessonExercises.get(id)??[];
  if(!items.length||!items.every(x=>s.attempts[x]?.length))throw contentError(id,'Сначала выполните все задания практики','constraint');
  if(id.startsWith('CHECK.')){
   const prod=s.productions[id];
   const message='Завершите самостоятельную практику и отметьте критерии';
   if(!prod||(!prod.spoken&&prod.text.trim().length<20))throw new Error(message);
   if(prod.criteria.length<(c.productionCriteria?.get(id)??3))throw contentError(id,message,'constraint');
  }
  q={lessonId:id};break;
 }
 case 'word':{
  const saved=p.saved===true;
  q={wordId:knownWord(p.wordId,c,s),saved};
  if(saved && p.context!==undefined){
   if(!p.context||typeof p.context!=='object'||Array.isArray(p.context))throw new Error('Проверьте пример карточки');
   const candidate=p.context as Record<string,unknown>;
   const ro=text(candidate.ro,1000).trim(), ru=text(candidate.ru,2000).trim();
   if(!ro)throw new Error('В примере нет текста');
   q.context={ro,ru};
  }
  break;
 }
 case 'endingReview':{
  const cardId=known(p.cardId,c.endingCards,'задание на окончания',contentError);
  const card=c.endingCards.get(cardId)!;
  const answer=text(p.answer,200).trim();
  if(!answer && p.assisted!==true)throw new Error('Введите форму или откройте ответ');
  const seen=s.endingReviews[cardId]?.lastHelpAt;
  q={cardId,answer,assisted:p.assisted===true||helps(seen),result:replay?p.result:gradeEndingAnswer(answer,card)};
  break;
 }
 case 'wordReview':{
  const wordId=knownWord(p.wordId,c,s);
  if(p.mode!=='recognition'&&p.mode!=='recall')throw new Error('Некорректный режим тренировки слова');
  const mode=p.mode;
  const assisted=p.assisted===true||(wordId.startsWith('phrase.A0.')
   ? !replay && hasPhraseHelp(s,wordId,mode,Date.parse(e.at),e.id)
   : helps(s.wordExposures[wordReviewKey(wordId,mode)]));
  if(mode==='recognition'){
   if(typeof p.recalled!=='boolean')throw new Error('Укажите, вспомнил ли слово');
   q={wordId,mode,recalled:p.recalled,answer:'',assisted,source:'self',result:{correct:p.recalled,spelling:false,canonical:''}};
  }else{
   const custom=s.customCards[wordId];
   const item=custom&&!custom.deleted?{answers:[custom.ro]}:c.wordRecall?.get(wordId);
   if(!item)throw contentError(wordId,'Для слова нет проверенного воспроизведения');
   const answer=text(p.answer,200);
   if(!answer.trim()&&!assisted)throw new Error('Введите ответ');
   q={wordId,mode,answer,assisted,source:'checked',result:replay?p.result:grade(answer,{...item,wordId})};
  }
  break;
 }
 case 'note':q={wordId:knownWord(p.wordId,c,s),text:text(p.text,5000)};break;
 case 'dialogue':
  q = dialoguePayload(p);
  break;
 case 'workbook':
  q = workbookPayload(p);
  break;
 case 'preference':{
  if (p.route !== undefined || p.dailyMinutes !== undefined) {
   const allowed = ['minutes', 'level', 'dailyTarget', 'route', 'dailyMinutes', 'courseVersion'];
   if (Object.keys(p).some(key => !allowed.includes(key))) throw new Error('Лишние данные в настройках');
   if (p.level !== undefined && typeof p.level !== 'string') throw new Error('Неизвестный уровень');
  }
  if(p.minutes!==undefined&&![60,75,90].includes(Number(p.minutes)))throw new Error('Некорректное время');
  if(p.level!==undefined&&!['A1','A2','B1','B2'].includes(String(p.level)))throw new Error('Неизвестный уровень');
  if(p.dailyTarget!==undefined&&((typeof p.dailyTarget!=='number'&&typeof p.dailyTarget!=='string')||![5,10,15].includes(Number(p.dailyTarget))))throw new Error('Выбери дневную цель: 5, 10 или 15 заданий');
  q={...(p.minutes!==undefined?{minutes:Number(p.minutes)}:{}),...(p.level!==undefined?{level:p.level}:{}),...(p.dailyTarget!==undefined?{dailyTarget:Number(p.dailyTarget)}:{})};
  if (p.route !== undefined) {
   if (p.route !== 'fast' && p.route !== 'full') throw new Error('Выбери быстрый путь или весь курс');
   q.route = p.route;
  }
  if (p.dailyMinutes !== undefined) {
   const dailyMinutes = DAILY_MINUTES.find(value => value === p.dailyMinutes);
   if (!dailyMinutes) throw new Error('Выбери от 5 до 90 минут в день');
   q.dailyMinutes = dailyMinutes;
  }
  break;
 }
 case 'mission':{
  const id=known(p.missionId,c.missions,'диалог',contentError);
  const v=Number(p.variant);const variant=c.missions.get(id)!.variants[v];
  if(!Array.isArray(p.choices)||p.choices.length>20||!Number.isInteger(v)||v<0)throw new Error('Некорректный диалог');
  if(!variant)throw contentError(id,'Некорректный диалог','constraint');
  let node=variant.nodes[0];let good=0;let done=false;
  for(const i of p.choices){
   if(!Number.isInteger(i)||i<0)throw new Error('Неверный шаг диалога');
   const option=node?.options[i];
   if(done||!option)throw contentError(id,'Неверный шаг диалога','constraint');
   if(option.good)good++;
   done=option.next==='done';
   if(!done){
    const next=variant.nodes.find(x=>x.id===option.next);
    if(!next)throw contentError(option.next,'Неверная ветка диалога');
    node=next;
   }
  }
  if(!done)throw contentError(id,'Диалог ещё не завершён','constraint');
  q={missionId:id,variant:v,choices:p.choices,good,total:p.choices.length,mode:p.mode==='guided'?'guided':'independent',assisted:p.mode==='guided'||p.assisted===true};break;
 }
 case 'realLife':q={missionId:known(p.missionId,c.missions,'диалог',contentError),text:text(p.text,3000)};break;
 case 'report':q={exerciseId:known(p.exerciseId,c.exercises,'задание',contentError),text:text(p.text,3000)};break;
 default:throw new Error('Неизвестный тип события');
 }
 if(e.type==='attempt'||e.type==='endingReview'||e.type==='wordReview'
  ||(e.type==='study'&&(q.action==='attempt'||q.action==='listening'))){
  // Imported old-edition study attempts already carry their original rules (possibly absent).
  if(replay){if(p.rules!==undefined)q.rules=p.rules}
  else if(!Object.hasOwn(q,'rules'))q.rules=GRADING_RULES;
  else if(q.rules===undefined)delete q.rules;
 }
 return {id:e.id,type:e.type,at:new Date(e.at).toISOString(),payload:{...q,courseVersion}};
}
export function createAccumulator(c:GradingCatalog,events:LearningEvent[]=[],initial?:{snapshot:Snapshot;xpItems:string[]},keepEvents=true){
 if(c.pendingOnly)throw new LazyCatalogReplayUnsupported();
 const s=initial?.snapshot??emptySnapshot();const seen=new Set(s.events.map(e=>e.id));const xpItems=new Set(initial?.xpItems);
 // Keep detailed timing for the last week of conversations. Older dates
 // still count towards days studied, even across gaps in the daily streak.
 const timedDays = new Set(Object.keys(s.dialogueActivity ?? {}).filter(day =>
  Object.keys(s.dialogueActivity![day]).length));
 let firstTimedDay = dailyRetentionStart([...timedDays].sort().at(-1) ?? '');
 function recordDialogueTime(item: {dialogueId: string; step: number; at: string}) {
  const day = bucharestDay(item.at);
  const key = dialogueActivityKey(item);
  if (!day || !key) return;
  const days = s.dialogueActivity ??= {};
  const steps = days[day] ??= {};
  if (firstTimedDay && day < firstTimedDay) return;
  if (!timedDays.has(day)) {
   const start = dailyRetentionStart(day);
   if (start && (!firstTimedDay || start > firstTimedDay)) {
    firstTimedDay = start;
    for (const old of timedDays) {
     if (old < start) {
      days[old] = {};
      timedDays.delete(old);
     }
    }
   }
   timedDays.add(day);
  }
  (steps[key] ??= []).push(Date.parse(item.at));
 }
 if (!s.dialogueActivity) {
  for (const item of Object.values(s.dialogues ?? {})) recordDialogueTime(item);
 }
 // Keep retries independently of the card's latest scheduling state.
 const recordEndingTime = timeRecorder('endingActivity');
 const recordWorkbookTime = timeRecorder('workbookActivity');
 function timeRecorder(field: 'endingActivity' | 'workbookActivity') {
  const timed = new Set(Object.keys(s[field] ?? {}).filter(day => s[field]![day].length));
  const boundary = (day: string) => {
   const start = dailyRetentionStart(day);
   return start ? Date.parse(start) : -Infinity;
  };
  let first = Math.max(-Infinity, ...Array.from(timed, boundary));
  return (at: string) => {
   const day = bucharestDay(at);
   if (!day) return;
   const days = s[field] ??= {};
   const times = days[day] ??= [];
   if (!timed.has(day)) {
    if (Date.parse(day) < first) return;
    const start = boundary(day);
    if (start > first) {
     first = start;
     for (const old of timed) {
      if (Date.parse(old) < first) {
       days[old] = [];
       timed.delete(old);
      }
     }
    }
    timed.add(day);
   }
   times.push(Date.parse(at));
  };
 }
 if (!s.endingActivity) {
  for (const review of Object.values(s.endingReviews)) recordEndingTime(review.lastAt);
 }
 const append=(e:LearningEvent)=>{if(keepEvents&&seen.has(e.id))return;const p=e.payload;
 switch(e.type){
 case 'study':s.study.push({...p,id:e.id,at:e.at} as StudyEvidence);break;
 case 'exam':applyExamEvent(s.exams,e);break;
 case 'customCard':{
  const id=String(p.cardId);const prior=s.customCards[id];
  if(p.action==='delete'){if(prior)s.customCards[id]={...prior,deleted:true};break;}
  const ro=String(p.ro);const ru=String(p.ru);
  if(prior&&(prior.ro!==ro||prior.ru!==ru)){
   delete s.wordExposures[wordReviewKey(id,'recognition')];delete s.wordExposures[wordReviewKey(id,'recall')];
   delete s.wordAttempts[id];delete s.wordReviews[wordReviewKey(id,'recognition')];delete s.wordReviews[wordReviewKey(id,'recall')];
  }
  s.customCards[id]={id,ro,ru,example:String(p.example??''),deleted:false};break;
 }
 case 'writing':{
  const id=String(p.taskId);const prior=s.writing[id];const modelViewed=p.modelViewed===true||prior?.modelViewed===true;
  const scenario:WritingScenario=p.scenario==='transfer'?'transfer':'main';
  const latest={text:String(p.text),criteria:[...(p.criteria as number[])],modelViewed,scenario};
  const revisions=p.action==='revision'?[...(prior?.revisions??[]),{id:e.id,at:e.at,...latest}].slice(-30):prior?.revisions??[];
  s.writing[id]={...latest,drafts:{...prior?.drafts,[scenario]:{text:latest.text,criteria:latest.criteria}},revisions};break;
 }
 case 'attempt':{const id=String(p.exerciseId);const item=c.exercises.get(id);if(!item)break;const result=(p.result&&typeof p.result==='object'?p.result:grade(String(p.answer),item)) as ReturnType<typeof grade>;const attempts=s.attempts[id]??[];attempts.push({exerciseId:id,answer:String(p.answer),correct:result.correct,spelling:result.spelling,assisted:p.assisted===true,at:e.at,tag:String(p.tag||item.tag),skill:String(p.skill||item.skill)});s.attempts[id]=attempts;s.drafts[id]=String(p.answer);if(result.correct&&!xpItems.has(id)){s.xp+=5;xpItems.add(id)}const prior=s.reviews[id];s.reviews[id]=scheduleReview(prior?.streak??0,result.correct,e.at);break;}
 case 'checkpointExposure':s.checkpointExposures[String(p.exerciseId)]=e.at;break;
 case 'wordExposure':{
  const wordId=String(p.wordId);
  if(wordId.startsWith('phrase.A0.'))recordPhraseExposure(s,wordId,e);
  else {
   const key=wordReviewKey(wordId,p.mode as WordReviewMode);
   s.wordExposures[key]=Math.max(s.wordExposures[key]??0,Date.parse(e.at));
  }
  break;
 }
 case 'assist':s.assistance[String(p.key)]=true;break;
 case 'draft':s.drafts[String(p.key)]=String(p.text);break;
 case 'cursor':s.cursors[String(p.lessonId)]=Number(p.index);break;
 case 'production':{const id=String(p.lessonId);s.productions[id]={text:String(p.text),criteria:p.criteria as number[],modelViewed:p.modelViewed===true||s.productions[id]?.modelViewed===true,spoken:p.spoken===true} as Snapshot['productions'][string];break;}
 case 'finish':{const id=String(p.lessonId);if(!s.completed[id]){s.completed[id]=e.at;s.xp+=20}break;}
 case 'word':{
  const id=String(p.wordId);s.savedWords=s.savedWords.filter(x=>x!==id);
  if(p.saved){
   s.savedWords.push(id);
   if(p.context && typeof p.context==='object'){
    const context=p.context as {ro:string;ru:string};
    if(typeof context.ro==='string'&&typeof context.ru==='string')s.wordContexts[id]={ro:context.ro,ru:context.ru};
   }
  }
  break;
 }
 case 'endingReview':{
  // Full legacy snapshots already retain each timestamp in events. Keep their
  // serialized shape unchanged. Compacted histories need the timing index.
  const indexTime = !keepEvents || p.rules !== undefined || s.endingActivity !== undefined;
  if (indexTime && dailyEventKey(e)) recordEndingTime(e.at);
  const id=String(p.cardId);
  const card=c.endingCards.get(id);
  if(!card)break;
  if (indexTime) s.endingActivity ??= {};
  const result=(p.result as Grade|undefined)??gradeEndingAnswer(String(p.answer??''),card);
  const prior=s.endingReviews[id];
  const next=scheduleWordPractice(prior,result.correct,p.assisted===true,e.at,usesStudyDays(p.rules));
  const lastHelpAt=result.correct?prior?.lastHelpAt:Math.max(prior?.lastHelpAt??0,Date.parse(e.at));
  s.endingReviews[id]={...next,lastHelpAt};break;
 }
 case 'wordReview':{
  const wordId=String(p.wordId);const mode=p.mode as WordReviewMode;
  if(mode!=='recognition'&&mode!=='recall')break;
  const answer=typeof p.answer==='string'?p.answer:'';
  const stored=p.result&&typeof p.result==='object'?p.result as Grade:undefined;
  const custom=s.customCards[wordId];
  // Replay keeps the server-validated grade so later grading changes never rewrite history.
  // A custom-card grade is reused only if it was computed against the card's current text: an
  // offline edit can replay before an answer given to the old text (grade canonical === custom.ro).
  const regrade=()=>mode==='recall'&&custom?grade(answer,{answers:[custom.ro]}):mode==='recall'&&c.wordRecall?.has(wordId)?grade(answer,{...c.wordRecall.get(wordId)!,wordId}):{correct:p.recalled===true,spelling:false,canonical:''};
  const result=stored&&!(mode==='recall'&&custom&&stored.canonical!==custom.ro)?stored:regrade();
  const assisted=p.assisted===true;
  const attempt={wordId,mode,answer,correct:result.correct,spelling:result.spelling,canonical:result.canonical,assisted,source:mode==='recall'?'checked' as const:'self' as const,at:e.at};
  (s.wordAttempts[wordId]??=[]).push(attempt);
  const key=wordReviewKey(wordId,mode);
  s.wordReviews[key]=scheduleWordPractice(s.wordReviews[key],result.correct,assisted,e.at,usesStudyDays(p.rules));
  break;
 }
 case 'note':s.notes[String(p.wordId)]=String(p.text);break;
 case 'dialogue': {
  const entry = dialoguePayload(p);
  recordDialogueTime({...entry, at: e.at});
  s.dialogues ??= {};
  const previous = s.dialogues[entry.dialogueId];
  // Pending events may predate the server snapshot. Journal order breaks ties.
  const latest = !previous || Date.parse(previous.at) <= Date.parse(e.at)
   ? {...entry, at: e.at} : previous;
  let completedAt = previous?.completedAt ?? (previous?.step === 4 && previous.ok ? previous.at : undefined);
  if (entry.step === 4 && entry.ok && (!completedAt || Date.parse(e.at) < Date.parse(completedAt))) {
   completedAt = e.at;
  }
  s.dialogues[entry.dialogueId] = completedAt ? {...latest, completedAt} : latest;
  break;
 }
 case 'workbook': {
  const entry = workbookPayload(p);
  recordWorkbookTime(e.at);
  const lessons = s.workbook ??= {};
  lessons[entry.lessonId] = applyWorkbook(lessons[entry.lessonId], entry, e.at);
  break;
 }
 case 'preference':s.preferences={...s.preferences,...p} as Snapshot['preferences'];break;
 case 'mission':{if(Number(p.good)===0)break;const id=String(p.missionId)+'.'+p.variant;if(!s.missions[id])s.xp+=15;s.missions[id]={at:e.at,good:Number(p.good),total:Number(p.total),variant:Number(p.variant),mode:String(p.mode||'independent'),assisted:p.assisted===true};break;}
 case 'realLife':s.realLife[String(p.missionId)]=String(p.text);break;
 }
 if(keepEvents){seen.add(e.id);s.events.push(e)}
 };
 events.forEach(append);return {snapshot:s,append,xpItems};
}
export function reduceEvents(events:LearningEvent[],c:GradingCatalog):Snapshot{return createAccumulator(c,events).snapshot}

