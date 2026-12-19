import {isOptionalChapter, requiredPath} from './learner-path.ts';
import {deepChapters} from './deep.ts';
import {studyContinuation} from './daily-study.ts';
import {DEEP_VERSION} from './deep-engine.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import type {DeepChapter,StudyEvidence} from './deep-types.ts';

export function chapterNeighbors(chapterId:string):{previous?:DeepChapter;next?:DeepChapter;index:number;total:number}{
 const chapters = isOptionalChapter(chapterId) ? deepChapters.filter(c => isOptionalChapter(c.id)) : requiredPath(deepChapters);
 const index=chapters.findIndex(chapter=>chapter.id===chapterId);
 return {
  previous:index>0?chapters[index-1]:undefined,
  next:index>=0?chapters[index+1]:undefined,
  index,
  total:chapters.length,
 };
}

// Finishing a practice series opens the next topic; it does not award mastery.
export function chapterPracticeComplete(chapter:DeepChapter,history:StudyEvidence[]):boolean{
 return chapterPracticeProgress(chapter,history,DEEP_VERSION).practiceComplete;
}

export function nextStudyChapter(history:StudyEvidence[]):DeepChapter{
 return studyContinuation(deepChapters,history)?.chapter??deepChapters[0];
}
