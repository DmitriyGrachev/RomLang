'use client';

import {ArrowRight,BookOpen,Check,Target} from 'lucide-react';
import {deepChapters,studyLevels} from '../../lib/course/deep';
import {objectiveProgress} from '../../lib/course/deep-engine';
import {practiceItems} from '../../lib/course/practice-draft';
import {requiredPath} from '../../lib/course/learner-path';
import {chapterPracticeComplete} from '../../lib/course/deep-navigation';
import type {DeepChapter,StudyLevel} from '../../lib/course/deep-types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';

const stageNames:Record<StudyLevel,string>={A0:'Основы с нуля',A1:'Первые разговоры',A2:'Повседневная жизнь',B1:'Связная речь',B2:'Аргументы и нюансы'};

export function CourseStages({level,onSelect,learning}:{level:StudyLevel;onSelect:(level:StudyLevel)=>void;learning:Learning}){
 return <nav className="deep-stages" aria-label="Этапы курса от A0 до B2">{studyLevels.map(l=>{
  const chapters=requiredPath(deepChapters).filter(c=>c.level===l);
  const confirmed=chapters.filter(c=>objectiveProgress(c,learning.snapshot.study).every(g=>g.independent)).length;
  return <button type="button" key={l} aria-current={l===level?'step':undefined} className={l===level?'selected':''} onClick={()=>onSelect(l)}>
   <span className="deep-stage-level">{l}</span><strong>{stageNames[l]}</strong><small>{confirmed} / {chapters.length} глав проверено</small>
  </button>;
 })}</nav>;
}

export function DeepRoadmap({chapters,learning,navigate,recommendedId,view}:{chapters:DeepChapter[];learning:Learning;navigate:Navigate;recommendedId:string;view:'map'|'list'}){
 const history=learning.snapshot.study;
 return <ol className={'deep-roadmap '+(view==='list'?'compact':'')} aria-label="Главы выбранного уровня по порядку">{chapters.map(chapter=>{
  const position=deepChapters.filter(c=>c.level===chapter.level).findIndex(c=>c.id===chapter.id)+1;
  const goals=objectiveProgress(chapter,history);
  const confirmed=goals.length>0&&goals.every(g=>g.independent);
  const retained=confirmed&&goals.every(g=>g.retained);
  const practised=goals.some(g=>g.attempts>0);
  const viewed=history.some(e=>e.chapterId===chapter.id&&e.action==='view');
  const current=chapter.id===recommendedId;
  const status=retained?'Удержано спустя время':confirmed?'Самостоятельно применено':chapterPracticeComplete(chapter,history)?'Тренировка пройдена':practised?'В практике':viewed?'Теория открыта':'Новая глава';
  return <li key={chapter.id} className={(confirmed?'confirmed ':'')+(current?'recommended':'')}>
   <span className="deep-roadmap-node" aria-hidden="true">{confirmed?<Check size={21}/>:String(position).padStart(2,'0')}</span>
   <div className="deep-roadmap-card">
    <div className="deep-roadmap-meta"><span>{chapter.level} · Глава {position}</span>{current&&<strong>Твой следующий шаг</strong>}</div>
    <button className="deep-chapter-title" onClick={()=>navigate('deep',chapter.id)}>{chapter.title}</button>
    <p>{chapter.summary}</p>
    <div className="deep-chapter-meta"><span>{status}</span><span>{practiceItems(chapter,'practice',learning.snapshot.study).length} тренировочных заданий</span></div>
    <div className="deep-roadmap-actions"><button className={current?'button green':'text-button'} onClick={()=>navigate('deep',chapter.id+'~study')}><BookOpen size={16}/>{viewed?'Продолжить главу':'Начать главу'}<ArrowRight size={16}/></button>{(viewed||practised||confirmed)&&<button className="text-button" onClick={()=>navigate('deep-practice',chapter.id)}><Target size={16}/>К упражнениям</button>}</div>
   </div>
  </li>;
 })}</ol>;
}
