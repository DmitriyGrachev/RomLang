'use client';
import {lazy,Suspense,useCallback,useEffect,useMemo,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Check,Cloud,ArrowRight} from 'lucide-react';
import {useLearning,type Learning} from './useLearning';
import {RomanianTextProvider} from './RomanianText';
import GrammarSystemGuide from './GrammarSystemGuide';
import RouteView from './RouteView';
import LessonView from './LessonView';
import TheoryView from './TheoryView';
import DictionaryView from './DictionaryView';
import ReferenceView from './ReferenceView';
import ProgressView from './ProgressView';
import MissionView from './MissionView';
import TrainingView from './TrainingView';
import WordTrainer from './WordTrainer';
import AcademyView from './AcademyView';
import WritingStudio from './WritingStudio';
import CardsView from './CardsView';
import {DeepChapterView,DeepPracticeView,DeepReference,StudyProgress} from './DeepCourse';
import {ListeningStudio,SpeakingStudio,WritingPortfolio} from './StudyStudio';
import {StudyDiagnostic} from './StudyDiagnostic';
import ExamLab from './ExamLab';
import TodayPage from '../screens/TodayPage';
import {LessonRoute} from '../screens/lesson-route';
import LearningSession from './LearningSession';
import ContextLibrary from './ContextLibrary';
import PathPage from '../screens/PathPage';
import PracticeHub from './PracticeHub';
import ProgressOverview from './ProgressOverview';
import {ActiveStudySession} from '../../lib/course/active-study-session';
import {readStoredStudySession} from '../../lib/course/study-session';
import {resumeSessionDestination} from '../../lib/course/study-navigation';
import {isEndingGroup} from '../../lib/course/ending-practice';
import {exerciseMap,practiceExerciseMap,wordMap} from '../../lib/course/data';
import {dueReviewSummary} from '../../lib/course/round';
import {countSavedDictionaryWords} from '../../lib/course/cards';
import {chatGPTSignInPath} from '../../lib/auth-paths';
import {AppShell} from '../shell/AppShell';
import {pageHref,readLocation,writeLocation,lessonChapterId,lessonReturnLabel} from '../shell/routing';
const EndingTrainer=lazy(()=>import('./EndingTrainer'));
const ReviewView=lazy(()=>import('./ReviewView'));
const LifeView=lazy(()=>import('./LifeView'));
const ExamView=lazy(()=>import('./ExamView'));
const ClinicView=lazy(()=>import('./ClinicView'));
const DictionaryPage=lazy(()=>import('../screens/DictionaryPage'));
const ProgressPage=lazy(()=>import('../screens/ProgressPage'));
const ReferencePage=lazy(()=>import('../screens/ReferencePage'));
const screenFallback=<p role="status">Открываем раздел…</p>;

// Preserve in-flight rounds on navigation, but only build a trainer after its first visit.
function RetainedTrainer({active,children}:{active:boolean;children:ReactNode}){
 const [visited,setVisited]=useState(active);
 if(active&&!visited)setVisited(true);
 if(!active&&!visited)return null;
 return <div hidden={!active} inert={!active}><Suspense fallback={<p role="status">Открываем тренажёр…</p>}>{children}</Suspense></div>;
}

export type {Location} from '../shell/routing';
export type Navigate=(page:string,id?:string,options?:{replace?:boolean})=>void;
const currentSearch=()=>window.location.search;
const serverSearch=()=>'';
function subscribeRoute(notify:()=>void){
 window.addEventListener('popstate',notify);
 window.addEventListener('romana:navigate',notify);
 return()=>{window.removeEventListener('popstate',notify);window.removeEventListener('romana:navigate',notify)};
}
const practiceExerciseIds=new Set(practiceExerciseMap.keys());
export default function CourseApp({accountScope=null}:{accountScope?:string|null}){
 const learning=useLearning(accountScope);
 return <CourseWorkspace learning={learning}/>;
}
export function CourseWorkspace({learning}:{learning:Learning}){
 const {accountScope}=learning;
 const search=useSyncExternalStore(subscribeRoute,currentSearch,serverSearch);
 const loc=useMemo(()=>readLocation(search),[search]);
 const chapterId=loc.page==='learn'?lessonChapterId(loc.id):undefined;
 const sync=new URLSearchParams(search).get('sync');
 const [sessionMemory]=useState(()=>new ActiveStudySession());
 const guest=accountScope===null&&learning.status!=='loading';
 const {attempts, reviews, savedWords}=learning.snapshot;
 const showNav=loc.page!=='learn';
 const [reviewNow, setReviewNow]=useState(() => Date.now());
 const reviewSummary=useMemo(() => {
   if (!showNav) return null;
   return dueReviewSummary(reviews, attempts, exerciseMap, practiceExerciseIds, reviewNow);
 }, [showNav, reviews, attempts, reviewNow]);
 useEffect(() => {
   if (!reviewSummary || !Number.isFinite(reviewSummary.nextDue)) return;
   const delay=Math.min(2_147_483_647, Math.max(0, reviewSummary.nextDue-Date.now()));
   const timer=window.setTimeout(() => setReviewNow(Date.now()), delay);
   return () => window.clearTimeout(timer);
 }, [reviewSummary]);
 const savedWordCount=useMemo(() => showNav ? countSavedDictionaryWords(savedWords, wordMap) : 0, [showNav, savedWords]);
 const signInHref=chatGPTSignInPath((typeof window==='undefined'?'/':window.location.pathname)+search);
 const exitLesson=useCallback(()=>{
  if(history.state?.from&&history.state.from.page!=='learn'){history.back();return;}
  history.replaceState(null,'',pageHref('course',undefined,sync));
  window.dispatchEvent(new Event('romana:navigate'));window.scrollTo({top:0,behavior:'instant'});
 },[sync]);
 const navigate:Navigate=(page,id,options)=>{
  if(page==='session'&&loc.page!=='session'){
   let saved=sessionMemory.read();
   if(!saved)try{saved=readStoredStudySession(window.sessionStorage,accountScope,learning.snapshot.study)}catch{}
   id=resumeSessionDestination(id,saved,accountScope);
  }
  writeLocation(history,loc,{page,id},sync,options?.replace);
  window.dispatchEvent(new Event('romana:navigate'));
  if(!options?.replace)window.scrollTo({top:0,behavior:'instant'});
 };
 const focus=['session','lesson','review','words','endings','clinic','life','examB2','deep-practice','diagnostic','exam-lab'].includes(loc.page);
 const saveStatus=<span className="edition-save" aria-live="polite">{learning.status==='saved'?<Check size={14}/>:<Cloud size={14}/>} {guest?'Вход не выполнен':learning.conflicts.length?'Есть ответы для разбора':learning.status==='loading'?'Загружаем прогресс':learning.status==='saved'?'Прогресс сохранён':learning.status==='saving'?'Сохраняем…':learning.status==='signin'?'Войдите для сохранения':'Есть несохранённые ответы'}</span>;
 const primary=()=>{
  if(chapterId){
   const returnLabel=lessonReturnLabel(typeof window==='undefined'?undefined:history.state?.from?.page);
   const account=<div className="rl-shell-account rl-lesson-account">{saveStatus}
    {(accountScope===null||learning.status==='signin')&&<a href={signInHref} target="_top">Войти для сохранения прогресса</a>}
   </div>;
   return <LessonRoute chapterId={chapterId} learning={learning} navigate={navigate} onClose={exitLesson}
    returnLabel={returnLabel} account={account}/>;
  }
  if(learning.status==='loading')return <div className="loading-state">Загружаем твой курс…</div>;
  switch(loc.page){
   case 'today':return <TodayPage learning={learning} navigate={navigate} sessionMemory={sessionMemory}/>;
   case 'session':return <LearningSession sessionMemory={sessionMemory} key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'contexts':return <ContextLibrary navigate={navigate}/>;
   case 'learn':
   case 'deep':return <DeepChapterView key={loc.page+loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'grammar-guide':return <GrammarSystemGuide navigate={navigate}/>;
   case 'deep-practice':return <DeepPracticeView key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'listening':return <ListeningStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'speaking':return <SpeakingStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'portfolio':return <WritingPortfolio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'diagnostic':return <StudyDiagnostic key={loc.id} levelId={loc.id} learning={learning} navigate={navigate}/>;
   case 'legacy-route':return <RouteView learning={learning} navigate={navigate}/>;
   case 'academy':case 'readings':return <AcademyView key={loc.page+loc.id} id={loc.id} learning={learning} navigate={navigate} readingOnly={loc.page==='readings'}/>;
   case 'writing':return <WritingStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'cards':return <><CardsView key={loc.id} learning={learning} navigate={navigate} id={loc.id}/><button className="text-button" onClick={()=>navigate('dictionary')}>Открыть полный словарь и заметки <ArrowRight size={17}/></button></>;
   case 'endings':{
    const group=isEndingGroup(loc.id)?loc.id:undefined;
    return <Suspense fallback={<p role="status">Открываем карточки…</p>}><EndingTrainer key={group} initialGroup={group} learning={learning} navigate={navigate}/></Suspense>;
   }
   case 'theory':return <TheoryView key={loc.id} id={loc.id||'A1.01'} navigate={navigate}/>;
   case 'lesson':return <LessonView key={loc.id} id={loc.id||'A1.01'} learning={learning} navigate={navigate}/>;
   case 'training':return <PracticeHub learning={learning} navigate={navigate} sessionMemory={sessionMemory}/>;
   case 'legacy-training':return <><button className="text-button" onClick={()=>navigate('training')}>← К практике</button><TrainingView learning={learning} navigate={navigate}/></>;
   case 'words':return <WordTrainer learning={learning} navigate={navigate}/>;
   case 'dictionary':return <Suspense fallback={screenFallback}><DictionaryPage key={loc.id} initialId={loc.id} learning={learning} navigate={navigate}/></Suspense>;
   case 'legacy-dictionary':return <DictionaryView initialId={loc.id} learning={learning} navigate={navigate}/>;
   case 'reference':return loc.id?<ReferenceView key={loc.id} id={loc.id} navigate={navigate}/>:<Suspense fallback={screenFallback}><ReferencePage navigate={navigate}/></Suspense>;
   case 'legacy-textbook':return <DeepReference navigate={navigate}/>;
   case 'legacy-reference':return <ReferenceView key={loc.id} id={loc.id} navigate={navigate}/>;
   case 'progress':return <Suspense fallback={screenFallback}><ProgressPage learning={learning} navigate={navigate}/></Suspense>;
   case 'legacy-progress':return <><ProgressOverview learning={learning} navigate={navigate}/><details className="workspace-more"><summary>Подробный журнал, навыки и история ответов</summary><StudyProgress learning={learning} navigate={navigate}/></details><details className="workspace-more"><summary>Экспорт, восстановление истории и прежний курс</summary><ProgressView learning={learning} navigate={navigate}/></details></>;
   case 'mission':return <MissionView key={loc.id} id={loc.id||'MISSION.A1.1'} learning={learning} navigate={navigate}/>;
   case 'exam-lab':return <ExamLab id={loc.id} learning={learning} navigate={navigate}/>;
   case 'review':case 'life':case 'examB2':case 'clinic':return null;
   case 'course':default:return <PathPage learning={learning} navigate={navigate} levelId={loc.id}/>;
  }
 };
 return <RomanianTextProvider learning={learning} resetKey={loc.page+'~'+(loc.id??'')}><AppShell page={loc.page} modalLesson={Boolean(chapterId)} sync={sync} reviewCount={reviewSummary?.count ?? 0} savedWordCount={savedWordCount} navigate={navigate} onExitLesson={exitLesson} saveStatus={saveStatus} signInHref={guest ? signInHref : null} legacyFocus={focus}>
    {learning.status==='error'||(!guest&&learning.status==='signin')?<div className="sync-banner" role="alert"><span>{learning.error}</span>{guest||learning.status==='signin'?<a href={signInHref} target="_top">Войти через ChatGPT <ArrowRight size={16}/></a>:<button onClick={learning.retry}>Повторить сохранение</button>}</div>:null}
   {learning.recoveryWarning?<div className="sync-banner" role="alert">{learning.recoveryWarning}</div>:null}
   {learning.provisional?<div className="sync-banner" role="status">Показан предварительный прогресс. После сверки с сервером результаты обновятся.</div>:null}
   {learning.conflicts.length?<div className="sync-banner" role="alert"><div><strong>{learning.conflicts.length} ответов требуют разбора.</strong><p>Сохранённая попытка изменилась в другой вкладке или на другом устройстве. Эти локальные ответы сохранены отдельно в текущей вкладке; завершённые результаты не изменены. Остальная работа синхронизируется.</p><details><summary>Посмотреть причины</summary>{learning.conflicts.map(c=><p key={c.event.id}>{String(c.event.payload.itemId??c.event.payload.exerciseId??c.event.payload.chapterId??c.event.id)}: {c.reason}</p>)}</details></div><button onClick={learning.exportConflicts}>Скачать ответы для разбора</button></div>:null}
   {primary()}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='review'}><ReviewView active={loc.page==='review'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='life'}><LifeView id={loc.page==='life'?loc.id:undefined} active={loc.page==='life'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='examB2'}><ExamView id={loc.page==='examB2'?loc.id:undefined} active={loc.page==='examB2'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='clinic'}><ClinicView learning={learning} navigate={navigate}/></RetainedTrainer>:null}
 </AppShell></RomanianTextProvider>
}
