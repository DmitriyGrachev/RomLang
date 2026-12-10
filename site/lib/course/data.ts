import a1 from '../../content/A1.json' with {type:'json'};
import a2 from '../../content/A2.json' with {type:'json'};
import b1 from '../../content/B1.json' with {type:'json'};
import b2 from '../../content/B2.json' with {type:'json'};
import practiceA11 from '../../content/practice-a1.1.json' with {type:'json'};
import curriculum from '../../docs/romanian-curriculum.json' with {type:'json'};
import lifeA1 from '../../content/life-A1.json' with {type:'json'};
import lifeA2 from '../../content/life-A2.json' with {type:'json'};
import lifeB1 from '../../content/life-B1.json' with {type:'json'};
import lifeB2 from '../../content/life-B2.json' with {type:'json'};
import theoryB2 from '../../content/theory-B2.json' with {type:'json'};
import lexA0 from '../../content/lexicon/A0.json' with {type:'json'};
import lexA1 from '../../content/lexicon/A1.json' with {type:'json'};
import lexA2 from '../../content/lexicon/A2.json' with {type:'json'};
import lexB1 from '../../content/lexicon/B1.json' with {type:'json'};
import lexB2 from '../../content/lexicon/B2.json' with {type:'json'};
import lexA0Batch01 from '../../content/lexicon/A0-01.json' with {type:'json'};
import lexA0Batch02 from '../../content/lexicon/A0-02.json' with {type:'json'};
import lexA0Batch03 from '../../content/lexicon/A0-03.json' with {type:'json'};
import lexA1Batch01 from '../../content/lexicon/A1-01.json' with {type:'json'};
import lexA1Batch02 from '../../content/lexicon/A1-02.json' with {type:'json'};
import lexA1Batch03 from '../../content/lexicon/A1-03.json' with {type:'json'};
import lexA1Batch04 from '../../content/lexicon/A1-04.json' with {type:'json'};
import lexA2Batch01 from '../../content/lexicon/A2-01.json' with {type:'json'};
import lexA2Batch02 from '../../content/lexicon/A2-02.json' with {type:'json'};
import lexA2Batch03 from '../../content/lexicon/A2-03.json' with {type:'json'};
import lexA2Batch04 from '../../content/lexicon/A2-04.json' with {type:'json'};
import lexA2Batch05 from '../../content/lexicon/A2-05.json' with {type:'json'};
import lexA2Batch06 from '../../content/lexicon/A2-06.json' with {type:'json'};
import lexB1Batch01 from '../../content/lexicon/B1-01.json' with {type:'json'};
import lexB1Batch02 from '../../content/lexicon/B1-02.json' with {type:'json'};
import lexB1Batch03 from '../../content/lexicon/B1-03.json' with {type:'json'};
import lexB1Batch04 from '../../content/lexicon/B1-04.json' with {type:'json'};
import lexB1Batch05 from '../../content/lexicon/B1-05.json' with {type:'json'};
import lexB1Batch06 from '../../content/lexicon/B1-06.json' with {type:'json'};
import lexB1Batch07 from '../../content/lexicon/B1-07.json' with {type:'json'};
import lexB1Batch08 from '../../content/lexicon/B1-08.json' with {type:'json'};
import lexB2Batch01 from '../../content/lexicon/B2-01.json' with {type:'json'};
import lexB2Batch02 from '../../content/lexicon/B2-02.json' with {type:'json'};
import lexB2Batch03 from '../../content/lexicon/B2-03.json' with {type:'json'};
import lexB2Batch04 from '../../content/lexicon/B2-04.json' with {type:'json'};
import lexB2Batch05 from '../../content/lexicon/B2-05.json' with {type:'json'};
import lexB2Batch06 from '../../content/lexicon/B2-06.json' with {type:'json'};
import lexB2Batch07 from '../../content/lexicon/B2-07.json' with {type:'json'};
import lexB2Batch08 from '../../content/lexicon/B2-08.json' with {type:'json'};
import cards01 from '../../content/lexicon/cards-01.json' with {type:'json'};
import cards02 from '../../content/lexicon/cards-02.json' with {type:'json'};
import cards03 from '../../content/lexicon/cards-03.json' with {type:'json'};
import cards04 from '../../content/lexicon/cards-04.json' with {type:'json'};
import cards05 from '../../content/lexicon/cards-05.json' with {type:'json'};
import cards06 from '../../content/lexicon/cards-06.json' with {type:'json'};
import cards07 from '../../content/lexicon/cards-07.json' with {type:'json'};
import cards08 from '../../content/lexicon/cards-08.json' with {type:'json'};
import {mergeLexicon,type LexEntry} from './lexicon.ts';
import {writingCriteriaSchema} from './writing.ts';
import {bankOwners} from './life.ts';
import {depthContent} from './depth.ts';
import {academyUnits,academyWritingTasks,academyExercises,academyWords,academyRecall} from './academy.ts';
import {deepChapterMap} from './deep.ts';
import {examPaperRegistry,examProfile,examProfileRegistry} from './exams.ts';
import type {LevelContent,Module,Lesson,ExerciseItem,PracticeTopic,WordRecallItem,LifeContent,TheorySupplement,LessonAudit,ExamB2} from './types.ts';
import {withGradingData} from './records.ts';
export {courseVersion} from './version.ts';
export const lexiconBatches = {
  'A0-01': lexA0Batch01,
  'A0-02': lexA0Batch02,
  'A0-03': lexA0Batch03,
  'A1-01': lexA1Batch01,
  'A1-02': lexA1Batch02,
  'A1-03': lexA1Batch03,
  'A1-04': lexA1Batch04,
  'A2-01': lexA2Batch01,
  'A2-02': lexA2Batch02,
  'A2-03': lexA2Batch03,
  'A2-04': lexA2Batch04,
  'A2-05': lexA2Batch05,
  'A2-06': lexA2Batch06,
  'B1-01': lexB1Batch01,
  'B1-02': lexB1Batch02,
  'B1-03': lexB1Batch03,
  'B1-04': lexB1Batch04,
  'B1-05': lexB1Batch05,
  'B1-06': lexB1Batch06,
  'B1-07': lexB1Batch07,
  'B1-08': lexB1Batch08,
  'B2-01': lexB2Batch01,
  'B2-02': lexB2Batch02,
  'B2-03': lexB2Batch03,
  'B2-04': lexB2Batch04,
  'B2-05': lexB2Batch05,
  'B2-06': lexB2Batch06,
  'B2-07': lexB2Batch07,
  'B2-08': lexB2Batch08,
};

// Each level file is followed by its batches (A0, A0-01…, A1, A1-01…), so the catalog order equals the
// concatenation of the per-level dictionary shards (word-lookup.ts rebuilds it that way).
const lexiconLevelFiles = {A0: lexA0, A1: lexA1, A2: lexA2, B1: lexB1, B2: lexB2};
const lexiconInLevelOrder = Object.entries(lexiconLevelFiles).flatMap(([level, file]) => [
  ...file.entries,
  ...Object.entries(lexiconBatches).filter(([batch]) => batch.startsWith(level + '-')).flatMap<unknown>(([, entries]) => entries),
]);
const lexiconEntries=[...lexiconInLevelOrder,...[cards01,cards02,cards03,cards04,cards05,cards06,cards07,cards08].flat()] as unknown as LexEntry[];
const foundations=[a1,a2,b1,b2] as unknown as LevelContent[];
export const levels=foundations.map(base=>{
 const added=depthContent.find(content=>content.level===base.level)!;
 return {...base,lessons:[...base.lessons,...added.lessons],dictionary:[...base.dictionary,...added.dictionary],checkpoints:[...base.checkpoints,...added.checkpoints],missions:[...base.missions,...added.missions]};
});
export const modules=levels.flatMap(level=>[...(curriculum.modules as Module[]).filter(module=>module.level===level.level),...depthContent.find(content=>content.level===level.level)!.modules]);
export const lessons=levels.flatMap(x=>x.lessons);
export const dictionary=mergeLexicon([...levels.flatMap(x=>x.dictionary),...academyWords],lexiconEntries);
export const checkpoints=levels.flatMap(x=>x.checkpoints);
export const missions=levels.flatMap(x=>x.missions);
export const lessonMap=new Map(lessons.map(x=>[x.id,x]));
export const wordMap=new Map(dictionary.map(x=>[x.id,x]));
export const checkpointMap=new Map(checkpoints.map(x=>[x.id,x]));
const practice=practiceA11 as {moduleId:string;topics:PracticeTopic[];wordRecall:WordRecallItem[]};
export const practiceTopics=practice.topics;
const lifeContent=[lifeA1,lifeA2,lifeB1,lifeB2] as unknown as LifeContent[];
export const lifeUnits=lifeContent.flatMap(content=>content.units);
export const lifeUnitMap=new Map(lifeUnits.map(unit=>[unit.id,unit]));
const b2Extension=theoryB2 as unknown as {theory:TheorySupplement[];audit:LessonAudit[];exam:ExamB2};
export const theoryExtensions=new Map([...lifeContent.flatMap(content=>content.theory??[]),...b2Extension.theory].map(item=>[item.lessonId,item]));
export const coverageAudit=[...lifeContent.flatMap(content=>content.audit??[]),...b2Extension.audit];
export const examB2=b2Extension.exam;
export const lifeExerciseMap=new Map<string,ExerciseItem>(lifeUnits.flatMap(unit=>unit.exercises.map(e=>[e.id,e] as [string,ExerciseItem])));
export const examExerciseMap=new Map<string,ExerciseItem>([...examB2.reading.flatMap(reading=>reading.questions),...examB2.grammar].map(e=>[e.id,e]));
export const practiceExerciseMap=new Map<string,ExerciseItem>(practiceTopics.flatMap(topic=>topic.exercises.map(e=>[e.id,e] as [string,ExerciseItem])).concat([...lifeExerciseMap,...examExerciseMap,...academyExercises.map(e=>[e.id,e] as [string,ExerciseItem])]));
export const wordRecallMap=new Map<string,WordRecallItem>([
 ...dictionary.map(w=>[w.id,{wordId:w.id,prompt:w.ru+' · Введите форму карточки; синонимы не проверяются.',answers:[w.word],note:'Точная форма карточки. Синонимы и другие формы не проверяются.'}] as [string,WordRecallItem]),
 ...practice.wordRecall.map(item=>[item.wordId,item] as [string,WordRecallItem]),
 ...academyRecall.map(item=>[item.wordId,item] as [string,WordRecallItem]),
]);
export const exerciseOwner=new Map<string,string>([
 ...[...lessons,...checkpoints].flatMap(owner=>owner.exercises.map(e=>[e.id,owner.id] as [string,string])),
 ...practiceTopics.flatMap(topic=>topic.exercises.map(e=>[e.id,topic.id] as [string,string])),
 ...bankOwners(lifeUnits),
 ...[...examExerciseMap.keys()].map(id=>[id,id.split('.e')[0]] as [string,string]),
 ...academyUnits.flatMap(u=>[...u.readings.flatMap(r=>r.questions),...u.exercises,...u.checkpoint].map(e=>[e.id,u.id] as [string,string])),
]);
export const exerciseMap=new Map<string,ExerciseItem>([
 ...[...lessons,...checkpoints].flatMap(l=>l.exercises.map(e=>[e.id,e] as [string,ExerciseItem])),
 ...practiceExerciseMap,
 ...academyExercises.map(e=>[e.id,e] as [string,ExerciseItem]),
]);
export const moduleFor=(id:string)=>modules.find(m=>m.lessons.some(l=>l.id===id)||m.checkpoint_id===id);
export const moduleForExercise=(id:string)=>moduleFor(exerciseOwner.get(id)??'');
export const catalog=withGradingData({examPapers:examPaperRegistry,examProfile,examProfiles:examProfileRegistry,studyChapters:deepChapterMap,checkpointIds:new Set(academyUnits.flatMap(u=>u.checkpoint.map(e=>e.id))),exercises:exerciseMap,lessonIds:new Set([...lessons,...checkpoints,...academyUnits].map(x=>x.id)),wordIds:new Set(dictionary.map(x=>x.id)),wordRecall:wordRecallMap,missions:new Map(missions.map(x=>[x.id,x])),productionCriteria:new Map([...lessons,...checkpoints].map(x=>[x.id,x.production.checklist.length])),lessonExercises:new Map([...lessons,...checkpoints].map(x=>[x.id,x.exercises.map(e=>e.id)])),writingTasks:new Map([...academyWritingTasks,...examB2.writing].map(t=>[t.id,writingCriteriaSchema(t)]))});
export function getLesson(id:string){return lessonMap.get(id)}
export function getExercise(id:string){return exerciseMap.get(id)}
export function asLesson(id:string):Lesson|undefined{
 const l=lessonMap.get(id);if(l)return l;const check=checkpointMap.get(id);if(!check)return;
 const m=moduleFor(id)!;return {id,shortTitle:'Проверка модуля',goal:m.outcome,core:'Проверь перенос навыка на новые ситуации. Начни без справочника; открытая подсказка будет отмечена как помощь.',detail:[],comparison:'Это внутренняя проверка курса. Уровень CEFR оценивается по всем четырём навыкам.',examples:[],sheet:{title:m.title,formula:m.sheet,rows:[],notes:[]},exercises:check.exercises,production:check.production};
}
