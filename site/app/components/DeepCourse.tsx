'use client';
import {LessonAudio, audioChoiceLanguage, hasLessonAudio, savedMarksNote} from '../screens/lesson-audio.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {stressMarker} from '../../lib/course/exercise-presentation.ts';
import {ArchivedAttempt} from './EditionHistory';
import {draftEditionNote, previousExerciseText} from '../../lib/course/editions';
import {queueStudyHelp, SavedStudyAnswer} from './SavedStudyAnswer';
import CoverageAtlas from './CoverageAtlas';
import {AnswerDetail} from './AnswerDetail.tsx';
import {answerSentence} from '../../lib/course/exercise-feedback';
import {normalizeRomanianDiacritics} from '../../lib/course/engine';
import {orderedOptions} from '../../lib/course/exercise-order';
import {objectiveMarker, practiceModes, practiceStatus, practiceTitle, strandLabel} from '../../lib/course/exercise-visibility';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Check,Headphones,Mic,PenLine,RotateCcw,Search,Target} from 'lucide-react';
import {deepChapters,deepChapterMap,deepCounts,studyLevels} from '../../lib/course/deep';
import {DEEP_VERSION,gradeDeepAnswer,objectiveProgress,nextStudyReview,studyReviewMode,retentionAccess,studyIssueCategories,studyAnswerFeedback} from '../../lib/course/deep-engine';
import type {DeepChapter,DeepExercise,StudyLevel} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import type {Learning} from './useLearning';
import {CourseStages,DeepRoadmap} from './DeepRoadmap';
import TextbookChapter from './TextbookChapter';
import ChoiceOptions from './ChoiceOptions';
import {RomanianText} from './RomanianText';
import {ExerciseLanguageHelp} from './CourseLanguageHelp';
import {chapterNeighbors,chapterPracticeComplete} from '../../lib/course/deep-navigation';
import {selectStudyMistakes} from '../../lib/course/study-session';
import {archiveAssistedInput,assistedInput,insertPracticeLetter,needsDraftChoice,PRACTICE_ANSWER_LIMIT,changePracticeItem,practiceItems,practiceSelection,practiceTiles,preparePracticeAttempt,readPracticeDraft,savePracticeDraft} from '../../lib/course/practice-draft';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event';
import {studyContinuation} from '../../lib/course/daily-study';
import {chapterLearningState} from '../../lib/course/study-navigation';
import {CLOCK_RETRY, newLearningEvent, studyContactTime} from '../../lib/course/learning-event';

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

export function DeepPracticeView({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const [chapterId,requested,objectiveId]=String(id??'').split('~');
 const chapter=deepChapterMap.get(chapterId);
 if(!chapter)return <MissingChapter navigate={navigate}/>;
 if(learning.status==='loading')return <p role="status">Восстанавливаем занятие…</p>;
 return <PracticeRun key={JSON.stringify([learning.accountScope,id])} chapter={chapter} route={id??chapterId} initialMode={requested==='retention'?'retention':requested==='control'?'control':'practice'} objectiveId={objectiveId} learning={learning} navigate={navigate}/>;
}

function PracticeRun({chapter,route,initialMode,objectiveId,learning,navigate}:{chapter:DeepChapter;route:string;initialMode:DeepExercise['mode'];objectiveId?:string;learning:Learning;navigate:Navigate}){
 const history=learning.snapshot.study;
 const [now,setNow]=useStudyTime();
 const [saved]=useState(()=>readPracticeDraft(learning.accountScope,route,chapter,initialMode,history,objectiveId,now));
 const [early,setEarly]=useState(initialMode==='retention'&&saved.mode==='practice');
 const [mode,setMode]=useState(saved.mode);
 const [index,setIndex]=useState(saved.index);
 const [ids,setIds]=useState(saved.ids);
 const [choiceRun,setChoiceRun]=useState(()=>typeof saved.choiceRun==='number'&&Number.isFinite(saved.choiceRun)?saved.choiceRun:history.length);
 const [answer,setAnswer]=useState(saved.answer);
 const [selectedTiles, setSelectedTiles] = useState<number[]>();
 const [help,setHelp]=useState(saved.help);
 const [wordHelp,setWordHelp]=useState(saved.wordHelp);
 const [receipt,setReceipt]=useState(saved.receipt);
 const [inputs,setInputs]=useState(saved.inputs);
 const [previousReceipt,setPreviousReceipt]=useState(saved.previousReceipt);
 const [openReview,setOpenReview]=useState('');
 const [reviewedFamilies,setReviewedFamilies]=useState<string[]>([]);
 const [restoringAssisted,setRestoringAssisted]=useState(()=>needsDraftChoice(saved));
 const [recordingHelp,setRecordingHelp]=useState(false);
 const recording = useRef(false);
 const [played, setPlayed] = useState<string>();
 const [audioHelpRequested, setAudioHelpRequested] = useState(false);
 const [deferred, setDeferred] = useState<string[]>([]);
 const [paused, setPaused] = useState(false);
 const [retrying,setRetrying]=useState(saved.retrying===true);
 const [error,setError]=useState('');
 const [report,setReport]=useState('');
 const [reportSaved,setReportSaved]=useState(false);
 const items=ids.map(id=>chapter.exercises.find(e=>e.id===id)!).filter(Boolean);
 const item=items[index];
 const tiles = item && practiceTiles(item, answer, selectedTiles);
 const invalidTiles = tiles?.selectedIndices === null;
 const needsPlayback = !!item?.audio && played !== item.id;
 const matched=item&&history.find(e=>e.id===receipt&&e.action==='attempt'&&e.exerciseId===item.id&&e.chapterId===chapter.id&&e.answer===answer);
 const result=matched&&item?studyAnswerFeedback(answer,item,matched):null;
 const previous=history.findLast(e=>e.action==='attempt'&&e.chapterId===chapter.id&&(!objectiveId||e.objectiveId===objectiveId)&&
  (previousReceipt?e.id===previousReceipt:!result&&initialMode!=='practice'&&e.mode===initialMode&&e.chapterVersion===DEEP_VERSION));
 const previousItem=previous&&chapter.exercises.find(e=>e.id===previous.exerciseId);
 const archivedAttempt=previousItem&&previous&&previousExerciseText(chapter,previousItem.id,previous.rules);
 const previousResult=previousItem&&previous&&!archivedAttempt&&studyAnswerFeedback(previous.answer??'',previousItem,previous);
 const reviewKey=previous?.id+':'+item?.id;
 const reviewHelps=previousItem && (previousItem.mode!=='practice' ||
  items.slice(index).some(next=>next.familyId===previousItem.familyId));
 const reviewed=item&&reviewedFamilies.includes(item.familyId);
 const assisted=help||wordHelp||retrying||!!reviewed;
 const archived=inputs?.find(input=>input.archived&&input.mode===mode&&input.id===item?.id);
 const savedWithHelp=assistedInput({answer,help,wordHelp,retrying});
 const chooseDraft=restoringAssisted&&!result;
 // A draft started after reading a key remains assisted even after the contact expires.
 const afterReview=retrying||!!reviewed;
 const textarea=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{
  savePracticeDraft(learning.accountScope,route,{version:DEEP_VERSION,mode,ids,index,answer,help,wordHelp,receipt,retrying:afterReview,choiceRun,inputs,previousReceipt});
 },[learning.accountScope,route,mode,ids,index,answer,help,wordHelp,receipt,afterReview,choiceRun,inputs,previousReceipt]);
 const languageTexts=item?[item.prompt,item.context??'',...(item.choices??[])]:[];
 const resetAnswer=()=>{setRestoringAssisted(false);setOpenReview('');setRetrying(false);setAnswer('');setSelectedTiles(undefined);setReceipt('');setHelp(false);setWordHelp(false);setError('');setReport('');setReportSaved(false)};
 const moveTo=(selection:ReturnType<typeof practiceSelection>,position=0)=>{
  setPlayed(undefined);
  setAudioHelpRequested(false);
  setPaused(false);
  const draft=changePracticeItem({version:DEEP_VERSION,mode,ids,index,answer,help,wordHelp,receipt,retrying:afterReview,inputs,previousReceipt},
    {...selection,index:position});
  resetAnswer();
  setRestoringAssisted(needsDraftChoice(draft));
  setMode(draft.mode);setIds(draft.ids);setIndex(position);
  setInputs(draft.inputs);setPreviousReceipt(draft.previousReceipt);
  setAnswer(draft.answer);setHelp(draft.help);setWordHelp(draft.wordHelp);setRetrying(!!draft.retrying);
 };
 const switchMode=(m:typeof mode)=>{
  setDeferred([]);
  const selection=practiceSelection(chapter,m,history,objectiveId,now);
  setEarly(m==='retention'&&selection.mode==='practice');
  moveTo(selection);setChoiceRun(run=>run+1);
 };
 const {next:nextChapter}=chapterNeighbors(chapter.id);
 const goals=objectiveProgress(chapter,history);
 const independentlyChecked=goals.length>0&&goals.every(g=>g.independent);
 const practised=chapterPracticeComplete(chapter,history);
 const deferredSeries=mode==='retention'&&items.some(exercise=>!history.some(event=>event.action==='attempt'&&event.exerciseId===exercise.id));
 const access=item?retentionAccess(chapter,item,history,now,assisted):undefined;
 const readyAt=access?.readyAt;
 // An optimistic help event can close the retention window before whenQueued
 // resolves. Keep this player mounted through the write and any retry.
 const waitForRetention=mode==='retention'&&item&&!result&&!access?.available&&!assisted&&!audioHelpRequested&&
  !items.slice(index).some(next=>next.objectiveId===item.objectiveId&&reviewedFamilies.includes(next.familyId));
 const opensAt=readyAt!==undefined?new Date(readyAt).toLocaleString('ru-RU',{timeZone:DAILY_STUDY_TIME_ZONE}):undefined;
 const nextParallel=item&&result&&result.status!=='correct'&&result.status!=='pending'&&mode!=='practice'
  ?practiceItems(chapter,'retention',history,item.objectiveId,now).find(e=>e.mode==='retention'&&e.id!==item.id&&!history.some(h=>h.action==='attempt'&&h.familyId===e.familyId)):undefined;
 const openParallel=()=>{if(nextParallel)moveTo({mode:'retention',ids:[nextParallel.id]});};
 const insertLetter=(letter:string)=>{
  const field=textarea.current;if(!field)return;
  const start=field.selectionStart,end=field.selectionEnd;
  const next=insertPracticeLetter(answer,letter,start,end);
  if(next===answer&&start===end)return;
  setAnswer(next);
  requestAnimationFrame(()=>{field.focus();field.setSelectionRange(start+letter.length,start+letter.length);});
 };
 const saveReport=()=>{if(!item)return;try{learning.send('study',{chapterId:chapter.id,action:'review',targetId:item.id,answer:`Мой ответ: ${answer}\nВопрос к проверке: ${report}`});setReportSaved(true);setError('')}catch(e){setError((e as Error).message)}};
 const check=(submittedAt:number)=>{
  if(!item||!access||recording.current||chooseDraft||needsPlayback||paused||invalidTiles||!answer.trim())return;
  const at=studyContactTime(chapter,item.objectiveId,history,submittedAt);
  if(at===undefined){setError(CLOCK_RETRY);return;}
  const payload=preparePracticeAttempt(chapter,item,history,at,access.role,answer,assisted);
  if(!payload){
   setNow(at);
   setError('Наступил срок проверки. Ответ повлияет на зачёт. Чтобы отправить его, нажми «Проверить ответ» ещё раз.');
   return;
  }
  try{
   const event=learning.sendPrepared(newLearningEvent('study',payload,new Date(at).toISOString()));
   setReceipt(event.id);setError('');
  }catch(e){setError((e as Error).message)}
 };
 const recordKeyHelp=async(target:DeepExercise,show:()=>void)=>{
  if(recording.current)return false;
  recording.current=true;
  setRecordingHelp(true);
  try{
   await queueStudyHelp(learning,chapter,target);
   setReviewedFamilies(families=>[...families,target.familyId]);
   setError('');
   show();
   return true;
  }catch(e){setError((e as Error).message);return false}
  finally{recording.current=false;setRecordingHelp(false)}
 };
 const startClean=()=>{
  if(savedWithHelp)setInputs(archiveAssistedInput(inputs,mode,item.id,{answer,help,wordHelp,retrying}));
  resetAnswer();
 };
 const resumeAssisted=()=>{
  void recordKeyHelp(item,()=>{
   if(!savedWithHelp&&archived){
    setAnswer(archived.answer);setHelp(archived.help);setWordHelp(archived.wordHelp);setRetrying(!!archived.retrying);
    setInputs(inputs?.filter(input=>input!==archived));
   }
   setRestoringAssisted(false);
  });
 };
 const recordAudioHelp = (show: () => void) => {
   setAudioHelpRequested(true);
   return recordKeyHelp(item, show);
 };
 const revealHelp = () => {
   if (!item) return false;
   if (item.audio) return recordAudioHelp(() => setHelp(true));
   try {
     learning.send('study', {chapterId: chapter.id, action: 'help', targetId: item.id});
     setHelp(true);
     return true;
   } catch (issue) {
     setError((issue as Error).message);
     return false;
   }
 };
 const recordWordHelp=()=>{if(!item||result||wordHelp)return;setWordHelp(true);try{learning.send('study',{chapterId:chapter.id,action:'help',targetId:item.id})}catch(e){setError((e as Error).message)}};
 const helpNavigate:Navigate=(page,target)=>{
  if(page==='deep'&&item&&!result&&!chooseDraft&&mode!=='practice'){
   recordWordHelp();
   savePracticeDraft(learning.accountScope,route,{version:DEEP_VERSION,mode,ids,index,answer,help,wordHelp:true,receipt,retrying,choiceRun,inputs,previousReceipt});
  }
  navigate(page,target);
 };
 const next=()=>moveTo({mode,ids},index+1);
 // Rotate only the unanswered tail. The regular draft stores the reordered
 // IDs and changePracticeItem keeps any typed answer with its own exercise.
 const deferAudio = () => {
   if (!item?.audio || result || recording.current) return;
   const parked = [...new Set([...deferred, item.id])];
   const tail = [...ids.slice(index + 1), item.id];
   setDeferred(parked);
   moveTo({mode, ids: [...ids.slice(0, index), ...tail]}, index);
   setPaused(tail.every(id => parked.includes(id)));
 };
 return <section className="deep-page deep-practice">
  <StudyHeader chapter={chapter} navigate={helpNavigate} title={practiceTitle(chapter,!item||!!result)}/>
  {saved.droppedDraft&&<p role="status" className="deep-notice">{draftEditionNote}</p>}
  {!chooseDraft&&previousItem&&previous&&<details key={reviewKey} className="edition-practice-guide"
   onToggle={event=>{
    if(!event.currentTarget.open){setOpenReview('');return;}
    if(reviewHelps)void recordKeyHelp(previousItem,()=>setOpenReview(reviewKey));
   }}>
   <summary>Открыть предыдущий разбор{reviewHelps?' (считается подсказкой)':''}</summary>
   {(!reviewHelps||openReview===reviewKey)&&(previousResult?<>
   <p>{previousItem.prompt}</p>
   <p>Твой ответ — {previous.answer}</p>
   <p>{previousResult.status==='correct'?'Верно':previousResult.status==='pending'?'Ожидает проверки':previousResult.status==='spelling'?'Проверь диакритику':'Неверно'}</p>
   {previousResult.canonical&&<p lang="ro">{previousResult.canonical}</p>}
   {savedMarksNote(previousItem, previous)}
   <AnswerDetail learning={learning} chapter={chapter} item={previousItem} receipt={previous}/>
   <p>{previousItem.explanation}</p>
   </>:<ArchivedAttempt item={previousItem} receipt={previous}/>)}
  </details>}
  {inputs?.filter(input=>!input.archived&&!assistedInput(input)).map(input=><details key={input.mode+input.id} className="edition-practice-guide">
   <summary>Сохранённый черновик</summary>
   <p>{chapter.exercises.find(e=>e.id===input.id)?.prompt}</p>
   {input.mode==='practice'&&<p>{input.answer}</p>}
   <p>Ответ восстановится, когда снова откроется это задание в том же режиме.</p>
  </details>)}
  {index===0&&!result&&(independentlyChecked||practised)&&<div className="deep-series-notice"><strong>{independentlyChecked?'Ты уже проверил эту главу самостоятельно.':'Тренировка этой главы уже пройдена.'}</strong><p>Можно идти дальше или повторить задания ниже.</p>{nextChapter&&<button className="button green" onClick={()=>navigate('deep',nextChapter.id+'~study')}>Следующая глава<ArrowRight size={17}/></button>}</div>}
  <div className="deep-tabs" aria-label="Режим практики">{practiceModes.map(([m,label])=><button disabled={recordingHelp} aria-pressed={mode===m} className={mode===m?'selected':''} key={m} onClick={()=>switchMode(m)}>{label}</button>)}</div>
  <details className="edition-practice-guide"><summary>О режиме</summary>
  <p className="muted">{mode==='practice'?'Разбирай примеры, пробуй ответить и читай объяснение. Здесь можно пользоваться переводом и подсказкой.':mode==='control'?'Проверь понимание в другом примере. Если понадобится перевод или подсказка, ответ сохранится как работа с помощью.':'Новые задания для проверки спустя сутки после самостоятельной работы. Ожидание относится только к этому режиму; следующую главу можно открыть сейчас.'}</p>
  {chapter.id==='G.A0.01'&&<p className="deep-word-help-note">В этой главе проверяем слова, участника, действие, вопрос и отрицание. Формы глаголов пока даны как готовые образцы с переводом. Спряжение подробно разберём в A1.</p>}
  </details>
  {early&&mode==='practice'&&item&&<p className="deep-notice" role="status">
   Сейчас доступна тренировка. {opensAt
    ? access?.available?'Для проверки нужен доступный пример.':`Следующая проверка этой цели откроется ${opensAt} по Бухаресту.`
    :'Для проверки спустя время сначала ответь самостоятельно.'}
  </p>}
  {error&&<p role="alert" className="error-text">{error}</p>}
  {paused ? <div className="deep-notice">
   <p role="status">Остались задания со звуком. Вернись к ним, когда сможешь прослушать запись.</p>
   <button className="button green" onClick={() => setPaused(false)}>Вернуться к отложенным заданиям</button>
   <button className="text-button" onClick={() => navigate('today')}>Продолжить позже</button>
  </div> : chooseDraft?<div className="deep-notice">
   <p>Остался черновик с подсказкой. Если откроешь его, помощь запишется снова. Можно начать с пустого поля или уйти, сохранив черновик.</p>
   <div className="button-row">
    <button className="button green" disabled={recordingHelp} onClick={startClean}>Начать самостоятельно</button>
    <button className="button outline" disabled={recordingHelp} onClick={resumeAssisted}>Продолжить с подсказкой</button>
    <button className="text-button" disabled={recordingHelp} onClick={()=>navigate('deep',chapter.id)}>Выйти без просмотра</button>
   </div>
  </div>:waitForRetention?<div className="deep-notice">
   <h2>Новый контекст — для проверки спустя время</h2>
   <p>{opensAt?`Проверка откроется ${opensAt} по Бухаресту.`:'Сначала выполни самостоятельную проверку этой цели. После неё новый контекст откроется через сутки.'}</p>
   <div className="button-row"><button className="button green" onClick={()=>switchMode(readyAt?'practice':'control')}>{readyAt?'Повторить знакомый материал':'К самостоятельной проверке'}</button><button className="button outline" onClick={next}>Проверить следующую цель</button></div>
  </div>:!item?<div className="deep-complete">
   <Check size={36}/><h2>{deferredSeries?'Часть заданий ждёт повторения':'Эта серия завершена'}</h2>
   <p>{deferredSeries?'Новые контексты откроются после указанного срока. Продолжай курс, а к этим заданиям вернись позже.':mode==='practice'?'Тренировка пройдена. Можно перейти к следующей главе или проверить себя без помощи.':'Проверка завершена. Можно перейти дальше; повторение спустя время доступно отдельно.'}</p>
   <div className="button-row">{nextChapter?<button className="button green" onClick={()=>navigate('deep',nextChapter.id+'~study')}>Следующая глава<ArrowRight size={18}/></button>:<button className="button green" onClick={()=>navigate('route',chapter.level)}>К карте курса<ArrowRight size={18}/></button>}{mode==='practice'&&<button className="button outline" onClick={()=>switchMode('control')}>Проверить самостоятельно</button>}<button className="button outline" onClick={()=>navigate('progress')}>Мои результаты</button></div>
   {nextChapter&&<p className="fine-print">Дальше: {nextChapter.level} · {nextChapter.title}</p>}
   <button className="text-button" onClick={()=>switchMode(mode)}>Повторить эту серию<RotateCcw size={16}/></button>
  </div>:<>
   <div className="deep-exercise-position"><span>{index+1} / {items.length}</span><span>{objectiveMarker(chapter,item.objectiveId,!!result)}</span></div>
   {!result&&access&&<p className="fine-print" role="status">{practiceStatus(access)}</p>}
   {item.context&&<blockquote className="deep-context"><RomanianText key={item.id+':context'} text={item.context} chapterId={chapter.id} onLookup={recordWordHelp} navigate={navigate}/></blockquote>}
   <h2 className="deep-task-title"><RomanianText key={item.id+':prompt'} text={item.prompt} chapterId={chapter.id} onLookup={recordWordHelp} navigate={navigate}/>{stressMarker(item) && <span className="rl-ds-visually-hidden">{stressMarker(item)}</span>}</h2>
   {hasLessonAudio(item) && <LessonAudio key={mode + ':' + item.id + ':' + receipt} item={item} answered={!!result}
     busy={recordingHelp} onPlayback={ok => setPlayed(ok ? item.id : undefined)} onDefer={deferAudio}
     onHelp={() => recordAudioHelp(() => setRetrying(true))}/>}
   {needsPlayback && !result && <p>Перед проверкой прослушай запись.</p>}
   <ExerciseLanguageHelp key={item.id+':language'} texts={languageTexts} chapterId={chapter.id} translation={item.translation} onHelp={recordWordHelp} navigate={navigate}/>
   {wordHelp&&<p className="deep-word-help-note" role="status">Перевод открыт. Эта попытка будет сохранена с помощью.</p>}
   <form onSubmit={e=>{e.preventDefault();if(!result)check(Date.now())}}>
    {tiles ? <>
      <WordBank tokens={tiles.tokens} selectedIndices={tiles.selectedIndices ?? []} checked={!!result}
        onChange={indices => {
          setSelectedTiles(indices);
          setAnswer(tiles.phrase(indices));
        }}/>
      {invalidTiles && <p>{result ? 'Твой ответ' : 'Собери фразу заново. Прежний черновик'} — <span lang="ro">{answer}</span></p>}
    </> : item.kind==='choice'&&item.choices?<fieldset className="deep-options"><legend className="sr-only">Выбери ответ</legend><ChoiceOptions name={item.id} choices={orderedOptions(item.choices,item.id+':'+choiceRun)} answer={answer} onChange={setAnswer} lang={audioChoiceLanguage(item)} gradeChoice={result?choice=>choice===answer?result.status:gradeDeepAnswer(choice,item).status:undefined}/></fieldset>:<>
     <label htmlFor="deep-answer" className="deep-input-label">{item.kind==='explain'?'Твоё объяснение':'Твой ответ'}<small>{item.kind==='explain'?'Можно объяснить по-русски.':'Введи только то, что просит задание: слово, фразу или знак.'}</small></label>
     <textarea ref={textarea} id="deep-answer" lang={item.kind==='explain'?'ru':'ro'} spellCheck={false} rows={item.kind==='explain'?5:3} value={answer} disabled={!!result} maxLength={PRACTICE_ANSWER_LIMIT} onChange={e=>setAnswer(e.target.value.slice(0,PRACTICE_ANSWER_LIMIT))} autoComplete="off"/>
     <div className="deep-diacritics" aria-label="Румынские буквы">{['ă','â','î','ș','ț'].map(c=><button key={c} type="button" disabled={!!result} onMouseDown={e=>e.preventDefault()} onClick={()=>insertLetter(c)}>{c}</button>)}</div>
    </>}
    {!result&&<div className="deep-footer"><button className="button green" type="submit" disabled={needsPlayback||recordingHelp||invalidTiles||!answer.trim()}>Проверить ответ</button><button className="text-button" type="button" disabled={recordingHelp||help} onClick={revealHelp}>Показать подсказку</button></div>}
   </form>
   {help&&<p className="deep-notice"><RomanianText text={item.hint} chapterId={chapter.id} navigate={navigate}/></p>}
   {result&&<div className={'deep-feedback '+result.status} role="status">
    <h3>{result.status==='correct'?'Верно':result.status==='spelling'?'Проверь диакритику':result.status==='pending'?'Объяснение сохранено':'Разберём ответ'}</h3>
    {result.canonical&&<p className="romanian"><RomanianText text={normalizeRomanianDiacritics(answerSentence(item,result.canonical))} chapterId={chapter.id} navigate={navigate}/></p>}
    {savedMarksNote(item, matched)}
    <AnswerDetail learning={learning} chapter={chapter} item={item} receipt={matched}/>
    <p><RomanianText text={item.explanation} chapterId={chapter.id} navigate={navigate}/></p>
    {result.status==='pending'&&<p className="fine-print">Свободное объяснение требует проверки по смыслу. Оно не получает автоматическую оценку правильности.</p>}
    {result.status==='spelling'&&<p className="fine-print">Смысл распознан, но написание ещё нужно исправить. Для самостоятельного освоения требуется правильная форма.</p>}
    {result.status!=='correct'&&<details className="deep-related"><summary>Есть вопрос к оценке ответа?</summary><p className="fine-print">Если считаешь свой вариант допустимым, запиши объяснение для разбора с преподавателем. Эта заметка не меняет оценку автоматически.</p><label>Почему ответ может быть верным<textarea rows={3} value={report} onChange={e=>{setReport(e.target.value);setReportSaved(false)}}/></label><button className="text-button" disabled={!report.trim()||reportSaved} onClick={saveReport}>{reportSaved?'Вопрос записан в журнал':'Сохранить вопрос к проверке'}</button></details>}
    {(result.status==='spelling'||result.status==='incorrect')&&<button type="button" className="button outline" onClick={()=>{resetAnswer();setPlayed(undefined);setRetrying(true)}}>Исправить после разбора</button>}
    {nextParallel&&<button className="button outline" onClick={openParallel}>Проверить эту цель на новом примере<ArrowRight size={17}/></button>}
    <button className="button green" onClick={next}>{index===items.length-1?'Завершить серию':'Следующее задание'}<ArrowRight size={18}/></button>
   </div>}
  </>}
  <ChapterNavigation chapter={chapter} navigate={navigate}/>
 </section>;
}

export function StudyProgress({learning,navigate}:{learning:Learning;navigate:Navigate}){
 const history=learning.snapshot.study;const [level,setLevel]=useState<string>('all');
 const chapters=deepChapters.filter(c=>level==='all'||c.level===level);
 const progress=chapters.map(c=>({chapter:c,goals:objectiveProgress(c,history)}));
 const mistakes=selectStudyMistakes(history,chapters);
 const all=progress.flatMap(p=>p.goals);const viewed=new Set(history.filter(e=>e.action==='view').map(e=>e.chapterId));
 const skills=[['reading','Чтение'],['listening','Аудирование'],['writing','Письмо'],['speaking','Речь']] as const;
 return <section className="deep-page"><p className="study-context">Свидетельства обучения</p><h1>Что уже получается</h1><p className="deep-lead">Посмотри, что ты изучил, применил самостоятельно и вспомнил спустя время. У каждого результата есть конкретная попытка.</p><select value={level} onChange={e=>setLevel(e.target.value)} aria-label="Уровень прогресса"><option value="all">Все уровни</option>{studyLevels.map(l=><option key={l}>{l}</option>)}</select><div className="deep-stats"><div><strong>{chapters.filter(c=>viewed.has(c.id)).length}<small> / {chapters.length}</small></strong><span>глав открыто</span></div><div><strong>{all.filter(x=>x.independent).length}<small> / {all.length}</small></strong><span>целей применено самостоятельно</span></div><div><strong>{all.filter(x=>x.retained).length}</strong><span>целей удержано спустя время</span></div></div><p className="fine-print">Для самостоятельного результата нужны две разные проверки без помощи. После ошибки уже подтверждённое умение можно восстановить на другом новом примере. Для отметки «Удержано» нужна проверка минимум через сутки. К знакомым заданиям для оценки возвращаемся через три недели.</p>
  <div className="deep-skill-grid">{skills.map(([key,title])=>{const relevant=history.filter(e=>e.skill===key&&['attempt','writing','speaking','listening'].includes(e.action)&&chapters.some(c=>c.id===e.chapterId));const legacyReading=key==='reading'?Object.values(learning.snapshot.attempts).map(a=>a[0]).filter(a=>a?.skill==='reading'&&(level==='all'||a.exerciseId.includes(level+'.'))).length:0;const teacher=history.filter(e=>e.skill===key&&e.action==='feedback'&&e.evaluation?.source==='teacher-reported'&&chapters.some(c=>c.id===e.chapterId));return <div key={key}><h3>{title}</h3><strong>{relevant.length+legacyReading}</strong><p>{key==='reading'?'проверок понимания текста':key==='listening'?'выполненных прослушиваний':'сохранённых работ'}</p>{key==='reading'?<small>{legacyReading} первых ответов из прежнего курса; {relevant.length} ответов в новых главах. История сохраняется без пересчёта.</small>:key==='listening'?<small>Синтетическая озвучка — учебная тренировка. Добавляй записи носителей из ресурсов.</small>:<small>{teacher.length?`${teacher.length} оценок преподавателя, внесённых вручную`:'Внешняя оценка пока не внесена'}</small>}</div>})}</div>
  <CoverageAtlas learning={learning} navigate={navigate}/>
  <h2>Мой журнал ошибок</h2>{mistakes.length>0&&<div className="deep-error-journal">{mistakes.slice(0,15).map(({chapterId,exerciseId})=>{
   const chapter=deepChapterMap.get(chapterId)!;
   const exercise=chapter.exercises.find(e=>e.id===exerciseId)!;
   const last=history.filter(e=>e.action==='attempt'&&e.exerciseId===exerciseId).sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
   return <article key={exerciseId}><h3>{chapter.title}</h3><SavedStudyAnswer learning={learning} chapter={chapter} exerciseId={exerciseId} receipt={last}>
    <p>{exercise.prompt}</p>
    <p>Твой ответ · <span lang="ro">{last?.answer}</span></p><AnswerDetail learning={learning} chapter={chapter} item={exercise} receipt={last}/><p>{exercise.explanation}</p>
   </SavedStudyAnswer>
    <button className="text-button" onClick={()=>navigate('deep-practice',chapterId+'~'+(exercise.mode==='practice'?'control':'retention')+'~'+exercise.objectiveId)}>Проверить эту цель на другом примере →</button></article>;
  })}</div>}{history.filter(e=>e.action==='feedback'&&e.evaluation?.issues?.length).length?<div className="deep-error-journal">{[...history].reverse().filter(e=>e.action==='feedback'&&e.evaluation?.issues?.length&&chapters.some(c=>c.id===e.chapterId)).slice(0,15).map(e=><article key={e.id}><h3>{deepChapterMap.get(e.chapterId)?.title}</h3><p className="fine-print">{e.evaluation?.source==='teacher-reported'?'Разбор преподавателя, внесённый вручную':'Самопроверка'} · {new Date(e.at).toLocaleDateString('ru-RU')}</p>{e.evaluation?.issues?.map((issue,i)=><div className="deep-pitfall" key={i}><strong>{studyIssueCategories[issue.category]}</strong><p lang="ro"><s>{issue.fragment}</s> → {issue.correction}</p><p>{issue.why}</p></div>)}<button className="text-button" onClick={()=>navigate(e.skill==='speaking'?'speaking':'portfolio',e.targetId?e.chapterId+'~work~'+e.targetId:e.chapterId)}>Вернуться к работе →</button></article>)}</div>:<p className="muted">В разборе письменной или устной работы добавь фрагмент, исправление и объяснение. Эти записи соберутся здесь.</p>}<h2>Вопросы к проверке</h2>{history.filter(e=>e.action==='review'&&e.targetId).length?<ul className="deep-history">{history.filter(e=>e.action==='review'&&e.targetId).map(e=><li key={e.id}><strong>{deepChapterMap.get(e.chapterId)?.title}</strong><SavedStudyAnswer learning={learning} chapter={deepChapterMap.get(e.chapterId)} exerciseId={e.targetId}><p className="deep-saved-text">{e.answer}</p></SavedStudyAnswer></li>)}</ul>:<p className="muted">Спорный ответ можно сохранить для содержательного разбора из карточки упражнения.</p>}<h2>Последние действия</h2>{history.length?<ol className="deep-history">{[...history].reverse().slice(0,20).map(e=><li key={e.id}><strong>{deepChapterMap.get(e.chapterId)?.title??e.chapterId}</strong><span>{new Date(e.at).toLocaleString('ru-RU')} · {({view:'Открыта теория',read:'Теория отмечена прочитанной',help:'Открыта помощь',attempt:'Ответ',draft:'Черновик',writing:'Письменная работа',speaking:'Устная работа',listening:'Аудирование',review:'Разбор',feedback:'Обратная связь'} as const)[e.action]}{e.assisted?' · с помощью':''}{e.status==='correct'?' · верно':e.status==='spelling'?' · ошибка написания':e.status==='incorrect'?' · нужно повторить':''}</span>{e.answer&&e.action==='attempt'&&<SavedStudyAnswer learning={learning} chapter={deepChapterMap.get(e.chapterId)} exerciseId={e.exerciseId} receipt={e}><p lang="ro">{e.answer}</p></SavedStudyAnswer>}</li>)}</ol>:<p className="muted">Результаты появятся после первых действий. История прежнего курса находится ниже.</p>}
 </section>
}
