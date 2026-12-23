'use client';
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore,type ReactNode} from 'react';
import {Check,Cloud,ArrowRight} from 'lucide-react';
import {useLearning,type Learning} from './useLearning';
import {useReviewCount} from './useReviewCount';
import {RomanianText,RomanianTextProvider} from './RomanianText';
import {preloadGlossary} from './useGlossary';
import TodayPage from '../screens/TodayPage';
import {LessonRoute} from '../screens/lesson-route';
import PathPage from '../screens/PathPage';
import {ActiveStudySession} from '../../lib/course/active-study-session';
import {resumeSessionDestination} from '../../lib/course/study-navigation';
import {isEndingGroup} from '../../lib/course/ending-practice';
import {studyDays} from '../shell/study-days';
import {bucharestDay} from '../../lib/course/daily-event';
import {chatGPTSignInPath} from '../../lib/auth-paths';
import {AppShell} from '../shell/AppShell';
import {pageHref,readLocation,writeLocation,lessonChapterId,lessonReturnLabel,showPathBack} from '../shell/routing';
// Every screen below reaches the course catalog, so each is its own chunk (see lib/course/content-client.ts).
const GrammarSystemGuide=lazy(()=>import('./GrammarSystemGuide'));
const RouteView=lazy(()=>import('./RouteView'));
const LessonView=lazy(()=>import('./LessonView'));
const TheoryView=lazy(()=>import('./TheoryView'));
const ReferenceView=lazy(()=>import('./ReferenceView'));
const ProgressView=lazy(()=>import('./ProgressView'));
const MissionView=lazy(()=>import('./MissionView'));
const AcademyView=lazy(()=>import('./AcademyView'));
const WritingStudio=lazy(()=>import('./WritingStudio'));
const CardsView=lazy(()=>import('./CardsView'));
const DeepChapterView=lazy(()=>import('./DeepCourse').then(m=>({default:m.DeepChapterView})));
const CheckFlow = lazy(() => import('../screens/CheckFlow').then(m => ({ default: m.CheckFlow })));
const TopicLesson = lazy(() => import('../screens/TopicLesson').then(m => ({ default: m.TopicLesson })));
const WordSets = lazy(() => import('../screens/WordSets').then(m => ({ default: m.WordSets })));
const TalkPage = lazy(() => import('../screens/TalkPage').then(m => ({ default: m.TalkPage })));
const Workbook = lazy(() => import('../screens/Workbook'));
const ExtraPractice = lazy(() => import('../screens/ExtraPractice').then(m => ({ default: m.ExtraPractice })));
const StudyProgress=lazy(()=>import('./DeepCourse').then(m=>({default:m.StudyProgress})));
const ListeningStudio=lazy(()=>import('./StudyStudio').then(m=>({default:m.ListeningStudio})));
const SpeakingStudio=lazy(()=>import('./StudyStudio').then(m=>({default:m.SpeakingStudio})));
const WritingPortfolio=lazy(()=>import('./StudyStudio').then(m=>({default:m.WritingPortfolio})));
const StudyDiagnostic=lazy(()=>import('./StudyDiagnostic').then(m=>({default:m.StudyDiagnostic})));
const ExamLab=lazy(()=>import('./ExamLab'));
const LearningSession=lazy(()=>import('./LearningSession'));
const ContextLibrary=lazy(()=>import('./ContextLibrary'));
const PracticeHub=lazy(()=>import('./PracticeHub'));
const ProgressOverview=lazy(()=>import('./ProgressOverview'));
const EndingTrainer=lazy(()=>import('./EndingTrainer'));
const ReviewView=lazy(()=>import('./ReviewView'));
const ReviewPage=lazy(()=>import('../screens/ReviewPage'));
const LifeView=lazy(()=>import('./LifeView'));
const ExamView=lazy(()=>import('./ExamView'));
const ClinicView=lazy(()=>import('./ClinicView'));
const DictionaryPage=lazy(()=>import('../screens/DictionaryPage'));
const ProgressPage=lazy(()=>import('../screens/ProgressPage'));
const ReferencePage=lazy(()=>import('../screens/ReferencePage'));
const GrammarTablesPage=lazy(()=>import('../screens/GrammarTablesPage').catch(()=>({
 default:()=> <div role="alert">Не удалось загрузить таблицы. <button onClick={()=>window.location.reload()}>Повторить загрузку</button></div>,
})));
const screenFallback=<p role="status">Открываем раздел…</p>;

// Wait before mounting a workspace that would otherwise overwrite an old draft.
function SessionContent({scope, route, children}: {scope: string | null; route?: string; children: ReactNode}) {
 const [state, setState] = useState<'waiting' | 'ready' | 'failed'>(scope ? 'waiting' : 'ready');
 useEffect(() => {
  if (state !== 'waiting') return;
  let active = true;
  void import('../../lib/course/study-session').then(module => module.prepareSessionArchive(scope, route))
   .then(() => { if (active) setState('ready'); }, () => { if (active) setState('failed'); });
  return () => { active = false; };
 }, [scope, route, state]);
 if (state === 'failed') return <p role="alert">Не удалось загрузить сохранённый подход. <button onClick={() => setState('waiting')}>Повторить</button></p>;
 return state === 'ready' ? children : screenFallback;
}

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
 const {snapshot, derived, watermark, hasSnapshot} = learning;
 const showNav=loc.page!=='learn';
 const reviewCount=useReviewCount(learning.snapshot,accountScope,showNav&&learning.status!=='loading');
 const [today, setToday] = useState(() => bucharestDay(Date.now()));
 useEffect(() => {
  const updateDay = () => setToday(bucharestDay(Date.now()));
  const timer = window.setInterval(updateDay, 60_000);
  window.addEventListener('focus', updateDay);
  return () => { window.clearInterval(timer); window.removeEventListener('focus', updateDay); };
 }, []);
 const days = useMemo(() => showNav && today && (hasSnapshot || guest)
  ? studyDays(snapshot, today, derived ? {derived, watermark: watermark ?? null} : undefined)
  : undefined, [showNav, today, hasSnapshot, guest, snapshot, derived, watermark]);
 // Fetch the language index after hydration, off the first load, so word highlights appear within a moment.
 useEffect(()=>{const idle=window.requestIdleCallback?.bind(window)??((fn:()=>void)=>window.setTimeout(fn,200));idle(preloadGlossary);},[]);
 const signInHref=chatGPTSignInPath((typeof window==='undefined'?'/':window.location.pathname)+search);
 const exitLesson=useCallback(()=>{
  if(history.state?.from&&history.state.from.page!=='learn'){history.back();return;}
  history.replaceState(null,'',pageHref('course',undefined,sync));
  window.dispatchEvent(new Event('romana:navigate'));window.scrollTo({top:0,behavior:'instant'});
 },[sync]);
 // Reading a stored practice round needs the course chapters, so that module is loaded on demand.
 const studySession=useRef<typeof import('../../lib/course/study-session')|null>(null);
 const navSeq=useRef(0);
 const sessionPending=useRef(false);
 const navigate:Navigate=(page,id,options)=>{
  if(sessionPending.current&&page==='session')return;
  const token=++navSeq.current;
  const go=(target:string|undefined)=>{
   writeLocation(history,loc,{page,id:target},sync,options?.replace);
   window.dispatchEvent(new Event('romana:navigate'));
   if (!options?.replace) {
    document.querySelector('.rl-shell-content')?.scrollTo({top:0,behavior:'instant'});
    window.scrollTo({top:0,behavior:'instant'});
   }
  };
  if(page==='session'&&loc.page!=='session'){
   const resume=(module:NonNullable<typeof studySession.current>)=>{
    let saved=sessionMemory.read();
    if(!saved)try{saved=module.readStoredStudySession(window.sessionStorage,accountScope,learning.snapshot.study)}catch{}
    return resumeSessionDestination(id,saved,accountScope);
   };
   // The round in memory needs no chapters; only the stored one does.
   if(!id||sessionMemory.read()){const saved=sessionMemory.read();return go(resumeSessionDestination(id,saved,accountScope))}
   const preparing=studySession.current?.prepareSessionArchive(accountScope,id);
   if(studySession.current&&!preparing)return go(resume(studySession.current));
   // Only the latest navigation counts: leaving or going Back while the module loads must not be undone.
   const startedAt=JSON.stringify(readLocation(window.location.search));
   const stillHere=()=>token===navSeq.current&&JSON.stringify(readLocation(window.location.search))===startedAt;
   sessionPending.current=true;
   const ready=preparing?preparing.then(()=>studySession.current!):import('../../lib/course/study-session').then(async module=>{
    await module.prepareSessionArchive(accountScope,id);
    return module;
   });
   void ready.then(module=>{
    sessionPending.current=false;
    studySession.current=module;
    if(stillHere())go(resume(module));
   },()=>{sessionPending.current=false;if(stillHere())go(id)});
   return;
  }
  go(id);
 };
 const focus=['session','lesson','legacy-review','endings','clinic','life','examB2','deep-practice','diagnostic','exam-lab'].includes(loc.page);
 const saveStatus=<span className="edition-save" aria-live="polite">{learning.status==='saved'?<Check size={14}/>:<Cloud size={14}/>} {guest?'Вход не выполнен':learning.conflicts.length?'Есть ответы для разбора':learning.status==='loading'?'Загружаем прогресс':learning.status==='saved'?'Прогресс сохранён':learning.status==='saving'?'Сохраняем…':learning.status==='signin'?'Войдите для сохранения':learning.hasPending?'Есть несохранённые ответы':'Не удалось обновить прогресс'}</span>;
 const primary=()=>{
  // Nothing to show without any progress data (the catalog or the first load failed): the banner above offers a retry.
  if(learning.status==='error'&&!learning.hasSnapshot)return null;
  if(chapterId){
   const returnLabel=lessonReturnLabel(typeof window==='undefined'?undefined:history.state?.from?.page);
   const account=<div className="rl-shell-account rl-lesson-account">{saveStatus}
    {(accountScope===null||learning.status==='signin')&&<a href={signInHref} target="_top">Войти для сохранения прогресса</a>}
   </div>;
   return <LessonRoute chapterId={chapterId} learning={learning} navigate={navigate} onClose={exitLesson}
    returnLabel={returnLabel} account={account}/>;
  }
  if(learning.status==='loading')return <div className="loading-state">Загружаем твой курс…</div>;
  if(showPathBack(loc.page,typeof window==='undefined'?undefined:history.state?.from?.page)){
   const screen=loc.page==='listening'?<ListeningStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>
    :loc.page==='speaking'?<SpeakingStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>
    :<WritingPortfolio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   return <><button className="text-button" onClick={()=>history.back()}>← К пути</button>{screen}</>;
  }
  switch(loc.page){
   case 'today':return <TodayPage learning={learning} navigate={navigate} sessionMemory={sessionMemory}/>;
   case 'session':return <SessionContent key={`session:${accountScope}:${loc.id}`} scope={accountScope} route={loc.id}>
    <LearningSession sessionMemory={sessionMemory} id={loc.id} learning={learning} navigate={navigate}/>
   </SessionContent>;
   case 'contexts':return <ContextLibrary navigate={navigate}/>;
   case 'learn':
   case 'deep':return <DeepChapterView key={loc.page+loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'grammar-tables':return <GrammarTablesPage id={loc.id} navigate={navigate}/>;
   case 'grammar-guide':return <GrammarSystemGuide navigate={navigate} renderExample={(text,id)=><RomanianText text={text} chapterId={id} navigate={navigate}/>}/>;
   case 'deep-practice':
   case 'check':return <CheckFlow legacy={loc.page === 'deep-practice'} key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'talk':return <TalkPage key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'topic':return <TopicLesson key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'sets':return <WordSets key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'workbook':return <Workbook key={accountScope + ':' + loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'extra':return <ExtraPractice key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'listening':return <ListeningStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'speaking':return <SpeakingStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'portfolio':return <WritingPortfolio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'diagnostic':return <StudyDiagnostic key={loc.id} levelId={loc.id} learning={learning} navigate={navigate}/>;
   case 'legacy-route':return <RouteView learning={learning} navigate={navigate}/>;
   case 'academy':case 'readings':return <AcademyView key={loc.page+loc.id} id={loc.id} learning={learning} navigate={navigate} readingOnly={loc.page==='readings'}/>;
   case 'writing':return <WritingStudio key={loc.id} id={loc.id} learning={learning} navigate={navigate}/>;
   case 'cards':return <><CardsView learning={learning} navigate={navigate} id={loc.id}/><button className="text-button" onClick={()=>navigate('dictionary')}>Открыть полный словарь и заметки <ArrowRight size={17}/></button></>;
   case 'endings':{
    const group=isEndingGroup(loc.id)?loc.id:undefined;
    return <Suspense fallback={<p role="status">Открываем карточки…</p>}><EndingTrainer key={group} initialGroup={group} learning={learning} navigate={navigate}/></Suspense>;
   }
   case 'theory':return <TheoryView key={loc.id} id={loc.id||'A1.01'} navigate={navigate}/>;
   case 'lesson':return <LessonView key={loc.id} id={loc.id||'A1.01'} learning={learning} navigate={navigate}/>;
   case 'training':return <SessionContent key={`training:${accountScope}`} scope={accountScope}>
    <PracticeHub learning={learning} navigate={navigate} sessionMemory={sessionMemory}/>
   </SessionContent>;
   case 'dictionary':return <Suspense fallback={screenFallback}><DictionaryPage key={loc.id} initialId={loc.id} learning={learning} navigate={navigate}/></Suspense>;
   case 'reference':return loc.id && loc.id !== 'romanian-map' && loc.id !== 'grammar-guide' && !loc.id.includes('~textbook-')
    ? <ReferenceView key={loc.id} id={loc.id} navigate={navigate}/>
    : <Suspense fallback={screenFallback}><ReferencePage key={loc.id} initialId={loc.id} navigate={navigate}/></Suspense>;
   case 'legacy-reference':return <ReferenceView key={loc.id} id={loc.id} navigate={navigate}/>;
   case 'progress':return <Suspense fallback={screenFallback}><ProgressPage days={days} accountScope={accountScope} learning={learning} navigate={navigate}/></Suspense>;
   case 'legacy-progress':return <><ProgressOverview learning={learning} navigate={navigate}/><details className="workspace-more"><summary>Подробный журнал, навыки и история ответов</summary><StudyProgress learning={learning} navigate={navigate}/></details><details className="workspace-more"><summary>Экспорт, восстановление истории и прежний курс</summary><ProgressView learning={learning} navigate={navigate}/></details></>;
   case 'mission':return <MissionView key={loc.id} id={loc.id||'MISSION.A1.1'} learning={learning} navigate={navigate}/>;
   case 'exam-lab':return <ExamLab id={loc.id} learning={learning} navigate={navigate}/>;
   case 'review':return <Suspense fallback={screenFallback}><ReviewPage learning={learning} navigate={navigate}/></Suspense>;
   case 'legacy-review':case 'life':case 'examB2':case 'clinic':return null;
   case 'course':default:return <PathPage learning={learning} navigate={navigate} levelId={loc.id}/>;
  }
 };
 return <RomanianTextProvider learning={learning} resetKey={loc.page+'~'+(loc.id??'')}><AppShell page={loc.page} modalLesson={Boolean(chapterId)} sync={sync} reviewCount={reviewCount} days={days} navigate={navigate} onExitLesson={exitLesson} saveStatus={saveStatus} signInHref={guest ? signInHref : null} legacyFocus={focus}>
    {learning.status==='error'||(!guest&&learning.status==='signin')?<div className="sync-banner" role="alert">
      <span>{learning.error}{learning.status==='error'&&learning.hasPending?' Не закрывай вкладку до подтверждения сохранения.':''}</span>
      {guest||learning.status==='signin'?<a href={signInHref} target="_top">Войти через ChatGPT <ArrowRight size={16}/></a>:<button onClick={()=>void Promise.resolve(learning.retry()).catch(()=>{})}>{learning.hasPending?'Повторить сохранение':'Обновить прогресс'}</button>}
    </div>:null}
   {learning.recoveryWarning?<div className="sync-banner" role="alert">{learning.recoveryWarning}</div>:null}
   {learning.provisional?<div className="sync-banner" role="status">Показан предварительный прогресс. После сверки с сервером результаты обновятся.</div>:null}
   {learning.conflicts.length?<div className="sync-banner" role="alert"><div><strong>{learning.conflicts.length} ответов требуют разбора.</strong><p>Сохранённая попытка изменилась в другой вкладке или на другом устройстве. Эти локальные ответы сохранены отдельно в текущей вкладке; завершённые результаты не изменены. Остальная работа синхронизируется.</p><details><summary>Посмотреть причины</summary>{learning.conflicts.map(c=><p key={c.event.id}>{String(c.event.payload.itemId??c.event.payload.exerciseId??c.event.payload.chapterId??c.event.id)}: {c.reason}</p>)}</details></div><button onClick={learning.exportConflicts}>Скачать ответы для разбора</button></div>:null}
   <Suspense fallback={screenFallback}>{primary()}</Suspense>
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='legacy-review'}><ReviewView id={loc.page==='legacy-review'?loc.id:undefined} active={loc.page==='legacy-review'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='life'}><LifeView id={loc.page==='life'?loc.id:undefined} active={loc.page==='life'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='examB2'}><ExamView id={loc.page==='examB2'?loc.id:undefined} active={loc.page==='examB2'} learning={learning} navigate={navigate}/></RetainedTrainer>:null}
   {learning.status!=='loading'?<RetainedTrainer active={loc.page==='clinic'}><ClinicView learning={learning} navigate={navigate}/></RetainedTrainer>:null}
 </AppShell></RomanianTextProvider>
}
