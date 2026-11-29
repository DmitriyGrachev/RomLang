'use client';

import {useEffect,useMemo,useState} from 'react';
import {ArrowRight,Search,X} from 'lucide-react';
import {deepChapters,studyLevels} from '../../lib/course/deep';
import {lifeUnits} from '../../lib/course/data';
import {academyMap,academyUnits} from '../../lib/course/academy';
import {studyContinuation} from '../../lib/course/daily-study';
import {chapterLearningState,chapterNextAction} from '../../lib/course/study-navigation';
import {buildTextbookIndex,normalizeTextbookSearch,searchTextbook} from '../../lib/course/textbook';
import {courseSearchLevel,suggestedCourseSituations} from '../../lib/course/course-search';
import {russianCount} from '../../lib/course/curriculum';
import type {StudyLevel} from '../../lib/course/deep-types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
import CourseSearchSuggestions from './CourseSearchSuggestions';

const searchIndex=buildTextbookIndex(deepChapters);
const situationChapters=new Map(lifeUnits.map(unit=>[
 unit.id,deepChapters.filter(chapter=>chapter.legacyLessonIds.includes(unit.anchorLessonId)),
]));
const validLevel=(value?:string):value is StudyLevel=>studyLevels.includes(value as StudyLevel);

export default function CourseOverview({learning,navigate,levelId}:{learning:Learning;navigate:Navigate;levelId?:string}){
 const {snapshot}=learning;
 const continuation=useMemo(()=>studyContinuation(deepChapters,snapshot.study)!,[snapshot.study]);
 const [level,setLevel]=useState<StudyLevel|'all'>(()=>validLevel(levelId)?levelId:continuation.chapter.level);
 const [mode,setMode]=useState<'chapters'|'situations'>('chapters');
 const [query,setQuery]=useState('');
 const [explicitLevel,setExplicitLevel]=useState(false);
 const searchLevel=courseSearchLevel(query,level,explicitLevel);
 const searching=Boolean(query.trim());
 const selectLevel=(value:StudyLevel|'all')=>{setLevel(value);setExplicitLevel(true)};

 // eslint-disable-next-line react-hooks/set-state-in-effect -- Apply the route level after navigation commits and keep subsequent local selections.
 useEffect(()=>{if(validLevel(levelId)){setLevel(levelId);setExplicitLevel(false)}},[levelId]);

 const chapters=useMemo(()=>searchTextbook(searchIndex,query,searchLevel),[query,searchLevel]);
 const suggestions=useMemo(()=>suggestedCourseSituations(query,searchLevel,academyUnits),[query,searchLevel]);
 const situations=useMemo(()=>{
  const terms=normalizeTextbookSearch(query).split(' ').filter(Boolean);
  return lifeUnits.filter(unit=>{
   if(searchLevel!=='all'&&unit.level!==searchLevel)return false;
   const related=situationChapters.get(unit.id)??[];
   const text=normalizeTextbookSearch([
    unit.title,unit.domain,unit.goal,...unit.words.flatMap(word=>[word.ro,word.ru]),
    ...unit.phrases.flatMap(phrase=>[phrase.ro,phrase.ru]),...related.map(chapter=>chapter.title),
   ].join(' '));
   return terms.every(term=>text.includes(term));
  });
 },[searchLevel,query]);
 const currentChapter=continuation.chapter;
 const application=lifeUnits.find(unit=>currentChapter.legacyLessonIds.includes(unit.anchorLessonId));
 const academy=currentChapter.academyIds.map(id=>academyMap.get(id)).find(Boolean);
 const resultCount=(mode==='chapters'?chapters.length:situations.length)+suggestions.length;
 const resetFilters=()=>{setQuery('');selectLevel('all')};

 return <section className="course-overview" aria-labelledby="course-title">
  <header className="course-overview-heading">
   <div><h1 id="course-title">Курс A0–B2</h1><p>Один маршрут. Все объяснения и практика — рядом.</p></div>
   <div className="course-overview-search">
    <Search size={18} aria-hidden="true"/>
    <input type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder={mode==='chapters'?'Тема, форма или ситуация':'Найти ситуацию или слово'} aria-label={mode==='chapters'?'Поиск по темам и объяснениям курса':'Поиск по ситуациям курса'} maxLength={200}/>
    {query&&<button aria-label="Очистить поиск" onClick={()=>setQuery('')}><X size={16}/></button>}
   </div>
  </header>

  <div className="course-overview-filters">
   <nav className="course-levels" aria-label="Уровни курса">
    <button aria-pressed={searchLevel==='all'} onClick={()=>selectLevel('all')}>Все</button>
    {studyLevels.map(value=><button key={value} aria-pressed={searchLevel===value} onClick={()=>selectLevel(value)}>{value}</button>)}
   </nav>
   <div className="course-modes" aria-label="Порядок тем">
    <button aria-pressed={mode==='chapters'} onClick={()=>setMode('chapters')}>По порядку</button>
    <button aria-pressed={mode==='situations'} onClick={()=>setMode('situations')}>По ситуации</button>
   </div>
  </div>

  <div className="course-overview-context">
   <p>{searching&&searchLevel==='all'?'Ищем по всем уровням. При необходимости выберите уровень выше.':mode==='chapters'?'Уровни открыты: можно идти по порядку или выбрать нужную тему.':'Примените грамматику в жизненной ситуации. Проверка главы учитывается отдельно.'}</p>
   <span role="status" aria-live="polite">{russianCount(resultCount,searching?['результат','результата','результатов']:mode==='chapters'?['тема','темы','тем']:['ситуация','ситуации','ситуаций'])}</span>
  </div>

  <CourseSearchSuggestions items={suggestions} navigate={navigate}/>
  {mode==='chapters'?<ol className="course-chapter-list" aria-label="Темы курса">
   {chapters.map(({chapter,matchedIn,snippet,anchor})=>{
    const state=chapterLearningState(chapter,snapshot.study);
    const next=chapterNextAction(chapter,snapshot.study);
    const current=chapter.id===currentChapter.id;
    const theory=state.theoryRead?'прочитана':state.theoryOpened?'открыта':'впереди';
    const practice=state.practiceComplete?'выполнена':state.practiceAnswered>0?`${state.practiceAnswered} из ${state.practiceTotal} заданий`:'впереди';
    const check=state.retained?'подтверждена после паузы':state.independent?'пройдена самостоятельно':state.independentObjectives>0?`${state.independentObjectives} из ${state.objectiveTotal} целей`:'впереди';
    return <li key={chapter.id} className={'course-chapter'+(current?' is-current':'')}>
     <div className="course-chapter-main">
      <h2><span className="course-chapter-number">{searchLevel==='all'?chapter.level+' · ':''}{chapter.id.split('.').at(-1)}</span><button onClick={()=>navigate('deep',chapter.id+'~'+(query&&anchor?anchor:'study'))}>{chapter.title}</button></h2>
      <p className="course-chapter-goal">{chapter.objectives[0]?.label??chapter.summary}</p>
      <div className="course-chapter-status" aria-label="Прогресс по теме">
       <span><span>Теория:</span> {theory}</span>
       <span><span>Практика:</span> {practice}</span>
       <span className={state.independent||state.retained?'is-confirmed':''}><span>Проверка:</span> {check}</span>
      </div>
      {query&&matchedIn&&<p className="course-search-match">Найдено в разделе «{matchedIn}»</p>}
      {searching&&snippet&&<p className="course-search-excerpt">{snippet}</p>}
     </div>
     <div className="course-chapter-action">
      {current&&<span className="course-current-label">Ваш следующий шаг</span>}
      {searching?<button onClick={()=>navigate('deep',chapter.id+(anchor?'~'+anchor:''))} aria-label={'Открыть объяснение: '+chapter.title}>Открыть объяснение</button>:<button onClick={()=>navigate(next.page,next.id)} aria-label={next.label+': '+chapter.title}>{next.label}<ArrowRight size={16}/></button>}
     </div>
    </li>;
   })}
  </ol>:<ol className="course-situation-list" aria-label="Ситуации курса">
   {situations.map(unit=>{
    const related=situationChapters.get(unit.id)??[];
    return <li key={unit.id} className="course-situation">
     <div className="course-situation-main">
      <p className="course-situation-level">{unit.level} · {unit.domain}</p>
      <h2>{unit.title}</h2>
      <p className="course-situation-goal">{unit.goal}</p>
      {related.length>0&&<div className="course-situation-grammar">
       <span>Грамматика этой ситуации</span>
       <div>{related.map(chapter=><button key={chapter.id} onClick={()=>navigate('deep',chapter.id+'~study')}>{chapter.title}<ArrowRight size={14}/></button>)}</div>
      </div>}
     </div>
     <button className="course-situation-open" onClick={()=>navigate('life',unit.id)}>Открыть ситуацию<ArrowRight size={16}/></button>
    </li>;
   })}
  </ol>}

  {resultCount===0&&<section className="course-overview-empty" aria-labelledby="course-empty-title">
   <h2 id="course-empty-title">{mode==='situations'&&level==='A0'&&!query?'Ситуации начинаются с A1':'По этому запросу ничего не найдено'}</h2>
   <p>{mode==='situations'&&level==='A0'&&!query?'В A0 разберите основы, затем применяйте их в жизненных темах. Ситуации остальных уровней уже доступны.':'Попробуйте другое слово или посмотрите темы всех уровней.'}</p>
   <button onClick={resetFilters}>Сбросить фильтры<ArrowRight size={16}/></button>
  </section>}

  {mode==='chapters'&&(application||academy)&&<section className="course-application" aria-label="Применение текущей темы">
   <div><span>Применение текущей темы</span><h2>{application?.title??academy?.title}</h2></div>
   <button onClick={()=>application?navigate('life',application.id):navigate('academy',academy!.id)}>Открыть {application?'ситуацию':'тему'}<ArrowRight size={16}/></button>
  </section>}

  <details className="course-extra-materials">
   <summary>Справочники и дополнительные материалы</summary>
   <p>Все материалы курса доступны и отдельно — когда нужно найти объяснение или больше примеров.</p>
   <nav aria-label="Дополнительные материалы курса">
    <button onClick={()=>navigate('reference')}><span>Полный учебник</span><small>Поиск по объяснениям, таблицам и примерам</small><ArrowRight size={16}/></button>
    <button onClick={()=>navigate('grammar-guide')}><span>Грамматический справочник</span><small>Правила, формы и окончания</small><ArrowRight size={16}/></button>
    <button onClick={()=>navigate('academy')}><span>Тематические занятия</span><small>Дополнительные тексты и задания</small><ArrowRight size={16}/></button>
    <button onClick={()=>navigate('contexts')}><span>Городские тексты</span><small>Объявления, расписания и ситуации</small><ArrowRight size={16}/></button>
    <button onClick={()=>navigate('legacy-route')}><span>Прежний курс по модулям</span><small>Базовые уроки и их сохранённый прогресс</small><ArrowRight size={16}/></button>
   </nav>
  </details>
 </section>;
}
