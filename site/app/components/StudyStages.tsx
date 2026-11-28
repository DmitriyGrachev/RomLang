'use client';
import {BookOpen,PenLine,CheckCircle2,ChevronRight} from 'lucide-react';
import type {Navigate} from './CourseApp';
import type {StudyStage} from '../../lib/course/study-navigation';

export default function StudyStages({chapterId,active,navigate,onNavigate}:{chapterId:string;active:StudyStage;navigate:Navigate;onNavigate?:Navigate}){
 const go:Navigate=(page,id)=>{
  if(page==='session'&&typeof window!=='undefined'){
   const from=window.history.state?.from;
   if(from?.page==='session'&&typeof from.id==='string'&&[chapterId,'mistakes'].includes(from.id.split('~')[0]))id=from.id;
  }
  (onNavigate??navigate)(page,id);
 };
 const stages=[
  {id:'theory',label:'Теория',page:'deep',target:chapterId+'~study',Icon:BookOpen},
  {id:'practice',label:'Практика',page:'session',target:chapterId+'~10',Icon:PenLine},
  {id:'check',label:'Проверка',page:'deep-practice',target:chapterId+'~control',Icon:CheckCircle2},
 ];
 return <nav className="study-stages" aria-label="Этапы темы">{stages.map(({id,label,page,target,Icon},index)=><span className="study-stage-item" key={id}><button type="button" className={active===id?'is-active':''} aria-current={active===id?'step':undefined} onClick={()=>{const current=typeof window!=='undefined'?new URLSearchParams(window.location.search).get('page'):null;if(active!==id||current!==page)go(page,target)}}><Icon size={17} aria-hidden="true"/><span>{label}</span></button>{index<stages.length-1&&<ChevronRight className="study-stage-separator" size={15} aria-hidden="true"/>}</span>)}</nav>;
}
