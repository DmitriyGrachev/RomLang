'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Mic,Play,Square} from 'lucide-react';
import {studioCues, type CourseCue} from '../../lib/course/audio-manifest.ts';
import {isRomanian, playCourseAudio, preferVoice, selectVoice} from '../../lib/course/audio-playback.ts';
import {deepChapters,deepChapterMap,deepSources} from '../../lib/course/deep';
import {listeningAnswerKey,listeningFormatHint} from '../../lib/course/listening-answers';
import {gradeDeepAnswer,listeningReceiptSummary,studyIssueCategories} from '../../lib/course/deep-engine';
import type {DeepChapter,StudyEvidence,StudyIssue,WritingSource} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import type {Learning} from './useLearning';
import {MissingChapter,StudyHeader} from './DeepCourse';
import AcademicWritingPath from './AcademicWritingPath';
import AudioRecorder from './AudioRecorder';
import {draftEditionNote, previousEditionNote, previousWork, productiveHelp, workTask, writingDraft, type ChapterEditions} from '../../lib/course/editions';
import {EditionHistory} from './EditionHistory';
import {writingAssignment} from '../../lib/course/deep-writing';
import {speakingTurn} from '../../lib/course/speaking-turn';
import {RomanianText} from './RomanianText';
import '../written-workshop.css';

type RomanianAudioProps = {
  text: string;
  cues?: CourseCue[];
  canPlay?: () => boolean;
  onPlay?: () => boolean | void;
  onComplete?: () => void;
  disabled?: boolean;
};

export function RomanianAudio({text, cues, canPlay, onPlay, onComplete, disabled = false}: RomanianAudioProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [source, setSource] = useState("");
  const [failure, setFailure] = useState<{message: string; index: number}>();
  const stop = useRef<() => void>(undefined);
  const access = useRef({disabled, canPlay, onPlay});
  const started = useRef(false);

  useLayoutEffect(() => {
    access.current = {disabled, canPlay, onPlay};
    // После списания второго прослушивания блокируется только следующий запуск.
    if (disabled && !started.current) stop.current?.();
  }, [disabled, canPlay, onPlay]);

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const update = () => {
      const available = synth.getVoices().filter(isRomanian);
      setVoices(available);
      setVoiceURI(selectVoice(available)?.voiceURI ?? "");
    };
    update();
    synth.addEventListener("voiceschanged", update);
    return () => synth.removeEventListener("voiceschanged", update);
  }, []);

  useLayoutEffect(() => () => {
    stop.current?.();
    setSource("");
    setFailure(undefined);
  }, [text]);

  function play(from = 0) {
    if (disabled || playing) return;
    started.current = false;
    setFailure(undefined);
    setSource("");
    setPlaying(true);
    stop.current = playCourseAudio({
      cues: cues ?? [{ text }],
      rate,
      from,
      canPlay: () => !access.current.disabled && access.current.canPlay?.() !== false,
      onPlay: () => {
        started.current = true;
        return access.current.onPlay?.();
      },
      onComplete,
      onSource: setSource,
      onStop: () => setPlaying(false),
      onFallback: (message, index) => setFailure({message, index}),
    });
  }

  return <div className="deep-audio">
    <div className="deep-audio-controls">
      <button type="button" className="button green" disabled={disabled || playing} onClick={() => play()}>
        <Play size={18}/>Прослушать
      </button>
      {failure && failure.index > 0 && <button type="button" className="button outline"
        disabled={disabled || playing} onClick={() => play(failure.index)}>Повторить реплику</button>}
      <button type="button" className="button outline" disabled={!playing} onClick={() => stop.current?.()}>
        <Square size={16}/>Остановить
      </button>
      <label>Темп<select aria-label="Темп озвучки" value={rate} disabled={playing}
        onChange={e => setRate(Number(e.target.value))}>
        <option value="0.75">0,75×</option><option value="0.8">0,8×</option>
        <option value="1">1×</option><option value="1.1">1,1×</option>
      </select></label>
    </div>
    <label className="deep-voice-select">Румынский голос<select value={voiceURI}
      disabled={playing || !voices.length} onChange={e => {
        preferVoice(e.target.value);
        setVoiceURI(e.target.value);
      }}>
      {!voices.length ? <option value="">В браузере нет румынского голоса</option>
        : voices.map(v => <option key={v.voiceURI} value={v.voiceURI}>{v.name}</option>)}
    </select></label>
    <p className="fine-print" role="status">{source || "Сначала проверим запись курса. Если её нет, используем голос браузера."}</p>
    {failure && <p role="alert" className="error-text">{failure.message}</p>}
  </div>
}
export function NativeListeningResources({level}:{level:string}){const ids=level==='A0'||level==='A1'||level==='A2'?['myro','ubb-a1a2']:level==='B1'?['ubb-b1','roexam']:['ubb-b2','roexam'];return <section className="deep-external"><h2>Записи носителей</h2><p>Добавляй естественную речь к тренировке. Материалы открываются на сайтах авторов; условия доступа и использования указаны там.</p><div className="deep-resource-list">{ids.map(id=><a key={id} href={deepSources[id].url} target="_blank" rel="noopener noreferrer"><strong>{deepSources[id].title} ↗</strong><span>{deepSources[id].use}</span></a>)}</div>{level==='B2'&&<details className="deep-related"><summary>Послушать официальный образец RoExam</summary><p>Запись носителей с сайта RoExam. Вопросы, расшифровка и ключ доступны в официальном образце по ссылке выше. Если плеер недоступен, открой страницу источника.</p><audio controls preload="none" src="https://roexam.com/wp-content/uploads/2022/12/modelB2.mp3" aria-label="Официальный аудиообразец RoExam B2"/><p className="fine-print">Аудиофайл воспроизводится с сервера автора. После разбора этот образец становится знакомым учебным материалом.</p></details>}<p className="fine-print">Порядок работы: первое прослушивание без текста → краткий пересказ → повтор → сверка с расшифровкой или ключом → новое аудио.</p></section>}

export function ListeningStudio({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const chapter = deepChapterMap.get(id ?? '');
 const freshAttempt = (scenario: 'main' | 'transfer', generation = 0) => ({
  id, scenario, generation, answers: [] as string[], notes: '', played: false, details: false,
  transcript: false, request: null as symbol | null, error: '',
  results: null as ReturnType<typeof gradeDeepAnswer>[] | null,
  receiptId: null as string | null,
 });
 const [attempt, setAttempt] = useState(() => freshAttempt('main'));
 const restart = (scenario: 'main' | 'transfer') => setAttempt(a => freshAttempt(scenario, a.generation + 1));
 if (attempt.id !== id) {
  restart('main');
  return null;
 }
 if (!chapter) return <MissingChapter navigate={navigate}/>;
 const {scenario, answers, notes, played, details, transcript, error, results, receiptId} = attempt;
 const main = scenario === 'main';
 const questions = main ? chapter.listening.questions : chapter.listening.transferQuestions;
 const script = main ? chapter.listening.script : chapter.listening.transferScript;
 const lecture = main ? chapter.listening.lecture : undefined;
 const staged = questions[0]?.focus === 'gist';
 const firstPass = staged && !details;
 const visible = firstPass ? questions.slice(0, 1) : questions;
 const cues = studioCues(chapter.id + '.' + scenario, script, main ? chapter.listening.pace : chapter.listening.transferPace);
 const ready = (!firstPass || played || transcript) && visible.every((_, i) => answers[i]?.trim() && answers[i].length <= 1000);
 const summary = receiptId ? listeningReceiptSummary(learning.snapshot.study, receiptId) : null;
 const openTranscript = async () => {
  const request = Symbol();
  setAttempt(a => ({...a, request}));
  try {
   learning.send('study', {chapterId:chapter.id, action:'help', targetId:chapter.id + '.listen.' + scenario});
   if (!await learning.whenQueued()) throw new Error('Не удалось сохранить показ расшифровки. Попробуй ещё раз.');
   setAttempt(a => a.request === request ? {...a, transcript:true, error:''} : a);
  } catch (e) {
   setAttempt(a => a.request === request ? {...a, error:(e as Error).message} : a);
  }
 };
 const transcriptNote = summary
  ? 'Показ расшифровки после ответа не меняет результат этой попытки.'
  : 'Расшифровка открыта. Эта попытка учитывается с помощью.';
 const submit = () => {
  if (!ready || results) return;
  if (firstPass) {
   setAttempt(a => ({...a, details:true}));
   return;
  }
  try {
   const event = learning.send('study', {
    chapterId:chapter.id, action:'listening', scenario, answers, assisted:transcript || !played,
   });
   const grades = questions.map((q,i) => gradeDeepAnswer(answers[i], listeningAnswerKey(q)));
   setAttempt(a => ({...a, receiptId:event.id, results:grades, error:''}));
  } catch (e) {
   setAttempt(a => ({...a, error:(e as Error).message}));
  }
 };
 return <section className="deep-page">
  <StudyHeader chapter={chapter} navigate={navigate} title={'Аудирование · '+(staged && !results ? chapter.id.slice(2) : chapter.title)}/>
  <div className="deep-tabs">
   <button aria-pressed={main} className={main?'selected':''} onClick={()=>!main && restart('main')}>Первый контекст</button>
   <button aria-pressed={!main} className={!main?'selected':''} onClick={()=>main && restart('transfer')}>Новый контекст</button>
  </div>
  {main && (!staged || results) && <p className="deep-lead">{chapter.listening.title}</p>}
  {lecture && <>
   <h2>Конспект мини-лекции</h2>
   <p>{results ? lecture.prompt : 'Отметь главную мысль и важные детали. При повторном прослушивании дополни заметки и подготовь устный пересказ по-румынски.'}</p>
   <label>Мои заметки
    <textarea rows={4} value={notes} onChange={e=>{
     const value = e.target.value;
     setAttempt(a => ({...a, notes:value}));
    }}/>
   </label>
   <p className="fine-print">Заметки не отправляются и исчезнут при смене задания.</p>
  </>}
  <RomanianAudio key={attempt.generation} text={cues.map(cue => cue.text).join('\n')} cues={cues} onComplete={()=>setAttempt(a =>
   a.generation === attempt.generation ? {...a, played:true} : a)}/>
  {results && <button className="button outline" onClick={()=>restart(scenario)}>Попробовать ещё раз</button>}
  <div className="deep-transcript">
   {transcript ? <>
    <h2>Текст для разбора</h2>
    <p className="deep-script" lang="ro">{script}</p>
    <p className="fine-print">{transcriptNote}</p>
   </> : <button className="text-button" onClick={openTranscript}>
    {staged && !results ? 'Работать с помощью по тексту вместо аудио' : 'Открыть расшифровку и отметить помощь'}
   </button>}
  </div>
  <h2>{firstPass ? 'Главная мысль' : 'Что удалось понять'}</h2>
  {firstPass && <p>Дослушай запись до конца или открой текст с отметкой помощи. Ответь на первый вопрос и переходи к деталям.</p>}
  <form onSubmit={e=>{e.preventDefault();submit()}}>
   <ol className="deep-listening-questions">{visible.map((q,i)=><li key={scenario+i}>
    <label htmlFor={'listen-'+i}>{q.prompt}</label>
    {listeningFormatHint(q)&&<p className="fine-print">{listeningFormatHint(q)}</p>}
    <input id={'listen-'+i} maxLength={1000} lang="ro" value={answers[i]??''} disabled={!!results || (staged && details && i===0)}
     onChange={e=>{
      const value = e.target.value;
      setAttempt(a => {
       const next = [...a.answers];
       next[i] = value;
       return {...a, answers:next};
      });
     }} autoComplete="off"/>
    {results && <div className={'deep-answer-note '+results[i].status}>
     <strong>{results[i].status==='correct'?'Верно':results[i].status==='spelling'?'Нужна диакритика':'Разберём'}</strong>
     <span lang="ro">{results[i].canonical}</span>
     <p>{q.explanation}</p>
     {q.evidence?.map(quote => <blockquote key={quote} lang="ro">{quote}</blockquote>)}
    </div>}
   </li>)}</ol>
   {!results ? <button className="button green" disabled={!ready}>
    {firstPass ? 'Перейти к деталям' : 'Проверить понимание'}
   </button> : summary && <div className="deep-notice" role="status">Точных ответов: {summary.score} / {summary.total}. {summary.assisted?'Результат с помощью.':'Учебная проверка синтетической речи.'}</div>}
  </form>
  {results && lecture && <>
   <h2>Сверь конспект</h2>
   <h3>Ключевые слова</h3>
   <p lang="ro">{lecture.keywords.join(', ')}</p>
   <h3>План пересказа</h3>
   <ol lang="ro">{lecture.outline.map(point => <li key={point}>{point}</li>)}</ol>
  </>}
  {error&&<p role="alert" className="error-text">{error}</p>}
  <div className="deep-footer"><button className="button outline" onClick={()=>navigate('speaking',chapter.id)}>Ответить своими словами<Mic size={17}/></button></div>
  <NativeListeningResources level={chapter.level}/>
 </section>
}

function wordCount(text:string){return (text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)??[]).length}
function FeedbackForm({chapter,target,learning,rubric}:{chapter:DeepChapter;target:StudyEvidence;learning:Learning;rubric:DeepChapter['writing']['rubric']}){
 const [source,setSource]=useState<'self'|'teacher-reported'>('self');const [scores,setScores]=useState<Record<string,number>>({});const [comment,setComment]=useState('');const [issues,setIssues]=useState<StudyIssue[]>([]);const [error,setError]=useState('');const [saved,setSaved]=useState(false);
 const submit=()=>{try{learning.send('study',{chapterId:chapter.id,action:'feedback',targetId:target.id,evaluation:{source,scores,comment,issues}});setSaved(true);setError('')}catch(e){setError((e as Error).message)}};
 return <div className="deep-feedback-form"><label>Источник разбора<select value={source} onChange={e=>{setSource(e.target.value as typeof source);setSaved(false)}}><option value="self">Моя самопроверка</option><option value="teacher-reported">Оценка преподавателя, внесённая мной</option></select></label><p className="fine-print">0 — не получилось; 1 — частично; 2 — с заметными трудностями; 3 — в основном получилось; 4 — уверенно по этому критерию. Это учебная рубрика.</p>{rubric.map(r=><label className="deep-rubric-score" key={r.key}><span><strong>{r.label}</strong><small>{r.description}</small></span><select value={scores[r.key]??''} onChange={e=>{setScores(s=>({...s,[r.key]:Number(e.target.value)}));setSaved(false)}} aria-label={'Оценка: '+r.label}><option value="" disabled>—</option>{[0,1,2,3,4].map(v=><option key={v}>{v}</option>)}</select></label>)}<h3>Разбор конкретных фрагментов</h3>{issues.map((issue,index)=><div className="deep-issue-form" key={index}><label>Тип ошибки<select value={issue.category} onChange={e=>{setIssues(rows=>rows.map((row,i)=>i===index?{...row,category:e.target.value as StudyIssue['category']}:row));setSaved(false)}}>{Object.entries(studyIssueCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>{([['fragment','Фрагмент работы'],['correction','Исправленный вариант'],['why','Почему так и что проверить в следующей работе']] as const).map(([key,label])=><label key={key}>{label}<textarea rows={2} lang={key==='why'?'ru':'ro'} value={issue[key]} onChange={e=>{setIssues(rows=>rows.map((row,i)=>i===index?{...row,[key]:e.target.value}:row));setSaved(false)}}/></label>)}<button className="text-button" onClick={()=>{setIssues(rows=>rows.filter((_,i)=>i!==index));setSaved(false)}}>Убрать этот фрагмент</button></div>)}<button className="text-button" disabled={issues.length>=12} onClick={()=>{setIssues(rows=>[...rows,{category:'form',fragment:'',correction:'',why:''}]);setSaved(false)}}>+ Добавить фрагмент и объяснение</button><label>Замечания и следующая правка<textarea value={comment} onChange={e=>{setComment(e.target.value);setSaved(false)}} placeholder="Приведи фрагмент, объясни ошибку и запиши, что исправить."/></label><button className="button outline" disabled={saved} onClick={submit}>{saved?'Разбор сохранён':'Сохранить разбор'}</button>{error&&<p role="alert" className="error-text">{error}</p>}</div>
}

export function WritingPortfolio({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const [chapterId,requestedScenario,workId]=(id??'').split('~');
 const chapter=deepChapterMap.get(chapterId);const history=learning.snapshot.study;
 if(!chapter){const works=history.filter(e=>e.action==='writing');return <section className="deep-page"><p className="study-context">Первый вариант → разбор → правка → новая задача</p><h1>Мои письменные работы</h1><p className="deep-lead">Сохраняй самостоятельные версии и отмечай, какие замечания помогли сделать следующую работу лучше.</p><AcademicWritingPath navigate={navigate}/>{works.length?<div className="deep-portfolio-list">{[...works].reverse().slice(0,40).map(w=><button key={w.id} onClick={()=>navigate('portfolio',w.chapterId+'~work~'+w.id)}><span>{new Date(w.at).toLocaleDateString('ru-RU')} · {w.scenario==='transfer'?'Новый контекст':'Основная задача'}</span><strong>{deepChapterMap.get(w.chapterId)?.title??w.chapterId}</strong><p>{w.answer?.slice(0,170)}{(w.answer?.length??0)>170?'…':''}</p></button>)}</div>:<p className="deep-notice">Пока нет сохранённых версий. Выбери знакомую тему и напиши первый текст.</p>}<label>Начать работу по теме<select defaultValue="" onChange={e=>navigate('portfolio',e.target.value)}><option value="" disabled>Выбери главу</option>{deepChapters.map(c=><option key={c.id} value={c.id}>{c.level} · {c.title}</option>)}</select></label><button className="text-button" onClick={()=>navigate('writing')}>Портфолио прежнего курса →</button></section>}
 const selected=history.find(e=>e.chapterId===chapter.id&&e.action==='writing'&&e.id===workId);
 if(selected)return <SelectedWork chapter={chapter} work={selected} learning={learning} navigate={navigate}/>;
 return <ChapterWriting key={id} chapter={chapter} initialScenario={requestedScenario==='transfer'||requestedScenario==='main'?requestedScenario:undefined} learning={learning} navigate={navigate}/>;
}
function SourceReader({sources,chapterId,onLookup}:{sources:WritingSource[];chapterId:string;onLookup?:()=>void}) {
 return <aside className="workshop-sources" aria-label="Материалы задания">{sources.map((source,index)=><article key={source.title}>
   <p className="source-credit">Sursa {index+1} · {source.author}</p>
   <h3 lang="ro">{source.title}</h3>
   {source.text?.split('\n').filter(Boolean).map((part,i)=><p key={i} lang="ro">{onLookup?<RomanianText text={part} chapterId={chapterId} onLookup={onLookup}/>:part}</p>)}
   {!!source.rows?.length && <div className="workshop-table" tabIndex={0} role="region" aria-label={source.title}>
     <table lang="ro"><caption className="rule-sr-only">{source.title}</caption><thead><tr>{source.headers?.map((h,i)=><th scope="col" key={i}>{h}</th>)}</tr></thead>
       <tbody>{source.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=>j===0?<th scope="row" key={j}>{cell}</th>:<td key={j}>{cell}</td>)}</tr>)}</tbody></table>
   </div>}
   {source.url && <a href={source.url} target="_blank" rel="noreferrer">Открыть источник</a>}
 </article>)}</aside>;
}

export function WorkRecord({chapter, work, learning, editions, review}: {
  chapter: DeepChapter;
  work: StudyEvidence;
  learning: Learning;
  editions?: ChapterEditions;
  review?: boolean;
}) {
  const task = workTask(chapter, work, editions);
  if (!task) {
    if (editions) return <p role="alert">Прежняя редакция задания недоступна.</p>;
    return <EditionHistory chapterId={chapter.id}>{data =>
      <WorkRecord chapter={chapter} work={work} learning={learning} editions={data} review={review}/>
    }</EditionHistory>;
  }
  const feedback = learning.snapshot.study.filter(e => e.action === 'feedback' && e.targetId === work.id);
  return <>
    {previousWork(chapter, work) && <p className="deep-notice">{previousEditionNote}</p>}
    <p className="workshop-prompt">{task.prompt}</p>
    {'followUps' in task && <>
      <p>{work.scenario === 'transfer' ? 'Разговор с собеседником · по твоей отметке' : 'Самостоятельная практика'}</p>
      {task.partnerCard && <details className="deep-related">
        <summary>Карточка партнёра для разбора</summary>
        <p className="workshop-prompt">{task.partnerCard}</p>
      </details>}
    </>}
    {'reply' in task && task.reply && <>
      <h3>Ответ собеседника</h3>
      <blockquote lang="ro">{task.reply.text}</blockquote>
      <p>{task.reply.prompt}</p>
    </>}
    {'followUps' in task && task.secondReply && <>
      <h3>Второй круг</h3>
      <blockquote lang="ro">{task.secondReply.text}</blockquote>
      <p>{task.secondReply.prompt}</p>
    </>}
    {'sources' in task && task.sources.length > 0 && <SourceReader sources={task.sources} chapterId={chapter.id}/>}
    {'followUps' in task && <ol>{task.followUps.map((q, i) => <li key={i}>{q}</li>)}</ol>}
    {'plan' in task && <details className="deep-related"><summary>План работы · {task.targetWords.join('–')} слов</summary>
      <ol>{task.plan.map((line, i) => <li key={i}>{line}</li>)}</ol>
    </details>}
    <p lang="ro" className="deep-saved-text">{work.answer}</p>
    {'followUps' in task && task.model && <details className="deep-related">
      <summary>Устный образец для сравнения</summary>
      <p lang="ro">{task.model}</p>
    </details>}
    {feedback.map(f => <div className="deep-notice" key={f.id}>
      <strong>{f.evaluation?.source === 'teacher-reported' ? 'Оценка преподавателя, внесённая вручную' : 'Самопроверка'}</strong>
      <p>{f.evaluation?.comment}</p>
      {f.evaluation?.issues?.map((issue, j) => <div className="deep-pitfall" key={j}>
        <strong>{studyIssueCategories[issue.category]}</strong>
        <p lang="ro"><s>{issue.fragment}</s> → {issue.correction}</p><p>{issue.why}</p>
      </div>)}
      {task.rubric.map(row => <p key={row.key}>
        <strong>{row.label} · {f.evaluation?.scores[row.key]}/4</strong> {row.description}
      </p>)}
    </div>)}
    {review && <FeedbackForm chapter={chapter} target={work} learning={learning} rubric={task.rubric}/>}
  </>;
}

function SelectedWork({chapter, work, learning, navigate}: {
  chapter: DeepChapter;
  work: StudyEvidence;
  learning: Learning;
  navigate: Navigate;
}) {
  const spoken = work.action === 'speaking';
  const openCurrent = () => spoken ? navigate('speaking', chapter.id)
    : navigate('portfolio', chapter.id + '~' + (work.scenario ?? 'main'));
  return <section className="deep-page writing-workshop">
    <StudyHeader chapter={chapter} navigate={navigate} title={(spoken ? 'Речь · ' : 'Письмо · ') + chapter.title}/>
    <WorkRecord key={work.id} chapter={chapter} work={work} learning={learning} review/>
    <button className="button green" onClick={openCurrent}>Открыть текущее задание</button>
    {!spoken && <button className="text-button" onClick={() => navigate('portfolio')}>Все мои работы</button>}
  </section>;
}

function VersionDetails({chapter, work, learning, number}: {
  chapter: DeepChapter;
  work: StudyEvidence;
  learning: Learning;
  number: number;
}) {
  const [opened, setOpened] = useState(false);
  return <details className="deep-version" onToggle={event => {
    if (event.currentTarget.open) setOpened(true);
  }}>
    <summary>Версия {number} · {new Date(work.at).toLocaleString('ru-RU')}
      {work.assisted && ' · с помощью'}{previousWork(chapter, work) && ' · прежняя редакция'}
    </summary>
    {opened && <WorkRecord chapter={chapter} work={work} learning={learning} review={previousWork(chapter, work)}/>}
  </details>;
}

function WorkHistory({chapter, versions, learning}: {
  chapter: DeepChapter;
  versions: StudyEvidence[];
  learning: Learning;
}) {
  if (!versions.length) return null;
  return <section><h2>История работы</h2>
    {versions.slice().reverse().map((work, i) =>
      <VersionDetails key={work.id} chapter={chapter} work={work} learning={learning} number={versions.length-i}/>
    )}
  </section>;
}

function ChapterWriting({chapter,initialScenario,learning,navigate}:{chapter:DeepChapter;initialScenario?:'main'|'transfer';learning:Learning;navigate:Navigate}){
 const history=learning.snapshot.study.filter(e=>e.chapterId===chapter.id);
 const drafts=history.filter(e=>e.skill==='writing'&&(e.action==='draft'||e.action==='writing'));
 const [scenario,setScenario]=useState<'main'|'transfer'>(()=>initialScenario??drafts.at(-1)?.scenario??'main');
 const draft=(sc:'main'|'transfer')=>writingDraft(chapter,drafts,sc);
 const previousDraft=drafts.findLast(e=>(e.scenario??'main')===scenario);
 const [text,setText]=useState(()=>draft(scenario)?.answer??'');
 const [assisted,setAssisted]=useState(()=>draft(scenario)?.assisted??false);
 const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const [pane,setPane]=useState<'sources'|'answer'>('sources');
 const task=writingAssignment(chapter,scenario);
 const versions=history.filter(e=>e.action==='writing'&&(e.scenario??'main')===scenario);
 const latest=versions.findLast(e=>!previousWork(chapter,e));
 const helpTarget=chapter.id+'.writing.'+scenario;
 const recordedHelp=productiveHelp(chapter,history,'writing',scenario);
 const persistDraft=(value:string,help:boolean)=>{
   setText(value);setAssisted(help);setNotice('');
   try{learning.send('study',{chapterId:chapter.id,action:'draft',skill:'writing',scenario,answer:value,assisted:help});setError('')}
   catch(e){setError((e as Error).message)}
 };
 const lookup=()=>{
   if(recordedHelp)return;
   try{learning.send('study',{chapterId:chapter.id,action:'help',targetId:helpTarget});setAssisted(true)}
   catch(e){setError((e as Error).message)}
 };
 const switchScenario=(next:'main'|'transfer')=>{
   if(scenario===next)return;
   setScenario(next);setText(draft(next)?.answer??'');setAssisted(draft(next)?.assisted??false);
   setPane('sources');setNotice('');setError('');
 };
 const save=()=>{
   try{learning.send('study',{chapterId:chapter.id,action:'writing',scenario,answer:text,assisted});setNotice('Версия сохранена. Теперь её можно разобрать по критериям.');setError('')}
   catch(e){setError((e as Error).message)}
 };
 return <section className="deep-page writing-workshop">
   <StudyHeader chapter={chapter} navigate={navigate} title={'Письмо · '+chapter.title}/>
   <div className="deep-tabs">{(['main','transfer'] as const).map(sc=><button key={sc} aria-pressed={scenario===sc} className={scenario===sc?'selected':''} onClick={()=>switchScenario(sc)}>{sc==='main'?'Основная работа':'Новая ситуация'}</button>)}</div>
   {previousDraft?.action==='draft'&&previousWork(chapter,previousDraft)&&<p role="status" className="deep-notice">{draftEditionNote}</p>}
   <h2>Задание</h2><p className="workshop-prompt" lang={/[А-Яа-яЁё]/.test(task.prompt)?'ru':'ro'}>{task.prompt}</p>
   <p className="fine-print">Ориентир для этой работы — {task.targetWords.join('–')} слов.</p>
   {task.sources.length>0 && <nav className="workshop-panes" aria-label="Рабочее место">{(['sources','answer'] as const).map(key=><button key={key} type="button" aria-pressed={pane===key} onClick={()=>setPane(key)}>{key==='sources'?'Источники':'Мой ответ'}</button>)}</nav>}
   <div className={'workshop-layout '+(task.sources.length?'with-sources show-'+pane:'')}>
     {task.sources.length>0 && <SourceReader sources={task.sources} chapterId={chapter.id} onLookup={lookup}/>}
     <div className="workshop-editor">
       <label htmlFor="studio-writing" className="deep-input-label">Твой текст</label>
       <textarea id="studio-writing" lang="ro" rows={10} value={text} onChange={e=>persistDraft(e.target.value,assisted)} placeholder="Scrie aici…"/>
       <p className="fine-print">{wordCount(text)} слов · {learning.accountScope?'Черновик сохраняется в аккаунте':'Гостевой черновик доступен до перезагрузки'}</p>
       <details className="deep-related"><summary>План и критерии этой работы</summary>
         <ol>{task.plan.map((p,i)=><li key={i}>{p}</li>)}</ol>{task.rubric.map(r=><p key={r.key}><strong>{r.label}.</strong> {r.description}</p>)}
       </details>
       <label className="deep-check-label"><input type="checkbox" checked={assisted||recordedHelp} disabled={recordedHelp} onChange={e=>persistDraft(text,e.target.checked)}/>{recordedHelp?'Открыт словарь при работе с источником':'Использовал образец, переводчик или внешнюю помощь'}</label>
       <button className="button green" disabled={!text.trim()||(latest?.answer===text&&latest.assisted===(assisted||recordedHelp))} onClick={save}>Сохранить версию</button>
     </div>
   </div>
   {error&&<p role="alert" className="error-text">{error}</p>}{notice&&<p role="status" className="deep-notice">{notice}</p>}
   {latest&&<section><h2>Разбор последней версии</h2><FeedbackForm rubric={task.rubric} key={latest.id} chapter={chapter} target={latest} learning={learning}/></section>}
   <WorkHistory chapter={chapter} versions={versions} learning={learning}/>
   <button className="text-button" onClick={()=>navigate('portfolio')}>Все мои работы</button>
 </section>;
}

export function SpeakingStudio({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
  const [chapterId,,workId]=(id??'').split('~');
  const initial = {
    chapterId, opening: '', revealed: false, response: '', secondRevealed: false,
    answer: '', cloudId: '', micActive: false, interaction: false, handoff: false, partner: false, notice: '', error: '',
  };
  const [stored, setDraft] = useState(initial);
  const draft = stored.chapterId === chapterId ? stored : initial;
  if (stored.chapterId !== chapterId) setDraft(initial);
  const update = (patch: Partial<typeof draft>) => setDraft(prev => ({...prev, ...patch}));
  const chapter = deepChapterMap.get(chapterId);
  if (!chapter) return <MissingChapter navigate={navigate}/>;
  const task = chapter.speaking;
  const {opening, revealed, response, secondRevealed, answer, interaction, cloudId, notice, error} = draft;
  const turn = speakingTurn(task, opening, revealed, response, secondRevealed, answer);
  const canSave = turn.phase === 'single' || ((turn.phase === 'response' || turn.phase === 'final') && turn.ready);
  const save = () => {
    if (!canSave) return;
   const notes = answer.trim() || `Выполнено устное задание. ${interaction?'Было взаимодействие с собеседником.':'Самостоятельное высказывание.'} ${cloudId?'Аудио сохранено в аккаунте.':'Самоотчёт о выполнении.'}`;
   try {
     const scenario = interaction ? 'transfer' : 'main';
     learning.send('study', {
       chapterId: chapter.id, action: 'speaking', scenario,
       ...(productiveHelp(chapter, learning.snapshot.study, 'speaking', scenario) ? {assisted: true} : {}),
       answer: [opening.trim(), response.trim(), notes].filter(Boolean).join('\n\n'),
       ...(cloudId ? {recordingId: cloudId} : {}),
     });
     update({notice: 'Практика отмечена. Добавь разбор по критериям.', error: ''});
   } catch (e) {
     update({error: (e as Error).message});
   }
 };
  const versions=learning.snapshot.study.filter(e=>e.chapterId===chapter.id&&e.action==='speaking');
  const selected=versions.find(e=>e.id===workId);
  if(selected)return <SelectedWork chapter={chapter} work={selected} learning={learning} navigate={navigate}/>;
  const latest=versions.findLast(e=>!previousWork(chapter,e));
 return <section className="deep-page">
   {draft.handoff && <div className="deep-task-card">
     {draft.partner ? <>
       <h2>Только для партнёра</h2>
       <p className="workshop-prompt">{task.partnerCard}</p>
       <button className="button outline" onClick={()=>update({partner: false})}>Скрыть карточку</button>
     </> : <>
       <p>Передайте экран партнёру. После чтения скройте карточку и верните экран ученику.</p>
       <button className="button outline" onClick={()=>update({partner: true})}>Открыть только партнёру</button>
       <button className="text-button" onClick={()=>update({handoff: false})}>Вернуться к заданию ученика</button>
     </>}
   </div>}
   {!draft.handoff && <>
   <StudyHeader chapter={chapter} navigate={navigate} title={'Речь · '+chapter.title}/>
   <div className="deep-task-card">
     <h2>{turn.phase === 'single' ? 'Скажи своими словами' : 'Шаг 1 · Твоя позиция'}</h2>
     {task.partnerCard && turn.phase === 'opening' && <>
       <p>В паре сначала скрой свои данные. Если занимаешься один, отвечай на реплику тренажёра.</p>
       {draft.micActive && <p>Перед передачей экрана останови запись.</p>}
       <button className="button outline" disabled={draft.micActive} onClick={()=>!draft.micActive && update({handoff: true})}>Скрыть мои данные и передать экран</button>
       <h3>Твоя карточка</h3>
     </>}
     <p className="workshop-prompt">{task.prompt}</p>
     {turn.phase === 'opening' && <>
       <label>Скажи первую реплику вслух и запиши её здесь
         <textarea lang="ro" value={opening} onChange={e=>update({opening: e.target.value})}/>
       </label>
       <button className="button outline" disabled={!turn.ready} onClick={()=>update({revealed: true})}>{turn.button}</button>
     </>}
     {turn.phase !== 'single' && turn.phase !== 'opening' && <>
       <p lang="ro" className="deep-saved-text">{opening}</p>
       <div role="status">
         <h2>Шаг 2 · Ответ собеседника</h2>
         <blockquote lang="ro">{turn.reply.text}</blockquote>
         <p>{turn.reply.prompt}</p>
       </div>
     </>}
   </div>
   </>}
   <div hidden={draft.handoff}>
     <AudioRecorder key={chapter.id} scopeId={chapter.id} onActive={micActive=>update({micActive})} onSaved={id=>update({cloudId: id})}/>
   </div>
   {!draft.handoff && <>
   {turn.phase === 'debate' && <>
     <label>Ответь вслух на возражение и запиши ответ по-румынски (минимум три разных слова)
       <textarea lang="ro" value={response} onChange={e=>update({response: e.target.value})}/>
     </label>
     <button className="button outline" disabled={!turn.ready} onClick={()=>update({secondRevealed: true})}>{turn.button}</button>
   </>}
   {turn.phase === 'final' && <div role="status" className="deep-task-card">
     <p lang="ro" className="deep-saved-text">{response}</p>
     <h2>Шаг 3 · Второй круг</h2>
     <blockquote lang="ro">{turn.secondReply.text}</blockquote>
     <p>{turn.secondReply.prompt}</p>
   </div>}
   {turn.phase !== 'opening' && turn.phase !== 'debate' && <>
     <details className="deep-related">
       <summary>Вопросы собеседника</summary>
       <p>Попроси преподавателя или партнёра задать вопрос после твоего ответа. Уточняй и переформулируй, если нужно.</p>
       <ol>{chapter.speaking.followUps.map((q,i)=><li key={i}>{q}</li>)}</ol>
     </details>
     <label>{turn.phase === 'final' ? 'Уточни позицию вслух и запиши итог по-румынски (минимум три разных слова)' : turn.phase === 'response' ? 'Ответь вслух и запиши свою реплику по-румынски (минимум три разных слова)' : 'Что получилось и что исправить'}
       <textarea lang={turn.phase !== 'single' ? 'ro' : undefined} value={answer} onChange={e=>update({answer: e.target.value})}/>
     </label>
     <label className="deep-check-label">
       <input type="checkbox" checked={interaction} onChange={e=>update({interaction: e.target.checked})}/>
       Я говорил с человеком и ответил на его вопрос. При самостоятельной имитации оставь поле пустым.
     </label>
     <button className="button green" disabled={!canSave} onClick={save}>
       {turn.phase !== 'single' ? 'Я ответил вслух · отметить практику' : 'Отметить выполненную практику'}
     </button>
     <p className="fine-print">Отметка сохраняет факт практики по твоему сообщению. Беглость, взаимодействие и произношение требуют отдельной проверки. Автоматической оценки и экзаменационного зачёта нет.</p>
   </>}
   {error&&<p role="alert" className="error-text">{error}</p>}
   {notice&&<p role="status" className="deep-notice">{notice}</p>}
   {notice && task.model && <details className="deep-related">
     <summary>Сравни с устным образцом на другом материале</summary>
     <p lang="ro">{task.model}</p>
   </details>}
   </>}
   <div hidden={draft.handoff}>
   {latest&&<><h2>Разбор последнего ответа</h2><FeedbackForm rubric={chapter.speaking.rubric} key={latest.id} chapter={chapter} target={latest} learning={learning}/></>}
    <WorkHistory chapter={chapter} versions={versions} learning={learning}/>
   </div>
 </section>;
}
