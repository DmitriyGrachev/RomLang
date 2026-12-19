import {isRetiredExercise} from './learner-path.ts';
import type {DeepChapter,StudyEvidence} from './deep-types.ts';

export function currentPracticeRevision(chapter:{exercises: Pick<DeepChapter['exercises'][number],'mode'|'practiceRevision'>[]}):number{
 return chapter.exercises.reduce((latest,item)=>item.mode==='practice'?Math.max(latest,item.practiceRevision??1):latest,1);
}

export function chapterPracticeProgress(chapter:{id:string;exercises:readonly Pick<DeepChapter['exercises'][number],'id'|'mode'|'practiceRevision'>[]},history:readonly StudyEvidence[],chapterVersion:string){
 const practice=chapter.exercises.filter(item=>item.mode==='practice');
 const revisions=[...new Set(practice.map(item=>item.practiceRevision??1))].sort((a,b)=>b-a);
 const firstRevisionByExercise=new Map<string,number>();
 for(const event of history){
  if(event.chapterId!==chapter.id||event.chapterVersion!==chapterVersion||event.action!=='attempt'||event.mode!=='practice'||!event.exerciseId)continue;
  const prior=firstRevisionByExercise.get(event.exerciseId)??Infinity;
  firstRevisionByExercise.set(event.exerciseId,Math.min(prior,event.practiceRevision??1));
 }
 // Report the newest series the learner actually finished before it was extended.
 // If none is complete, earlier answers still count toward the current series.
 for(const revision of revisions){
  const series=practice.filter(item=>(item.practiceRevision??1)<=revision);
  const answered=series.filter(item=>(firstRevisionByExercise.get(item.id)??Infinity)<=revision).length;
  if(answered===series.length)return {practiceAnswered:answered,practiceTotal:series.length,practiceComplete:true};
 }
 const active = practice.filter(item => !isRetiredExercise(item.id));
 const answered = active.filter(item => firstRevisionByExercise.has(item.id)).length;
 return {practiceAnswered: answered, practiceTotal: active.length, practiceComplete: answered > 0 && answered === active.length};
}
