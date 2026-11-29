'use client';
import {useState} from 'react';
import {ArrowRight} from 'lucide-react';
import {deepChapters,studyLevels} from '../../lib/course/deep';
import {chapterLearningState,chapterNextAction} from '../../lib/course/study-navigation';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';

export default function ProgressOverview({learning,navigate}:{learning:Learning;navigate:Navigate}){
 const [level,setLevel]=useState('all');
 const rows=deepChapters.filter(chapter=>level==='all'||chapter.level===level).map(chapter=>({chapter,state:chapterLearningState(chapter,learning.snapshot.study)}));
 const started=rows.filter(({state})=>state.theoryOpened||state.practiceAnswered||state.independentObjectives);
 const totals={read:rows.filter(({state})=>state.theoryRead).length,practice:rows.filter(({state})=>state.practiceComplete).length,independent:rows.reduce((n,{state})=>n+state.independentObjectives,0),retained:rows.reduce((n,{state})=>n+state.retainedObjectives,0),objectives:rows.reduce((n,{state})=>n+state.objectiveTotal,0)};
 return <section className="workspace-page study-progress-overview"><header className="workspace-page-heading"><h1>Ваш прогресс</h1><p>Что прочитано, отработано и получается самостоятельно.</p></header>
  <div className="workspace-section-heading"><h2>Четыре шага обучения</h2><label className="workspace-filter"><span className="sr-only">Уровень прогресса</span><select value={level} onChange={event=>setLevel(event.target.value)}><option value="all">Все уровни</option>{studyLevels.map(item=><option key={item}>{item}</option>)}</select></label></div>
  <div className="progress-milestones">
   <div><span>Теория прочитана</span><strong>{totals.read}<small> / {rows.length}</small></strong><p>Темы, которые вы отметили как прочитанные.</p></div>
   <div><span>Практика завершена</span><strong>{totals.practice}<small> / {rows.length}</small></strong><p>Темы, в которых выполнена вся серия практики.</p></div>
   <div><span>Самостоятельно</span><strong>{totals.independent}<small> / {totals.objectives}</small></strong><p>Умения, подтверждённые разными заданиями без помощи.</p></div>
   <div><span>Помню спустя время</span><strong>{totals.retained}<small> / {totals.objectives}</small></strong><p>Умения, подтверждённые отложенной проверкой.</p></div>
  </div>
  <p className="workspace-caption">Прочитанная тема ещё не означает освоенное правило. Подсказки помогают учиться; самостоятельные проверки учитываются отдельно.</p>
  <section className="workspace-section"><h2>Темы, к которым вы уже обращались</h2>{started.length?<ul className="workspace-row-list progress-topic-list">{started.map(({chapter,state})=>{
   const action=chapterNextAction(chapter,learning.snapshot.study);
   return <li key={chapter.id}><div><span className="workspace-eyebrow">{chapter.level}</span><h3>{chapter.title}</h3><p>{state.theoryRead?'Теория прочитана':state.theoryOpened?'Теория открыта':'Теория ещё не отмечена'} · практика {state.practiceAnswered}/{state.practiceTotal}</p><p>Самостоятельно: {state.independentObjectives}/{state.objectiveTotal} · спустя время: {state.retainedObjectives}/{state.objectiveTotal}</p></div><button className="text-button" onClick={()=>navigate(action.page,action.id)}>{action.label}<ArrowRight size={17}/></button></li>;
  })}</ul>:<div className="workspace-empty"><p>Здесь появятся ваши первые результаты. Начните с темы в курсе — прогресс будет сохраняться по мере работы.</p><button className="button green" onClick={()=>navigate('course')}>Открыть курс<ArrowRight size={17}/></button></div>}</section>
 </section>;
}
