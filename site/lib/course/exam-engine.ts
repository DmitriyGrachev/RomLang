import {gradeDeepAnswer} from './deep-grading.ts';
import {contentReferenceError} from './content-reference.ts';
import {bucharestDay} from './daily-event.ts';
import {originalEventTime} from './event-clock.ts';
import type {ExamItem,ExamPaper,ExamPart,ExamProfile,ExamReview,ExamSession} from './exam-types.ts';
const fields=['communication','complexity','organization','accuracy'] as const;
export const examWritingCriteria=[{key:'communication',label:'Эффективность общения и выполнение задачи'},{key:'complexity',label:'Языковой диапазон'},{key:'organization',label:'Организация и связность'},{key:'accuracy',label:'Точность'}];
export const examSpeakingCriteria=[['interaction','Взаимодействие'],['production','Развёрнутый ответ']].flatMap(([section,title])=>[{key:section+'.communication',label:title+' · выполнение задачи'},{key:section+'.complexity',label:title+' · языковой диапазон'},{key:section+'.fluency',label:title+' · беглость и связность'},{key:section+'.accuracy',label:title+' · точность и понятность'}]);
function text(value:unknown,max=20000){if(typeof value!=='string'||value.length>max)throw new Error('Некорректный ответ');return value}
function id(value:unknown){const s=text(value,100);if(!/^[a-zA-Z0-9_.:-]+$/.test(s))throw new Error('Некорректный идентификатор');return s}
export function examRemaining(session:ExamSession,now=Date.now()){
 if(session.submittedAt||session.mode==='learning')return null;
 const minutes=session.profile.parts[session.partIndex]?.minutes??0;
 const elapsed = Math.max(0, now - Date.parse(session.partStartedAt));
 return Math.max(0, Math.ceil((minutes * 60_000 - elapsed) / 1000));
}
export function examActivePart(session:ExamSession){return session.profile.parts[session.partIndex]?.id}
function secondsUntilStart(session: ExamSession, now: number) {
 return Math.max(0, Math.ceil((Date.parse(session.partStartedAt) - now) / 1000));
}

export function examWaitSeconds(session: ExamSession, now: number) {
 if (session.submittedAt || session.mode !== 'timed') return 0;
 return secondsUntilStart(session, now);
}

function partDeadline(session: ExamSession) {
 return Date.parse(session.partStartedAt) + session.profile.parts[session.partIndex].minutes * 60_000;
}

export function examPartOpenedAt(session: ExamSession) {
 const previous = session.profile.parts[session.partIndex - 1]?.id;
 return Date.parse(previous ? session.results[previous]?.submittedAt ?? session.partStartedAt : session.startedAt);
}

// An offline submission can precede one or more already accepted edits.
// The journal's ordering clock, including any clamp, determines the cutoff.
function answerAtSubmission(session: ExamSession, item: string, cutoff: number) {
 const latest = session.answerAt?.[item];
 if (!latest || Date.parse(latest) <= cutoff) return session.answers[item];
 let best = -Infinity;
 let answer: string | undefined;
 for (const edit of session.priorAnswers?.[item] ?? []) {
  const at = Date.parse(edit.at);
  if (at <= cutoff && at >= best) {
   best = at;
   answer = edit.answer;
  }
 }
 return answer;
}

function followsKnownEdit(session: ExamSession, item: string, at: number) {
 const previous = session.answerAt?.[item];
 return at === examPartOpenedAt(session) || (previous && Date.parse(previous) + 1 === at)
  || session.priorAnswers?.[item]?.some(edit => Date.parse(edit.at) + 1 === at);
}
function itemsFor(paper:ExamPaper,part:ExamPart){return part==='writing'?paper.writing:part==='speaking'?paper.speaking:paper[part].flatMap(b=>b.items)}
// A session is rebuilt on the server and after offline replay. The same session
// seed must reproduce the displayed options while each new attempt gets its own order.
function arrangeChoices(paper:ExamPaper,sessionId:string){
 let state=2166136261;
 for(const char of sessionId)state=Math.imul(state^char.charCodeAt(0),16777619);
 function shuffle<T>(list:T[]):T[]{
  for(let i=list.length-1;i>0;i--){
   state=(Math.imul(state,1664525)+1013904223)>>>0;
   const j=Math.floor((state/4294967296)*(i+1));
   [list[i],list[j]]=[list[j],list[i]];
  }
  return list;
 }
 for(const block of [...paper.listening,...paper.reading,...paper.language]){
  const groups=new Map<number,typeof block.items>();
  for(const item of block.items){
   // A/B/C and A–H refer to named sources. Keep their labels in reading order.
   if(!item.choices||item.choices.every(c=>/^(?:[A-H]|Adevărat|Fals)$/.test(c)))continue;
   const size=item.choices.length;
   if(!groups.has(size))groups.set(size,[]);
   groups.get(size)!.push(item);
  }
  for(const [size,items] of groups){
   const offset=shuffle(Array.from({length:size},(_,i)=>i))[0];
   const positions=shuffle(items.map((_,i)=>(i+offset)%size));
   items.forEach((item,i)=>{
    const key=item.answers.find(answer=>item.choices!.includes(answer))!;
    const options=shuffle(item.choices!.filter(option=>option!==key));
    options.splice(positions[i],0,key);
    item.choices=options;
   });
  }
 }
}

export function requestedExamProfileVersion(payload: Record<string, unknown>): string | undefined {
  if (typeof payload.profileVersion === 'string') return payload.profileVersion;
  const profile = payload.profile;
  if (profile && typeof profile === 'object' && 'version' in profile) return String(profile.version);
}

function objectiveResult(items: ExamItem[], answers: Record<string, string>) {
 if (!items.length) return {correct: null, score: null};
 const correct = items.filter(item => gradeDeepAnswer(answers[item.id] ?? '', item).status === 'correct').length;
 return {correct, score: Math.round(correct / items.length * 20 * 10) / 10};
}

const exposurePolicy = 2;

function opensBefore(s: ExamSession, at: string, startId: string) {
 const diff = Date.parse(s.startedAt) - Date.parse(at);
 return diff < 0 || (diff === 0 && (s.startId ?? s.id) < startId);
}

export function validateExamPayload(p:Record<string,unknown>,papers:Map<string,ExamPaper>,profile:ExamProfile,sessions:Record<string,ExamSession>,at:string,profiles?:Map<string,ExamProfile>,contentError=contentReferenceError,context:boolean|'receipt'=false,eventId?:string):Record<string,unknown>{
 const action=text(p.action,30);const sessionId=id(p.sessionId);
 // Only trusted replay can carry forward an old policy, snapshot or grade.
 if (context === true && (action === 'start' || action === 'submit-part' || action === 'review' || action === 'help' || action === 'reveal' || action === 'answer')) {
  return structuredClone(p);
 }
 if (Object.hasOwn(p, 'exposurePolicy') && p.exposurePolicy !== exposurePolicy) {
  throw new Error('Неизвестная версия правил пробника');
 }
 if (Object.hasOwn(p, 'timerClamp') && (action !== 'submit-part' || p.timerClamp !== true)) {
  throw new Error('Некорректный признак автосдачи');
 }
 const timing = Object.hasOwn(p, 'deviceAt') ? {deviceAt: originalEventTime(at, p.deviceAt)} : {};
 if (timing.deviceAt) {
  const mode = action === 'start' ? p.mode : sessions[sessionId]?.mode;
  if (mode !== 'timed' || !['start', 'answer', 'submit-part'].includes(action) || p.timerClamp) {
   throw new Error('Некорректное время устройства');
  }
 }
 if(action==='start'){
  if(sessions[sessionId])throw new Error('Такая попытка уже существует');
  const paperId=id(p.paperId);const paperVersion=text(p.paperVersion,30);const paper=papers.get(paperId+'@'+paperVersion);if(!paper)throw contentError(paperId+'@'+paperVersion,'Версия пробника недоступна');
  if(p.mode!=='learning'&&p.mode!=='timed')throw new Error('Выбери режим пробника');
  const version=requestedExamProfileVersion(p)??paper.profileVersion??profile.version;
  const selectedProfile=version===profile.version?profile:profiles?.get(version);
  if (paper.profileVersion && version !== paper.profileVersion) {
   throw contentError(version, 'Вариант относится к другой версии профиля', selectedProfile ? 'constraint' : undefined);
  }
  if(!selectedProfile)throw contentError(version,'Версия профиля этого пробника недоступна для восстановления');
  // A device knows what it has seen. A receipt may arrive after a later repeat.
  const novel = p.novel !== false && !Object.values(sessions).some(s =>
   s.paper.id === paperId && (context !== 'receipt' || opensBefore(s, at, eventId ?? sessionId)));
  const snapshot=structuredClone(paper);
  if(paper.balancedChoices)arrangeChoices(snapshot,sessionId);
  return {action,sessionId,paperId,paperVersion,profileVersion:selectedProfile.version,paper:snapshot,profile:structuredClone(selectedProfile),mode:p.mode,novel,exposurePolicy,...timing};
 }
 const session=sessions[sessionId];if(!session)throw new Error('Сначала начни пробник');
 const part=examActivePart(session);const active=!session.submittedAt&&part;
 if(action==='review'){
  if(p.part!=='writing'&&p.part!=='speaking')throw new Error('Оценка доступна для письма и речи');
  const target=p.part;if(!session.results[target])throw new Error('Сначала заверши этот компонент');
  if(itemsFor(session.paper,target).some(t=>!session.results[target]?.answers[t.id]?.trim()))throw new Error('Для оценки нужны ответы или заметки по всем заданиям компонента');
  if(p.source!=='self'&&p.source!=='teacher-reported')throw new Error('Укажи источник оценки');
  const required=target==='writing'?session.paper.writing.flatMap(t=>fields.map(f=>t.id+'.'+f)):examSpeakingCriteria.map(c=>c.key);const maximum=2.5;
  const raw=p.scores;if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Заполни все критерии');
  const scores:Record<string,number>={};for(const key of required){const value=(raw as Record<string,unknown>)[key];if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>maximum||!Number.isInteger(value*2))throw new Error('Заполни все критерии с шагом 0,5');scores[key]=value}
  const reviewer=p.source==='teacher-reported'?text(p.reviewer??'',100).trim():'';
  return {action,sessionId,part:target,source:p.source,...(reviewer?{reviewer}:{}),scores,total:Object.values(scores).reduce((a,b)=>a+b,0),comment:text(p.comment??'',8000)};
 }
 // Disclosure is a fact about the entire attempt. Other devices can submit
 // any number of sections while its receipt is still in the offline queue.
 if (action === 'help' || action === 'reveal') {
  if (Date.parse(at) < Date.parse(session.startedAt)) throw new Error('Показ раньше начала пробника');
  return {action, sessionId, exposurePolicy};
 }
 if(!active)throw new Error('Попытка завершена. Ответы сохранены без изменений.');
 const deviceTime = Date.parse(timing.deviceAt ?? at);
 if (secondsUntilStart(session, deviceTime) > 0 || Date.parse(at) < Date.parse(session.startedAt)) {
  throw new Error('Время ответа раньше начала компонента');
 }
 if(action==='answer'){
  if(session.mode==='timed'&&examRemaining(session,deviceTime)===0)throw new Error('Время компонента закончилось. Заверши его, чтобы продолжить.');
  const itemId=id(p.itemId);if(!itemsFor(session.paper,part).some(i=>i.id===itemId))throw new Error('Это задание другого компонента');
  if (timing.deviceAt) {
   const ordered = Date.parse(at);
   // A reordered correction of the last in-time millisecond can arrive
   // first, exactly at the boundary. Beyond it require a recorded anchor.
   if (ordered > partDeadline(session) && !followsKnownEdit(session, itemId, ordered)) {
    throw new Error('Сдвиг времени ответа после срока не подтверждён');
   }
  }
  return {action,sessionId,itemId,answer:text(p.answer,part==='writing'||part==='speaking'?20000:2000),...timing};
 }
 if(action==='listen'){
  const blockId=id(p.blockId);if(part!=='listening'||!session.paper.listening.some(b=>b.id===blockId))throw new Error('Неизвестный аудиофрагмент');
  if(session.mode==='timed'&&(session.listens[blockId]??0)>=2)throw new Error('В этом учебном режиме доступны два воспроизведения');
  if(session.mode==='timed'&&examRemaining(session,Date.parse(at))===0)throw new Error('Время аудирования закончилось');
  return {action,sessionId,blockId};
 }
 if(action==='recording'){
  if(part!=='speaking')throw new Error('Запись относится к устному компоненту');return {action,sessionId,recordingId:id(p.recordingId)};
 }
 if(action==='submit-part'){
  if(p.part!==part)throw new Error('Компонент уже завершён или ещё не начат');
  const cutoff = Date.parse(at);
  const answers = Object.fromEntries(itemsFor(session.paper, part).map(i => [i.id, answerAtSubmission(session, i.id, cutoff) ?? '']));
  const items=part==='writing'||part==='speaking'?[]:session.paper[part].flatMap(b=>b.items);
  const {correct,score}=objectiveResult(items,answers);
  const deadline=partDeadline(session);
  const nextPartStartedAt=session.mode==='timed'?new Date(Math.min(deviceTime,deadline)).toISOString():at;
  if (p.timerClamp && (session.mode !== 'timed' || deviceTime < deadline)) throw new Error('Некорректный признак автосдачи');
  const unheard = part === 'listening' && session.paper.listening.some(block => {
   const first = session.firstListenAt?.[block.id];
   return !first || Date.parse(first) > cutoff;
  });
  return {action,sessionId,part,nextPartStartedAt,exposurePolicy,...timing,...(p.timerClamp?{timerClamp:true}:{}),result:{submittedAt:at,score,correct,total:items.length||null,secondsUsed:Math.max(0,Math.floor((Date.parse(nextPartStartedAt)-Date.parse(session.partStartedAt))/1000)),answers},unheard};
 }
 throw new Error('Неизвестное действие пробника');
}
function updateAssistance(session: ExamSession) {
 if (!session.firstRevealAt) return;
 // Old validators accepted help only while the attempt was open. A new
 // disclosure or completion instead uses the chronological cutoff.
 session.assisted = !!session.unheard || (!!session.legacyHelp && session.exposurePolicy === undefined)
  || !session.submittedAt || Date.parse(session.firstRevealAt) <= Date.parse(session.submittedAt);
}

export function applyExamEvent(sessions:Record<string,ExamSession>,event:{id:string;at:string;payload:Record<string,unknown>}){
 const p=event.payload;const key=String(p.sessionId);
 if(p.action==='start'){
  if(sessions[key])return;
  sessions[key]={id:key,paper:structuredClone(p.paper) as ExamPaper,profile:structuredClone(p.profile) as ExamProfile,mode:p.mode as ExamSession['mode'],startedAt:event.at,partIndex:0,partStartedAt:event.at,novel:p.novel===true,assisted:false,answers:{},listens:{},recordingIds:[],results:{},reviews:[]};
  if (typeof p.exposurePolicy === 'number') {
   sessions[key].exposurePolicy = p.exposurePolicy;
   sessions[key].startId = event.id;
  }
  if (typeof p.deviceAt === 'string') sessions[key].partStartedAt = p.deviceAt;
  return;
 }
 const s=sessions[key];if(!s)return;
 if(p.action==='answer'){
  const item = String(p.itemId);
  // A legacy receipt can include an accepted edit ordered after submission.
  // Only the policy of this particular part determines whether to ignore it.
  const closed = s.profile.parts.find(({id}) => s.results[id] && Object.hasOwn(s.results[id].answers, item));
  if (closed) {
   if (!s.frozenParts?.includes(closed.id)) s.answers[item] = String(p.answer);
   return;
  }
  const edits = s.answerAt ??= {};
  const latest = !edits[item] || Date.parse(event.at) >= Date.parse(edits[item]);
  if (edits[item]) {
   const history = s.priorAnswers ??= {};
   (history[item] ??= []).push(latest
    ? {at:edits[item], answer:s.answers[item]}
    : {at:event.at, answer:String(p.answer)});
  }
  if (latest) {
   edits[item] = event.at;
   s.answers[item] = String(p.answer);
  }
 }
 else if(p.action==='listen'){
  const block = String(p.blockId);
  s.listens[block] = (s.listens[block] ?? 0) + 1;
  if (s.results.listening) return;
  const first = s.firstListenAt ??= {};
  if (!first[block] || Date.parse(event.at) < Date.parse(first[block])) first[block] = event.at;
  if (!s.lastListenAt || Date.parse(event.at) > Date.parse(s.lastListenAt)) s.lastListenAt = event.at;
 }
 else if(p.action==='recording'){const recording=String(p.recordingId);if(!s.recordingIds.includes(recording))s.recordingIds.push(recording)}
 else if(p.action==='help' || p.action==='reveal'){
  // Preserve a separate reason only when both kinds of help occur. A later
  // submission receipt can move this disclosure outside the attempt.
  if (!s.firstRevealAt && s.assisted) s.unheard = true;
  if (p.action === 'help' && p.exposurePolicy === undefined) s.legacyHelp = true;
  if (typeof p.exposurePolicy === 'number') {
   s.revealPolicy = p.exposurePolicy;
   if (!s.firstPolicyRevealAt || Date.parse(event.at) < Date.parse(s.firstPolicyRevealAt)) s.firstPolicyRevealAt = event.at;
  }
  if (!s.lastRevealAt || Date.parse(event.at) > Date.parse(s.lastRevealAt)) s.lastRevealAt = event.at;
  if (!s.firstRevealAt || Date.parse(event.at) < Date.parse(s.firstRevealAt)) s.firstRevealAt = event.at;
  updateAssistance(s);
 }
 else if(p.action==='submit-part'){
  const part=p.part as ExamPart;if(s.results[part])return;
  const policy = p.exposurePolicy;
  const freeze = typeof policy === 'number';
  if (freeze) {
   s.exposurePolicy = policy;
   (s.frozenParts ??= []).push(part);
  }
  if (part === 'listening') {
   delete s.firstListenAt;
   delete s.lastListenAt;
  }
  s.results[part]=structuredClone(p.result) as NonNullable<ExamSession['results'][ExamPart]>;
  // An old timer receipt can sort after the first edit of the next section.
  if (s.answerAt) {
   for (const [item, answer] of Object.entries(s.results[part].answers)) {
    if (freeze && Date.parse(s.answerAt[item]) > Date.parse(event.at)) {
     if (answer || answerAtSubmission(s, item, Date.parse(event.at)) !== undefined) s.answers[item] = answer;
     else delete s.answers[item];
    }
    delete s.answerAt[item];
    delete s.priorAnswers?.[item];
   }
   if (!Object.keys(s.answerAt).length) delete s.answerAt;
   if (s.priorAnswers && !Object.keys(s.priorAnswers).length) delete s.priorAnswers;
  }
  if (p.unheard) {
   s.assisted = true;
   if (s.firstRevealAt) s.unheard = true;
  }
  s.partIndex++;s.partStartedAt=typeof p.nextPartStartedAt==='string'?p.nextPartStartedAt:event.at;if(s.partIndex>=s.profile.parts.length)s.submittedAt=event.at;
  if (s.submittedAt) {
   if (p.exposurePolicy === undefined) delete s.exposurePolicy;
   updateAssistance(s);
  }
 }else if(p.action==='review')s.reviews.push({id:event.id,at:event.at,part:p.part as ExamReview['part'],source:p.source as ExamReview['source'],...(p.reviewer?{reviewer:String(p.reviewer)}:{}),scores:p.scores as Record<string,number>,total:Number(p.total),comment:String(p.comment)});
}
// Exposure follows the material across modes, profiles and editions.
function openedPaperIds(sessions:ExamSession[]){
 return new Set(sessions.map(session=>session.paper.id));
}

export function examScores(session:ExamSession){
 const scores:Record<ExamPart,number|null>={listening:session.results.listening?.score??null,reading:session.results.reading?.score??null,language:session.results.language?.score??null,writing:null,speaking:null};
 const sources:Partial<Record<ExamPart,string>>={};
 const latest: Record<ExamReview['part'], Partial<Record<ExamReview['source'], ExamReview>>> = {
  writing: {}, speaking: {},
 };
 // Keep journal order within each source. A self-review can supply a provisional total only.
 for (const review of session.reviews) latest[review.part][review.source] = review;
 for (const part of ['writing','speaking'] as const) {
  const review = latest[part]['teacher-reported'] ?? latest[part].self;
  if (review) {
   scores[part] = review.total;
   sources[part] = review.source;
  }
 }
 const parts=session.profile.parts;
 const maximum=parts.reduce((n,p)=>n+p.points,0);
 const objective=parts.filter(p=>p.id!=='writing'&&p.id!=='speaking');
 const total=parts.every(p=>scores[p.id]!==null)?parts.reduce((n,p)=>n+(scores[p.id]??0),0):null;
 return {scores,sources,latest,total,maximum,objectiveTotal:objective.reduce((n,p)=>n+(scores[p.id]??0),0),objectiveMaximum:objective.reduce((n,p)=>n+p.points,0)};
}
// Openings compete by start time and event ID. A reveal at submission time
// precedes the submission. Neither comparison depends on server arrival order.
function firstOpenings(sessions: ExamSession[], profile?: ExamProfile) {
 const earliest = new Map<string, ExamSession>();
 const policyOpening = new Map<string, ExamSession>();
 const reveal = new Map<string, number>();
 const policyReveal = new Map<string, number>();
 const current = new Set<string>();
 for (const s of sessions) {
  const paper = s.paper.id;
  if ((s.exposurePolicy ?? 1) >= exposurePolicy || (s.revealPolicy ?? 1) >= exposurePolicy) current.add(paper);
  const prior = earliest.get(paper);
  if (!prior || opensBefore(s, prior.startedAt, prior.startId ?? prior.id)) earliest.set(paper, s);
  // Only stamped starts have a startId. A new submit on an old start
  // changes the completion policy, never the version of that opening.
  const priorPolicy = policyOpening.get(paper);
  if (s.startId && (!priorPolicy || opensBefore(s, priorPolicy.startedAt, priorPolicy.startId!))) policyOpening.set(paper, s);
  if (s.firstRevealAt) reveal.set(paper, Math.min(reveal.get(paper) ?? Infinity, Date.parse(s.firstRevealAt)));
  if (s.firstPolicyRevealAt) policyReveal.set(paper, Math.min(policyReveal.get(paper) ?? Infinity, Date.parse(s.firstPolicyRevealAt)));
 }
 const first = new Set([...earliest.values()].map(s => s.id));
 const independent = new Set<string>();
 const captions = new Map<string, string>();
 for (const s of sessions) {
  const legacy = !!s.submittedAt && (s.exposurePolicy ?? 1) < exposurePolicy;
  const candidate = s.novel && s.mode === 'timed' && !s.assisted && s.paper.kind === 'reserve';
  const opening = policyOpening.get(s.paper.id);
  const displaced = legacy ? !!opening && opensBefore(opening, s.startedAt, s.startId ?? s.id) : !first.has(s.id);
  const at = (legacy ? policyReveal : reveal).get(s.paper.id);
  const assisted = s.assisted || (current.has(s.paper.id) && at !== undefined && (!s.submittedAt || at <= Date.parse(s.submittedAt)));
  const historical = legacy && candidate && (displaced || assisted) && meetsTarget(s);
  let label = 'Знакомый вариант';
  if (first.has(s.id)) {
   label = s.novel ? 'Первое открытие' : 'Первое открытие в журнале · знакомый вариант';
   if (assisted) label += ' · с помощью';
  } else if (legacy && s.novel) {
   label = 'Новый вариант по прежним правилам';
   if (assisted) label += ' · с помощью';
  }
  if (historical) label = (first.has(s.id) ? label + ' · ' : '') + 'Исторический зачёт · вне текущего ориентира';
  captions.set(s.id, label);
  if (candidate && !displaced && !assisted && (!profile || s.profile.version === profile.version)) {
   independent.add(s.id);
  }
 }
 return {first, independent, captions};
}

function meetsTarget(s: ExamSession) {
  const result=examScores(s);
  return result.total!==null&&result.total>=s.profile.internalTarget.total&&s.profile.parts.every(p=>{
   const score=result.scores[p.id];
   return score!==null&&score>=s.profile.internalTarget.component&&
    (p.id!=='writing'&&p.id!=='speaking'||result.sources[p.id]==='teacher-reported');
  });
}
export function examReadiness(sessions:ExamSession[],profile?:ExamProfile){
 const openings = firstOpenings(sessions, profile);
 const eligible = sessions.filter(s => s.submittedAt && openings.independent.has(s.id) && meetsTarget(s));
 const dayOf=(s:ExamSession)=>bucharestDay(s.startedAt);
 const days=new Set(eligible.map(dayOf));
 const met=eligible.some((a,i)=>eligible.slice(i+1).some(b=>a.profile.version===b.profile.version&&a.paper.id!==b.paper.id&&dayOf(a)!==dayOf(b)));
 return {eligible,distinctDays:days.size,met,...openings};
}

// Late submission advances the next timer from the previous deadline.
// Only unsent, locked answers need a projection. Stored scores stay authoritative.
function writtenTargetWindow(session: ExamSession, now: number) {
 const {parts, internalTarget} = session.profile;
 let deadline = Date.parse(session.partStartedAt);
 let maximum = 0;
 let nextDeadline = Infinity;
 for (const [index, part] of parts.entries()) {
  const result = session.results[part.id];
  if (index >= session.partIndex) deadline += part.minutes * 60000;
  if (!result && deadline > now) nextDeadline = Math.min(nextDeadline, deadline);
  let points = part.points;
  if (result || now >= deadline) {
   if (part.id === 'writing') {
    const answers = result?.answers ?? session.answers;
    if (session.paper.writing.some(task => !answers[task.id]?.trim())) return null;
   } else if (part.id !== 'speaking') {
    const items = session.paper[part.id].flatMap(block => block.items);
    points = (result ?? objectiveResult(items, session.answers)).score ?? 0;
   }
  }
  if (points < internalTarget.component) return null;
  maximum += points;
 }
 return maximum >= internalTarget.total ? {nextDeadline} : null;
}

export function writtenReserveStatus(sessions: ExamSession[], papers: ExamPaper[], profile: ExamProfile, now = Date.now()) {
 const readiness = examReadiness(sessions, profile);
 const opened = openedPaperIds(sessions);
 const reserves = new Set(papers.filter(p => p.kind === 'reserve').map(p => p.id));
 const remaining = [...reserves].filter(id => !opened.has(id)).length;
 const pending: ExamSession[] = [];
 const impossible: ExamSession[] = [];
 let nextDeadline = Infinity;
 for (const session of sessions) {
  if (!readiness.independent.has(session.id)) continue;
  const window = writtenTargetWindow(session, now);
  if (!window) impossible.push(session);
  else if (!session.submittedAt) {
   pending.push(session);
   nextDeadline = Math.min(nextDeadline, window.nextDeadline);
  } else if (!examScores(session).latest.writing['teacher-reported']) pending.push(session);
 }
 return {opened, remaining, pending, impossible, refreshAfter: nextDeadline - now, ...readiness};
}
