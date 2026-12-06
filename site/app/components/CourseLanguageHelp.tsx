'use client';
import {useMemo} from 'react';
import {useGlossary} from './useGlossary';
import type {GlossaryMatcher} from '../../lib/course/glossary-runtime';
import {RomanianText} from './RomanianText';
import type {Navigate} from './CourseApp';
import type {DeepChapter} from '../../lib/course/deep-types';

export function ExerciseLanguageHelp({texts,chapterId,translation,onHelp,navigate,matcher}:{texts:readonly string[];chapterId?:string;translation?:string;onHelp:()=>void;navigate?:Navigate;/** Overrides the shared matcher; for tests and static rendering. */matcher?:GlossaryMatcher|null}){
  const shared=useGlossary();
  const glossary=matcher??shared;
  const support=useMemo(()=>glossary?.visibleLanguageSupport(texts,chapterId)??{words:[],phrases:[]},[glossary,texts,chapterId]);
  if(!support.words.length&&!support.phrases.length&&!translation)return null;
  return <details className="deep-exercise-words course-language-help" onToggle={event=>{if(event.currentTarget.open)onHelp();}}>
    <summary>Слова и перевод задания</summary>
    <p className="fine-print">Перевод помогает разобраться с лексикой. В самостоятельной проверке открытие этого блока считается помощью.</p>
    {translation&&<div className="course-task-translation"><strong>Смысл задания</strong><p>{translation}</p></div>}
    {support.phrases.length>0&&<div className="course-phrase-translations"><h3>Фразы, которые видны в задании</h3>{support.phrases.map(phrase=><div key={phrase.ro}><p lang="ro"><RomanianText text={phrase.ro} chapterId={chapterId} onLookup={onHelp} navigate={navigate}/></p><p>{phrase.ru}</p></div>)}</div>}
    {support.words.length>0&&<><h3>Слова · нажми для разбора формы</h3><dl className="course-vocabulary-list">{support.words.map(({surface,entry})=><div key={surface}><dt><RomanianText text={surface} chapterId={chapterId} onLookup={onHelp} navigate={navigate}/></dt><dd>{entry.ru}{entry.meaningKind==='lemma'&&<small>Значение основы «{entry.lemma}»; точную форму разбираем по контексту.</small>}</dd></div>)}</dl></>}
    <p className="fine-print">Здесь используются переводы из материалов курса. Целая фраза переводится отдельно от значений отдельных слов.</p>
  </details>;
}

export function ChapterVocabulary({chapter,navigate}:{chapter:DeepChapter;navigate:Navigate}){
  if(!chapter.vocabulary?.length)return null;
  return <details className="course-chapter-vocabulary"><summary>Слова перед практикой · {chapter.vocabulary.length}</summary>
    <p>Прочитай значения до заданий. Грамматическую форму разбирай по правилу главы; значение незнакомого слова можно посмотреть здесь.</p>
    <dl className="course-vocabulary-list">{chapter.vocabulary.map((entry,i)=><div key={entry.ro+i}><dt lang="ro"><RomanianText text={entry.ro} chapterId={chapter.id} navigate={navigate}/></dt><dd>{entry.ru}{entry.note&&<small>{entry.note}</small>}</dd></div>)}</dl>
  </details>;
}
