'use client';
import {useState,useEffect,useSyncExternalStore} from 'react';
import {activeCheckpointReceiptIds,createLearningCache} from '../../lib/course/learning-cache';
import {createLearningTransport,requestProgress} from '../../lib/course/learning-transport';
import {createBrowserRecovery} from '../../lib/course/recovery';
import {createDeferredLearningSync} from '../../lib/course/deferred-learning-sync';
import {AccountScopeError} from '../../lib/course/account-scope';
import type {RecoveryStore} from '../../lib/course/recovery';
import type {LearningEvent,Snapshot} from '../../lib/course/types';

async function request(method:'GET'|'POST',expectedAccountScope:string|null,events?:LearningEvent[]){
 const r=await requestProgress('/api/learning',{method,cache:'no-store',...(method==='POST'?{headers:{'Content-Type':'application/json'},body:JSON.stringify({events,expectedAccountScope})}:{})});
 const d=await r.json() as {snapshot?:Snapshot;accountScope?:string;error?:string;code?:string;eventId?:string};
 if(!r.ok||!d.snapshot){const e=new Error(d.error||'Нет связи. Повтори сохранение; не закрывай вкладку до подтверждения.') as Error&{status:number;code?:string;eventId?:string};e.status=r.status;e.code=d.code;e.eventId=d.eventId;throw e}
 if(d.accountScope!==expectedAccountScope)throw new AccountScopeError();
 return d.snapshot.events;
}
function recoveryFor(accountScope:string|null):RecoveryStore|undefined{
 if(!accountScope||typeof window==='undefined')return;
 // sessionStorage keeps recovery across reloads and isolates even duplicated tabs.
 // Permanent cross-device history remains in D1. Browser storage access can itself throw.
 let store:RecoveryStore|undefined;
 const current=()=>store??(store=createBrowserRecovery(window.sessionStorage,accountScope));
 return {read:()=>current().read(),write:data=>current().write(data)};
}
export function useLearning(accountScope:string|null=null){
 // The course catalog is several megabytes, so it is downloaded after the first paint.
 // Until it arrives the facade reports the normal loading state and refuses to record answers.
 const [sync]=useState(()=>createDeferredLearningSync(async()=>{
  // Sync imports the coverage material used by replay. Load it with the
  // catalog, after the first render, without adding a network waterfall.
  const [{catalog}, {createLearningSync, v1LearningAdapter}, {createLearningSyncV2}] = await Promise.all([
   import('../../lib/course/data'),
   import('../../lib/course/sync'),
   import('../../lib/course/client-sync-v2'),
  ]);
  const legacy=recoveryFor(accountScope);
  if(accountScope&&typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('sync')!=='v1'){
   return createLearningSyncV2(createLearningTransport(accountScope),catalog,()=>createLearningCache(window.indexedDB,accountScope),legacy,
    undefined,()=>activeCheckpointReceiptIds(window.sessionStorage,accountScope,Date.now()));
  }
  const recoverV2Pending=accountScope&&typeof window!=='undefined'?async()=>
   (await createLearningCache(window.indexedDB,accountScope).readQueue()).pending:undefined;
  const v1=createLearningSync({importBatch:accountScope?createLearningTransport(accountScope).importBatch:undefined,load:()=>request('GET',accountScope),save:events=>request('POST',accountScope,events)},catalog,legacy,recoverV2Pending);
  return v1LearningAdapter(v1);
 }));
 const state=useSyncExternalStore(sync.subscribe,sync.getState,sync.getState);
 useEffect(()=>{
  sync.initialize().catch(()=>{});
  const warn=(e:BeforeUnloadEvent)=>{if(sync.getState().hasPending||sync.getState().conflicts.length){e.preventDefault();e.returnValue=''}};
  const retry=()=>void Promise.resolve(sync.retry()).catch(()=>{});
  const refresh=()=>{if(document.visibilityState==='visible'){if(sync.getState().hasPending)void Promise.resolve(sync.retry()).catch(()=>{});else void Promise.resolve(sync.refresh()).catch(()=>{})}};
  window.addEventListener('beforeunload',warn);window.addEventListener('online',retry);document.addEventListener('visibilitychange',refresh);
  return()=>{window.removeEventListener('beforeunload',warn);window.removeEventListener('online',retry);document.removeEventListener('visibilitychange',refresh)};
 },[sync]);
 const exportConflicts=()=>{const data={format:'romana-conflicts',version:1,exportedAt:new Date().toISOString(),conflicts:sync.getState().conflicts};const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='romana-conflicting-answers.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
 return {...state,accountScope,send:sync.send,sendPrepared:sync.sendPrepared,whenQueued:sync.whenQueued,retry:sync.retry,restore:sync.restore,receipts:sync.receipts,lookupReceipts:sync.lookupReceipts,exportProgress:sync.exportProgress,exportConflicts};
}
export type Learning=ReturnType<typeof useLearning>;
