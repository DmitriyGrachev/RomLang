'use client';
import {CheckRun} from '../screens/CheckFlow';
import {SavedStudyAnswer} from './SavedStudyAnswer';
import CoverageAtlas from './CoverageAtlas';
import {AnswerDetail} from './AnswerDetail.tsx';
import {strandLabel} from '../../lib/course/exercise-visibility';
import {plainTask} from '../../lib/course/plain-task';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Headphones,Mic,PenLine,RotateCcw,Search,Target} from 'lucide-react';
import {deepChapters,deepChapterMap,deepCounts,studyLevels} from '../../lib/course/deep';
import {DEEP_VERSION,objectiveProgress,nextStudyReview,studyReviewMode,studyIssueCategories} from '../../lib/course/deep-engine';
import type {DeepChapter,StudyLevel} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import type {Learning} from './useLearning';
import {CourseStages,DeepRoadmap} from './DeepRoadmap';
import TextbookChapter from './TextbookChapter';
import {chapterNeighbors} from '../../lib/course/deep-navigation';
import {selectStudyMistakes} from '../../lib/course/study-session';
import {studyContinuation} from '../../lib/course/daily-study';
import {chapterLearningState} from '../../lib/course/study-navigation';

function useStudyTime(){
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{
  const update=()=>setNow(Date.now());
  const timer=window.setInterval(update,60000);
  window.addEventListener('focus',update);
  return ()=>{window.clearInterval(timer);window.removeEventListener('focus',update);};
 },[]);
 return [now,setNow] as const;
}

export function StudyLinks({id,navigate}:{id:string;navigate:Navigate}){return <div className="deep-actions"><button onClick={()=>navigate('deep',id)}><BookOpen size={17}/>Учебник</button><button onClick={()=>navigate('session',id+'~10')}><Target size={17}/>Короткое занятие</button><button onClick={()=>navigate('deep-practice',id)}><Target size={17}/>{id==='G.B2.26'?'Потренировать формы':'Практика'}</button><button onClick={()=>navigate('listening',id)}><Headphones size={17}/>Аудирование</button><button onClick={()=>navigate('speaking',id)}><Mic size={17}/>Речь</button><button onClick={()=>navigate('portfolio',id)}><PenLine size={17}/>{id==='G.B2.26'?'Написать синтез':'Письмо'}</button></div>}
export function StudyHeader({chapter,navigate,title}:{chapter:DeepChapter;navigate:Navigate;title?:string}){
 return <><div className="edition-study-top"><button className="text-button back" onClick={()=>navigate('deep',chapter.id)}><ArrowLeft size={16}/>К правилу</button><span className="study-context">{chapter.level} · {strandLabel(chapter.strand)}</span></div>
  <h1>{title??chapter.title}</h1><details className="edition-study-modes"><summary>Другие занятия по главе</summary><StudyLinks id={chapter.id} navigate={navigate}/><button className="text-button" onClick={()=>navigate('grammar-guide')}>Справочник грамматики →</button></details></>;
}
export function MissingChapter({navigate}:{navigate:Navigate}){return <section className="deep-page"><h1>Выбери тему</h1><p>Найди нужное понятие в общем маршруте или справочнике.</p><button className="button green" onClick={()=>navigate('route')}>Открыть маршрут</button></section>}

function ChapterNavigation({chapter,navigate}:{chapter:DeepChapter;navigate:Navigate}){
 const {previous,next}=chapterNeighbors(chapter.id);
 return <nav className="deep-chapter-nav" aria-label="Переход между главами">
  {previous?<button onClick={()=>navigate('deep',previous.id)}><small><ArrowLeft size={15}/>Предыдущая глава</small><strong>{previous.level} · {previous.title}</strong></button>:<button onClick={()=>navigate('route',chapter.level)}><small><ArrowLeft size={15}/>Карта курса</small><strong>Все главы от A0 до B2</strong></button>}
  {next?<button onClick={()=>navigate('deep',next.id+'~study')}><small>Следующая глава<ArrowRight size={15}/></small><strong>{next.level} · {next.title}</strong></button>:<button onClick={()=>navigate('route',chapter.level)}><small>Последняя глава маршрута</small><strong>Вернуться к карте курса<ArrowRight size={15}/></strong></button>}
 </nav>;
}

export function DeepRoute({learning,navigate,levelId}:{learning:Learning;navigate:Navigate;levelId?:string}){
 const history=learning.snapshot.study;
 const [now]=useStudyTime();
 const next=studyContinuation(deepChapters,history)?.chapter??deepChapters[0];
 const [level,setLevel]=useState<StudyLevel>(studyLevels.includes(levelId as StudyLevel)?levelId as StudyLevel:next.level);
 const [query,setQuery]=useState('');
 const [view,setView]=useState<'map'|'list'>('map');
 const chooseLevel=(value:StudyLevel)=>{setLevel(value);setQuery('')};
 const list=deepChapters.filter(c=>c.level===level&&(!query.trim()||[c.title,c.summary,c.strand,strandLabel(c.strand),...c.examples.map(e=>e.ro)].join(' ').toLocaleLowerCase('ro').includes(query.toLocaleLowerCase('ro'))));
 const hasHistory=history.some(e=>deepChapterMap.has(e.chapterId));
 const due=deepChapters.filter(c=>{const date=nextStudyReview(c.id,history,c,now);return date&&Date.parse(date)<=now});
 return <section className="deep-page deep-route">
  <div className="deep-hero"><div>
   <p className="study-context">Румынский для жизни в Бухаресте · A0 → B2</p>
   <h1>Карта курса</h1>
   <p className="deep-lead">Понять язык, шаг за шагом. У каждой главы есть объяснение, практика и самостоятельная проверка. Все темы доступны в любом порядке.</p>
   <div className="button-row"><button className="button green" onClick={()=>navigate('deep',next.id+'~study')}>{hasHistory?'Продолжить маршрут':'Начать с основ'}<ArrowRight size={18}/></button><button className="button outline" onClick={()=>navigate('deep-reference')}>Найти понятие<Search size={17}/></button><button className="button outline" onClick={()=>navigate('grammar-guide')}>Как устроена грамматика</button></div>
   <p className="deep-route-next">Следующий шаг: {next.level} · {next.title}</p>
  </div><div className="deep-hero-note"><span className="deep-number">{deepCounts.chapters}</span><strong>глав с подробным разбором</strong><p>{deepCounts.objectives} учебных целей · {deepCounts.practice} тренировочных заданий</p><small>Пройденная серия и подтверждённое умение отмечаются отдельно.</small></div></div>
  <CourseStages level={level} onSelect={chooseLevel} learning={learning}/>
  <div className="deep-map-heading"><h2>{level==='A0'?'A0 · С нуля':level+' · Главы по порядку'}</h2><div className="deep-tabs" aria-label="Вид маршрута"><button aria-pressed={view==='map'} className={view==='map'?'selected':''} onClick={()=>setView('map')}>Карта</button><button aria-pressed={view==='list'} className={view==='list'?'selected':''} onClick={()=>setView('list')}>Список</button></div></div>
  <div className="deep-filter"><div className="deep-tabs" aria-label="Уровень">{studyLevels.map(l=><button key={l} aria-pressed={level===l} className={level===l?'selected':''} onClick={()=>chooseLevel(l)}>{l==='A0'?'С нуля':l}</button>)}</div><label className="deep-search"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Тема, форма или пример" aria-label="Поиск главы"/></label></div>
  <p className="muted">{level==='A0'?'Начинаем с устройства предложения, затем разбираем буквы, чтение и формы слов.':'Выбирай тему или двигайся по порядку.'} {list.length} глав. Повторение спустя сутки не мешает перейти дальше.</p>
  <div className="deep-map-legend"><span><i className="confirmed"/>Проверено самостоятельно</span><span><i className="recommended"/>Следующий шаг</span><span><i/>Можно открыть</span></div>
  <DeepRoadmap chapters={list} learning={learning} navigate={navigate} recommendedId={next.id} view={view}/>
  {!list.length&&<p role="status">По этому запросу главы не найдены. Попробуй другую форму или уровень.</p>}
  <div className="deep-shortcuts"><button onClick={()=>navigate('today')}>План на сегодня<ArrowRight size={18}/></button><button onClick={()=>navigate('training')}>Все тренажёры<Target size={18}/></button><button onClick={()=>navigate('contexts')}>Жизненные ситуации<BookOpen size={18}/></button><button onClick={()=>navigate('portfolio')}>Мои письменные работы<PenLine size={18}/></button><button onClick={()=>navigate('speaking',next.id)}>Устная практика<Mic size={18}/></button><button onClick={()=>navigate('exam-lab')}>Подготовка к B2<Target size={18}/></button>{due.length>0&&<button onClick={()=>navigate('deep-practice',due[0].id+'~'+studyReviewMode(due[0].id,history,now,due[0]))}>Повторить {due.length} {due.length===1?'тему':'тем'}<RotateCcw size={18}/></button>}</div>
  <details className="deep-related"><summary>Прежняя карта: базовые уроки и жизненные темы</summary><p>Результаты прежнего курса сохранены. Его карта с модулями доступна отдельно от нового маршрута A0–B2.</p><div className="button-row"><button className="button outline" onClick={()=>navigate('legacy-route')}>Карта 192 базовых уроков</button><button className="button outline" onClick={()=>navigate('academy')}>76 жизненных тем</button><button className="button outline" onClick={()=>navigate('life')}>Ситуации в Бухаресте</button></div></details>
 </section>
}

export function DeepChapterView({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const [chapterId,initialAnchor]=(id??'').split('~');
 const chapter=deepChapterMap.get(chapterId);
 const [error,setError]=useState('');
 const viewed=useRef('');
 const pendingRead=useRef<{chapterId:string;resolve:(accepted:boolean)=>void}|null>(null);
 const viewIntent=id?.split('~').includes('study')?'study':'reference';
 useEffect(()=>{
  if(!chapter||learning.status==='loading'||viewed.current===id)return;
  viewed.current=id??'';
  const prior=learning.snapshot.study.filter(e=>e.chapterId===chapter.id&&e.chapterVersion===DEEP_VERSION&&e.action==='view');
  if(viewIntent==='study'||!prior.length){
   try{learning.send('study',{chapterId:chapter.id,action:'view',viewIntent});}catch(error){queueMicrotask(()=>setError((error as Error).message));}
  }
 },[chapter,id,viewIntent,learning]);
 useEffect(()=>{
  const pending=pendingRead.current;
  if(!pending)return;
  if(pending.chapterId!==chapterId){pendingRead.current=null;pending.resolve(false);return;}
  if(learning.status==='error'||learning.status==='signin'){
   pendingRead.current=null;
   queueMicrotask(()=>setError(learning.error||'Не удалось сохранить отметку. Попробуйте ещё раз.'));
   pending.resolve(false);
  }else if(learning.status==='saved'){
   const accepted=!!chapter&&chapterLearningState(chapter,learning.snapshot.study).theoryRead;
   pendingRead.current=null;
   if(!accepted)queueMicrotask(()=>setError('Сохранение завершилось без отметки о чтении. Повторите попытку.'));
   pending.resolve(accepted);
  }
 },[chapter,chapterId,learning.status,learning.error,learning.snapshot.study]);
 useEffect(()=>()=>{pendingRead.current?.resolve(false);pendingRead.current=null;},[]);
 if(!chapter)return <MissingChapter navigate={navigate}/>;
 const theoryRead=chapterLearningState(chapter,learning.snapshot.study).theoryRead;
 const markRead=()=>{
  if(learning.accountScope===null)return Promise.resolve(false);
  if(learning.status==='loading'||learning.status==='signin'){
   setError(learning.status==='signin'?(learning.error||'Восстановите вход, чтобы сохранить отметку.'):'Дождитесь загрузки прогресса и попробуйте ещё раз.');
   return Promise.resolve(false);
  }
  if(theoryRead&&learning.status==='saved'){setError('');return Promise.resolve(true);}
  return new Promise<boolean>(resolve=>{
   if(pendingRead.current){resolve(false);return;}
   try{
    setError('');pendingRead.current={chapterId:chapter.id,resolve};
    if(!theoryRead)learning.send('study',{chapterId:chapter.id,action:'read'});
    // send accepts an optimistic event. Navigation waits for confirmed sync.
    void learning.retry();
   }catch(error){pendingRead.current=null;setError(error instanceof Error?error.message:'Не удалось сохранить отметку. Попробуйте ещё раз.');resolve(false);}
  });
 };
 return <TextbookChapter chapter={chapter} navigate={navigate} accountScope={learning.accountScope} studying={id?.split('~').includes('study')??false} footer={<ChapterNavigation chapter={chapter} navigate={navigate}/>} error={error} initialAnchor={initialAnchor==='study'?undefined:initialAnchor} theoryRead={theoryRead} onMarkRead={markRead}/>;
}

export function DeepPracticeView({id, learning, navigate}: {id?: string; learning: Learning; navigate: Navigate}) {
  const chapter = deepChapterMap.get((id ?? '').split('~')[0]);
  if (!chapter || !id) return <MissingChapter navigate={navigate}/>;
  if (learning.status === 'loading') return <p role="status">Восстанавливаем занятие…</p>;
  return <CheckRun key={JSON.stringify([learning.accountScope, id])} chapter={chapter}
    id={id} learning={learning} navigate={navigate} legacy/>;
}

export function StudyProgress({learning,navigate}:{learning:Learning;navigate:Navigate}){
 const history=learning.snapshot.study;const [level,setLevel]=useState<string>('all');
 const chapters=deepChapters.filter(c=>level==='all'||c.level===level);
 const progress=chapters.map(c=>({chapter:c,goals:objectiveProgress(c,history)}));
 const mistakes=selectStudyMistakes(history,chapters);
 const all=progress.flatMap(p=>p.goals);const viewed=new Set(history.filter(e=>e.action==='view').map(e=>e.chapterId));
 const skills=[['reading','Чтение'],['listening','На слух'],['writing','Письмо'],['speaking','Речь']] as const;
 return <section className="deep-page"><p className="study-context">Подробный журнал</p><h1>Что уже получается</h1><p className="deep-lead">Посмотри, что ты изучил, применил самостоятельно и вспомнил спустя время. У каждого результата есть конкретная попытка.</p><select value={level} onChange={e=>setLevel(e.target.value)} aria-label="Уровень прогресса"><option value="all">Все уровни</option>{studyLevels.map(l=><option key={l}>{l}</option>)}</select><div className="deep-stats"><div><strong>{chapters.filter(c=>viewed.has(c.id)).length}<small> / {chapters.length}</small></strong><span>глав открыто</span></div><div><strong>{all.filter(x=>x.independent).length}<small> / {all.length}</small></strong><span>правил применено без помощи</span></div><div><strong>{all.filter(x=>x.retained).length}</strong><span>правил вспомнил спустя время</span></div></div><p className="fine-print">Чтобы показать, что ты умеешь применять правило, пройди две разные проверки без помощи. Если ошибёшься, попробуй ещё раз на новом примере. Проверить, помнишь ли ты правило, можно через сутки или позже. Знакомые задания снова учитываются через три недели.</p>
  <div className="deep-skill-grid">{skills.map(([key,title])=>{const relevant=history.filter(e=>e.skill===key&&['attempt','writing','speaking','listening'].includes(e.action)&&chapters.some(c=>c.id===e.chapterId));const legacyReading=key==='reading'?Object.values(learning.snapshot.attempts).map(a=>a[0]).filter(a=>a?.skill==='reading'&&(level==='all'||a.exerciseId.includes(level+'.'))).length:0;const teacher=history.filter(e=>e.skill===key&&e.action==='feedback'&&e.evaluation?.source==='teacher-reported'&&chapters.some(c=>c.id===e.chapterId));return <div key={key}><h3>{title}</h3><strong>{relevant.length+legacyReading}</strong><p>{key==='reading'?'проверок понимания текста':key==='listening'?'выполненных прослушиваний':'сохранённых работ'}</p>{key==='reading'?<small>{legacyReading} первых ответов из прежнего курса; {relevant.length} ответов в новых главах. История сохраняется без пересчёта.</small>:key==='listening'?<small>Синтетическая озвучка — учебная тренировка. Добавляй записи носителей из ресурсов.</small>:<small>{teacher.length?`${teacher.length} оценок преподавателя, внесённых вручную`:'Внешняя оценка пока не внесена'}</small>}</div>})}</div>
  <CoverageAtlas learning={learning} navigate={navigate}/>
  <h2>Мой журнал ошибок</h2>{mistakes.length>0&&<div className="deep-error-journal">{mistakes.slice(0,15).map(({chapterId,exerciseId})=>{
   const chapter=deepChapterMap.get(chapterId)!;
   const exercise=chapter.exercises.find(e=>e.id===exerciseId)!;
   const last=history.filter(e=>e.action==='attempt'&&e.exerciseId===exerciseId).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
   return <article key={exerciseId}><h3>{chapter.title}</h3><SavedStudyAnswer learning={learning} chapter={chapter} exerciseId={exerciseId} receipt={last}>
    <p>{plainTask(exercise).prompt}</p>
    <p>Твой ответ · <span lang="ro">{last?.answer}</span></p><AnswerDetail learning={learning} chapter={chapter} item={exercise} receipt={last}/><p>{plainTask(exercise).explanation}</p>
   </SavedStudyAnswer>
    <button className="text-button" onClick={()=>navigate('deep-practice',chapterId+'~'+(exercise.mode==='practice'?'control':'retention')+'~'+exercise.objectiveId)}>Проверить на другом примере →</button></article>;
  })}</div>}{history.filter(e=>e.action==='feedback'&&e.evaluation?.issues?.length).length?<div className="deep-error-journal">{[...history].reverse().filter(e=>e.action==='feedback'&&e.evaluation?.issues?.length&&chapters.some(c=>c.id===e.chapterId)).slice(0,15).map(e=><article key={e.id}><h3>{deepChapterMap.get(e.chapterId)?.title}</h3><p className="fine-print">{e.evaluation?.source==='teacher-reported'?'Разбор преподавателя, внесённый вручную':'Самопроверка'} · {new Date(e.at).toLocaleDateString('ru-RU')}</p>{e.evaluation?.issues?.map((issue,i)=><div className="deep-pitfall" key={i}><strong>{studyIssueCategories[issue.category]}</strong><p lang="ro"><s>{issue.fragment}</s> → {issue.correction}</p><p>{issue.why}</p></div>)}<button className="text-button" onClick={()=>navigate(e.skill==='speaking'?'speaking':'portfolio',e.targetId?e.chapterId+'~work~'+e.targetId:e.chapterId)}>Вернуться к работе →</button></article>)}</div>:<p className="muted">В разборе письменной или устной работы добавь фрагмент, исправление и объяснение. Эти записи соберутся здесь.</p>}<h2>Вопросы к проверке</h2>{history.filter(e=>e.action==='review'&&e.targetId).length?<ul className="deep-history">{history.filter(e=>e.action==='review'&&e.targetId).map(e=><li key={e.id}><strong>{deepChapterMap.get(e.chapterId)?.title}</strong><SavedStudyAnswer learning={learning} chapter={deepChapterMap.get(e.chapterId)} exerciseId={e.targetId}><p className="deep-saved-text">{e.answer}</p></SavedStudyAnswer></li>)}</ul>:<p className="muted">Спорный ответ можно сохранить для содержательного разбора из карточки упражнения.</p>}<h2>Последние действия</h2>{history.length?<ol className="deep-history">{[...history].reverse().slice(0,20).map(e=><li key={e.id}><strong>{deepChapterMap.get(e.chapterId)?.title??e.chapterId}</strong><span>{new Date(e.at).toLocaleString('ru-RU')} · {({view:'Открыта теория',read:'Теория отмечена прочитанной',help:'Открыта помощь',attempt:'Ответ',draft:'Черновик',writing:'Письменная работа',speaking:'Устная работа',listening:'На слух',review:'Разбор',feedback:'Обратная связь'} as const)[e.action]}{e.assisted?' · с помощью':''}{e.status==='correct'?' · верно':e.status==='spelling'?' · ошибка написания':e.status==='incorrect'?' · нужно повторить':''}</span>{e.answer&&e.action==='attempt'&&<SavedStudyAnswer learning={learning} chapter={deepChapterMap.get(e.chapterId)} exerciseId={e.exerciseId} receipt={e}><p lang="ro">{e.answer}</p></SavedStudyAnswer>}</li>)}</ol>:<p className="muted">Результаты появятся после первых действий. История прежнего курса находится ниже.</p>}
 </section>
}
