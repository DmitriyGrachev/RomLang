'use client';

import {useEffect,useMemo,useState} from 'react';
import {ArrowRight,ChevronDown} from 'lucide-react';
import {deepChapters,deepChapterMap} from '../../lib/course/deep';
import {dictionary,lifeUnits} from '../../lib/course/data';
import {academyMap} from '../../lib/course/academy';
import {collectCards,filterCards} from '../../lib/course/cards';
import {russianCount} from '../../lib/course/curriculum';
import {DAILY_TARGETS,dailyStudyActivity,dailyStudyTarget,dueStudyChapters,studyContinuation} from '../../lib/course/daily-study';
import {chapterLearningState,chapterNextAction,resumableStudySession} from '../../lib/course/study-navigation';
import {DEEP_VERSION} from '../../lib/course/deep-engine';
import {readStoredStudySession,selectStudyMistakes,studySessionReport} from '../../lib/course/study-session';
import {readingPlace,readingStorage} from '../../lib/course/reading-place';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
import type {ActiveStudySession} from '../../lib/course/active-study-session';
import StudyStages from './StudyStages';

export default function TodayView({learning,navigate,sessionMemory}:{learning:Learning;navigate:Navigate;sessionMemory:ActiveStudySession}){
 const {snapshot,accountScope}=learning;
 const [now,setNow]=useState(()=>new Date());
 const [goalError,setGoalError]=useState('');
 const [bookmark]=useState(()=>readingPlace(readingStorage(),accountScope));
 const [rememberedSession]=useState(()=>{
  let previous=resumableStudySession(sessionMemory.read(),accountScope);
  if(!previous)try{previous=readStoredStudySession(window.sessionStorage,accountScope,snapshot.study)}catch{}
  return resumableStudySession(previous,accountScope);
 });
 const saved=resumableStudySession(rememberedSession,accountScope);

 useEffect(()=>{
  const update=()=>setNow(new Date());
  const timer=window.setInterval(update,60_000);
  window.addEventListener('focus',update);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',update)};
 },[]);

 const continuation=useMemo(()=>studyContinuation(deepChapters,snapshot.study)!,[snapshot.study]);
 const remembered=bookmark&&deepChapterMap.get(bookmark.chapterId);
 const latestWorkAt=useMemo(()=>snapshot.study.reduce((latest,event)=>
  event.chapterVersion===DEEP_VERSION&&deepChapterMap.has(event.chapterId)&&(event.action==='attempt'||event.action==='read')
   ?Math.max(latest,Date.parse(event.at)||0):latest,0),[snapshot.study]);
 // A completed practice/check must not be displaced by an older reading place.
 // The place itself stays stored and remains available as a secondary action.
 const hasBookmark=!!remembered&&bookmark.at>=latestWorkAt;
 // Opening or reading another chapter must not replace the saved exercise.
 const resumeRound=!!saved;
 const savedChapter=resumeRound
  ?deepChapterMap.get(saved.route.source)??deepChapterMap.get(saved.items[0]?.chapterId)
  :undefined;
 const chapter=savedChapter??(hasBookmark?remembered:continuation.chapter);
 // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Cache the chapter history scan across clock-only renders.
 const state=useMemo(()=>chapterLearningState(chapter,snapshot.study),[chapter,snapshot.study]);
 // eslint-disable-next-line react-hooks/preserve-manual-memoization -- Cache the next action across clock-only renders.
 const next=useMemo(()=>chapterNextAction(chapter,snapshot.study),[chapter,snapshot.study]);
 const target=dailyStudyTarget(snapshot.preferences);
 const {derived,watermark}=learning;
 const activity=useMemo(()=>dailyStudyActivity(snapshot,now,derived?{derived,watermark:watermark??null}:undefined),[snapshot,now,derived,watermark]);
 const due=useMemo(()=>dueStudyChapters(deepChapters,snapshot.study,now),[snapshot.study,now]);
 const mistakes=useMemo(()=>selectStudyMistakes(snapshot.study),[snapshot.study]);
 const dueWords=useMemo(()=>{
  const cards=collectCards(dictionary,snapshot.customCards);
  const filter={deck:'due' as const,level:'all' as const,topic:'all',query:''};
  const recall=filterCards(cards,snapshot,{...filter,mode:'recall'},now.getTime());
  const recognition=filterCards(cards,snapshot,{...filter,mode:'recognition'},now.getTime());
  return {recall:recall.length,recognition:recognition.length,total:new Set([...recall,...recognition].map(card=>card.id)).size};
 },[snapshot,now]);

 const isMistakeRound=!!resumeRound&&saved.route.source==='mistakes';
 const report=resumeRound?studySessionReport(saved):null;
 const activeStage=resumeRound?'practice':next.stage;
 const label=resumeRound?'Продолжить занятие':hasBookmark&&next.stage==='theory'?'Продолжить чтение':next.label;
 const theoryStatus=state.theoryRead?'Теория прочитана.':state.theoryOpened?'Теория открыта, чтение ещё не отмечено.':state.practiceAnswered>0?'Теория ещё не отмечена прочитанной.':'';
 const stageDescription=resumeRound
  ?saved.phase==='repair'?'Вернёмся к заданиям, в которых была ошибка.':'Серия сохранена. Продолжим с текущего задания.'
  :next.description;
 const sessionCount=Math.min(target,chapter.exercises.filter(exercise=>exercise.mode==='practice').length);
 const actionMeta=report
  ?saved?.phase==='repair'?`Осталось разобрать: ${report.repairRemaining}`:`${report.answered} из ${report.total} заданий выполнено`
  :next.stage==='practice'?russianCount(sessionCount,['задание','задания','заданий'])+' в коротком занятии'
  :next.stage==='check'?'Самостоятельная проверка темы':'Полное объяснение с примерами';
 const example=!isMistakeRound?chapter.examples[0]:undefined;
 const application=lifeUnits.find(unit=>chapter.legacyLessonIds.includes(unit.anchorLessonId));
 const academy=chapter.academyIds.map(id=>academyMap.get(id)).find(Boolean);
 const hasReviews=dueWords.total>0||due.length>0;
 const reviewLabel=dueWords.total>0?'Повторить слова':due.length>0?'Повторить тему':'Открыть слова';
 const wordMode=dueWords.recall>0?'recall':'recognition';
 const open=()=>{
  if(resumeRound)navigate('session',saved.route.id);
  else if(next.stage==='practice')navigate('session',chapter.id+'~'+target);
  else navigate(next.page,next.id);
 };
 const openReview=()=>{
  if(dueWords.total>0)navigate('cards','due~'+wordMode);
  else if(due[0])navigate('deep-practice',due[0].chapter.id+'~'+due[0].mode);
  else navigate('cards');
 };

 return <section className="study-home" aria-labelledby="home-title">
  <header className="study-home-heading">
   <h1 id="home-title">Сегодня</h1>
   <p>{snapshot.study.length?'Продолжим с того места, где остановились.':'Начните с первой темы. Следующий шаг всегда будет здесь.'}</p>
  </header>

  <div className="study-home-grid">
   <article className="study-next" aria-labelledby="next-topic-title">
    <p className="study-eyebrow">{resumeRound?'Ваше занятие':'Ваш следующий шаг'} · {chapter.level}</p>
    <h2 id="next-topic-title">{isMistakeRound?'Разбор ошибок':chapter.title}</h2>
    <p className="study-next-summary">{isMistakeRound?'Короткая практика по заданиям, к которым стоит вернуться.':chapter.summary}</p>
    <p className="study-next-mobile-status">{!isMistakeRound&&theoryStatus} {stageDescription}</p>
    {!isMistakeRound&&<div className="study-next-stages"><StudyStages chapterId={chapter.id} active={activeStage} navigate={navigate}/></div>}
    {example&&<div className="study-next-example">
     <p lang="ro">{example.ro}</p>
     <p className="study-example-translation">{example.ru}</p>
    </div>}
    <div className="study-next-action">
     <button className="study-primary" onClick={open}>{label}</button>
     <span className="study-action-meta">{actionMeta}</span>
    </div>
    <p className="study-next-status">{!isMistakeRound&&theoryStatus} {stageDescription}</p>
    {hasBookmark&&bookmark&&remembered&&(resumeRound||next.stage!=='theory')&&<button className="study-bookmark" onClick={()=>navigate('deep',remembered.id+'~study')}>
     Вернуться к чтению · {bookmark.label}<ArrowRight size={15}/>
    </button>}
   </article>

   <aside className="study-home-aside" aria-label="Повторение и курс">
    <section className={'study-review'+(!hasReviews?' is-empty':'')} aria-labelledby="review-title">
     <div className="study-review-heading">
      <h2 id="review-title">К повторению</h2>
      <div className="study-review-counts">
       {hasReviews?<>
        {dueWords.total>0&&<button onClick={()=>navigate('cards','due~'+wordMode)}>{russianCount(dueWords.total,['слово','слова','слов'])}</button>}
        {dueWords.total>0&&due.length>0&&<span aria-hidden="true"> · </span>}
        {due.length>0&&<button onClick={()=>navigate('deep-practice',due[0].chapter.id+'~'+due[0].mode)}>{russianCount(due.length,['тема','темы','тем'])}</button>}
       </>:<span>Пока всё спокойно</span>}
      </div>
     </div>
     <p className="study-review-description">{hasReviews?'Короткое занятие по уже изученному материалу.':'Изученные слова и темы появятся здесь, когда придёт время повторить.'}</p>
     <button className="study-secondary study-review-start" onClick={openReview}>{reviewLabel}</button>
    </section>
    <section className="study-course-access" aria-labelledby="course-access-title">
     <h3 id="course-access-title">Весь курс под рукой</h3>
     <p>Выберите тему или вернитесь к нужному объяснению.</p>
     <button className="study-text-link" onClick={()=>navigate('course',chapter.level)}>Открыть весь курс <ArrowRight size={16}/></button>
    </section>
   </aside>
  </div>

  {(application||academy)&&<section className="study-application" aria-label="Применение текущей темы">
   <span className="study-eyebrow">Применение</span>
   <button onClick={()=>application?navigate('life',application.id):navigate('academy',academy!.id)}>{application?.title??academy?.title}<ArrowRight size={16}/></button>
   <span>Связано с этой темой курса</span>
  </section>}

  <details className="study-daily-plan">
   <summary><span>Мой план на сегодня</span><span>{activity.today.total>0?`${activity.today.total} из ${target} заданий`:`${target} заданий`}<ChevronDown size={16}/></span></summary>
   <div className="study-daily-content">
    <fieldset>
     <legend>Сколько заданий в коротком занятии?</legend>
     <div className="study-target-options">{DAILY_TARGETS.map(value=><button key={value} aria-pressed={value===target} onClick={()=>{
      try{learning.send('preference',{dailyTarget:value});setGoalError('')}catch(error){setGoalError((error as Error).message)}
     }}>{value}</button>)}</div>
     <p>Эта же цель используется для плана на день.</p>
    </fieldset>
    {goalError&&<p className="study-goal-error" role="alert">{goalError}</p>}
    {!hasBookmark&&bookmark&&remembered&&<section className="study-saved-bookmark">
     <h3>Закладка чтения</h3>
     <button className="study-text-link" onClick={()=>navigate('deep',remembered.id+'~study')}>{remembered.title}<ArrowRight size={16}/></button>
     <p>{bookmark.label}</p>
    </section>}
    {activity.activeDaysThisWeek>0&&<section className="study-week" aria-labelledby="study-week-title">
     <h3 id="study-week-title">Практика за неделю</h3>
     <ol>{activity.week.map(day=><li key={day.date} className={day.total>0?'is-active':''}><time dateTime={day.date}>{new Date(day.date+'T12:00:00Z').toLocaleDateString('ru-RU',{weekday:'short',timeZone:'UTC'})}</time><strong>{day.total}</strong></li>)}</ol>
     <p>Дней с практикой: {activity.activeDaysThisWeek} из 7{activity.streak>0?' · '+russianCount(activity.streak,['день','дня','дней'])+' подряд':''}</p>
    </section>}
    {(mistakes.length>0||hasReviews)&&<section className="study-daily-reviews" aria-labelledby="daily-reviews-title">
     <h3 id="daily-reviews-title">Выбрать повторение</h3>
     {mistakes.length>0&&<button className="study-text-link" onClick={()=>navigate('session','mistakes~'+target)}>Разобрать ошибки · {mistakes.length}<ArrowRight size={16}/></button>}
     {dueWords.recall>0&&<button className="study-text-link" onClick={()=>navigate('cards','due~recall')}>Написать слово по памяти · {dueWords.recall}<ArrowRight size={15}/></button>}
     {dueWords.recognition>0&&<button className="study-text-link" onClick={()=>navigate('cards','due~recognition')}>Вспомнить перевод · {dueWords.recognition}<ArrowRight size={15}/></button>}
     {due.map(({chapter:topic,mode})=><button className="study-text-link" key={topic.id} onClick={()=>navigate('deep-practice',topic.id+'~'+mode)}>{topic.title}<ArrowRight size={15}/></button>)}
    </section>}
   </div>
  </details>
 </section>;
}
