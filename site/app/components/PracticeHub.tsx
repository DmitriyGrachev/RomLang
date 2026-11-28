'use client';
import {useState} from 'react';
import {ArrowRight,RotateCcw,ChevronRight} from 'lucide-react';
import {deepChapters,deepChapterMap} from '../../lib/course/deep';
import {studyContinuation,dueStudyChapters,dailyStudyTarget} from '../../lib/course/daily-study';
import {chapterLearningState,resumableStudySession} from '../../lib/course/study-navigation';
import {readStoredStudySession,selectStudyMistakes,studySessionReport,studySessionStep} from '../../lib/course/study-session';
import type {ActiveStudySession} from '../../lib/course/active-study-session';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';

export default function PracticeHub({learning,navigate,sessionMemory}:{learning:Learning;navigate:Navigate;sessionMemory:ActiveStudySession}){
 const history=learning.snapshot.study;
 const [remembered]=useState(()=>{
  let previous=resumableStudySession(sessionMemory.read(),learning.accountScope);
  if(!previous)try{previous=readStoredStudySession(window.sessionStorage,learning.accountScope,history)}catch{}
  return resumableStudySession(previous,learning.accountScope);
 });
 const saved=resumableStudySession(remembered,learning.accountScope);
 const savedStep=saved?studySessionStep(saved):null;
 const savedChapter=saved?deepChapterMap.get(saved.route.source)??deepChapterMap.get(savedStep?.item.chapterId??saved.items[0]?.chapterId):undefined;
 const chapter=savedChapter??studyContinuation(deepChapters,history)?.chapter??deepChapters[0];
 const state=chapterLearningState(chapter,history);
 const due=dueStudyChapters(deepChapters,history);
 const mistakes=selectStudyMistakes(history,deepChapters);
 const target=dailyStudyTarget(learning.snapshot.preferences);
 const savedMistakes=saved?.route.source==='mistakes'?saved:null;
 const report=saved?studySessionReport(saved):null;
 const title=savedMistakes?'Разбор ошибок':chapter.title;
 const description=saved&&report
  ?saved.phase==='repair'?`Осталось разобрать: ${report.repairRemaining}. Продолжим сохранённый подход.`:`Выполнено ${report.answered} из ${report.total} заданий. Продолжим с текущего ответа.`
  :state.independent?'Самостоятельная проверка уже пройдена. Закрепите тему повторением спустя время.'
  :state.practiceComplete?'Практика выполнена. Проверьте, получается ли без подсказок.'
  :'Короткое занятие с объяснениями после каждого ответа.';
 const continuePractice=()=>{
  if(saved){navigate('session',saved.route.id);return;}
  if(state.independent){navigate('deep-practice',chapter.id+'~retention');return;}
  if(state.practiceComplete){navigate('deep-practice',chapter.id+'~control');return;}
  navigate('session',chapter.id+'~'+target);
 };
 const tools=[
  {page:'endings',title:'Окончания и артикли',description:'Короткие задания на форму слова.'},
  {page:'contexts',title:'Румынский в жизни',description:'Диалоги и тексты в знакомых ситуациях.'},
  {page:'writing',title:'Письменная мастерская',description:'От предложения к связному тексту.'},
  {page:'cards',title:'Мои слова',description:'Вспомнить перевод и написать слово.'},
 ];
 return <section className="workspace-page practice-hub">
  <header className="workspace-page-heading"><h1>Практика</h1><p>Закрепите текущую тему или вернитесь к тому, что пора повторить.</p></header>
  <div className="workspace-two-column">
   <section className="workspace-panel practice-continue"><p className="workspace-eyebrow">{saved?'Незавершённое занятие':'Текущая тема'} · {chapter.level}</p><h2>{title}</h2><p className="muted">{description}</p>
    <button className="button green" onClick={continuePractice}>{saved?'Продолжить занятие':state.independent?'Повторить тему':state.practiceComplete?'Проверить себя':'Начать практику'}<ArrowRight size={18}/></button>
    <button className="text-button" onClick={()=>navigate('deep',chapter.id+'~study')}>{saved?'Правило текущего задания':'Сначала прочитать правило'}</button>
   </section>
   <section className="workspace-panel workspace-panel-sage"><h2>Вернуться к трудному</h2><p>{savedMistakes?'Разбор ошибок уже начат. Можно продолжить с сохранённого задания.':mistakes.length?`${mistakes.length} заданий можно разобрать ещё раз.`:'После первых ответов здесь появятся задания, к которым полезно вернуться.'}</p><button className="button outline" disabled={!mistakes.length&&!savedMistakes} onClick={()=>navigate('session',savedMistakes?.route.id??'mistakes~'+target)}>{savedMistakes?'Продолжить разбор':'Работа над ошибками'} <RotateCcw size={17}/></button></section>
  </div>
  <section className="workspace-section"><div className="workspace-section-heading"><h2>Пора повторить</h2><span>{due.length} тем</span></div>
   {due.length?<ul className="workspace-row-list">{due.slice(0,6).map(({chapter:topic,mode})=><li key={topic.id}><button onClick={()=>navigate('deep-practice',topic.id+'~'+mode)}><span><strong>{topic.title}</strong><small>{topic.level} · {mode==='retention'?'Вспомнить спустя время':mode==='control'?'Самостоятельная проверка':'Повторная практика'}</small></span><ChevronRight size={20}/></button></li>)}</ul>:<p className="workspace-empty">Пока всё спокойно. Очередь появится после первых ответов — по результатам ваших проверок.</p>}
  </section>
  <section className="workspace-section"><h2>Выбрать навык</h2><div className="workspace-tool-grid">{tools.map(tool=><button key={tool.page} onClick={()=>navigate(tool.page)}><strong>{tool.title}</strong><span>{tool.description}</span><ArrowRight size={18}/></button>)}</div></section>
  <details className="workspace-more"><summary>Другие форматы и проверка уровня</summary><div className="workspace-link-grid">{[
   ['diagnostic','С чего начать'],['portfolio','Письменные работы и разбор'],['readings','Чтение по темам'],['speaking','Устная практика'],['listening','Аудирование'],['exam-lab','Подготовка к B2'],['legacy-training','Тренажёры прежнего курса'],
  ].map(([page,label])=><button className="text-button" key={page} onClick={()=>navigate(page,['speaking','listening'].includes(page)?chapter.id:undefined)}>{label}<ArrowRight size={16}/></button>)}</div></details>
 </section>;
}
