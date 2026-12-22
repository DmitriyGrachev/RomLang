import {emptySnapshot,reduceEvents,validateEvent,createAccumulator,withGradingData} from './records.ts';
import type {Catalog} from './records.ts';
import type {LearningEvent,Snapshot} from './types.ts';
import {recoveryEventLimit, type RecoveryStore, type LearningConflict} from './recovery.ts';
import type {LearningEnvelope,OrderKey} from './learning-state.ts';
import {newLearningEvent} from './learning-event.ts';
import {examRemaining} from './exam-engine.ts';
import {validateIncomingEvent} from './learning-errors.ts';

export type SyncState={snapshot:Snapshot;hasSnapshot:boolean;hasServerSnapshot?:boolean;derived?:LearningEnvelope['derived'];watermark?:OrderKey|null;provisional?:boolean;status:'loading'|'saved'|'saving'|'error'|'signin';error:string;hasPending:boolean;pendingEventIds?:ReadonlySet<string>;pendingWorkbook?:number;recoveryWarning:string;conflicts:LearningConflict[]};
export type Transport={importBatch?:(events:LearningEvent[])=>Promise<unknown>;load:()=>Promise<LearningEvent[]>;save:(events:LearningEvent[])=>Promise<LearningEvent[]>};
export function selectLearningBatch(pending:LearningEvent[],maximum=100,byteLimit=4_800_000){
 const batch:LearningEvent[]=[];const encoder=new TextEncoder();let bytes=14;
 for(const event of pending.slice(0,maximum)){const size=encoder.encode(JSON.stringify(event)).byteLength+1;if(bytes+size>byteLimit){if(!batch.length)throw new Error('Учебная запись слишком большая для сохранения');break}batch.push(event);bytes+=size}return batch;
}

function isStudyHelp(event: LearningEvent) {
  return event.type === 'study' && event.payload.action === 'help';
}

// TODO(lazy): Keep the full catalog for v1 projection, recovery, reconciliation and restore.
// When offline migration drops full-catalog replay, keep the outbox and wait for the server envelope.
export function createLearningSync(transport:Transport,catalog:Catalog,recovery?:RecoveryStore,recoverV2Pending?:()=>Promise<LearningEvent[]>){
 let confirmed:LearningEvent[]=[];let pending:LearningEvent[]=[];let ready=false;let task:Promise<void>|null=null;let refreshWanted=false;
 let conflicts:LearningConflict[]=[];
 let loadedV2=false;let rollbackWarning='';const recoveredIds=new Set<string>();
 let timer:ReturnType<typeof setTimeout>|undefined;let sending=new Set<string>();let hydrated=false;let locked=false;let recoveryBlocked=false;let recoveryWarning='';
 let hasSnapshot = false;
 let hasServerSnapshot = false;
 let lastHelpId: string | undefined;
 let copiedHelpIds = new Set<string>();
 const rememberCopy = () => {
  copiedHelpIds = new Set(pending.filter(isStudyHelp).map(event => event.id));
 };
 let state:SyncState={snapshot:emptySnapshot(),hasSnapshot,hasServerSnapshot:false,status:'loading',error:'',hasPending:false,recoveryWarning:'',conflicts:[]};const listeners=new Set<()=>void>();
 const persist=()=>{
  if(!recovery||!hydrated||locked||recoveryBlocked)return;
  try {
   if (confirmed.length + pending.length > recoveryEventLimit) throw new Error('Слишком много записей для восстановления');
   recovery.write({confirmed,pending,conflicts});
   rememberCopy();
   recoveryWarning='';
  } catch {recoveryWarning='Локальная копия восстановления недоступна. Несохранённые ответы остаются в этой вкладке: дождись связи с сервером или экспортируй прогресс.'}
 };
 const publish=(status:SyncState['status']=state.status,error=state.error)=>{
  persist();state={snapshot:reduceEvents([...confirmed,...pending],catalog),hasSnapshot,hasServerSnapshot,status,error,hasPending:pending.length>0,pendingEventIds:new Set(pending.map(event=>event.id)),pendingWorkbook:pending.filter(event=>event.type==='workbook').length,recoveryWarning:recoveryWarning||rollbackWarning,conflicts};listeners.forEach(f=>f());
 };
 const hydrate=()=>{
  if(hydrated)return;hydrated=true;if(!recovery)return;
  try{
   const cached=recovery.read();if(!cached)return;
   const accumulator=createAccumulator(catalog,cached.confirmed);const seen=new Set(cached.confirmed.map(e=>e.id));const restored:LearningEvent[]=[];
   for(const raw of cached.pending){if(seen.has(raw.id))continue;const event=validateEvent(raw,catalog,accumulator.snapshot,'receipt');restored.push(event);seen.add(event.id);accumulator.append(event)}
   confirmed=cached.confirmed;pending=restored;conflicts=cached.conflicts??[];
   rememberCopy();
   hasSnapshot = confirmed.length > 0;
  }catch{recoveryBlocked=true;recoveryWarning='Не удалось прочитать локальную копию восстановления. Она оставлена без изменений; история загружается с сервера. Новые несохранённые ответы остаются в этой вкладке до подтверждения.'}
 };
 const reconcilePending=()=>{
  const accumulator=createAccumulator(catalog,confirmed);const seen=new Set(confirmed.map(e=>e.id));const accepted:LearningEvent[]=[];
  for(const raw of pending){if(seen.has(raw.id))continue;try{const event=validateEvent(raw,catalog,accumulator.snapshot,'receipt');accepted.push(event);seen.add(event.id);accumulator.append(event)}catch(e){if(!conflicts.some(c=>c.event.id===raw.id))conflicts=[...conflicts,{event:raw,reason:e instanceof Error?e.message:'Запись конфликтует с сохранённой историей'}]}}
  pending=accepted;
 };
 const run=():Promise<void>=>{
  if(timer){clearTimeout(timer);timer=undefined}if(locked)return Promise.resolve();if(task)return task;
  hydrate();
  task=(async()=>{
   try{
    if(recoverV2Pending&&!loadedV2){
     try{
      const seen=new Set([...confirmed,...pending].map(event=>event.id));
      for(const event of await recoverV2Pending()){
       recoveredIds.add(event.id);
       if(!seen.has(event.id)){pending.push(event);seen.add(event.id)}
      }
      loadedV2=true;rollbackWarning='';
     }catch{rollbackWarning='Не удалось прочитать ожидающие ответы из локальной копии новой версии.'}
    }
    do{
     if(!ready||refreshWanted){
      refreshWanted=false;publish(!ready&&state.status==='loading'&&!pending.length?'loading':'saving','');
      confirmed=await transport.load();if(locked)return;ready=true;
      hasSnapshot = true;
      hasServerSnapshot = true;
      reconcilePending();publish('saving','');
     }
     while(pending.length){
      publish('saving','');const batch=selectLearningBatch(pending);sending=new Set(batch.map(e=>e.id));
      try {
       const server = await transport.save(batch);
       if (locked) return;
       confirmed = server;
       const missingHelp = new Set(batch.filter(isStudyHelp).map(event => event.id));
       if (missingHelp.size) for (const event of server) missingHelp.delete(event.id);
       pending = pending.filter(event => !sending.has(event.id) || missingHelp.has(event.id));
       if (missingHelp.size) throw new Error('Сервер не подтвердил подсказку. Попробуй ещё раз.');
       publish('saving', '');
      } catch (problem) {
       const error = problem as Error & {status?: number; code?: string; eventId?: string};
       const rejected = batch.find(event => event.id === error?.eventId
         && (event.type === 'wordReview' || event.type === 'wordExposure' || event.type === 'endingReview'));
       if (error?.status !== 400 || error.code !== 'invalid_event' || !rejected) throw problem;
       conflicts = [...conflicts, {event: rejected, reason: error.message}];
       pending = pending.filter(event => event.id !== rejected.id);
       publish('saving', '');
      } finally {
       sending.clear();
      }
     }
    }while(refreshWanted);
    publish('saved','');
   }catch(e){
    const err=e as Error&{status?:number;code?:string};
    if (err.code === 'ACCOUNT_CHANGED' || err.status === 401) {
     hasSnapshot = false;
     hasServerSnapshot = false;
    }
    if(err.code==='ACCOUNT_CHANGED'||(err.status===401&&recovery)){
     // Keep the old account's disk copy, but never display or send it under a new identity.
     locked=true;if(recovery){confirmed=[];pending=[];conflicts=[]}ready=false;refreshWanted=false;
     publish('signin','Аккаунт изменился или вход завершён. Перезагрузи страницу; несохранённая копия привязана к прежнему аккаунту.');
    }else{ready=false;publish(err.status===401?'signin':'error',err.message||'Не удалось сохранить. Не закрывай вкладку до подтверждения.')}
   }
  })().finally(()=>{task=null});
  return task;
 };
 const send=(type:LearningEvent['type'],payload:LearningEvent['payload'])=>sendPrepared(newLearningEvent(type,payload));
 const enqueue=(prepared:LearningEvent)=>{
  if(locked)throw new Error('Перезагрузи страницу: эта вкладка привязана к прежнему аккаунту.');
  const e=validateIncomingEvent(prepared,withGradingData(catalog),state.snapshot);
  const queued=pending.find(event=>event.id===e.id);
  if(queued){void run();return queued}
  const saved=confirmed.find(event=>event.id===e.id);
  if(saved)return saved;
  const key=coalesceLearningEvent(e,state.snapshot);if(key)pending=pending.filter(old=>recoveredIds.has(old.id)||sending.has(old.id)||coalesceLearningEvent(old)!==key);pending.push(e);
  publish(state.status==='signin'?'signin':'saving',state.status==='signin'?state.error:'');
  if(key){if(timer)clearTimeout(timer);timer=setTimeout(()=>void run(),450)}else void run();return e;
 };
 const sendPrepared = (prepared: LearningEvent) => {
  const event = enqueue(prepared);
  lastHelpId = isStudyHelp(event) ? event.id : undefined;
  return event;
 };
 const whenQueued = async () => {
  // Экраны вызывают whenQueued сразу после отправки. Следующая отправка
  // не должна подменить ID, пока ждём подтверждения этой подсказки.
  const id = lastHelpId;
  if (locked) return false;
  // У гостя нет ни хранилища аккаунта, ни серверной истории.
  if (!id || (!recovery && !hasServerSnapshot)) return true;
  const durable = () => !locked && (state.pendingEventIds?.has(id)
   ? copiedHelpIds.has(id)
   : confirmed.some(event => event.id === id));
  if (durable()) return true;
  const inFlight = task;
  if (!inFlight) return false;
  // Не ждём завершения чужих пачек, если этот ID уже сохранён.
  return new Promise<boolean>(resolve => {
   const check = () => {
    if (durable()) {
     listeners.delete(check);
     resolve(true);
    }
   };
   listeners.add(check);
   const finish = () => {
    if (listeners.delete(check)) resolve(durable());
   };
   void inFlight.then(finish, finish);
  });
 };
 return {
  getState:()=>state,subscribe:(f:()=>void)=>{listeners.add(f);return()=>{listeners.delete(f)}},initialize:()=>run(),retry:()=>run(),send,sendPrepared,whenQueued,
  refresh:()=>{if(locked||!ready||pending.length)return Promise.resolve();refreshWanted=true;return run()},
  restore:async(events:unknown[])=>{
   if(events.length>100000)throw new Error('В файле больше 100 000 записей');await run();if(state.status!=='saved')throw new Error(state.error);
   const seen=new Set(confirmed.map(e=>e.id));const fresh:LearningEvent[]=[];const accumulator=createAccumulator(catalog,confirmed);
   for(const raw of events){const source=raw as LearningEvent;if(seen.has(source?.id))continue;const e=validateEvent(source,catalog,accumulator.snapshot,'import');fresh.push(e);seen.add(e.id);accumulator.append(e)}
   // A live POST always stamps the current task. Authenticated v1 restores use the import endpoint too.
   if(transport.importBatch){
    try {
     for(let i=0;i<fresh.length;){
      const batch=selectLearningBatch(fresh.slice(i,i+5000),5000);
      await transport.importBatch(batch);
      i+=batch.length;
     }
    } finally {refreshWanted=true;await run()}
    if(state.status!=='saved')throw new Error(state.error);
    return;
   }
   pending.push(...fresh);publish('saving','');await run();if(state.status!=='saved')throw new Error(state.error);
  },
 };
}

export function coalesceLearningEvent(e:LearningEvent, snapshot?: Snapshot) {
 const p=e.payload;
 if (e.type === 'exam' && p.action === 'answer') {
  // At the deadline the server may need the preceding edit to verify this shift.
  const session = snapshot?.exams[String(p.sessionId)];
  if (p.deviceAt && session && examRemaining(session, Date.parse(e.at)) === 0) return null;
  return 'exam-answer:'+p.sessionId+':'+p.itemId;
 }
 if(e.type==='study'&&p.action==='draft')return 'study-draft:'+p.chapterId+':'+p.skill+':'+p.scenario;
 if(e.type==='writing'&&p.action==='draft')return 'writing:'+p.taskId+':'+(p.scenario??'main');
 if(e.type==='draft')return 'draft:'+p.key;
 if(e.type==='production')return 'production:'+p.lessonId;
 if(e.type==='note')return 'note:'+p.wordId;
 if(e.type==='cursor')return 'cursor:'+p.lessonId;
 if(e.type==='preference')return 'preference:'+Object.keys(p).sort().join(',');
 return null;
}

// v1 has no receipt endpoint, so its snapshot answers receipt lookups. Ids the snapshot (including the
// account's recovery copy) holds are known at any time, so a round can resume offline. Reporting an id
// *absent* is authoritative only after a successful server load: before that it would look lost and invite
// a second attempt, so the lookup fails and the caller keeps the id and offers a retry.
export function settledSnapshotReceipts(state: Pick<SyncState, 'status' | 'snapshot'>, ids: readonly string[]) {
  if (state.status === 'signin') throw new Error('Войдите снова, чтобы проверить ответы');
  const found = state.snapshot.events.filter(event => ids.includes(event.id));
  if (state.status === 'saved' || ids.every(id => found.some(event => event.id === id))) return found;
  throw new Error('История ещё не загружена с сервера');
}

/** The v1 sync with the client-v2 surface (`whenQueued`, `receipts`, `exportProgress`) used by the screens. */
export function v1LearningAdapter(v1: ReturnType<typeof createLearningSync>) {
  return {
    ...v1,
    receipts: async (ids: string[]) => settledSnapshotReceipts(v1.getState(), ids),
    lookupReceipts: async (ids: string[]) => {
      const state = v1.getState();
      const events = settledSnapshotReceipts(state, ids);
      return {events, queuedEventIds: new Set(events.filter(event => state.pendingEventIds?.has(event.id)).map(event => event.id))};
    },
    exportProgress: async () => ({events: v1.getState().snapshot.events, conflicts: v1.getState().conflicts, partial: false, partialReason: ''}),
  };
}
