import {readFileSync} from 'node:fs';
const levels=['A0','A1','A2','B1','B2'];
const chapters=levels.flatMap(level=>JSON.parse(readFileSync(`content/deep/${level}.json`,'utf8')));
const order=new Map(chapters.map((chapter,index)=>[chapter.id,index]));
const errors=[];let vocabulary=0,translations=0;
for(const chapter of chapters){
  if(!chapter.vocabulary?.length)errors.push(`${chapter.id}: no prepared vocabulary`);
  const seen=new Set();
  for(const entry of chapter.vocabulary??[]){
    if(typeof entry.ro!=='string'||!entry.ro.trim()||typeof entry.ru!=='string'||!entry.ru.trim())errors.push(`${chapter.id}: incomplete vocabulary pair`);
    else{
      const key=entry.ro.normalize('NFC').toLocaleLowerCase('ro').trim();
      if(seen.has(key))errors.push(`${chapter.id}: duplicate vocabulary ${entry.ro}`);
      seen.add(key);
    }
    vocabulary++;
  }
  for(const prerequisite of chapter.prerequisites){
    if(!order.has(prerequisite)||order.get(prerequisite)>=order.get(chapter.id))errors.push(`${chapter.id}: prerequisite must precede chapter: ${prerequisite}`);
  }
  for(const exercise of chapter.exercises){
    if(exercise.translation!==undefined){
      if(typeof exercise.translation!=='string'||!exercise.translation.trim())errors.push(`${exercise.id}: empty translation`);
      translations++;
    }
  }
}
console.log(JSON.stringify({chapters:chapters.length,vocabularyPairs:vocabulary,taskTranslations:translations,errors:errors.length},null,2));
for(const error of errors)console.error(error);
if(errors.length)process.exitCode=1;
