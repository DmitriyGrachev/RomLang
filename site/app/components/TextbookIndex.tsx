'use client';
import {useMemo,useState} from 'react';
import {ArrowRight,BookOpen,Map,Search} from 'lucide-react';
import {deepChapters,deepSources,studyLevels} from '../../lib/course/deep';
import {russianCount} from '../../lib/course/curriculum';
import {buildTextbookIndex,searchTextbook,textbookStrand} from '../../lib/course/textbook';
import {suggestedCourseSituations} from '../../lib/course/course-search';
import {academyUnits} from '../../lib/course/academy';
import type {StudyLevel} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import CourseSearchSuggestions from './CourseSearchSuggestions';

const index=buildTextbookIndex(deepChapters);
export default function TextbookIndex({navigate}:{navigate:Navigate}){
 const [query,setQuery]=useState('');
 const [level,setLevel]=useState<StudyLevel|'all'>('all');
 const results=useMemo(()=>searchTextbook(index,query,level),[query,level]);
 const suggestions=useMemo(()=>suggestedCourseSituations(query,level,academyUnits),[query,level]);
 return <section className="deep-page textbook-index">
  <p className="study-context">Учебник румынского · A0 → B2</p>
  <h1>Понять, как устроен язык</h1>
  <p className="deep-lead">{deepChapters.length} глав: смысл правила, образование форм, употребление, ограничения, сравнения и подробный разбор примеров. Короткая тренировка начинается после объяснения.</p>
  <div className="textbook-entry-links">
   <button className="button green" onClick={()=>navigate('deep',deepChapters[0].id+'~study')}><BookOpen size={18}/>Читать с самого начала</button>
   <button className="button outline" onClick={()=>navigate('route')}><Map size={18}/>Карта всех глав</button>
  </div>
  <aside className="textbook-system-callout">
   <div><h2>Спряжение, склонение и времена</h2><p>От чего зависит форма слова? Как выбрать модель глагола? Где меняется род, а где — лицо и число? Начни с общей системы и переходи к подробным главам.</p></div>
   <button className="text-button" onClick={()=>navigate('grammar-guide')}>Разобраться в системе <ArrowRight size={18}/></button>
  </aside>
  <div className="deep-filter textbook-search-row">
   <label className="deep-search"><Search size={19}/><input type="search" maxLength={200} aria-label="Поиск по всему учебнику" placeholder="Например: te-am, квартира, согласование" value={query} onChange={event=>setQuery(event.target.value)}/></label>
   <label className="textbook-level-select">Уровень<select value={level} onChange={event=>setLevel(event.target.value as StudyLevel|'all')}><option value="all">Все уровни</option>{studyLevels.map(value=><option key={value} value={value}>{value==='A0'?'A0 · С нуля':value}</option>)}</select></label>
  </div>
  <p className="fine-print">Поиск учитывает полный текст правил, таблицы, русские переводы, примеры и слова главы. Для поиска можно вводить без диакритики.</p>
  <p className="textbook-result-count" role="status">{query.trim()?`По запросу «${query.trim()}»: `:''}{russianCount(results.length+suggestions.length,query.trim()?['результат','результата','результатов']:['глава','главы','глав'])}</p>
  <CourseSearchSuggestions items={suggestions} navigate={navigate}/>
  <div className="textbook-index-grid">{results.map(({chapter,matchedIn,snippet,anchor})=><article key={chapter.id} className="textbook-index-item">
   <p className="textbook-index-meta">{chapter.level} · {textbookStrand(chapter.strand)}</p>
   <h2><button onClick={()=>navigate('deep',chapter.id+(query.trim()&&anchor?'~'+anchor:''))}>{chapter.title}</button></h2>
   <p>{chapter.summary}</p>
   {snippet&&<p className="textbook-search-match"><strong>{matchedIn}</strong><span>{snippet}</span></p>}
   <div className="textbook-index-foot"><small>{russianCount(chapter.sections.length,['раздел','раздела','разделов'])} · {russianCount(chapter.forms.length,['таблица','таблицы','таблиц'])} · {russianCount(chapter.examples.length,['пример','примера','примеров'])}</small>
    <button className="text-button" onClick={()=>navigate('deep',chapter.id+(anchor?'~'+anchor:''))}>{anchor?'К найденному фрагменту':'Открыть главу'} <ArrowRight size={16}/></button>
   </div>
  </article>)}</div>
  {!results.length&&!suggestions.length&&<div className="deep-notice"><h2>Попробуй другой запрос</h2><p>Можно искать по-русски или по-румынски. Например: «падеж», «nu», «citești». Для широкого поиска выбери все уровни.</p><button className="button outline" onClick={()=>{setQuery('');setLevel('all')}}>Показать все главы</button></div>}
  <details className="deep-related"><summary>Источники и дополнительные материалы</summary><p>Объяснения и примеры написаны для этого курса. Эти источники помогают сверять грамматические формы и содержание программы.</p><div className="deep-resource-list">{Object.entries(deepSources).map(([id,source])=><a key={id} href={source.url} target="_blank" rel="noopener noreferrer"><strong>{source.title} ↗</strong><span>{source.use}</span></a>)}</div></details>
  <button className="text-button" onClick={()=>navigate('legacy-reference')}>Таблицы и шпаргалки базового курса <ArrowRight size={16}/></button>
 </section>;
}
