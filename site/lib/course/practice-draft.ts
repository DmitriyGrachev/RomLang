import type {DeepChapter,DeepExercise,StudyEvidence} from './deep-types.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {retentionSeries} from './deep-progress.ts';

type Mode=DeepExercise['mode'];
export type PracticeDraft={version:string;mode:Mode;ids:string[];index:number;answer:string;help:boolean;wordHelp:boolean;receipt:string;retrying?:boolean;choiceRun?:number};
const guestDrafts=new Map<string,string>();

export function practiceItems(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number){
 const items=mode==='retention'?retentionSeries(chapter,history,now):chapter.exercises.filter(e=>e.mode===mode);
 const selected=objectiveId?items.filter(e=>e.objectiveId===objectiveId):items;
 if (mode !== 'retention' || selected.length) return selected;
 const practice = chapter.exercises.filter(e=>e.mode==='practice'&&(!objectiveId||e.objectiveId===objectiveId));
 const seen = new Set(history.filter(e=>e.action==='attempt'&&e.chapterVersion===DEEP_VERSION).map(e=>e.exerciseId));
 const familiar = practice.filter(item=>seen.has(item.id));
 return familiar.length ? familiar : practice;
}

export function practiceSelection(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number){
 const items = practiceItems(chapter, mode, history, objectiveId, now);
 const training = mode === 'retention' && items[0]?.mode === 'practice';
 return {mode: training ? 'practice' as const : mode, ids: items.map(e=>e.id)};
}

export function readPracticeDraft(scope:string|null,route:string,chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number):PracticeDraft{
 const key='romana-deep-practice:'+DEEP_VERSION+':'+(scope??'guest')+':'+route;
 const fresh:PracticeDraft={version:DEEP_VERSION,...practiceSelection(chapter,mode,history,objectiveId,now),index:0,answer:'',help:false,wordHelp:false,receipt:''};
 try{
  const raw=scope?window.sessionStorage.getItem(key):guestDrafts.get(key);
  if(!raw||raw.length>18000)return fresh;
  const saved=JSON.parse(raw) as PracticeDraft;
  if(saved.version!==DEEP_VERSION||!['practice','control','retention'].includes(saved.mode)||!Array.isArray(saved.ids)||
   !saved.ids.length||saved.ids.length>chapter.exercises.length||new Set(saved.ids).size!==saved.ids.length||
   !Number.isInteger(saved.index)||saved.index<0||saved.index>=saved.ids.length||typeof saved.answer!=='string'||saved.answer.length>4000||
   typeof saved.help!=='boolean'||typeof saved.wordHelp!=='boolean'||typeof saved.receipt!=='string')return fresh;
  if(!saved.ids.every(id=>chapter.exercises.some(e=>e.id===id&&(!objectiveId||e.objectiveId===objectiveId)&&(e.mode===saved.mode||(saved.mode==='retention'&&e.mode==='control')))))return fresh;
  if (mode === 'retention' && saved.mode !== fresh.mode && (saved.mode === 'practice' || !saved.receipt)) return fresh;
  if (mode === 'retention' && saved.mode === 'retention' && !saved.receipt && !saved.answer &&
    !fresh.ids.includes(saved.ids[saved.index])) return fresh;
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
