'use client';
import {useEffect,useEffectEvent,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Clock,FileText,ShieldCheck} from 'lucide-react';
import {examPapers,examProfile,examSample,fullExamPapers,fullExamProfile} from '../../lib/course/exams';
import {examActivePart,examRemaining,examWaitSeconds,examScores,examReadiness,writtenReserveStatus,examWritingCriteria,examSpeakingCriteria} from '../../lib/course/exam-engine';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event';
import {CLOCK_RETRY} from '../../lib/course/learning-event';
import {gradeDeepAnswer} from '../../lib/course/deep-engine';
import type {ExamBlock,ExamPaper,ExamSession,ExamWritingTask} from '../../lib/course/exam-types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
import {RomanianAudio,NativeListeningResources} from './StudyStudio';
import AudioRecorder from './AudioRecorder';
import ExamScenes from './ExamScenes';
import ExamPairPractice from './ExamPairPractice';
import '../exam.css';
const words=(text:string)=>(text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)??[]).length;
const examDate=(at:string)=>new Date(at).toLocaleString('ru-RU',{timeZone:DAILY_STUDY_TIME_ZONE});
export default function ExamLab({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const [error,setError]=useState('');
 const sessions=Object.values(learning.snapshot.exams).sort((a,b)=>b.startedAt.localeCompare(a.startedAt));
 const current=id?learning.snapshot.exams[id]:undefined;
 const [,refresh] = useState(0);
 const ready = writtenReserveStatus(sessions,examPapers,examProfile);
 useEffect(() => {
  if (current || !Number.isFinite(ready.refreshAfter)) return;
  const timer = setTimeout(() => refresh(value => value + 1), ready.refreshAfter);
  return () => clearTimeout(timer);
 }, [current, ready.refreshAfter]);

 const start=(paper:ExamPaper,mode:'learning'|'timed')=>{
  try{
   const sessionId='exam-'+crypto.randomUUID();
   learning.send('exam',{action:'start',sessionId,paperId:paper.id,paperVersion:paper.version,profileVersion:paper.profileVersion,mode});
   navigate('exam-lab',sessionId);
  }catch(e){setError((e as Error).message)}
 };
 if(current)return <ExamAttempt key={current.id} session={current} caption={ready.captions.get(current.id)!} learning={learning} navigate={navigate}/>;
 const fullReady = examReadiness(sessions,fullExamProfile);
 const eligibleLink = (session: ExamSession) => (
  <div key={session.id}>
   <button className="text-button" onClick={()=>navigate('exam-lab',session.id)}>
    Подходит · {session.paper.title} · {examDate(session.startedAt)} →
   </button>
  </div>
 );
 return <section className="deep-page exam-lab">
  <p className="study-context">RoExam B2 · письменный профиль</p>
  <h1>Письменный пробник B2</h1>
  <p className="deep-lead">Прочитай незнакомые тексты, заполни пропуски и напиши ответ на письмо и аргументированное эссе. В каждом из трёх разделов можно набрать 20 баллов.</p>
  <div className="exam-format">{examProfile.parts.map((p,i)=><div key={p.id}><strong>{p.title}</strong><span>{p.minutes} мин · {['20 вопросов','50 вопросов','2 текста'][i]}</span></div>)}</div>
  <ExamSample/>
  <ExamPairPractice/>
  <section className="exam-readiness"><ShieldCheck size={27}/><div>
   <h2>Два ориентира и общий резерв</h2>
   <strong>{ready.remaining ? `Осталось новых независимых вариантов — ${ready.remaining}.` : 'Новых вариантов нет.'}</strong>
   {ready.remaining > 0
    ? <p>Старт расходует вариант сразу, даже без ответа или без таймера. Если открыть по одному резервному варианту в каждом формате, двух зачётных попыток не будет ни в одном.</p>
    : <p>Повторы подходят для тренировки. Для новой пары нужны другие варианты. Смена формата или версии не возвращает новизну.</p>}
   <p>В одном формате начни два разных новых варианта в разные дни по Бухаресту. Учитываются первые попытки с таймером без подсказок. За каждую часть нужно минимум 14/20. Для письма и речи учитывается последняя оценка преподавателя, которую ты вносишь сам.</p>
   <p><strong>Письменный профиль · нужно не менее 48/60</strong><br/>
    {ready.met?'Ориентир письменного профиля выполнен.':`Подходящих попыток — ${ready.eligible.length} из 2. Разных дней — ${ready.distinctDays} из 2.`}
   </p>
   {ready.remaining === 0 && <>
    {ready.eligible.map(eligibleLink)}
    {ready.pending.map(s=><div key={s.id}><button className="text-button" onClick={()=>navigate('exam-lab',s.id)}>
     {s.submittedAt?'Внести оценку преподавателя':'Открыть незавершённую попытку · таймер не останавливался'} · {s.paper.title} · {examDate(s.startedAt)} →
    </button></div>)}
   </>}
   {ready.impossible.map(s=><div key={s.id}><button className="text-button" onClick={()=>navigate('exam-lab',s.id)}>
    Не подходит · {examRemaining(s) === 0 ? 'время раздела истекло, баллов или ответов недостаточно' : 'нужный результат уже недостижим'} · {s.paper.title} · {examDate(s.startedAt)} →
   </button></div>)}
   <p><strong>Пять компонентов · нужно не менее 80/100</strong><br/>
    {fullReady.met?'Ориентир пяти компонентов выполнен.':`Подходящих попыток — ${fullReady.eligible.length} из 2. Разных дней — ${fullReady.distinctDays} из 2.`}
   </p>
   {ready.remaining === 0 && fullReady.eligible.map(eligibleLink)}
   <p className="fine-print">Это учебные ориентиры курса. Условия сертификации уточни в экзаменационном центре. Самооценки хранятся отдельно и в зачёт не идут.</p>
  </div></section>
  <h2>Письменные варианты</h2>
  <div className="exam-paper-grid">{examPapers.map(p=>{
   const used=ready.opened.has(p.id);
   return <article key={p.id}>
    <span className="exam-paper-label">{p.kind==='guided'?'Основной вариант':'Резерв'} · {used?'Знакомый вариант':'Первое открытие впереди'}</span>
    <h2>{p.title.split(' · ')[1]}</h2>
    <p>{p.kind==='guided'?'Без таймера. После ответа можно разобрать ключи и сравнить свои тексты с авторскими примерами.':used?'Повтор в любом режиме — тренировка без зачёта для ориентира.':'Три части, 160 минут. Таймер идёт и после ухода со страницы. Старт без таймера расходует вариант без зачёта.'}</p>
    <div className="button-row"><button className="button green" onClick={()=>start(p,p.kind==='guided'?'learning':'timed')}>{p.kind==='guided'?'Открыть основной вариант':'Начать с таймером'}<ArrowRight size={17}/></button>
    {p.kind==='reserve'&&<button className="text-button" onClick={()=>start(p,'learning')}>Пройти без таймера</button>}</div>
   </article>
  })}</div>
  <details className="deep-related"><summary>Выбрать пять компонентов с аудированием и речью</summary>
   <p>Ещё 30 минут на аудирование с синтетическим голосом и 20 минут на речь. Чтение и письмо совпадают с одноимённым письменным вариантом. Первое открытие учитывается в обоих форматах.</p>
   <p>Новых независимых вариантов осталось — {ready.remaining}. Старт полного формата расходует новый вариант без зачёта для письменного ориентира.</p>
   {fullExamPapers.map(p=><button key={p.id} className="text-button" onClick={()=>start(p,p.kind==='guided'?'learning':'timed')}>{p.title} · {p.kind==='guided'?'без таймера':'с таймером'}{ready.opened.has(p.id)?' · знакомый вариант':''} →</button>)}
  </details>
  {error&&<p role="alert" className="error-text">{error}</p>}
  <h2>Мои попытки</h2>
  {sessions.length?<div className="exam-session-list">{sessions.map(s=>{
   const result=examScores(s);
   const description=ready.impossible.includes(s)&&!s.submittedAt?'Открыть · попытка уже не подойдёт для ориентира':s.submittedAt?(result.total===null?'Ожидается оценка открытых ответов':`${result.total.toFixed(1)} / ${result.maximum} · ${Object.values(result.sources).includes('self')?'есть самооценка':'оценено преподавателем со слов ученика'}`):`Продолжить · ${s.profile.parts[s.partIndex]?.title}`;
   return <button key={s.id} onClick={()=>navigate('exam-lab',s.id)}>
    <span>{examDate(s.startedAt)} · {s.profile.parts.length===3?'Письменный':'Пять компонентов'} · {s.mode==='timed'?'С таймером':'Без таймера'} · {ready.captions.get(s.id)}</span>
    <strong>{s.paper.title}</strong><small>{description}</small>
    {(['writing','speaking'] as const).map(part=>{
     const {self,'teacher-reported':teacher}=result.latest[part];
     return teacher && self && <small key={part}>
      {part==='writing'?'Письмо':'Речь'} · преподаватель {teacher.total}/20 · самооценка {self.total}/20
     </small>;
    })}
   </button>
  })}</div>:<p>Попытки появятся здесь после начала работы.</p>}
  <details className="deep-related"><summary>Формат и материалы RoExam</summary>
   <p>RoExam рекомендует 55 минут на чтение, 45 минут на язык и 60 минут на письмо. В варианте с таймером эти интервалы служат лимитом. Письменные задания требуют 120–140 и 160–180 слов.</p>
   <p>Во всех авторских вариантах ситуации и данные вымышлены. Проверено по описанию RoExam 23 ноября 2026 года.</p>
   <div className="deep-resource-list">{examProfile.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer"><strong>{s.title} ↗</strong></a>)}</div>
  </details>
  <button className="text-button" onClick={()=>navigate('examB2')}>Дополнительные письменные задачи →</button>
 </section>
}

function ExamSample(){
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [showKey,setShowKey]=useState(false);
 return <details className="deep-related">
  <summary>Ознакомительный образец · без расхода резерва</summary>
  <p>Фрагмент основного варианта. Попытка не начинается, ответы не сохраняются.</p>
  <section className="exam-block">
   <h3 lang="ro">{examSample.title}</h3>
   <p lang="ro">{examSample.instructions}</p>
   <p className="exam-reading-text" lang="ro">{examSample.text}</p>
   <ExamQuestions block={examSample} answers={answers} disabled={false} showHelp={showKey}
    onAnswer={(id,value)=>setAnswers(previous=>({...previous,[id]:value}))}/>
   <button className="text-button" onClick={()=>setShowKey(!showKey)}>{showKey?'Скрыть ключи':'Показать ключи и пояснения'}</button>
  </section>
 </details>
}

function ExamAttempt({session,learning,navigate,caption}:{session:ExamSession;caption:string;learning:Learning;navigate:Navigate}){
 const [now,setNow]=useState(()=>Date.now());const [error,setError]=useState('');const [confirm,setConfirm]=useState(false);const submitted=useRef('');const part=examActivePart(session);const remaining=examRemaining(session,now);const definition=session.profile.parts[session.partIndex];
 const [helpPart,setHelpPart] = useState<string>();
 const showHelp = helpPart === part;
 const [drafts, setDrafts] = useState<Record<string,string>>({});
 const currentItems = !part ? [] : part==='writing' ? session.paper.writing : part==='speaking' ? session.paper.speaking : session.paper[part].flatMap(b=>b.items);
 const unsent = currentItems.filter(item => Object.hasOwn(drafts, item.id));
 const answers = unsent.length ? {...session.answers, ...drafts} : session.answers;
 const send = (payload: Record<string,unknown>) => {
  try {
   learning.send('exam', {sessionId:session.id, ...payload});
   setError('');
   return true;
  } catch (e) {
   const message = (e as Error).message;
   if (message === CLOCK_RETRY && payload.action === 'answer') {
    setDrafts(previous => ({...previous, [String(payload.itemId)]: String(payload.answer)}));
   } else setError(message);
   return false;
  }
 };
 const answer = (itemId:string, value:string) => {
  if (!send({action:'answer', itemId, answer:value})) return false;
  setDrafts(previous => {
   if (!Object.hasOwn(previous, itemId)) return previous;
   const next = {...previous};
   delete next[itemId];
   return next;
  });
  return true;
 };
 const retryAnswers = () => unsent.every(item => answer(item.id, drafts[item.id]));
 const complete = () => {
  if (!part || (remaining !== 0 && !retryAnswers())) return;
  if (send({action:'submit-part',part})) {
   setNow(Date.now());
   setConfirm(false);
   window.scrollTo({top:0,behavior:'instant'});
  }
 };
 const endExpiredPart=useEffectEvent(()=>{
  if(part&&!session.submittedAt&&submitted.current!==part){
   submitted.current=part;
   complete();
  }
 });
 useEffect(()=>{
  if(session.submittedAt||session.mode==='learning')return;
  const timer=setInterval(()=>setNow(Date.now()),1000);
  return()=>clearInterval(timer);
 },[session.submittedAt,session.mode]);
 useEffect(()=>{if(remaining===0)endExpiredPart()},[remaining,part]);
 const reveal = async (action:'help'|'reveal') => {
  if (!send({action})) return false;
  if (await learning.whenQueued().catch(()=>false)) return true;
  setError('Не удалось сохранить показ подсказок. Попробуй ещё раз.');
  return false;
 };
 const show = async () => {if (await reveal('help')) setHelpPart(part)};
 const wait = examWaitSeconds(session, now);
 if (wait) return <section className="deep-page exam-lab">
  <button className="text-button back" onClick={()=>navigate('exam-lab')}><ArrowLeft size={17}/>Все пробники</button>
  <h1>{session.paper.title}</h1>
  <p role="status">Часы устройств расходятся. Раздел откроется через {wait} с.</p>
 </section>;
 const missing=currentItems.filter(i=>!answers[i.id]?.trim()).length;
 return <section className="deep-page exam-lab"><button className="text-button back" onClick={()=>navigate('exam-lab')}><ArrowLeft size={17}/>Все пробники</button><p className="study-context">{session.mode==='timed'?'Попытка с таймером':'Обучающий режим'} · {caption}</p><h1>{session.paper.title}</h1><div className="exam-part-steps">{session.profile.parts.map((p,i)=><span className={i===session.partIndex?'current':session.results[p.id]?'done':''} key={p.id}>{i+1}. {p.title}</span>)}</div>{session.submittedAt?<ExamResults session={session} learning={learning} reveal={()=>reveal('reveal')}/>:<>
 <div className="exam-attempt-header"><h2>{definition?.title}</h2><div className="exam-timer" aria-label={remaining===null?'Без лимита времени':'Оставшееся время'}><Clock size={18}/>{remaining===null?'Без лимита':`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`}</div></div><p className="fine-print">{session.mode==='timed'?'Время продолжает идти после ухода со страницы. По окончании часть закрывается с сохранёнными ответами; следующая начинается сразу.':'Можно остановиться и продолжить позже. Открытые пояснения учитываются как помощь.'} {unsent.length?'Есть неотправленные правки.':learning.status==='saved'?'Ответы синхронизированы.':learning.status==='signin'?'Войди в аккаунт для сохранения между посещениями.':'Проверь индикатор сохранения перед закрытием вкладки.'}</p>
 {unsent.length > 0 && <div role="alert" className="deep-notice">
  <p>{CLOCK_RETRY} Правки не отправлены.{session.mode==='timed' && ' По таймеру будут сданы только сохранённые ответы.'}</p>
  <button className="button outline" disabled={remaining===0} onClick={retryAnswers}>Повторить отправку ответов</button>
 </div>}
 {(part==='reading'||part==='language'||part==='listening')&&<ObjectivePart key={part} part={part} session={{...session, answers}} remaining={remaining} answer={answer} send={send} show={show} showHelp={showHelp}/>}
 {part==='writing'&&<><p>Выполни обе задачи. Авторские примеры откроются после сдачи.</p>
  {session.paper.writing.map((task,i)=><WritingTask key={task.id} task={task} index={i} value={answers[task.id]??''} disabled={remaining===0} onAnswer={value=>answer(task.id,value)}/>)}
  {showHelp?<p className="deep-notice">Răspundeți — ответьте адресату. Precizați — укажите точно. Dezvoltați — разверните доводы. Propuneți — предложите. Помощь отмечена в попытке.</p>:<RevealButton onClick={show} label="Пояснить румынские команды · отметить помощь"/>}
 </>}
 {part==='speaking'&&<><p>Выполни задания с преподавателем или партнёром. Для самостоятельной тренировки записывай голос; взаимодействие с реальным собеседником остаётся отдельной задачей.</p>{session.paper.speaking.map(task=><section key={task.id} className="exam-block"><h3>{task.title}</h3>{task.visual&&<ExamScenes kind={task.visual}/>}<p lang="ro">{task.prompt}</p><details className="deep-related"><summary>Вопросы партнёра</summary><ul lang="ro">{task.followUps.map(q=><li key={q}>{q}</li>)}</ul></details><label>Заметки о выполненном ответе<textarea rows={3} value={answers[task.id]??''} disabled={remaining===0} onChange={e=>answer(task.id,e.target.value)} placeholder="С кем говорил, что удалось объяснить, какие вопросы вызвали трудности. Это самоотчёт, не оценка качества."/></label></section>)}<AudioRecorder key={session.id} scopeId={session.paper.id} onSaved={recordingId=>{if(recordingId)send({action:'recording',recordingId})}}/></>}
 <div className="deep-footer"><button className="button green" onClick={()=>setConfirm(true)}>Завершить {part==='language'?'языковой раздел':definition?.title.toLocaleLowerCase('ru')}<ArrowRight size={17}/></button></div>{confirm&&<div className="deep-notice" role="status"><p>{missing?`Осталось незаполненных заданий: ${missing}. Пустые ответы будут зафиксированы.`:'Все поля заполнены.'} {session.partIndex===session.profile.parts.length-1?'Ответы войдут в итог этой попытки.':'После сдачи начнётся следующая часть.'}</p><div className="button-row"><button className="button green" onClick={complete}>Зафиксировать ответы и продолжить</button><button className="button outline" onClick={()=>setConfirm(false)}>Вернуться к ответам</button></div></div>}{Object.keys(session.results).length>0&&<details className="deep-related"><summary>Результаты завершённых частей</summary><ScoreTable session={session}/></details>}
 </>}{error&&<p role="alert" className="error-text">{error}</p>}</section>
}

function ObjectivePart({part,session,remaining,answer,send,show,showHelp}:{
 part:'listening'|'language'|'reading';session:ExamSession;remaining:number|null;answer:(id:string,value:string)=>unknown;
 send:(payload:Record<string,unknown>)=>boolean;show:()=>void;showHelp:boolean;
}){
 const blocks=session.paper[part];
 const [index,setIndex]=useState(()=>{
  const open=blocks.findIndex(b=>b.items.some(item=>!session.answers[item.id]?.trim()));
  return Math.max(0,open);
 });
 const block=blocks[index];
 const listensAvailable = () => session.mode !== 'timed' || (session.listens[block.id] ?? 0) < 2;
 const blockHeading=useRef<HTMLHeadingElement>(null);
 function openBlock(next:number){
  setIndex(next);
  requestAnimationFrame(()=>blockHeading.current?.focus());
 }
 return <>
  <nav className="exam-block-nav" aria-label="Задания компонента">{blocks.map((b,i)=>
   <button type="button" key={b.id} aria-current={i===index?'step':undefined} onClick={()=>openBlock(i)}>
    {String.fromCharCode(65+i)} · {b.items.filter(item=>session.answers[item.id]?.trim()).length}/{b.items.length}
   </button>)}</nav>
  <section key={block.id} className="exam-block">
   <h3 ref={blockHeading} tabIndex={-1} lang="ro">{block.title}</h3>
   <div className="exam-reading-work"><div>
    <p className="exam-instructions" lang="ro">{block.instructions}</p>
    {part==='listening'?<>
     <RomanianAudio key={session.id} text={block.script??''}
      disabled={remaining === 0 || !listensAvailable()}
      canPlay={() => examRemaining(session) !== 0 && listensAvailable()}
      onPlay={()=>send({action:'listen',blockId:block.id})}/>
     <p className="fine-print">Воспроизведений · {session.listens[block.id]??0}{session.mode==='timed'?' / 2':''}</p>
     {showHelp&&<p lang="ro" className="deep-script">{block.script}</p>}
    </>:<p lang="ro" className="exam-reading-text">{block.text}</p>}
   </div>
   <ExamQuestions block={block} answers={session.answers} onAnswer={answer} disabled={remaining===0} showHelp={showHelp}/>
   </div>
   {index<blocks.length-1&&<button className="button outline" onClick={()=>openBlock(index+1)}>К следующему заданию<ArrowRight size={16}/></button>}
  </section>
  {session.mode==='learning'&&!showHelp&&<RevealButton onClick={show} label="Открыть ключи и пояснения · с помощью"/>}
 </>
}
function WritingSources({task}:{task:ExamWritingTask}){
 if(!task.sources?.length)return null;
 return <div className="exam-writing-sources">{task.sources.map(s=><article key={s.title} lang="ro"><h4>{s.title}</h4><p>{s.text}</p></article>)}</div>
}
function WritingTask({task,index,value,onAnswer,disabled}:{
 task:ExamWritingTask;index:number;value:string;onAnswer:(value:string)=>unknown;disabled:boolean;
}){
 const [showSources,setShowSources]=useState(true);
 const input=useRef<HTMLTextAreaElement>(null);
 const selection=useRef({start:0,end:0});
 const count=words(value);
 return <section className="exam-block exam-writing-task">
  <p className="study-context">Scriere {index===0?'A':'B'} · {task.targetWords.join('–')} de cuvinte</p>
  <h3 lang="ro">{task.title}</h3><p lang="ro">{task.prompt}</p>
  <div className="exam-writing-work">
   {task.sources&&<div className="exam-source-panel">
    <button type="button" className="exam-source-toggle" aria-expanded={showSources} aria-controls={task.id+'-sources'} onClick={()=>setShowSources(!showSources)}>{showSources?'Свернуть материалы':'Открыть оба источника'}</button>
    {showSources&&<div id={task.id+'-sources'}><WritingSources task={task}/></div>}
   </div>}
   <div className="exam-editor"><label htmlFor={task.id}>Твой текст</label>
    <textarea ref={input} id={task.id} lang="ro" rows={12} value={value} disabled={disabled}
     onSelect={e=>{selection.current={start:e.currentTarget.selectionStart,end:e.currentTarget.selectionEnd}}}
     onChange={e=>onAnswer(e.target.value)}/>
    <div className="exam-diacritics" role="group" aria-label="Румынские буквы">
     {['ă','â','î','ș','ț'].map(char=><button type="button" disabled={disabled} key={char} aria-label={'Вставить '+char}
      onMouseDown={e=>e.preventDefault()} onClick={()=>{
       const {start,end}=selection.current;onAnswer(value.slice(0,start)+char+value.slice(end));
       const cursor=start+1;selection.current={start:cursor,end:cursor};
       requestAnimationFrame(()=>{input.current?.focus();input.current?.setSelectionRange(cursor,cursor)});
      }}>{char}</button>)}
    </div>
    <p className="fine-print">{count} слов · ориентир {task.targetWords.join('–')}</p>
   </div>
  </div>
 </section>
}

function ExamQuestions({block,answers,onAnswer,disabled,showHelp}:{block:ExamBlock;answers:Record<string,string>;onAnswer:(id:string,value:string)=>unknown;disabled:boolean;showHelp:boolean}){
 return <ol className="exam-questions">{block.items.map(item=><li key={item.id}><p lang="ro">{item.prompt}</p>{item.kind==='choice'?<fieldset className="deep-options"><legend className="sr-only">{item.prompt}</legend>{item.choices?.map(choice=><label key={choice} className={answers[item.id]===choice?'selected':''}><input type="radio" name={item.id} value={choice} disabled={disabled} checked={answers[item.id]===choice} onChange={()=>onAnswer(item.id,choice)}/><span lang="ro">{choice}</span></label>)}</fieldset>:<input aria-label={item.prompt} lang="ro" spellCheck={false} autoComplete="off" value={answers[item.id]??''} disabled={disabled} onChange={e=>onAnswer(item.id,e.target.value)}/>} {showHelp&&<div className="deep-notice"><strong lang="ro">{item.answers.join(' / ')}</strong><p>{item.explanation}</p></div>}</li>)}</ol>
}
function ScoreTable({session}:{session:ExamSession}){
 const result=examScores(session);
 return <div className="deep-table-wrap"><table>
  <thead><tr><th>Компонент</th><th>Баллы</th><th>Источник</th></tr></thead>
  <tbody>{session.profile.parts.map(({id,title})=>{
   const reviews=id==='writing'||id==='speaking'?result.latest[id]:undefined;
   const teacher=reviews?.['teacher-reported'];
   return <tr key={id}>
    <td>{title}</td>
    <td>{result.scores[id]===null?'Ожидается':`${result.scores[id].toFixed(1)} / 20`}</td>
    <td>{reviews
     ? teacher ? <>{teacher.reviewer||'Преподаватель'} · внесено вручную
       {reviews.self&&<div>Самооценка · {reviews.self.total}/20 (в сумму не входит)</div>}</>
       : reviews.self?'Самооценка':'Без оценки'
     : session.results[id]?'Автоматически по ключам':'Часть ещё не завершена'}</td>
   </tr>;
  })}</tbody>
 </table></div>
}
function RevealButton({onClick, label}: {onClick:()=>void; label:string}) {
 return <div className="deep-notice">
  <p>Если открыть подсказки, все незавершённые попытки этого варианта потеряют самостоятельный зачёт, в том числе на других устройствах. Баллы сохранятся.</p>
  <button type="button" className="text-button" onClick={onClick}>{label}</button>
 </div>;
}

function ExamResults({session,learning,reveal}:{session:ExamSession;learning:Learning;reveal:()=>Promise<boolean>}){
 const [showKeys, setShowKeys] = useState(false);
 const result=examScores(session);
 const production=session.profile.parts.filter(p=>p.id==='writing'||p.id==='speaking');
 const objective=session.profile.parts.filter(p=>p.id!=='writing'&&p.id!=='speaking');
 const full=session.profile.parts.some(p=>p.id==='speaking');
 return <>
  <div className="exam-result-heading"><FileText size={29}/><div>
   <h2>{full?'Результат пяти компонентов':'Результат пробного чтения, языка и письма'}</h2>
   <p>{result.total===null?`Автоматически проверено · ${result.objectiveTotal.toFixed(1)} / ${result.objectiveMaximum}. Общая сумма появится после разбора открытых ответов.`:`Сумма по внесённым данным · ${result.total.toFixed(1)} / ${result.maximum}.`}</p>
  </div></div>
  <p className="fine-print">{session.paper.title} · версия {session.paper.version} · {session.assisted?'Отмечена помощь или пропуск аудирования.':'В самой попытке помощь не отмечена.'} Баллы действуют в рамках этой учебной попытки.</p>
  <ScoreTable session={session}/>
  {!showKeys && <RevealButton label="Открыть ключи, пояснения и образцы письма" onClick={async ()=>{
   if (await reveal()) setShowKeys(true);
  }}/>}
  <h2>Письменные работы</h2>
  {session.paper.writing.map(task=><details className="deep-related" key={task.id}>
   <summary>{task.title} · моя работа{showKeys && ' и образец'}</summary><p lang="ro">{task.prompt}</p>
   <WritingSources task={task}/>
   <div className="exam-answer-comparison"><div><h3>Мой текст</h3><p className="deep-saved-text" lang="ro">{session.results.writing?.answers[task.id]||'Текст не введён.'}</p></div>
    {showKeys && <div><h3>Авторский образец</h3><p className="deep-saved-text" lang="ro">{task.model}</p></div>}
   </div>
   {showKeys && <ul>{task.annotations.map(a=><li key={a}>{a}</li>)}</ul>}
  </details>)}
  {production.map(p=><section key={p.id}><h2>{p.id==='writing'?'Оценка письма':'Оценка устной речи'}</h2><ExamReviewForm session={session} part={p.id as 'writing'|'speaking'} learning={learning}/></section>)}
  {showKeys && <h2>Ответы и объяснения</h2>}
  {showKeys && objective.map(p=>{
   const part=p.id as 'reading'|'language'|'listening';
   return <details key={part} className="deep-related"><summary>{p.title} · открыть разбор</summary>
    {session.paper[part].map(block=><section key={block.id} className="exam-block">
     <h3>{block.title}</h3><p className="exam-instructions" lang="ro">{block.instructions}</p>
     <p className="exam-reading-text" lang="ro">{block.text??block.script}</p><ol>{block.items.map(item=>{
      const answer=session.results[part]?.answers[item.id]??'';const grade=gradeDeepAnswer(answer,item);
      return <li className="exam-result-item" key={item.id}><strong lang="ro">{item.prompt}</strong>
       <p>Твой ответ · <span lang="ro">{answer||'—'}</span> · {grade.status==='correct'?'верно':grade.status==='spelling'?'ошибка написания':'нужно разобрать'}</p>
       <p>Ключ · <span lang="ro">{item.answers.join(' / ')}</span></p><p className="fine-print">{item.explanation}</p>
      </li>
     })}</ol></section>)}
   </details>
  })}
  {full&&<><details className="deep-related"><summary>Устные ответы и записи</summary>
   {session.paper.speaking.map(t=><div key={t.id}><h3>{t.title}</h3><p>{session.results.speaking?.answers[t.id]||'Заметка не сохранена.'}</p></div>)}
   {session.recordingIds.map(recordingId=><audio key={recordingId} controls preload="none" src={'/api/recordings?chapterId='+encodeURIComponent(session.paper.id)+'&id='+encodeURIComponent(recordingId)} aria-label="Сохранённый устный ответ"/>)}
  </details><NativeListeningResources level="B2"/></>}
 </>
}
function ExamReviewForm({session,part,learning}:{session:ExamSession;part:'writing'|'speaking';learning:Learning}){
 const [source,setSource]=useState<'self'|'teacher-reported'>('self');const [scores,setScores]=useState<Record<string,number>>({});const [comment,setComment]=useState('');const [reviewer,setReviewer]=useState('');const [error,setError]=useState('');const [saved,setSaved]=useState(false);const maximum=2.5;const criteria=part==='writing'?session.paper.writing.flatMap((t,i)=>examWritingCriteria.map(c=>({key:t.id+'.'+c.key,label:`Текст ${i+1} · ${c.label}`}))):examSpeakingCriteria;
 const submit=()=>{try{learning.send('exam',{action:'review',sessionId:session.id,part,source,reviewer,scores,comment});setSaved(true);setError('')}catch(e){setError((e as Error).message)}};
 return <div className="deep-feedback-form"><label>Источник оценки<select value={source} onChange={e=>{setSource(e.target.value as typeof source);setSaved(false)}}><option value="self">Самопроверка</option><option value="teacher-reported">Разбор преподавателя, внесённый мной</option></select></label>{source==='teacher-reported'&&<label>Имя или инициалы преподавателя (по желанию)<input value={reviewer} maxLength={100} onChange={e=>{setReviewer(e.target.value);setSaved(false)}}/></label>}<p className="fine-print">{part==='writing'?'Каждый текст: четыре критерия по 2,5 балла, вместе до 20.':'Взаимодействие и развёрнутый ответ: по четыре критерия до 2,5 балла, вместе до 20.'} Значения вносятся вручную с шагом 0,5. Подкрепи оценку фрагментом работы.</p>{part==='writing'&&session.paper.writing.some(t=>t.taskCriteria)&&<div className="exam-criteria-guide">{session.paper.writing.map(t=><div key={t.id}><h4>{t.title}</h4><ul>{t.taskCriteria?.map(c=><li key={c}>{c}</li>)}</ul></div>)}<p>Языковой диапазон — разнообразие конструкций и лексики. Организация — последовательность абзацев и логические связи. Точность — формы слов и ошибки, влияющие на смысл.</p></div>}{criteria.map(c=><label className="deep-rubric-score" key={c.key}><span>{c.label}</span><select value={scores[c.key]??''} aria-label={c.label} onChange={e=>{setScores(s=>({...s,[c.key]:Number(e.target.value)}));setSaved(false)}}><option value="" disabled>—</option>{Array.from({length:maximum*2+1},(_,i)=>i/2).map(n=><option key={n} value={n}>{n}</option>)}</select></label>)}<label>Что исправить и почему<textarea rows={4} value={comment} onChange={e=>{setComment(e.target.value);setSaved(false)}}/></label><button className="button outline" disabled={saved} onClick={submit}>{saved?'Оценка сохранена':'Сохранить разбор'}</button>{error&&<p className="error-text" role="alert">{error}</p>}{session.reviews.filter(r=>r.part===part).map(r=><details className="deep-version" key={r.id}><summary>{examDate(r.at)} · {r.total}/20 · {r.source==='self'?'Самопроверка':(r.reviewer||'Преподаватель')+' · внесено вручную'}</summary><p>{r.comment||'Без комментария'}</p><p className="fine-print">{Object.entries(r.scores).map(([k,n])=>`${criteria.find(c=>c.key===k)?.label??k}: ${n}`).join(' · ')}</p></details>)}</div>
}
