'use client';
import {useMemo,useState} from 'react';
import {ArrowRight,BookOpen,Dumbbell,Search} from 'lucide-react';
import {lifeUnits} from '../../lib/course/data';
import {deepChapters} from '../../lib/course/deep';
import {normalizeTextbookSearch} from '../../lib/course/textbook';
import CityNotebook from './CityNotebook';
import {RomanianText} from './RomanianText';
import type {Navigate} from './CourseApp';
import type {Level} from '../../lib/course/types';

export default function ContextLibrary({navigate}:{navigate:Navigate}){
 const [level,setLevel]=useState<Level|'all'>('all');
 const [query,setQuery]=useState('');
 const units=useMemo(()=>{
  const terms=normalizeTextbookSearch(query).split(' ').filter(Boolean);
  return lifeUnits.filter(unit=>(level==='all'||unit.level===level)&&terms.every(term=>normalizeTextbookSearch([unit.title,unit.domain,unit.goal,...unit.words.flatMap(word=>[word.ro,word.ru]),...unit.phrases.flatMap(phrase=>[phrase.ro,phrase.ru])].join(' ')).includes(term)));
 },[level,query]);
 return <section className="deep-page context-library">
  <div className="edition-running-head"><button onClick={()=>navigate('today')}>← Сегодня</button><span>Бухарест в текстах</span></div>
  <h1 className="city-heading">Городская тетрадь</h1>
  <CityNotebook navigate={navigate}/>
  <h2>Темы для практики</h2>
  <aside className="context-gym-callout"><Dumbbell size={29}/><div><h2>В тренажёрном зале</h2><p>Уточнить абонемент, спросить про тренажёр, чередовать подходы и попросить показать упражнение.</p></div><button className="button outline" onClick={()=>navigate('life','LIFE.A1.GYM')}>Открыть тему <ArrowRight size={17}/></button></aside>
  <div className="deep-filter"><label className="deep-search"><Search size={18}/><input value={query} onChange={event=>setQuery(event.target.value)} aria-label="Поиск жизненной ситуации" placeholder="Ситуация, фраза или слово"/></label><select aria-label="Уровень жизненной ситуации" value={level} onChange={event=>setLevel(event.target.value as Level|'all')}><option value="all">Все уровни</option>{(['A1','A2','B1','B2'] as const).map(value=><option key={value}>{value}</option>)}</select></div>
  <p className="fine-print" role="status">Найдено тем: {units.length}. В A0 сначала пройди основы; практические ситуации начинаются с A1. Все темы можно открыть заранее.</p>
  <div className="context-unit-grid">{units.map(unit=>{
   const chapter=deepChapters.find(item=>item.legacyLessonIds.includes(unit.anchorLessonId));
   return <article className="context-unit" key={unit.id}>
    <p className="context-unit-meta">{unit.level} · {unit.words.length} слов и форм · {unit.exercises.length} заданий</p>
    <h2>{unit.title}</h2><p>{unit.goal}</p>
    <details><summary>Фразы с переводом · {unit.phrases.length}</summary><div className="context-phrase-preview">{unit.phrases.slice(0,3).map((phrase,index)=><div key={index}><p lang="ro"><RomanianText text={phrase.ro} chapterId={chapter?.id} navigate={navigate}/></p><p>{phrase.ru}</p></div>)}</div><p className="fine-print">Нажми на слово, чтобы разобрать его и добавить в свои карточки. Остальные фразы доступны внутри темы.</p></details>
    <div className="context-unit-actions"><button className="button green" onClick={()=>navigate('life',unit.id)}>Изучить ситуацию <ArrowRight size={16}/></button>{chapter&&<button className="text-button" onClick={()=>navigate('deep',chapter.id)}><BookOpen size={16}/>Грамматика темы</button>}</div>
   </article>;
  })}</div>
  {!units.length&&<p role="status">Такой темы пока нет. Попробуй более общее слово или выбери все уровни.</p>}
  <div className="deep-related"><h2>Продолжить в контексте</h2><p>Больше текстов, диалогов и заданий для переноса правила в новую ситуацию.</p><div className="button-row"><button className="button outline" onClick={()=>navigate('academy')}>Жизненные темы и тексты</button><button className="button outline" onClick={()=>navigate('readings')}>Чтение с разбором</button><button className="button outline" onClick={()=>navigate('cards','saved~recall')}>Мои сохранённые слова</button></div></div>
 </section>;
}
