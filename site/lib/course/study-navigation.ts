import type {StudyEvidence} from './deep-types.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {objectiveProgress} from './deep-progress.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import type {StudySessionState} from './study-session-core.ts';

export type StudyProgressChapter = Parameters<typeof objectiveProgress>[0] & Parameters<typeof chapterPracticeProgress>[0];

export type StudyStage='theory'|'practice'|'check';

// Navigation and reading are independent from an unfinished practice round.
// Keep its exact route, queue and draft, but never carry it across an account
// or content-version boundary. Stored sessions are fully validated on restore.
export function resumableStudySession(saved:StudySessionState|null,accountScope:string|null){
 return saved&&saved.phase!=='complete'&&saved.accountScope===accountScope&&saved.chapterVersion===DEEP_VERSION?saved:null;
}

// A generic link back into practice must not replace a 5/15-item draft with ~10.
// The caller uses this only when entering from outside the session workspace;
// choosing a new round size inside that workspace remains an explicit action.
export function resumeSessionDestination(requestedId:string|undefined,saved:StudySessionState|null,accountScope:string|null){
 saved=resumableStudySession(saved,accountScope);
 if(!requestedId||!saved)return requestedId;
 return requestedId.split('~')[0]===saved.route.source?saved.route.id:requestedId;
}

export function chapterLearningState(chapter:StudyProgressChapter,history:readonly StudyEvidence[]){
 const relevant=history.filter(event=>event.chapterId===chapter.id&&event.chapterVersion===DEEP_VERSION);
 const objectives=objectiveProgress(chapter,history);
 const objectiveTotal=objectives.length;
 const independentObjectives=objectives.filter(objective=>objective.independent).length;
 const retainedObjectives=objectives.filter(objective=>objective.retained).length;
 return {
  theoryOpened:relevant.some(event=>event.action==='view'||event.action==='read'),
  theoryRead:relevant.some(event=>event.action==='read'),
  ...chapterPracticeProgress(chapter,relevant,DEEP_VERSION),
  independentObjectives,retainedObjectives,objectiveTotal,
  independent:objectiveTotal>0&&independentObjectives===objectiveTotal,
  retained:objectiveTotal>0&&retainedObjectives===objectiveTotal,
 };
}

export function chapterNextAction(chapter:StudyProgressChapter,history:readonly StudyEvidence[]):{page:string;id:string;label:string;stage:StudyStage;description:string}{
 const state=chapterLearningState(chapter,history);
 if(state.independent)return {page:'deep-practice',id:chapter.id+'~retention',label:'Повторить тему',stage:'check',description:state.retained?'Поддержите навык короткой проверкой.':'Следующий шаг — проверка через время.'};
 if(state.practiceComplete)return {page:'deep-practice',id:chapter.id+'~control',label:'Проверить себя',stage:'check',description:'Практика завершена. Попробуйте задания без подсказок.'};
 if(state.practiceAnswered>0||state.theoryRead)return {page:'session',id:chapter.id+'~10',label:state.practiceAnswered>0?'Продолжить практику':'Перейти к практике',stage:'practice',description:'Короткий подход с объяснениями после ответа.'};
 return {page:'deep',id:chapter.id+'~study',label:state.theoryOpened?'Продолжить чтение':'Начать тему',stage:'theory',description:'Сначала правило и примеры, затем практика.'};
}
