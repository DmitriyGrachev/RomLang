import type {DeepChapter,DeepExercise,StudyEvidence} from './deep-types.ts';
import {DEEP_VERSION,objectivePracticeChecks,retentionSeries} from './deep-engine.ts';

type Mode=DeepExercise['mode'];
export type PracticeDraft={version:string;mode:Mode;ids:string[];index:number;answer:string;help:boolean;wordHelp:boolean;receipt:string;retrying?:boolean;choiceRun?:number};
const guestDrafts=new Map<string,string>();

export function practiceItems(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string){
 if(objectiveId&&mode!=='practice')return objectivePracticeChecks(chapter,objectiveId,mode,history);
 const items=mode==='retention'?retentionSeries(chapter,history):chapter.exercises.filter(e=>e.mode===mode);
 return objectiveId?items.filter(e=>e.objectiveId===objectiveId):items;
}

export function readPracticeDraft(scope:string|null,route:string,chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string):PracticeDraft{
 const key='romana-deep-practice:'+DEEP_VERSION+':'+(scope??'guest')+':'+route;
 const fresh:PracticeDraft={version:DEEP_VERSION,mode,ids:practiceItems(chapter,mode,history,objectiveId).map(e=>e.id),index:0,answer:'',help:false,wordHelp:false,receipt:''};
 try{
  const raw=scope?window.sessionStorage.getItem(key):guestDrafts.get(key);
  if(!raw||raw.length>18000)return fresh;
  const saved=JSON.parse(raw) as PracticeDraft;
  if(saved.version!==DEEP_VERSION||!['practice','control','retention'].includes(saved.mode)||!Array.isArray(saved.ids)||
   !saved.ids.length||saved.ids.length>chapter.exercises.length||new Set(saved.ids).size!==saved.ids.length||
   !Number.isInteger(saved.index)||saved.index<0||saved.index>=saved.ids.length||typeof saved.answer!=='string'||saved.answer.length>4000||
   typeof saved.help!=='boolean'||typeof saved.wordHelp!=='boolean'||typeof saved.receipt!=='string')return fresh;
  if(!saved.ids.every(id=>chapter.exercises.some(e=>e.id===id&&(!objectiveId||e.objectiveId===objectiveId)&&(e.mode===saved.mode||(saved.mode==='retention'&&e.mode==='control')))))return fresh;
  if(saved.mode==='practice'){
   const inDraft=new Set(saved.ids);
   const additions=practiceItems(chapter,'practice',history,objectiveId).filter(item=>(item.practiceRevision??1)>1&&!inDraft.has(item.id));
   if(additions.length)return {...saved,ids:[...saved.ids,...additions.map(item=>item.id)]};
  }
  return saved;
 }catch{return fresh;}
}

export function savePracticeDraft(scope:string|null,route:string,draft:PracticeDraft){
 const key='romana-deep-practice:'+DEEP_VERSION+':'+(scope??'guest')+':'+route;
 try{
  if(draft.index>=draft.ids.length){if(scope)window.sessionStorage.removeItem(key);else guestDrafts.delete(key);return;}
  const value=JSON.stringify(draft);
  if(scope)window.sessionStorage.setItem(key,value);else guestDrafts.set(key,value);
 }catch{/* Allow practice when browser storage is unavailable. */}
}
