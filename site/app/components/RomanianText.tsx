"use client";

import {Fragment, createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {normalizeRomanianWord, type RomanianGlossaryEntry} from '../../lib/course/glossary-match';
import {useGlossary} from './useGlossary';
import {loadDictionary} from '../../lib/course/content-client';
import {createWordLookup,lookupLexiconGrammar} from '../../lib/course/word-lookup';
import type {WordEntry} from '../../lib/course/types';
import {contextCardDraft,CUSTOM_CARD_LIMIT,findMatchingCard,lookupSentence,newCustomCardId,validateCardDraft} from '../../lib/course/context-cards';
import type {Learning} from './useLearning';
import '../romanian-text.css';

// Fetch the dictionary on the first word lookup.
const loadWords = createWordLookup(loadDictionary);

export type RomanianTextProps = {
  text: string;
  chapterId?: string;
  className?: string;
  emphasis?: {start:number;end:number};
  /** Authored Romanian sentence. null marks a fragment, such as a list of forms. */
  sentence?: string | null;
  /** Authored translation of sentence; never inferred from the selected word. */
  translation?: string;
  /** Set false for a plain-text rendering, including inside answer buttons. */
  interactive?: boolean;
  /** Known words to leave plain. Each phrase is tokenized; accents/case do not bypass masking. */
  maskedWords?: readonly string[];
  /** Fires on opening word help, so a practice attempt can record assistance. */
  onLookup?: (entry: RomanianGlossaryEntry, surface: string) => void;
  onOpenChapter?: (chapterId: string) => void;
  /** Compatible with the course router; explicit onOpenChapter takes precedence. */
  navigate?: (page: string, id?: string) => void;
};

type Lookup = {
  entry: RomanianGlossaryEntry;
  surface: string;
  sentence: string;
  translation?: string;
  trigger: HTMLButtonElement;
  authoredSentence?: boolean;
  onOpenChapter?: (chapterId: string) => void;
  exposedCardId?: string;
  saveError?: string;
  grammar?: string;
  /** The dictionary, used to find a card for this word. Absent when it could not be loaded. */
  words?: readonly WordEntry[];
};
type LookupContextValue = {
  open: (lookup: Lookup) => void;
  activeTrigger: HTMLButtonElement | null;
  dialogId: string;
  registerHost: (host: HTMLDivElement | null) => void;
};
const LookupContext = createContext<LookupContextValue | null>(null);

/** Wrap a course surface once to share one dialog across every RomanianText instance. */
export function RomanianTextProvider({children, resetKey, learning}: {children: ReactNode; resetKey?: string; learning?: Learning}) {
  const scope=JSON.stringify([resetKey??'',learning?.accountScope??null]);
  const [state,setState]=useState<{scope:string;lookup:Lookup|null;serial:number}>(()=>({scope,lookup:null,serial:0}));
  // Reset only the popup's state. Keying the whole provider would remount the course.
  if(state.scope!==scope)setState({scope,lookup:null,serial:state.serial});
  const lookup=state.scope===scope?state.lookup:null;
  const dialogId = useId();
  const [panelHost,setPanelHost]=useState<HTMLDivElement|null>(null);
  // The first lookup waits for the dictionary, so read the learning state as it is then, not as it was at the click.
  const learningRef=useRef(learning);
  useEffect(()=>{learningRef.current=learning;},[learning]);
  const open=useCallback((next:Lookup)=>{
    const learning=learningRef.current;
    let opened=next;
    if(learning&&next.words){
      const match=findMatchingCard(contextCardDraft(next.entry,next.surface,next.sentence),next.words,learning.snapshot.customCards);
      if(match)try{
        // A click is one exposure even for an already-saved word. No membership changes.
        learning.send('wordExposure',{wordId:match.id,mode:'recognition'});
        learning.send('wordExposure',{wordId:match.id,mode:'recall'});
        opened={...next,exposedCardId:match.id};
      }catch(error){opened={...next,saveError:error instanceof Error?error.message:'Не удалось записать показ перевода.'};}
    }
    setState(previous=>({scope,lookup:opened,serial:previous.serial+1}));
  },[scope]);
  const close=useCallback(()=>setState(previous=>({...previous,lookup:null})),[]);
  return <LookupContext.Provider value={{open, activeTrigger: lookup?.trigger ?? null, dialogId, registerHost:setPanelHost}}>
    {children}
    <WordDialog key={`${scope}:${state.serial}`} lookup={lookup} dialogId={dialogId} onClose={close} learning={learning} panelHost={panelHost} />
  </LookupContext.Provider>;
}

/** A React-owned destination keeps desktop word help beside the readable lesson. */
export function RomanianTextHost() {
  const shared=useContext(LookupContext);
  return <aside className="lesson-word-panel" aria-label="Перевод и форма слова" data-open={!!shared?.activeTrigger}>
    {!shared?.activeTrigger&&<div className="lesson-word-hint"><span>СЛОВА В ТЕКСТЕ</span><p>Нажмите на подчёркнутое слово, чтобы увидеть перевод и форму.</p><p>Слово можно сохранить для повторения.</p></div>}
    <div className="ro-lookup-host" ref={shared?.registerHost}/>
  </aside>;
}

function WordDialog({lookup, dialogId, onClose, learning, panelHost}: {lookup: Lookup | null; dialogId: string; onClose: () => void; learning?: Learning; panelHost?:HTMLDivElement|null}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const savedIdRef = useRef<string|null>(null);
  const savingRef = useRef(false);
  const exposedRef = useRef(lookup?.exposedCardId??null);
  const [saveResult,setSaveResult] = useState('');
  const [saveError,setSaveError] = useState(lookup?.saveError??'');
  const headingId = `${dialogId}-heading`;
  const meaningId = `${dialogId}-meaning`;
  useEffect(() => {
    if (!lookup) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const desktop=window.matchMedia('(min-width: 1100px)');
    const present=()=>{
      if(dialog.open)dialog.close();
      if(panelHost&&desktop.matches)dialog.show();else dialog.showModal();
      closeRef.current?.focus({preventScroll:true});
    };
    const escape=(event:KeyboardEvent)=>{
      // showModal supplies its own focus trap and cancel event. A desktop panel
      // remains nonmodal so the reader can continue interacting with the text.
      if(event.key==='Escape'&&dialog.open&&!dialog.matches(':modal')){event.preventDefault();onClose();}
    };
    present();
    desktop.addEventListener('change',present);
    document.addEventListener('keydown',escape);
    return () => {
      desktop.removeEventListener('change',present);
      document.removeEventListener('keydown',escape);
      if (dialog.open) dialog.close();
      if (lookup.trigger.isConnected) lookup.trigger.focus({preventScroll: true});
    };
  }, [lookup,onClose,panelHost]);
  if (!lookup || typeof document === 'undefined') return null;
  const {entry, surface} = lookup;
  const inferredDraft=contextCardDraft(entry,surface,lookup.sentence);
  const draft=lookup.authoredSentence&&lookup.sentence?{...inferredDraft,example:lookup.sentence.normalize('NFC').trim()}:inferredDraft;
  const duplicate=learning&&lookup.words?findMatchingCard(draft,lookup.words,learning.snapshot.customCards):undefined;
  const alreadySaved=!!duplicate&&!!learning?.snapshot.savedWords.includes(duplicate.id);
  const sameText=(first:string|undefined,second:string)=>first?.normalize('NFC').trim()===second.normalize('NFC').trim();
  const phraseTranslation=sameText(lookup.sentence,draft.example)&&lookup.translation?lookup.translation:sameText(entry.context?.ro,draft.example)?entry.context?.ru??'':'';
  const previousContext=duplicate&&learning?.snapshot.wordContexts?.[duplicate.id];
  const newContext=!!draft.example&&(!previousContext||previousContext.ro!==draft.example||previousContext.ru!==phraseTranslation);
  const savedHere=alreadySaved&&!newContext;
  const draftErrors=validateCardDraft(draft);
  const atLimit=!!learning&&!duplicate&&Object.values(learning.snapshot.customCards).filter(card=>!card.deleted).length>=CUSTOM_CARD_LIMIT;
  const saveCard=()=>{
    if(!learning||savingRef.current||saveResult||learning.status==='loading')return;
    if(!lookup.words){setSaveError('Словарь не загрузился, сохранить слово пока нельзя. Проверьте связь и откройте слово ещё раз.');return;}
    if(draftErrors.length||atLimit){setSaveError(draftErrors.join(' ')||`Можно добавить не более ${CUSTOM_CARD_LIMIT} своих карточек.`);return;}
    savingRef.current=true;
    try{
      let id=savedIdRef.current??duplicate?.id;
      if(!id){
        id=newCustomCardId();
        learning.send('customCard',{action:'upsert',cardId:id,...draft});
      }
      // Remember an accepted creation even if a later event needs to be retried.
      savedIdRef.current=id;
      if(!learning.snapshot.savedWords.includes(id)||newContext)learning.send('word',{wordId:id,saved:true,
        ...(draft.example?{context:{ro:draft.example,ru:phraseTranslation}}:{})});
      // The word and its answer have just been shown. Saving itself is not recall evidence.
      if(exposedRef.current!==id){
        learning.send('wordExposure',{wordId:id,mode:'recognition'});
        learning.send('wordExposure',{wordId:id,mode:'recall'});
        exposedRef.current=id;
      }
      setSaveResult(draft.example?'Фраза сохранена для следующего повторения.':'Слово сохранено для повторения.');
      setSaveError('');
    }catch(error){setSaveError(error instanceof Error?error.message:'Не удалось добавить карточку. Попробуйте ещё раз.');}
    finally{savingRef.current=false;}
  };
  return createPortal(<dialog
    id={dialogId}
    ref={dialogRef}
    className={'ro-lookup-dialog'+(panelHost?' ro-lookup-in-lesson':'')}
    lang="ru"
    aria-labelledby={headingId}
    aria-describedby={meaningId}
    onCancel={event => {event.preventDefault(); onClose();}}
    onClick={event => {if (event.target === event.currentTarget) onClose();}}
  >
    <div className="ro-lookup-content">
      <div className="ro-lookup-topline">
        <span className="ro-lookup-kicker">{entry.meaningKind==='lemma'?'Значение основы':draft.example?'Слово в примере':'Слово в тексте'}</span>
        <button ref={closeRef} type="button" className="ro-lookup-close" aria-label="Закрыть перевод" onClick={onClose}>×</button>
      </div>
      <h2 id={headingId} lang="ro">{surface}</h2>
      {surface.normalize('NFC').toLocaleLowerCase('ro') !== entry.word.toLocaleLowerCase('ro') && <p className="ro-lookup-spelling">Словарное написание: <span lang="ro">{entry.word}</span>.</p>}
      <p id={meaningId} className="ro-lookup-meaning">{entry.ru}</p>
      {entry.lemma && <p className="ro-lookup-lemma">Начальная форма: <strong lang="ro">{entry.lemma}</strong></p>}
      {lookup.grammar && <p className="ro-lookup-lemma">{lookup.grammar}</p>}
      <p className="ro-lookup-note">{entry.note}</p>
      {draft.example&&<div className="ro-lookup-context"><p lang="ro">{draft.example}</p>{phraseTranslation&&<p>{phraseTranslation}</p>}</div>}
      {entry.context&&!sameText(entry.context.ro,draft.example)&&<details className="ro-lookup-phrase"><summary>Перевод фрагмента</summary><p lang="ro">{entry.context.ro}</p><p>{entry.context.ru}</p></details>}
      {learning&&<div className="ro-lookup-save">
        <button type="button" className="ro-lookup-save-button" disabled={learning.status==='loading'||!!saveResult||savedHere||atLimit||!!draftErrors.length} onClick={saveCard}>{saveResult||savedHere?'✓ В моих словах':'В мои слова'}</button>
        <details className="ro-lookup-save-details"><summary>Что сохранится</summary><p className="ro-lookup-card-preview"><strong lang="ro">{draft.ro}</strong><span>{draft.ru}</span></p><p className="ro-lookup-save-note">{duplicate?(draft.example?'История повторений этой формы сохранится. Фраза из текущего текста станет контекстом карточки.':'История повторений и прежний пример этой формы сохранятся.'):draft.example?'Примером будет фраза, показанная выше.':'Карточка сохранится без примера: в этом фрагменте нет предложения.'}</p></details>
        {draftErrors.length>0&&<p className="ro-lookup-save-error">{draftErrors.join(' ')} Добавьте сокращённый вариант через раздел «Карточки».</p>}
        {atLimit&&<p className="ro-lookup-save-error">Достигнут предел {CUSTOM_CARD_LIMIT} своих карточек. Удалите ненужную карточку в разделе «Карточки», затем повторите сохранение.</p>}
        {saveError&&<p className="ro-lookup-save-error" role="alert">{saveError}</p>}
        {saveResult&&<p className="ro-lookup-save-note" role="status">{saveResult}</p>}
        {!learning.accountScope?<p className="ro-lookup-save-note" role="status">Только на этой странице; войдите для сохранения в аккаунте.</p>:learning.status==='signin'?<p className="ro-lookup-save-note" role="status">Для сохранения в аккаунте восстановите вход. Запись пока доступна в этой вкладке.</p>:(saveResult||alreadySaved)&&<p className="ro-lookup-save-note" role="status">{learning.status==='saved'?'Сохранено в вашем аккаунте.':learning.status==='saving'?'Сохраняем в аккаунт…':learning.status==='loading'?'Проверяем сохранение…':'Запись пока доступна в этой вкладке. Повторите сохранение.'}</p>}
        {learning.accountScope&&learning.status==='error'&&(saveResult||alreadySaved||saveError)&&<button type="button" className="ro-lookup-retry" onClick={()=>void learning.retry()}>Повторить сохранение</button>}
      </div>}
      {entry.chapterId && lookup.onOpenChapter && <button type="button" className="ro-lookup-chapter" onClick={() => {
        const navigate = lookup.onOpenChapter;
        const chapterId = entry.chapterId;
        onClose();
        if (navigate && chapterId) navigate(chapterId);
      }}>Почему такая форма? <span>Тема «{entry.chapterTitle ?? 'Слово и его форма'}» →</span></button>}
    </div>
  </dialog>, panelHost??document.body);
}

/** A visible infinitive can share its spelling with a personal form (a dormi / tu dormi).
 * Resolve only a literal a + word with an exact authored dictionary meaning. */
function explicitInfinitiveLookup(words:readonly WordEntry[]|undefined,text:string,start:number,surface:string,entry:RomanianGlossaryEntry):{entry:RomanianGlossaryEntry;surface:string;start:number}|undefined {
  const prefix=text.slice(0,start).match(/(?:^|[^\p{L}\p{M}\p{N}_’'\-])([aA]\s+)$/u);
  if(!prefix)return;
  const key=normalizeRomanianWord('a '+surface);
  const exact=words?.find(word=>normalizeRomanianWord(word.word)===key);
  // This format is authored in the chapter glossary. Do not derive a meaning
  // from endings, the exercise answer, or the personal-form translation.
  const authored=entry.note.match(/^Форма настоящего времени (a [\p{Script=Latin}\p{M}]+)\s+—\s+([^;\n]+);/u);
  const noteMatch=authored&&normalizeRomanianWord(authored[1])===key?{word:authored[1],ru:authored[2].trim()}:undefined;
  const infinitive=exact??noteMatch;
  if(!infinitive?.ru)return;
  const from=start-prefix[1].length;
  return {
    entry:{...entry,word:infinitive.word,ru:infinitive.ru,note:'Начальная форма глагола (инфинитив).',lemma:infinitive.word,meaningKind:undefined,context:undefined},
    surface:text.slice(from,start+surface.length),start:from,
  };
}

/** Inline help belongs in ordinary text, never inside a button, link or radio label. */
export function RomanianText({text, chapterId, className, emphasis, sentence, translation, interactive = true, maskedWords, onLookup, onOpenChapter, navigate}: RomanianTextProps) {
  const shared = useContext(LookupContext);
  const [localLookup, setLocalLookup] = useState<Lookup | null>(null);
  const localDialogId = useId();
  const dialogId = shared?.dialogId ?? localDialogId;
  const activeTrigger = shared?.activeTrigger ?? localLookup?.trigger ?? null;
  const closeLocal = useCallback(() => setLocalLookup(null), []);
  const glossary = useGlossary();
  // Plain text with the same characters until the language index has loaded.
  const segments = useMemo(()=>glossary?glossary.romanianTextSegments(text, {chapterId, maskedWords, interactive}):[{text}],[glossary,text,chapterId,maskedWords,interactive]);
  const segmentOffset=(index:number)=>segments.slice(0,index).reduce((total,item)=>total+item.text.length,0);
  return <>
    <span className={['ro-text', className].filter(Boolean).join(' ')}>{segments.map((segment, index) => {
      const offset=emphasis?segmentOffset(index):0;
      const from=emphasis?Math.max(0,emphasis.start-offset):0;
      const to=emphasis?Math.min(segment.text.length,emphasis.end-offset):0;
      const display=from<to?<>{segment.text.slice(0,from)}<strong className="book-target-form">{segment.text.slice(from,to)}</strong>{segment.text.slice(to)}</>:segment.text;
      if (!segment.entry) return <Fragment key={index}>{display}</Fragment>;
      const entry = segment.entry;
      return <button
        key={index}
        type="button"
        className="ro-word"
        lang="ro"
        aria-label={`Показать перевод слова ${segment.text}`}
        aria-haspopup="dialog"
        aria-controls={dialogId}
        aria-expanded={activeTrigger?.dataset.roWordToken === `${localDialogId}-${index}`}
        data-ro-word-token={`${localDialogId}-${index}`}
        onClick={event => {
          const wordStart=emphasis?offset:segmentOffset(index);
          const trigger=event.currentTarget;
          // Wait for the word list (cached after the first click); if it cannot load, the help still opens without saving.
          void loadWords().then(words=>words,()=>undefined).then(words=>{
          // The reader may have navigated away while the dictionary was loading.
          if(!trigger.isConnected)return;
          const infinitive=explicitInfinitiveLookup(words,text,wordStart,segment.text,entry);
          const selectedEntry=infinitive?.entry??entry;
          const grammar = words && lookupLexiconGrammar(selectedEntry, words);
          const selectedSurface=infinitive?.surface??segment.text;
          const inferred=lookupSentence(text,infinitive?.start??wordStart,selectedSurface.length);
          const next: Lookup = {entry:selectedEntry, surface:selectedSurface, sentence:sentence===null?'':sentence??inferred, authoredSentence:typeof sentence==='string', translation:typeof sentence==='string'||inferred===text.trim()?translation:undefined, trigger, words, grammar, onOpenChapter: onOpenChapter ?? (navigate ? id => navigate('deep', id) : undefined)};
          if (shared) shared.open(next); else setLocalLookup(next);
          onLookup?.(selectedEntry, selectedSurface);
          });
        }}
      >{display}</button>;
    })}</span>
    {!shared && <WordDialog lookup={localLookup} dialogId={dialogId} onClose={closeLocal} />}
  </>;
}

export default RomanianText;
