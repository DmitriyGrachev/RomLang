import {listeningAnswerKey, type ListeningKey} from './listening-answers.ts';
import {DEEP_VERSION,gradeDeepAnswer,studyIssueCategories,type DeepAnswerKey} from './deep-grading.ts';
import {contentReferenceError} from './content-reference.ts';
import {importAnswerKey, listeningEdition, productiveEdition, productiveHelp} from './editions.ts';
import {GRADING_RULES} from './grading-rules.ts';
import {writingRubric} from './deep-writing.ts';
import {currentPracticeRevision} from './practice-progress.ts';
import {isRetiredExercise} from './learner-path.ts';
import {SCHEDULE_POLICY} from './retention-schedule.ts';
import {DAY_MS, FAMILIAR_CHECK_DAYS} from './review-schedules.ts';
import type {DeepChapter,DeepExercise,StudyEvidence,StudyEvaluation} from './deep-types.ts';

type ExerciseKey = DeepAnswerKey & Pick<DeepExercise,
  'id' | 'objectiveId' | 'familyId' | 'mode' | 'practiceRevision' | 'sinceSchedulePolicy'>;
type RubricKey = {key: string};
export type StudyValidationChapter = {
  editionIndex?: DeepChapter['editionIndex'];
  id: string;
  exercises: ExerciseKey[];
  objectives: Pick<DeepChapter['objectives'][number],'id'|'skill'>[];
  listening: {questions: ListeningKey[]; transferQuestions: ListeningKey[]};
  writing: {rubric: RubricKey[]; transferRubric?: RubricKey[]};
  speaking: {rubric: RubricKey[]};
};

export function hasStudyHelpTarget(chapter: Pick<StudyValidationChapter, 'id' | 'exercises'>, targetId: string): boolean {
  return chapter.exercises.some(exercise => exercise.id === targetId) ||
    ['listen.main', 'listen.transfer', 'writing.main', 'writing.transfer', 'speaking', 'speaking.main', 'speaking.transfer']
      .some(suffix => targetId === `${chapter.id}.${suffix}`);
}

function readText(value:unknown,max:number,required=false){if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw new Error('Проверьте текст ответа');return value}
function submissionHelp(p: Record<string, unknown>, context: boolean | 'receipt' | 'import') {
 if (p.explicitHelp !== undefined && typeof p.explicitHelp !== 'boolean') throw new Error('Некорректная отметка помощи');
 // On a normalized receipt assisted may already include help inferred from incomplete history.
 if (context === true || ((context === 'receipt' || context === 'import') && p.explicitHelp !== undefined)) return p.explicitHelp;
 return p.assisted === true || p.explicitHelp === true;
}

export function validateStudyPayload(p:Record<string,unknown>,chapters:Map<string,StudyValidationChapter>,history:StudyEvidence[],at:string,transferPrompt:(id:string)=>string|undefined,contentError=contentReferenceError,context:boolean | 'receipt' | 'import'=false):Record<string,unknown>{
 const replay = context === true;
 const chapterId=readText(p.chapterId,100,true);const chapter=chapters.get(chapterId);if(!chapter)throw contentError(chapterId,'Неизвестная глава');
 const chapterVersion=p.chapterVersion===undefined?DEEP_VERSION:readText(p.chapterVersion,24,true);
 if(!/^\d+\.\d+\.\d+$/.test(chapterVersion))throw new Error('Некорректная версия главы');
 // Feedback resolves a stored submission. Other history lookups only inform new evidence.
 const prior=replay&&p.action!=='feedback'?[]:history.filter(e=>e.chapterId===chapterId);
 const scenario=p.scenario===undefined?'main':p.scenario;
 if(scenario!=='main'&&scenario!=='transfer')throw new Error('Неизвестная ситуация');
 const base={chapterId,chapterVersion,action:p.action,assisted:p.assisted===true,skill:'grammar'};
 // Queued events already normalized on the submitting device carry the course stamp.
 const queued = context === 'receipt' && p.courseVersion !== undefined && p.chapterVersion !== undefined;
 const editionFor = (skill: 'writing' | 'speaking', taskScenario: 'main' | 'transfer' = scenario) => {
   const current = productiveEdition(chapter, skill, taskScenario);
   if (!replay && context !== 'import' && !queued) return {edition: current};
   if (p.edition === undefined) return {};
   if (typeof p.edition !== 'number' || !Number.isInteger(p.edition) || p.edition < 1 || p.edition > current) {
     throw new Error('Неизвестная редакция задания');
   }
   return {edition: p.edition};
 };
 // The original scenarios had no edition stamp. Imports recheck their answers
 // with the archived questions. New submissions always use the live scenario.
 const listeningFields = (variant: 'main' | 'transfer'): {edition?: number; scriptEdition?: number} => {
   const index = listeningEdition(chapter, variant);
   if (!index) return {};
   const current = index.sameScript ? {edition: index.edition} : {edition: index.edition, scriptEdition: 2};
   if (!replay && !queued && context !== 'import') return current;
   if (!replay && typeof p.rules === 'number' && p.rules >= 6) return current;
   if (p.edition === undefined) return {};
   if (p.edition === 1) return {edition: 1};
   if (p.edition !== index.edition) throw new Error('Неизвестная редакция аудирования');
   return current;
 };
 const workFields = (skill: 'writing' | 'speaking') => {
   const stamp = editionFor(skill);
   const assisted = base.assisted || productiveHelp(chapter, prior, skill, scenario, {at, ...stamp});
   return {...stamp, assisted};
 };
 if(p.action==='view')return {...base,...(p.viewIntent==='reference'||p.viewIntent==='study'?{viewIntent:p.viewIntent}:{})};
 // Reading is an explicit learner acknowledgement. It is never an assessment.
 if(p.action==='read')return {...base,assisted:false,viewIntent:'study'};
 if(p.action==='draft'){
  if(p.skill!=='writing'&&p.skill!=='speaking')throw new Error('Неизвестный тип черновика');
  return {...base,answer:readText(p.answer,20000),scenario,skill:p.skill,...workFields(p.skill)};
 }
 if(p.action==='help'){
  const targetId=readText(p.targetId,150,true);
  if(!hasStudyHelpTarget(chapter,targetId))throw contentError(targetId,'Неизвестная подсказка');
  const [skill, taskScenario] = targetId.slice(chapterId.length + 1).split('.');
  const stamp = skill === 'writing' || skill === 'speaking'
    ? editionFor(skill, taskScenario === 'transfer' ? 'transfer' : 'main')
    : skill === 'listen' ? listeningFields(taskScenario === 'transfer' ? 'transfer' : 'main') : {};
  return {...base,targetId,assisted:true,...stamp};
 }
 if(p.action==='attempt'){
  const exercise=chapter.exercises.find(e=>e.id===p.exerciseId);if(!exercise){
   if(typeof p.exerciseId!=='string'||!p.exerciseId.trim()||p.exerciseId.length>150)throw new Error('Неизвестное задание этой главы');
   throw contentError(p.exerciseId,'Неизвестное задание этой главы');
  }
  if (p.intent !== undefined && p.intent !== 'training') throw new Error('Неизвестный режим попытки');
  const explicitHelp = submissionHelp(p, context);
  if (p.schedulePolicy !== undefined && p.schedulePolicy !== 1 && p.schedulePolicy !== 2
    && p.schedulePolicy !== 3 && p.schedulePolicy !== 4 && p.schedulePolicy !== SCHEDULE_POLICY) {
    throw new Error('Неизвестная версия расписания');
  }
  const answer=readText(p.answer,4000,true);
  // Only normalized offline attempts can refer to an earlier exercise on sync.
  // Keep the same stamp when saving the grade so review selects the matching text.
  const oldQueue = queued && (p.rules === undefined ||
    (typeof p.rules === 'number' && Number.isInteger(p.rules) && p.rules >= 2 && p.rules < GRADING_RULES));
  const useEdition = context === 'import' || oldQueue;
  const key = useEdition ? importAnswerKey(chapter, exercise, p.rules) : exercise;
  // Archived keys omit the exercise ID needed for level-specific grading.
  const result = replay ? {status:p.status,canonical:p.canonical}
    : key ? gradeDeepAnswer(answer, key.id ? key : {...key, id: exercise.id}, useEdition ? p.rules ?? null : undefined) : {status:'pending',canonical:''};
  const status=chapterVersion===DEEP_VERSION?result.status:'pending';
  const objective=chapter.objectives.find(o=>o.id===exercise.objectiveId);if(!objective)throw contentError(exercise.objectiveId,'Нет учебной цели задания');
  // An offline answer can reach the server after a later attempt or hint.
  const submittedAt = Date.parse(at);
  const contacts = exercise.mode === 'practice' ? prior : prior.filter(e => Date.parse(e.at) <= submittedAt);
  const targets = new Set(chapter.exercises.filter(item => item.familyId === exercise.familyId).map(item => item.id));
  for (const e of contacts) {
    if (e.familyId === exercise.familyId && e.exerciseId) targets.add(e.exerciseId);
  }
  const lastExposure = contacts.filter(e => e.action === 'attempt'
    ? e.familyId === exercise.familyId || targets.has(e.exerciseId!)
    : e.action === 'help' && targets.has(e.targetId!));
  // A familiar task can support a spaced recheck only after three weeks without seeing it.
  const reassessment = replay ? p.reassessment === true : exercise.mode !== 'practice' && lastExposure.length > 0
    && lastExposure.every(e => submittedAt - Date.parse(e.at) >= FAMILIAR_CHECK_DAYS * DAY_MS);
  // A backup may contain controls taken before the delayed pool grew. Only
  // exercises present in that catalog can carry its policy on import. Live
  // submissions and receipts always use the current pool, even from old tabs.
  let schedulePolicy = replay ? p.schedulePolicy : SCHEDULE_POLICY;
  if (context === 'import' && (p.schedulePolicy === 2 || p.schedulePolicy === 3 || p.schedulePolicy === 4)) {
    // The rules-4 snapshot predates the first pool expansion. Later additions
    // carry an explicit minimum policy independent of their grading keys.
    const introduced = exercise.sinceSchedulePolicy ?? (importAnswerKey(chapter, exercise, 4) === null ? 3 : 2);
    if (p.schedulePolicy >= introduced) schedulePolicy = p.schedulePolicy;
  }
  // Backups from the published v17 predate both stamps. Their key was
  // validated above against the published catalog. A live answer, including
  // one delivered from an old tab, is never eligible for this exception.
  const publishedImport = context === 'import' && p.rules === undefined && p.schedulePolicy === undefined
    && importAnswerKey(chapter, exercise, undefined) != null;
  // Before the withdrawal, importing a v17 backup stamped policy 4.
  // Keep that stamp through export and re-import. Marking it 5 would discard
  // completed practice and use the replacement pool for historical checks.
  if (publishedImport) schedulePolicy = 4;
  const training = p.intent === 'training'
    || (!replay && isRetiredExercise(exercise.id, Number(schedulePolicy)));
  let practiceRevision:number|undefined;
  if(exercise.mode==='practice'){
   const current=currentPracticeRevision(chapter);
   // Saved events already carry courseVersion. Older exports and offline queues
   // predate practiceRevision and must retain the series originally answered.
   // A few v17 chapters already contained second-series exercises. A
   // missing stamp cannot put those answers into a series before they existed.
   const revision=p.practiceRevision??(publishedImport?(exercise.practiceRevision??1):p.courseVersion===undefined?current:1);
   if(typeof revision!=='number'||!Number.isInteger(revision)||revision<1)throw new Error('Некорректная версия тренировки');
   if(revision>current)throw contentError(exercise.id,'Некорректная версия тренировки');
   if(revision<(exercise.practiceRevision??1))throw contentError(exercise.id,'Некорректная версия тренировки','constraint');
   if(current>1)practiceRevision=revision;
  }
  return {...base,answer,exerciseId:exercise.id,objectiveId:objective.id,familyId:exercise.familyId,mode:exercise.mode,skill:objective.skill,
   ...(useEdition ? {rules: p.rules} : {}),
   ...(practiceRevision===undefined?{}:{practiceRevision}),
   ...(schedulePolicy===undefined?{}:{schedulePolicy}),
   ...(explicitHelp===undefined?{}:{explicitHelp}),
   ...(training?{intent:'training'}:{}),
   ...((status==='correct'||status==='spelling')&&typeof result.canonical==='string'?{canonical:result.canonical}:{}),
   ...(p.studyIntent==='review'?{studyIntent:'review'}:{}),...(reassessment?{reassessment:true}:{}),
   assisted:p.assisted===true||(!replay&&explicitHelp===true)||(!reassessment&&contacts.some(e=>e.action==='help'&&e.targetId===exercise.id)),
   novel:replay&&typeof p.novel==='boolean'?p.novel:lastExposure.length===0,status};
 }
 if(p.action==='writing'||p.action==='speaking'){
  const answer=readText(p.answer,20000,true);const recordingId=p.recordingId===undefined?undefined:readText(p.recordingId,80,true);
  if(recordingId&&!/^[a-zA-Z0-9_-]+$/.test(recordingId))throw new Error('Некорректная запись');
  return {...base,answer,scenario,skill:p.action,...workFields(p.action),status:'submitted',...(recordingId?{recordingId}:{})};
 }
 if(p.action==='listening'){
  const explicitHelp = submissionHelp(p, context);
  const stamp = listeningFields(scenario);
  const old = (stamp.edition ?? 1) === 1 && listeningEdition(chapter, scenario)?.previousQuestions;
  const questions = old || (scenario === 'main' ? chapter.listening.questions : chapter.listening.transferQuestions);
  const sameEdition = (e: StudyEvidence) => (e.scriptEdition ?? 1) === (stamp.scriptEdition ?? 1);
  if(!Array.isArray(p.answers))throw new Error('Ответьте на все вопросы аудирования');
  if(p.answers.length!==questions.length)throw contentError(chapterId,'Ответьте на все вопросы аудирования','constraint');
  const answers=p.answers.map(a=>readText(a,1000,true));
  const score=replay?p.score:answers.reduce((n,a,i)=>n+(gradeDeepAnswer(a,listeningAnswerKey(questions[i])).status==='correct'?1:0),0);
  const targetId = `${chapterId}.listen.${scenario}`;
  const assisted = replay ? base.assisted : explicitHelp || prior.some(e =>
    e.action === 'help' && e.targetId === targetId && sameEdition(e) && Date.parse(e.at) <= Date.parse(at));
  const total = replay && typeof p.total === 'number' ? p.total : questions.length;
  const novel = replay && typeof p.novel === 'boolean' ? p.novel : !prior.some(e=>e.action==='listening'&&(e.scenario??'main')===scenario&&sameEdition(e));
  return {...base,...stamp,...((queued || context === 'import') && old ? {rules: p.rules} : {}),answers,answer:JSON.stringify(answers),scenario,skill:'listening',score,total,status:'submitted',
   ...(explicitHelp===undefined?{}:{explicitHelp}),assisted,mode:'synthetic',novel};
 }
 if(p.action==='feedback'){
  const targetId=readText(p.targetId,100,true);const target=prior.find(e=>e.id===targetId&&(e.action==='writing'||e.action==='speaking'));
  if(!target)throw new Error('Не найдена работа для обратной связи');
  const raw=p.evaluation as StudyEvaluation|undefined;
  if(!raw||!['self','teacher-reported'].includes(raw.source))throw new Error('Укажите источник оценки');
  const rubric=target.action==='writing'?writingRubric(chapter.writing,target.scenario??'main'):chapter.speaking.rubric;
  if(!raw.scores||typeof raw.scores!=='object'||Array.isArray(raw.scores))throw new Error('Нужны оценки по критериям');
  const scores:Record<string,number>={};
  for(const r of rubric){const n=raw.scores[r.key];if(!Number.isInteger(n)||n<0||n>4)throw contentError(chapterId,'Оценка каждого критерия — от 0 до 4','constraint');scores[r.key]=n;}
  if(raw.issues!==undefined&&(!Array.isArray(raw.issues)||raw.issues.length>12))throw new Error('Можно добавить до 12 разборов фрагментов');
  const issues=(raw.issues??[]).map(issue=>{if(!issue||!Object.hasOwn(studyIssueCategories,issue.category))throw new Error('Выбери тип ошибки');return {category:issue.category,fragment:readText(issue.fragment,2000,true),correction:readText(issue.correction,2000,true),why:readText(issue.why,3000,true)}});
  return {...base,targetId,skill:target.skill,status:'submitted',evaluation:{source:raw.source,scores,comment:readText(raw.comment,6000),issues}};
 }
 if(p.action==='review'){
  const answer=readText(p.answer,4000,true);
  if(p.objectiveId!==undefined){
   const objectiveId=readText(p.objectiveId,150,true);
   const prompt=transferPrompt(objectiveId);
   if(!chapter.objectives.some(o=>o.id===objectiveId)||!prompt)throw contentError(objectiveId,'Для этой цели нет отдельного письменного задания');
   return {...base,objectiveId,prompt,answer,skill:'writing',scenario:'transfer',status:'submitted'};
  }
  const targetId=p.targetId===undefined?undefined:readText(p.targetId,150,true);
  if(targetId&&!chapter.exercises.some(e=>e.id===targetId))throw contentError(targetId,'Неизвестное задание для разбора');
  return {...base,answer,status:'submitted',...(targetId?{targetId}:{})};
 }
 throw new Error('Неизвестное учебное действие');
}
