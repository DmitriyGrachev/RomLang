import {strict as assert} from 'node:assert';
import test from 'node:test';
import {chapterReadingPlace,readingPlace,rememberReading,type ReadingPlace} from '../lib/course/reading-place.ts';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {startStudySession} from '../lib/course/study-session.ts';

function memoryStore(){
 const values=new Map<string,string>();
 return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)}};
}
const first:ReadingPlace={chapterId:'G.A1.10',section:'textbook-example-3',offset:18,label:'Пример 3',layer:'full',at:1000};
test('a lookup in another chapter keeps the study bookmark, layer and example',()=>{
 const storage=memoryStore();
 rememberReading(storage,'account',first,true);
 const reference={...first,chapterId:'G.B2.17',section:'textbook-forms',label:'Формы',offset:0,at:2000};
 rememberReading(storage,'account',reference,false);
 assert.deepEqual(readingPlace(storage,'account'),first);
 assert.deepEqual(readingPlace(storage,'account',reference.chapterId),reference);
 rememberReading(storage,'account',{...reference,chapterId:first.chapterId},false);
 assert.deepEqual(chapterReadingPlace(storage,'account',first.chapterId,true),first);
 assert.equal(chapterReadingPlace(storage,'account',first.chapterId,false)?.section,reference.section);
 assert.equal(readingPlace(storage,'other'),null);
 assert.equal(readingPlace(storage,null),null);
});
test('invalid and unavailable reading storage leaves the chapter usable',()=>{
 assert.equal(readingPlace(null,'account'),null);
 const store=memoryStore();
 store.setItem('romana-reader-v1:guest:current','{"chapterId":"invalid"}');
 assert.equal(readingPlace(store,null),null);
 const unavailable={getItem(){throw Error('unavailable')},setItem(){throw Error('unavailable')}};
 assert.doesNotThrow(()=>rememberReading(unavailable,null,first,true));
 assert.equal(readingPlace(unavailable,null),null);
});
test('an anonymous short session keeps its exact draft within the active course instance',()=>{
 const course=new ActiveStudySession();
 const round=startStudySession({id:'G.A1.10~5',size:5,source:'G.A1.10'},[],null);
 assert.ok(round);
 course.remember({...round,draft:'Tu citeș',hintOpen:true});
 assert.equal(course.read()?.draft,'Tu citeș');
 assert.equal(course.read()?.hintOpen,true);
 assert.equal(new ActiveStudySession().read(),null);
});
