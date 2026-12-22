'use client';
import {useEffect,useId,useMemo,useRef,useState,type Dispatch,type ReactNode,type SetStateAction} from 'react';
import LexiconUsage from './LexiconUsage.tsx';
import {dictionary,modules,wordRecallMap,wordMap} from '../../lib/course/data';
import {withShownMark} from '../../lib/course/recall-hints';
import {russianCount} from '../../lib/course/curriculum';
import {academyUnits} from '../../lib/course/academy';
import {LEX_LEVELS, LEX_THEMES, LEX_THEME_LABELS, type LexLevel} from '../../lib/course/lexicon';
import {cardOutcomeFromEvent,cardsCheckpointKey,cardsRoute,clampCardOffset,collectCards,createCardsCheckpoint,filterCards,initialCardFilters,migrateDefaultCardsCheckpoint,rateCard,restoreCardsCheckpoint,startCardsRound,stopCardsRound,summarizeCardsRound} from '../../lib/course/cards';
import type {CardFilters,CardRoundOutcome,CardsCheckpoint,CardsRound,StudyCard} from '../../lib/course/cards';
import {exportCustomCardsCsv,MAX_CARD_IMPORT_BYTES,MAX_CARD_IMPORT_ROWS,previewCardImport} from '../../lib/course/card-import';
import type {CardDelimiter} from '../../lib/course/card-import';
import {cardIdentity,findMatchingCard,newCustomCardId} from '../../lib/course/context-cards';
import {useGlossary} from './useGlossary';
import {wordIsAssisted} from '../../lib/course/word-ui';
import {exposeTapWord} from '../../lib/course/word-tap';
import {dictionaryDeadlines} from '../../lib/course/view-data/dictionary';
import type {Grade,LearningEvent,WordReviewMode} from '../../lib/course/types';
import type {Learning} from './useLearning';
import {useRoundReceipts} from './useRoundReceipts';

type Editor={id:string;ro:string;ru:string;example:string};
const pageSize=12;
const moduleNames=new Map([...modules.map(module=>[module.id,module.title] as [string,string]),...academyUnits.map(unit=>[unit.level+'.ACA.'+unit.id.split('.').at(-1),unit.title] as [string,string])]);
function dueLabel(date:number){return Number.isFinite(date)?new Date(date).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'}):'ещё нет срока'}

function useCardsImport(learning: Learning){
 const [source,setSource]=useState('');
 const [delimiter,setDelimiter]=useState<CardDelimiter|'auto'>('auto');
 const [previewSource,setPreviewSource]=useState<string|null>(null);
 const [problem,setProblem]=useState('');
 const [result,setResult]=useState('');
 const [fileName,setFileName]=useState('');
 const [reading,setReading]=useState(false);
 const [importing,setImporting]=useState(false);
 const [open,setOpen]=useState(false);
 const importingRef=useRef(false);
 const fileReadRef=useRef(0);
 const preview=useMemo(()=>previewSource===null?null:previewCardImport(previewSource,dictionary,learning.snapshot.customCards,delimiter==='auto'?undefined:delimiter),[previewSource,learning.snapshot.customCards,delimiter]);
 const ownCount=Object.values(learning.snapshot.customCards).filter(card=>!card.deleted).length;
 const editSource=(value:string)=>{fileReadRef.current++;setReading(false);setSource(value);setPreviewSource(null);setProblem('');setResult('');setFileName('')};
 const readFile=async(file:File|undefined)=>{
  if(!file)return;
  const token=++fileReadRef.current;
  setProblem('');setResult('');setPreviewSource(null);
  if(file.size>MAX_CARD_IMPORT_BYTES){setReading(false);setProblem('Файл больше 1 МБ. Разделите его на несколько таблиц.');return;}
  setReading(true);
  try{
   const value=await file.text();
   if(token===fileReadRef.current){setSource(value);setFileName(file.name);}
  }catch{if(token===fileReadRef.current)setProblem('Не удалось прочитать файл. Попробуйте вставить его текст.');}
  finally{if(token===fileReadRef.current)setReading(false);}
 };
 const importReady=(onImported:(count:number)=>void)=>{
  if(importingRef.current||!preview?.ready.length||preview.errors.length||learning.status==='loading')return;
  const fresh=previewCardImport(source,dictionary,learning.snapshot.customCards,delimiter==='auto'?undefined:delimiter);
  if(fresh.errors.length||JSON.stringify(fresh.ready.map(row=>cardIdentity(row.draft)))!==JSON.stringify(preview.ready.map(row=>cardIdentity(row.draft)))){
   setPreviewSource(source);setProblem('Состав карточек изменился. Проверьте обновлённый предпросмотр и нажмите «Добавить» ещё раз.');return;
  }
  importingRef.current=true;setImporting(true);setProblem('');setResult('');
  let added=0;
  try{
   for(const row of fresh.ready){learning.send('customCard',{action:'upsert',cardId:newCustomCardId(),...row.draft});added++;}
   setResult(`Добавлено карточек: ${added}. Совпадения и строки с ошибками пропущены; прежние карточки не изменены.`);
  }catch(error){setProblem(`Добавлено ${added} из ${fresh.ready.length}. ${error instanceof Error?error.message:'Не удалось закончить импорт.'} Проверьте предпросмотр перед повтором.`);}
  finally{importingRef.current=false;setImporting(false);if(added)onImported(added);}
 };
 const exportCards=()=>{
  try{
   const url=URL.createObjectURL(new Blob([exportCustomCardsCsv(learning.snapshot.customCards)],{type:'text/csv;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download=`romana-cards-${new Date().toISOString().slice(0,10)}.csv`;
   document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
   setResult(`Подготовлен CSV: ${russianCount(ownCount,['карточка','карточки','карточек'])} — слово, перевод и пример. История повторений остаётся в аккаунте.`);setProblem('');
  }catch{setProblem('Не удалось подготовить CSV. Попробуйте ещё раз.');}
 };
 function renderImport(onImported: (count: number) => void) {
  return <details className="cards-import" open={open}
  onToggle={event => setOpen(event.currentTarget.open)}>
  <summary>Импорт и экспорт своих карточек</summary>
  <div className="cards-import-content">
   <h2>Слова из вашей таблицы</h2>
   <p>Первая строка — <code>ro,ru,example</code>. Нужны румынская форма <code>ro</code> и русский перевод <code>ru</code>; пример <code>example</code> необязателен. До {MAX_CARD_IMPORT_ROWS} карточек за раз и 1000 своих карточек всего.</p>
   <div className="cards-import-options"><label>CSV или TSV · до 1 МБ<input type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" disabled={importing} onChange={event=>{void readFile(event.target.files?.[0]);event.currentTarget.value=''}}/></label><label>Разделитель<select value={delimiter} disabled={importing} onChange={event=>{setDelimiter(event.target.value as CardDelimiter|'auto');setPreviewSource(null);setProblem('');setResult('')}}><option value="auto">Определить по заголовкам</option><option value=",">Запятая · CSV</option><option value={'\t'}>Табуляция · TSV</option><option value=";">Точка с запятой</option></select></label></div>
   {fileName&&<p className="cards-note">Файл: {fileName}</p>}
   <label>Или вставьте таблицу<textarea rows={6} spellCheck={false} value={source} disabled={importing} onChange={event=>editSource(event.target.value)} placeholder={'ro,ru,example\ncarte,книга,Am o carte.\ncitești,ты читаешь,Tu citești.'}/></label>
   <p className="cards-note">Поля с запятыми или переносами строк заключайте в двойные кавычки. Кавычку внутри поля записывайте дважды. Совпадения проверяются по форме и значению; существующие карточки не перезаписываются.</p>
   <div className="button-row"><button type="button" className="button outline" disabled={reading||importing||learning.status==='loading'} onClick={()=>{setPreviewSource(source);setProblem('');setResult('')}}>{reading?'Читаем файл…':'Проверить и показать предпросмотр'}</button><button type="button" className="text-button" disabled={!ownCount||importing||learning.status==='loading'} onClick={exportCards}>Экспорт своих карточек · CSV ({ownCount})</button></div>
   <p className="cards-export-note">CSV для таблиц: перед значением, начинающимся с =, +, − или @, добавляется апостроф, чтобы оно читалось как текст. Он виден при повторном импорте. Текст карточек в аккаунте не меняется.</p>
   {preview&&<section className="cards-import-preview" aria-label="Предпросмотр импорта">
    <h3>Предпросмотр</h3>
    {preview.errors.map(message=><p className="error-text" role="alert" key={message}>{message}</p>)}
    {preview.rows.length>0&&<><p>Новых: <b>{preview.ready.length}</b> · совпадений: <b>{preview.rows.filter(row=>row.status==='duplicate').length}</b> · с ошибками: <b>{preview.rows.filter(row=>row.status==='error').length}</b></p><div className="cards-table-scroll" role="region" aria-label="Строки импорта" tabIndex={0}><table><thead><tr><th scope="col">Строка</th><th scope="col">RO</th><th scope="col">RU</th><th scope="col">Пример</th><th scope="col">Результат проверки</th></tr></thead><tbody>{preview.rows.map(row=><tr key={row.line} className={'cards-import-row '+row.status}><th scope="row">{row.line}</th><td lang="ro">{row.draft.ro||'—'}</td><td>{row.draft.ru||'—'}</td><td>{row.draft.example||'—'}</td><td><strong>{row.status==='ready'?'Новая':row.status==='duplicate'?'Совпадение':'Исправить'}</strong><span>{row.message}</span></td></tr>)}</tbody></table></div></>}
    <button type="button" className="button green" disabled={!preview.ready.length||!!preview.errors.length||importing||learning.status==='loading'} onClick={()=>importReady(onImported)}>{importing?'Добавляем…':`Добавить только новые · ${preview.ready.length}`}</button>
   </section>}
   {problem&&<p className="error-text" role="alert">{problem}</p>}{result&&<p className="cards-note" role="status">{result}</p>}
  </div>
  </details>;
 }
 return renderImport;
}

type CardsViewProps={learning:Learning;navigate:(page:string,id?:string,options?:{replace?:boolean})=>void;id?:string};
type CardSelection = { filters: CardFilters; notice: string };
type CardsRouteProps = CardsViewProps & {
 selection?: CardSelection;
 changeRoute: (route: string, selection: CardSelection) => void;
 editor: Editor | null;
 setEditor: Dispatch<SetStateAction<Editor | null>>;
 renderImport: (onImported: (count: number) => void) => ReactNode;
};
export default function CardsView(props:CardsViewProps){
 if(props.learning.status==='loading')return <section className="cards-view"><h1>Карточки</h1><p className="cards-note" role="status">Загружаем ваши карточки и сохранённый подход…</p></section>;
 if(props.learning.accountScope&&props.learning.status==='signin')return <section className="cards-view"><h1>Карточки</h1><p>Войди в свой аккаунт, чтобы продолжить подход.</p></section>;
 return <CardsAccount key={props.learning.accountScope} {...props}/>;
}

function CardsAccount(props: CardsViewProps) {
 const [selection, setSelection] = useState<(CardSelection & { route: string })>();
 const [editor, setEditor] = useState<Editor | null>(null);
 const renderImport = useCardsImport(props.learning);
 const route = props.id ?? '';
 return <CardsRecovery key={route} {...props} selection={selection?.route === route ? selection : undefined}
  editor={editor} setEditor={setEditor} renderImport={renderImport}
  changeRoute={(nextRoute, next) => {
   setSelection({ route: nextRoute, ...next });
   props.navigate('cards', nextRoute || undefined, { replace: true });
  }} />;
}

function CardsRecovery(props:CardsRouteProps){
 const {learning,id}=props;
 const key=learning.accountScope?cardsCheckpointKey(learning.accountScope,id??''):null;
 const accountScope = learning.accountScope;
 useEffect(() => {
  if (!accountScope) return;
  try { migrateDefaultCardsCheckpoint(sessionStorage, accountScope, Date.now()); }
  catch { /* A storage failure leaves the old checkpoint available for a later attempt. */ }
 }, [accountScope]);
 const {result,retry}=useRoundReceipts(key,'eventIds',60_000,24,learning.receipts,learning.status==='error'?learning.retry:undefined);
 if(result instanceof Error)return <section className="cards-view"><h1>Карточки</h1><p role="alert">{result.message}</p><button onClick={retry}>Повторить загрузку</button></section>;
 if(!result)return <section className="cards-view"><h1>Карточки</h1><p role="status">Загружаем сохранённый подход…</p></section>;
 return <CardsWorkspace {...props} checkpoint={result}/>;
}

function CardsWorkspace({learning,navigate,id,selection,changeRoute,checkpoint,editor,setEditor,renderImport}:CardsRouteProps&{checkpoint:{raw:string|null;events:LearningEvent[]}}){
 const s=learning.snapshot;
 const routeId=id??'';
 const cards=useMemo(()=>collectCards(dictionary,s.customCards,s.wordContexts),[s.customCards,s.wordContexts]);
 const [restoration]=useState(()=>{
  const empty={restored:null as ReturnType<typeof restoreCardsCheckpoint>,notice:''};
  if(!learning.accountScope)return empty;
  try{
   const {raw,events}=checkpoint;
   if(!raw)return empty;
   const restored=restoreCardsCheckpoint(raw,learning.accountScope,routeId,cards,events,Date.now());
   return {restored,notice:restored?'':'Предыдущий подход не восстановлен: карточки или доступная история изменились. Сохранённые ответы остаются в истории.'};
  }catch{return {...empty,notice:'Браузер не разрешил восстановить подход. Ответы по-прежнему сохраняются в аккаунте.'};}
 });
 const [now,setNow]=useState(()=>Date.now());
 const [filters,setFilters]=useState<CardFilters>(()=>restoration.restored?.checkpoint.filters??selection?.filters??initialCardFilters(id));
 const [offset,setOffset]=useState(0);
 const [round,setRound]=useState<CardsRound|null>(()=>restoration.restored?.round??null);
 const [roundCards,setRoundCards]=useState<StudyCard[]>(()=>restoration.restored?.cards??[]);
 const [outcomes,setOutcomes]=useState<CardRoundOutcome[]>(()=>restoration.restored?.outcomes??[]);
 const [revealed,setRevealed]=useState(false);
 const [answer,setAnswer]=useState('');
 const [feedback,setFeedback]=useState<(Grade&{assisted:boolean})|null>(null);
 const [managePage,setManagePage]=useState(0);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState(()=>restoration.restored?(restoration.restored.round.pending.length?'Продолжаем сохранённый подход. Уже записанные ответы учтены.':'Восстановлен результат предыдущего подхода.'):(selection?.notice??''));
 const [cursorNotice,setCursorNotice]=useState(restoration.notice);
 const checkpointRef=useRef<CardsCheckpoint|null>(restoration.restored?.checkpoint??null);
 const headingRef=useRef<HTMLHeadingElement>(null);
 const answerRef=useRef<HTMLInputElement>(null);
 const finishRef=useRef<HTMLHeadingElement>(null);
 const controlId = useId();
 const glossary=useGlossary();
 const pool=useMemo(()=>filterCards(cards,s,filters,now),[cards,s,filters,now]);
 const pageOffset=filters.deck==='due'?0:clampCardOffset(pool.length,offset,pageSize);
 const available=pool.slice(pageOffset,pageOffset+pageSize);
 const topics=useMemo(() => [...new Set(cards
   .filter(card => filters.level === 'all' || card.level === filters.level)
   .map(card => card.topic))], [cards, filters.level]);
 const newWords = filters.deck === 'new';
 const own=cards.filter(card=>card.custom&&(!filters.query||[card.ro,card.ru,card.example].join(' ').toLocaleLowerCase().includes(filters.query.toLocaleLowerCase())));
 const current=round?.pending.length?roundCards.find(card=>card.id===round.pending[0]):undefined;
 const curated=current&&!current.custom?wordRecallMap.get(current.id):undefined;
 const theory=current&&!current.custom?glossary?.lookupRomanianWord(current.ro):undefined;
 const mode=filters.mode;
 const exactTarget=!!current&&(!curated||(curated.answers.length===1&&curated.answers[0]===current.ro));
 const assisted=!!current&&wordIsAssisted(current.id,mode,new Map(),round?.missedIds??[],s.wordAttempts[current.id]??[],now,s.wordExposures);
 const busy=learning.status==='loading';
 const summary=round?summarizeCardsRound(round.ids,outcomes):null;
 const status=learning.status==='saved'?'Сохранено':learning.status==='saving'?'Сохраняем…':learning.status==='error'?'Ответы пока в этой вкладке. Повторите сохранение.':learning.status==='signin'?'Войдите через ChatGPT для сохранения.':'Загружаем записи…';

 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),60_000);return()=>clearInterval(timer)},[]);
 useEffect(()=>{
  if(current){if(mode==='recall'&&!feedback)answerRef.current?.focus();else headingRef.current?.focus();}
  else if(round)finishRef.current?.focus();
 },[current,round,mode,feedback]);

 const persistCheckpoint=(checkpoint:CardsCheckpoint|null)=>{
  checkpointRef.current=checkpoint;
  if(!learning.accountScope)return;
  const key=cardsCheckpointKey(learning.accountScope,routeId);
  void learning.whenQueued().then(durable=>{
   if(checkpointRef.current!==checkpoint||(!durable&&checkpoint))return;
   try{if(checkpoint)sessionStorage.setItem(key,JSON.stringify(checkpoint));else sessionStorage.removeItem(key);}
   catch{setCursorNotice('Браузер не сохранил место в подходе. После ухода к теории очередь начнётся заново; записанные ответы останутся в истории.');}
  });
 };
 const reset=()=>{setRevealed(false);setAnswer('');setFeedback(null);setError('')};
 const configure = (patch: Partial<CardFilters>, nextNotice = '') => {
  const next = { ...filters, ...patch };
  if (next.deck === 'new') next.mode = 'recognition';
  const nextRoute = cardsRoute(next);
  if (nextRoute !== cardsRoute(initialCardFilters(id))) {
   changeRoute(nextRoute, { filters: next, notice: nextNotice });
   return;
  }
  setFilters(next);
  setOffset(0);
  setManagePage(0);
  setNotice(nextNotice);
  setError('');
 };
 const start=(chosen=available)=>{
  if(!chosen.length)return;
  const selected=chosen.slice(0,pageSize);setRoundCards(selected);setRound(startCardsRound(selected.map(card=>card.id)));setOutcomes([]);reset();setNotice('');setCursorNotice('');
  persistCheckpoint(learning.accountScope?createCardsCheckpoint(learning.accountScope,routeId,filters,selected,Date.now()):null);
 };
 const recordOutcome=(event:LearningEvent)=>{
  const outcome=cardOutcomeFromEvent(event);if(outcome)setOutcomes(previous=>[...previous,outcome]);
  const checkpoint=checkpointRef.current;if(checkpoint)persistCheckpoint({...checkpoint,eventIds:[...checkpoint.eventIds,event.id]});
 };
 const exposeRecall=()=>{if(current){learning.send('wordExposure',{wordId:current.id,mode:'recall'});setNow(Date.now())}};
 const advance=(correct:boolean)=>{setRound(previous=>previous?rateCard(previous,correct):previous);reset();setNow(Date.now())};
 const openTranslation=()=>{try{exposeRecall();setRevealed(true);setError('')}catch(problem){setError((problem as Error).message)}};
 const rateRecognition=(recalled:boolean)=>{
  if(!current||!revealed)return;
  try{
   const event=learning.send('wordReview',{wordId:current.id,mode:'recognition',recalled,assisted:wordIsAssisted(current.id,mode,new Map(),round?.missedIds??[],s.wordAttempts[current.id]??[],Date.now(),s.wordExposures)});
   recordOutcome(event);advance(recalled);
  }catch(problem){setError((problem as Error).message)}
 };
 const checkRecall=(show=false)=>{
  if(!current||feedback||(!show&&!answer.trim()))return;
  try{
   const event=learning.send('wordReview',{wordId:current.id,mode:'recall',answer:show?'':withShownMark(answer.trim(),curated?.hint),assisted:show||wordIsAssisted(current.id,mode,new Map(),round?.missedIds??[],s.wordAttempts[current.id]??[],Date.now(),s.wordExposures)});
   const result=event.payload.result as Grade;
   recordOutcome(event);setFeedback({...result,assisted:event.payload.assisted===true});setRevealed(true);exposeRecall();setNow(Date.now());setError('');
  }catch(problem){setError((problem as Error).message)}
 };
 const stopRound=()=>{
  setRound(previous=>previous?stopCardsRound(feedback?rateCard(previous,feedback.correct):previous):previous);
  if(checkpointRef.current)persistCheckpoint({...checkpointRef.current,stopped:true});reset();
 };
 const saveWord=()=>{if(current)try{learning.send('word',{wordId:current.id,saved:!s.savedWords.includes(current.id)});setError('')}catch(problem){setError((problem as Error).message)}};
 const saveCustom=()=>{
  if(!editor)return;
  try{
   const prior=editor.id?s.customCards[editor.id]:undefined;
   if((!prior||cardIdentity(prior)!==cardIdentity(editor))&&findMatchingCard(editor,dictionary,s.customCards,editor.id||undefined))throw new Error('Такая форма и перевод уже есть в карточках. Прежняя карточка и её история не изменены.');
   const cardId=editor.id||newCustomCardId();
   learning.send('customCard',{action:'upsert',cardId,ro:editor.ro.normalize('NFC'),ru:editor.ru.normalize('NFC'),example:editor.example.normalize('NFC')});
   exposeTapWord(cardId,learning.send);
   setEditor(null);setNotice('Карточка сохранена');setError('');setManagePage(0);
  }catch(problem){setError((problem as Error).message)}
 };
 const deleteCustom=(cardId:string)=>{try{learning.send('customCard',{action:'delete',cardId});if(editor?.id===cardId)setEditor(null);setNotice('Карточка удалена из тренировок');setManagePage(0);setError('')}catch(problem){setError((problem as Error).message)}};
 const chooseAgain=()=>{persistCheckpoint(null);setRound(null);setRoundCards([]);setOutcomes([]);setOffset(0);setNotice('');reset()};
 const openTheory=()=>{
  if(!current||!theory?.chapterId)return;
  try{
   if(mode==='recognition')learning.send('wordExposure',{wordId:current.id,mode:'recognition'});
   navigate('deep',theory.chapterId);
  }catch(problem){setError((problem as Error).message)}
 };

 useEffect(()=>{
  if(!current||busy)return;
  const onKey=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.repeat||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||document.querySelector('dialog[open]'))return;
   const target=event.target;
   if(target instanceof Element&&target.closest('input,textarea,select,button,a,[contenteditable="true"],[role="textbox"]'))return;
   if(mode==='recognition'&&event.code==='Space'&&!revealed){event.preventDefault();openTranslation();}
   else if(mode==='recognition'&&revealed&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();rateRecognition(event.key==='ArrowRight');}
   else if(mode==='recall'&&feedback&&event.key==='ArrowRight'){event.preventDefault();advance(feedback.correct);}
  };
  window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
 });

 return <section className="cards-view">
  <header className="cards-heading">
   <div><p className="study-context">Слова · личная колода</p><h1>Карточки</h1><p className="subtitle">По одной карточке за раз. Вспомните значение или проверьте письменный ответ.</p>
    {!round&&<button className="text-button" onClick={()=>navigate('endings')}>Карточки окончаний и артиклей →</button>}
   </div>
   {!round&&<button className="button outline" disabled={busy} onClick={()=>{setEditor({id:'',ro:'',ru:'',example:''});setError('')}}>+ Своя карточка</button>}
  </header>
  {!round?<>
   <div className="cards-decks" role="group" aria-label="Колода карточек">
    {([['all','Все'],['new','Новые слова'],['due','Пора повторить'],['saved','Сохранённые'],['custom','Свои']] as const)
      .map(([value,label]) => <button key={value} aria-pressed={filters.deck === value}
        className={filters.deck === value ? 'selected' : ''} onClick={() => configure({
          deck: value,
          ...(value === 'custom' ? { level: 'all' as const } : {}),
          ...(value === 'custom' || value === 'new' || newWords ? { topic: 'all' } : {}),
        })}>{label}</button>)}
   </div>
   <div className="cards-filters">
    <label>Поиск слова<input type="search" maxLength={2000} placeholder="Слово, перевод или пример"
      value={filters.query} onChange={event => configure({ query: event.target.value })} /></label>
    <label htmlFor={`${controlId}-level`}>Уровень<select id={`${controlId}-level`} value={filters.level} onChange={event => configure({
      level: event.target.value as LexLevel | 'all', ...(newWords ? {} : { topic: 'all' }),
    })}>
      <option value="all">Все уровни</option>
      {LEX_LEVELS.map(level => <option key={level}>{level}</option>)}
    </select></label>
    <label htmlFor={`${controlId}-topic`}>Тема<select id={`${controlId}-topic`} value={filters.topic}
      onChange={event => configure({ topic: event.target.value })}>
      <option value="all">Все темы</option>
      {newWords
        ? LEX_THEMES.map(theme => <option key={theme} value={theme}>{LEX_THEME_LABELS[theme]}</option>)
        : topics.map(topic => <option key={topic} value={topic}>{topic === 'personal'
          ? 'Личные · без уровня' : `${topic} · ${moduleNames.get(topic) ?? 'Слова темы'}`}</option>)}
    </select></label>
   </div>
   {!newWords && <div className="cards-mode" role="group" aria-label="Направление карточек">{([['recognition','RO → RU · самооценка'],['recall','RU → RO · письменная проверка']] as const).map(([value,label])=><button key={value} aria-pressed={mode===value} className={mode===value?'selected':''} onClick={()=>configure({mode:value as WordReviewMode})}>{label}</button>)}</div>}
   <div className="cards-start">{busy?<p>Загружаем ваши карточки…</p>:available.length?<><div><strong>{russianCount(pool.length,['карточка','карточки','карточек'])} в подборке</strong><p>В подходе до {pageSize} карточек. Ошибка вернётся один раз, затем слово останется на потом.</p></div><button className="button green" onClick={()=>start()}>Начать · {available.length}</button></>:<><h2>{filters.deck==='due'?'Нет карточек с наступившим сроком':filters.deck==='saved'?'Нет сохранённых карточек по этим фильтрам':filters.deck==='custom'?'Нет своих карточек по этим фильтрам':'Ничего не найдено'}</h2><p>{filters.deck==='due'?'Срок появится после первого ответа. Для начала выберите все карточки.':filters.deck==='custom'?'Добавьте слово и перевод или импортируйте свою таблицу ниже. Свои карточки относятся к личной теме без уровня.':'Измените поиск, тему или уровень. Сохранить слово можно на карточке или в переводе слова из учебника.'}</p><button className="button outline" onClick={()=>configure({deck:'all',level:'all',topic:'all',query:''})}>Показать все карточки</button></>}</div>
   {pool.length>pageSize&&filters.deck!=='due'&&<div className="cards-pagination"><button className="text-button" disabled={pageOffset===0} onClick={()=>setOffset(Math.max(0,pageOffset-pageSize))}>← Предыдущие</button><span>{pageOffset+1}–{Math.min(pageOffset+pageSize,pool.length)} из {pool.length}</span><button className="text-button" disabled={pageOffset+pageSize>=pool.length} onClick={()=>setOffset(pageOffset+pageSize)}>Следующие →</button></div>}
   <p className="cards-note">Узнавание — ваша самооценка. Письменная проверка и её сроки записываются отдельно. Это история практики, а не подтверждение владения словом или уровнем.</p>
  </>:current?<>
   <div className="cards-round-meta"><span>В очереди: {round.pending.length} · ответов: {outcomes.length}</span><button className="text-button" onClick={stopRound}>Завершить сейчас</button></div>
   <progress className="cards-progress" aria-label="Прогресс подхода" value={round.ids.length-new Set(round.pending).size} max={round.ids.length}/>
   <article className={'cards-stack '+(revealed?'is-revealed':'')} aria-label="Текущая карточка">
    <div className="cards-card-top"><span>{current.custom?'Личная · без уровня':`${current.level} · ${newWords && current.theme ? LEX_THEME_LABELS[current.theme] : current.topic}`}</span><button className="cards-bookmark" aria-label={s.savedWords.includes(current.id)?'Убрать карточку из сохранённых':'Сохранить карточку'} aria-pressed={s.savedWords.includes(current.id)} onClick={saveWord}>{s.savedWords.includes(current.id)?'★ Сохранено':'☆ Сохранить'}</button></div>
    <p className="study-context">{mode==='recognition'?'Вспомните перевод':'Напишите по-румынски'}</p>
    <h2 ref={headingRef} tabIndex={-1} aria-live="polite" lang={mode==='recognition'?'ro':'ru'}>{mode==='recognition'?current.ro:curated?.prompt??current.ru}</h2>
    {mode==='recall'&&curated?.hint&&<p>{curated.hint}</p>}
    {mode==='recall'&&!feedback&&<form className="cards-answer" onSubmit={event=>{event.preventDefault();checkRecall()}}><label htmlFor="cards-answer">Ответ на румынском</label><input ref={answerRef} id="cards-answer" lang="ro" maxLength={200} autoComplete="off" autoCapitalize="off" spellCheck={false} value={answer} onChange={event=>setAnswer(event.target.value)}/><p>{exactTarget?'Введите форму карточки; синонимы не проверяются':curated?.note}</p><button className="button green" disabled={!answer.trim()}>Проверить ответ</button></form>}
    {revealed?<div className="cards-back" aria-live="polite">{feedback&&<div className={'cards-feedback '+(feedback.correct?'correct':'incorrect')} role="status"><strong>{feedback.correct?feedback.spelling?'Верно, но проверьте диакритику':'Ответ совпал':'Пока не совпало'}</strong>{answer&&<p>Ваш ответ: <span lang="ro">{answer}</span></p>}<p>Форма ответа: <b lang="ro">{feedback.canonical}</b></p><small>{feedback.assisted?'Попытка с подсказкой':'Письменный ответ без подсказки'}</small></div>}<strong lang="ro">{current.ro}</strong>{current.formStress&&<span lang="ro"> {current.formStress}</span>}<p>{current.ru}</p>{current.forms&&<small>Формы: <span lang="ro">{current.forms}</span></small>}{current.example&&<blockquote><span lang="ro">{current.example}</span>{current.exampleRu&&<span>{current.exampleRu}</span>}</blockquote>}{current.lexiconId&&<LexiconUsage word={wordMap.get(current.id)} context={current.example}/>}{mode==='recognition'&&<p className="cards-note">Оцените, вспомнили ли значение до раскрытия.</p>}{theory?.chapterId&&<button type="button" className="cards-theory-link" onClick={openTheory}>К полной теории: {theory.chapterTitle??'слово и его форма'} →</button>}</div>:mode==='recognition'?<p className="cards-note">Сначала сформулируйте перевод для себя.</p>:null}
   </article>
   <div className="cards-actions">{mode==='recognition'?revealed?<><button className="button outline" onClick={()=>rateRecognition(false)}>Ещё раз</button><button className="button green" onClick={()=>rateRecognition(true)}>Вспомнил</button></>:<button className="button green" onClick={openTranslation}>Открыть перевод</button>:feedback?<button className="button green" onClick={()=>advance(feedback.correct)}>{feedback.correct?'Следующая карточка':'Повторить позже'}</button>:<button className="button outline" onClick={()=>checkRecall(true)}>Показать ответ</button>}</div>
   <p className="cards-shortcuts">{mode==='recognition'?'Клавиатура: пробел — раскрыть; после раскрытия ← — ещё раз, → — вспомнил.':'Клавиатура: Enter в поле — проверить; → после проверки — следующая карточка.'}</p>
   <div className="cards-dates"><span>Повторить узнавание · {dueLabel(dictionaryDeadlines(current.id,s).recognition)}</span><span>Повторить письменно · {dueLabel(dictionaryDeadlines(current.id,s).recall)}</span></div>
   <p className="cards-note">{assisted?'После недавней ошибки или показа ответа повтор записывается с подсказкой.':'Слово повторяется с одной стороны: сначала перевод, потом письмо. Самооценка не заменяет письменную проверку.'}</p>
  </>:summary&&<div className="cards-finished"><p className="study-context">Подход завершён · {mode==='recall'?'письменная проверка':'самооценка узнавания'}</p><h2 ref={finishRef} tabIndex={-1}>{round.deferred.length?'Есть слова для следующего подхода':'Все карточки этого подхода пройдены'}</h2>
   <div className="cards-results-grid"><div><strong>{summary.uniqueAttempted} / {round.ids.length}</strong><span>карточек с ответом</span></div><div><strong>{mode==='recall'?`${summary.firstChecked.correctWithoutHelp} / ${summary.firstChecked.total}`:`${summary.firstSelf.correct} / ${summary.firstSelf.total}`}</strong><span>{mode==='recall'?'совпали с первой попытки без подсказки':'вспомнили с первой попытки · самооценка'}</span></div><div><strong>{summary.retryAttempts}</strong><span>ответов при повторе</span></div><div><strong>{summary.assistedAttempts}</strong><span>попыток с подсказкой</span></div></div>
   <p>Всего записано ответов: {summary.totalAttempts}. После ошибки получилось: {summary.repairedCards}. {round.deferred.length?`Отложено: ${round.deferred.length}${summary.unanswered?`, из них без ответа: ${summary.unanswered}`:''}.`:'Следующие сроки показаны у каждой карточки.'} Повтор и подсказка не повышают результат первой попытки.</p>
   <div className="cards-table-scroll" role="region" aria-label="Результаты карточек" tabIndex={0}><table className="cards-results-table"><thead><tr><th scope="col">Карточка</th><th scope="col">Первая попытка</th><th scope="col">Повтор</th><th scope="col">Следующий срок</th></tr></thead><tbody>{roundCards.map(card=>{const item=summary.results.find(result=>result.cardId===card.id);const due=dictionaryDeadlines(card.id,s).earliest;return <tr key={card.id}><th scope="row"><span lang="ro">{card.ro}</span><small>{card.ru}</small></th><td>{!item?'Ещё без ответа':item.first.source==='self'?(item.first.correct?'Самооценка: вспомнил':'Самооценка: ещё раз'):(item.first.correct?'Ответ совпал':'Не совпало')}{item?.first.assisted&&<small>С подсказкой</small>}{item?.first.spelling&&<small>Проверьте диакритику</small>}</td><td>{item&&item.attempts>1?<>{item.latest.correct?item.latest.source==='self'?'Вспомнил · самооценка':'Ответ совпал':'Ещё трудно'}{item.latest.assisted&&<small>После подсказки / ошибки</small>}</>:'—'}</td><td>{due<=now?'Пора повторить':dueLabel(due)}</td></tr>})}</tbody></table></div>
   <p className="cards-note">{mode==='recognition'?'«Вспомнил» — ваша оценка, не письменная проверка.':'Совпадение проверяется по формам ответа карточки, а не по всем возможным синонимам.'} Это результат подхода, а не подтверждение уровня.</p>
   <div className="button-row"><button className="button green" onClick={chooseAgain}>Выбрать подборку</button>{round.deferred.length>0&&<button className="button outline" onClick={()=>start(roundCards.filter(card=>round.deferred.includes(card.id)))}>Новый подход для оставшихся</button>}</div>
  </div>}
  {editor&&!round&&<form className="cards-editor" onSubmit={event=>{event.preventDefault();saveCustom()}}><h2>{editor.id?'Изменить свою карточку':'Новая карточка'}</h2><p>Изменение слова или перевода начнёт его историю повторений заново.</p><label>Слово / форма на румынском<input lang="ro" required maxLength={200} value={editor.ro} onChange={event=>setEditor({...editor,ro:event.target.value})}/></label><label>Перевод на русский<input lang="ru" required maxLength={400} value={editor.ru} onChange={event=>setEditor({...editor,ru:event.target.value})}/></label><label>Пример на румынском · необязательно<textarea lang="ro" maxLength={1000} value={editor.example} onChange={event=>setEditor({...editor,example:event.target.value})}/></label><div className="button-row"><button className="button green" disabled={!editor.ro.trim()||!editor.ru.trim()||busy}>Сохранить карточку</button><button type="button" className="text-button" onClick={()=>{setEditor(null);setError('')}}>Отмена</button></div></form>}
  {!round&&renderImport(count=>{configure({deck:'custom',level:'all',topic:'all',query:''},`В свою колоду добавлено: ${count}.`);setEditor(null)})}
  {!round&&own.length>0&&<details className="cards-manage"><summary>Управление своими карточками · {own.length}</summary><ul>{own.slice(managePage*pageSize,(managePage+1)*pageSize).map(card=><li key={card.id}><div><strong lang="ro">{card.ro}</strong><span>{card.ru}</span></div><div><button className="text-button" aria-label={`Изменить карточку ${card.ro}`} onClick={()=>{setEditor({id:card.id,ro:card.ro,ru:card.ru,example:card.example});setError('')}}>Изменить</button><button className="text-button" aria-label={`Удалить карточку ${card.ro}`} onClick={()=>deleteCustom(card.id)}>Удалить</button></div></li>)}</ul>{own.length>pageSize&&<div className="cards-pagination"><button className="text-button" disabled={managePage===0} onClick={()=>setManagePage(value=>Math.max(0,value-1))}>← Назад</button><span>Страница {managePage+1}</span><button className="text-button" disabled={(managePage+1)*pageSize>=own.length} onClick={()=>setManagePage(value=>value+1)}>Далее →</button></div>}</details>}
  {error&&<p className="error-text" role="alert">{error}</p>}{notice&&<p role="status" className="cards-note">{notice}</p>}{cursorNotice&&<p className="cards-note" role="status">{cursorNotice}</p>}<div className="cards-save"><span role="status">{status}</span>{(learning.status==='error'||learning.status==='signin')&&<button className="text-button" onClick={()=>void learning.retry()}>Повторить сохранение</button>}</div>
 </section>;
}
