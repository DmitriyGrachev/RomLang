'use client';
import {Fragment,useEffect,useId,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowRight,BookOpen,Check,ChevronDown,List,PenLine,Target} from 'lucide-react';
import {deepChapterMap,deepSources} from '../../lib/course/deep';
import {textbookAnchor,textbookContents,textbookSections,type TextbookLayer} from '../../lib/course/textbook';
import type {DeepChapter} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import {ChapterVocabulary} from './CourseLanguageHelp';
import {RomanianText,RomanianTextHost} from './RomanianText';
import BookExcerpt from './BookExcerpt';
import StudyStages from './StudyStages';
import {chapterReadingPlace,readingStorage,rememberReading} from '../../lib/course/reading-place';
import {ChapterTheoryVisuals} from './TheoryVisual';
import FirstQuestion from './FirstQuestion';
import {ArticleCheck} from './ArticleCheck';

type TextbookChapterProps={
 chapter:DeepChapter;navigate:Navigate;accountScope:string|null;studying:boolean;
 footer:ReactNode;error:string;initialAnchor?:string;theoryRead:boolean;
 onMarkRead:()=>Promise<boolean>;
};

export default function TextbookChapter({chapter,navigate,accountScope,studying,footer,error,initialAnchor,theoryRead,onMarkRead}:TextbookChapterProps){
 const guest=accountScope===null;
 const [saved]=useState(()=>chapterReadingPlace(readingStorage(),accountScope,chapter.id,studying));
 const explicitAnchor=initialAnchor?.startsWith('textbook-')?initialAnchor:undefined;
 const firstChapter=chapter.id==='G.A0.01';
 const synthesisChapter=chapter.id==='G.B2.26';
 const [theoryExpanded,setTheoryExpanded]=useState(()=>!firstChapter||theoryRead||!!explicitAnchor||!!saved&&saved.section!=='textbook-opening');
 const [layer,setLayer]=useState<TextbookLayer>(explicitAnchor?'full':saved?.layer??'full');
 const [activeSection,setActiveSection]=useState(saved?.section??'');
 const [mobileContentsOpen,setMobileContentsOpen]=useState(false);
 const [markingRead,setMarkingRead]=useState(false);
 const [markFailed,setMarkFailed]=useState(false);
 const article=useRef<HTMLElement>(null);
 const readError=useRef<HTMLParagraphElement>(null);
 const restored=useRef(false);
 const readingModeId=useId();
 const sections=textbookSections(chapter,layer);
 const contents=textbookContents(chapter,layer);
 const articleChapter=chapter.id==='G.A1.05'||chapter.id==='G.A1.06';
 const conjugationChapter=chapter.id==='G.A1.10'||chapter.id==='G.A1.11';
 const [returnTo]=useState(()=>{
  const from=typeof window!=='undefined'?window.history.state?.from:null;
  return from&&['session','deep-practice','portfolio','writing','exam-lab'].includes(from.page)?from as {page:string;id?:string}:null;
 });
 useEffect(()=>{
  const root=article.current;
  if(!root)return;
  // Collapsed introductory theory must not record its hidden headings as a reading position.
  const positions=Array.from(root.querySelectorAll<HTMLElement>('[data-reading-label]')).filter(el=>el.getClientRects().length>0);
  const headings=Array.from(root.querySelectorAll<HTMLElement>('.textbook-reading-body > section > h2[data-reading-label]')).filter(el=>el.getClientRects().length>0);
  const save=()=>{
   const current=positions.filter(el=>el.getBoundingClientRect().top<=112).at(-1)??positions[0];
   if(!current)return;
   const top=current.getBoundingClientRect().top;
   const place={chapterId:chapter.id,section:current.id,layer,label:current.dataset.readingLabel!,offset:Math.max(0,Math.round(-top)),at:Date.now()};
   // Reading position is a bookmark, never evidence that the theory was read.
   rememberReading(readingStorage(),accountScope,place,studying);
   const heading=headings.filter(el=>el.getBoundingClientRect().top<=148).at(-1)??headings[0];
   if(heading)setActiveSection(heading.id);
  };
  if(!restored.current){
   restored.current=true;
   const anchor=explicitAnchor??saved?.section;
   const node=anchor&&document.getElementById(anchor);
   if(node&&anchor!=='textbook-opening'){
    if(anchor==='textbook-vocabulary')node.querySelector('details')?.setAttribute('open','');
    node.scrollIntoView({block:'start',behavior:'instant'});
    if(!explicitAnchor&&saved?.offset)window.scrollBy({top:saved.offset,behavior:'instant'});
    node.focus({preventScroll:true});
   }
  }
  let frame=requestAnimationFrame(()=>{frame=0;save()});
  const onScroll=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;save()})};
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('pagehide',save);
  return()=>{window.removeEventListener('scroll',onScroll);window.removeEventListener('pagehide',save);cancelAnimationFrame(frame)};
 },[accountScope,chapter.id,explicitAnchor,layer,saved,studying,theoryExpanded]);
 const jump=(key:string)=>{
  setTheoryExpanded(true);
  if(key==='forms'&&layer==='depth')setLayer('full');
  setMobileContentsOpen(false);
  requestAnimationFrame(()=>{
   const el=document.getElementById(textbookAnchor(key));
   if(key==='vocabulary')el?.querySelector('details')?.setAttribute('open','');
   el?.scrollIntoView({block:'start',behavior:'instant'});el?.focus({preventScroll:true});
  });
 };
 const openPractice=()=>{
  const source=returnTo?.id?.split('~')[0];
  const previousSession=returnTo?.page==='session'&&(source===chapter.id||source==='mistakes')?returnTo.id:undefined;
  navigate('session',previousSession??chapter.id+'~10');
 };
 const markRead=async(continueToPractice:boolean)=>{
  if(guest){if(continueToPractice)openPractice();return;}
  if(markingRead)return;
  setMarkingRead(true);setMarkFailed(false);
  const accepted=await onMarkRead();
  setMarkingRead(false);
  if(accepted){if(continueToPractice)openPractice();}
  else {setMarkFailed(true);requestAnimationFrame(()=>readError.current?.focus());}
 };
 const sectionHeading=(key:string,title:string)=><h2 id={textbookAnchor(key)} data-reading-label={title} tabIndex={-1}>{title}</h2>;
 const blocks:Record<string,ReactNode>={};
 for(const section of sections)blocks[section.key]=<section key={section.key} className={'deep-theory-section '+(section.key==='depth'?'textbook-depth-section':'')}>
  {sectionHeading(section.key,section.title)}
  {section.body.map((paragraph,index)=><p key={index}><RomanianText text={paragraph} chapterId={chapter.id} interactive={section.key!=='interference'} navigate={navigate}/></p>)}
  {layer!=='depth'&&<ChapterTheoryVisuals chapterId={chapter.id} section={section.key}/>}
 </section>;
 blocks.forms=<section>{sectionHeading('forms','Формы и сборка')}{chapter.forms.map((table,index)=><div key={index} className="deep-form-block">
  <h3 id={textbookAnchor('form-'+(index+1))} data-reading-label={table.title} tabIndex={-1}>{table.title}</h3>
  <div className="deep-table-wrap" tabIndex={0} role="region" aria-label={table.title}><table><thead><tr>{table.headers.map((heading,i)=><th key={i} scope="col">{heading}</th>)}</tr></thead><tbody>{table.rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}><RomanianText text={cell} sentence={/[.!?]\s*$/u.test(cell)&&!/\p{Script=Cyrillic}/u.test(cell)?cell:null} chapterId={chapter.id} navigate={navigate}/></td>)}</tr>)}</tbody></table></div>
  {table.note&&<p className="fine-print"><RomanianText text={table.note} chapterId={chapter.id} navigate={navigate}/></p>}
 </div>)}</section>;
 blocks.examples=<section>{sectionHeading('examples','Примеры с объяснением')}<div className="deep-examples">{chapter.examples.slice(0,layer==='core'?4:undefined).map((example,index)=><div key={index} id={textbookAnchor('example-'+(index+1))} data-reading-label={'Пример '+(index+1)} tabIndex={-1}>
  <p lang="ro" className="romanian"><RomanianText text={example.ro} sentence={example.ro} translation={example.ru} chapterId={chapter.id} navigate={navigate}/></p><p>{example.ru}</p><small><RomanianText text={example.why} chapterId={chapter.id} navigate={navigate}/></small>
 </div>)}</div></section>;
 blocks.comparison=<section>{sectionHeading('comparison','Сравни смысл')}{chapter.contrasts.map((pair,index)=><div className="deep-contrast" key={index}>
  <div><strong lang="ro"><RomanianText text={pair.left.ro} sentence={pair.left.ro} translation={pair.left.ru} chapterId={chapter.id} navigate={navigate}/></strong><span>{pair.left.ru}</span></div>
  <div><strong lang="ro"><RomanianText text={pair.right.ro} sentence={pair.right.ro} translation={pair.right.ru} chapterId={chapter.id} navigate={navigate}/></strong><span>{pair.right.ru}</span></div>
  <p><RomanianText text={pair.why} chapterId={chapter.id} navigate={navigate}/></p>
 </div>)}</section>;
 blocks.mistakes=<section>{sectionHeading('mistakes','Ошибки, смысл и регистр')}<p className="fine-print">Смотри на объяснение: ошибка может быть в форме, в нужном смысле или в уместности фразы для этой ситуации.</p>{chapter.pitfalls.map((item,index)=><div key={index} className="deep-pitfall">
  <p><span className="deep-wrong-label">Проблемный вариант</span> <s lang="ro"><RomanianText text={item.wrong} chapterId={chapter.id} navigate={navigate}/></s></p>
  <p><span className="deep-right-label">Исправление</span> <strong lang="ro"><RomanianText text={item.right} chapterId={chapter.id} navigate={navigate}/></strong></p>
  <p><RomanianText text={item.why} chapterId={chapter.id} navigate={navigate}/></p>
 </div>)}</section>;
 blocks.explain=<section>{sectionHeading('explain','Объясни своими словами')}<p>Закрой правило и попробуй объяснить, почему выбирается эта форма. Затем вернись к разбору и проверь своё рассуждение.</p><ol>{chapter.selfExplanation.map((question,index)=><li key={index}><RomanianText text={question} chapterId={chapter.id} navigate={navigate}/></li>)}</ol><p className="fine-print">В начале курса объясняй по-русски. Позже попробуй сформулировать правило и свой пример на румынском.</p></section>;
 const contentsNav=()=> <nav aria-label="Оглавление главы"><ol>{contents.map((part,index)=><li key={part.key}>
  <a href={'#'+textbookAnchor(part.key)} aria-current={activeSection===textbookAnchor(part.key)?'location':undefined} onClick={event=>{event.preventDefault();jump(part.key)}}><span>{index+1}</span>{part.title}</a>
 </li>)}</ol><a className="textbook-contents-practice" href={'#'+textbookAnchor('practice')} onClick={event=>{event.preventDefault();jump('practice')}}><Target size={15} aria-hidden="true"/>К практике</a>
 <a className="lesson-vocabulary-link" href={'#'+textbookAnchor('vocabulary')} onClick={event=>{event.preventDefault();jump('vocabulary')}}>Слова этой главы</a></nav>;
 const reading=<div className="textbook-reading-layout lesson-reading-layout">
   <aside className="textbook-contents lesson-contents" id={textbookAnchor('contents')} tabIndex={-1}>
    <div className="lesson-desktop-contents"><p className="lesson-contents-label">В этой главе</p>{contentsNav()}</div>
    <details className="lesson-mobile-contents" open={mobileContentsOpen} onToggle={event=>setMobileContentsOpen(event.currentTarget.open)}><summary><List size={17} aria-hidden="true"/>Оглавление главы<ChevronDown size={16} aria-hidden="true"/></summary>{contentsNav()}</details>
    <label className="lesson-reading-mode" htmlFor={readingModeId}>Объём объяснения<select id={readingModeId} value={layer} onChange={event=>setLayer(event.target.value as TextbookLayer)}><option value="full">Полный текст</option><option value="core">Кратко</option><option value="depth">Углублённо</option></select></label>
   </aside>
   <div className="textbook-reading-body lesson-reading-body">
    {layer!=='full'&&<p className="lesson-layer-note">{layer==='core'?'Краткий обзор. Все примеры, сравнения и разборы ошибок доступны в полном тексте.':'Дополнительные объяснения. Основное правило и таблицы доступны в полном тексте.'}<button type="button" onClick={()=>setLayer('full')}>Открыть полный текст</button></p>}
    {layer==='depth'&&<ChapterTheoryVisuals chapterId={chapter.id}/>}
    {contents.map(part=><Fragment key={part.key}>{blocks[part.key]}</Fragment>)}
    {chapter.articleCheck && <ArticleCheck article={chapter.articleCheck}/>}
    <section className="textbook-practice-callout lesson-next-step">
     {sectionHeading('practice','Теперь попробуйте сами')}
     {chapter.writing.transferLabel && <button className="edition-text-link" onClick={()=>navigate('portfolio',chapter.id+'~transfer')}>
       {chapter.writing.transferLabel} <ArrowRight size={15} aria-hidden="true"/>
     </button>}
     {chapter.speaking.reply && <button className="edition-text-link" onClick={()=>navigate('speaking',chapter.id)}>
       Разыграть диалог в два шага <ArrowRight size={15} aria-hidden="true"/>
     </button>}
     <p>В коротком занятии будут задания по этой теме и объяснения после ответа. К правилу можно вернуться в любой момент.</p>
     {!guest&&theoryRead&&!markingRead&&!markFailed&&<p className="lesson-read-status" role="status"><Check size={16} aria-hidden="true"/>Теория отмечена прочитанной</p>}
     <button type="button" className="lesson-primary" disabled={!guest&&markingRead} aria-busy={!guest&&markingRead} onClick={()=>void markRead(true)}>{guest?'Перейти к практике':markingRead?'Сохраняем отметку…':markFailed?'Повторить сохранение и перейти к практике':theoryRead?'Перейти к практике':'Отметить прочитанным и перейти к практике'}<ArrowRight size={18} aria-hidden="true"/></button>
     {!guest&&(!theoryRead||markFailed)&&<button type="button" className="lesson-mark-read" disabled={markingRead} onClick={()=>void markRead(false)}>{markFailed?'Повторить сохранение отметки':'Только отметить теорию прочитанной'}</button>}
     {!guest&&markFailed&&<p ref={readError} role="alert" tabIndex={-1} className="lesson-error">{error||'Не удалось сохранить отметку. Проверьте соединение и попробуйте ещё раз.'}</p>}
     {!guest&&<p className="lesson-progress-note">Чтение, практика и самостоятельная проверка отмечаются отдельно.</p>}
    </section>
    <section className="lesson-supplements">
     <div id={textbookAnchor('vocabulary')} data-reading-label="Словарь главы" tabIndex={-1}><ChapterVocabulary chapter={chapter} navigate={navigate}/></div>
     <details className="edition-tools"><summary>О теме и учебных целях</summary><p><RomanianText text={chapter.summary} chapterId={chapter.id} navigate={navigate}/></p><BookExcerpt chapter={chapter} navigate={navigate}/><ul>{chapter.objectives.map(objective=><li key={objective.id}>{objective.label}</li>)}</ul>
      {chapter.prerequisites.length>0&&<p>Подготовка · {chapter.prerequisites.map((id,i)=><Fragment key={id}>{i>0?' · ':''}<button className="edition-text-link" onClick={()=>navigate('deep',id)}>{deepChapterMap.get(id)?.title??id}</button></Fragment>)}</p>}
     </details>
     <details className="edition-tools"><summary>Другие способы практиковаться</summary><div className="lesson-training-links">
      <button onClick={()=>navigate('deep-practice',chapter.id)}>Вся практика главы <ArrowRight size={15} aria-hidden="true"/></button>
      <button onClick={()=>navigate('deep-practice',chapter.id+'~control')}>Самостоятельная проверка <ArrowRight size={15} aria-hidden="true"/></button>
      <button onClick={()=>navigate('contexts')}>Применить в жизненной ситуации <ArrowRight size={15} aria-hidden="true"/></button>
      {articleChapter&&<button onClick={()=>navigate('endings','articles')}>Карточки артиклей <ArrowRight size={15} aria-hidden="true"/></button>}
      {conjugationChapter&&<button onClick={()=>navigate('endings')}>Карточки глагольных окончаний <ArrowRight size={15} aria-hidden="true"/></button>}
      {[['listening','Аудирование'],['speaking','Речь'],['portfolio','Письмо'],['grammar-guide','Справочник грамматики']].map(([page,label])=><button key={page} onClick={()=>navigate(page,page==='grammar-guide'?undefined:chapter.id)}>{label} <ArrowRight size={15} aria-hidden="true"/></button>)}
     </div></details>
     <details className="deep-related"><summary>Связанные уроки и источники</summary>{chapter.ruleReferences?.map(ref=><p key={ref.url+ref.title}><a href={ref.url} target="_blank" rel="noopener noreferrer">{ref.title} ↗</a><br/>{ref.note}</p>)}<div className="deep-link-list">{chapter.legacyLessonIds.map(id=><button key={id} onClick={()=>navigate('theory',id)}>Базовый урок {id} →</button>)}{chapter.academyIds.map(id=><button key={id} onClick={()=>navigate('academy',id)}>Жизненная тема {id} →</button>)}</div>{chapter.sourceIds.map(id=>deepSources[id]&&<p key={id}><a href={deepSources[id].url} target="_blank" rel="noopener noreferrer">{deepSources[id].title} ↗</a></p>)}<p className="fine-print">Авторские учебные объяснения. Источники используются для сверки форм и содержания программы.</p></details>
    </section>
    {footer}
    <button className="lesson-reference-link" onClick={()=>navigate('reference')}><BookOpen size={17} aria-hidden="true"/>Найти другую тему в учебнике</button>
   </div>
   <RomanianTextHost/>
  </div>;
 return <article ref={article} className="deep-page deep-article textbook-chapter edition-chapter lesson-workspace">
  <nav className="lesson-breadcrumb" aria-label="Путь по курсу"><button type="button" onClick={()=>navigate('route')}>Курс</button><span aria-hidden="true">/</span><button type="button" onClick={()=>navigate('route',chapter.level)}>{chapter.level}</button><span aria-hidden="true">/</span><span>{chapter.title}</span></nav>
  {returnTo&&<button type="button" className="lesson-return" onClick={()=>navigate(returnTo.page,returnTo.id)}><ArrowLeft size={16} aria-hidden="true"/>Вернуться к заданию</button>}
  <header className="lesson-heading" id="textbook-opening" data-reading-label="Начало главы" tabIndex={-1}>
   <div><h1>{chapter.title}</h1><p className="lesson-goal">{chapter.objectives[0]?.label??chapter.summary}</p></div>
   <StudyStages chapterId={chapter.id} active="theory" navigate={navigate}/>
  </header>
  {error&&!markFailed&&<p role="alert" className="lesson-error">{error}</p>}
  {firstChapter&&<FirstQuestion/>}
  {synthesisChapter&&<section className="lesson-synthesis-actions" aria-label="Работа по теме синтеза">
   <p>Синтез — письменная работа по двум источникам. Формы можно потренировать отдельно.</p>
   <div>
    <button type="button" className="lesson-primary" onClick={()=>navigate('portfolio',chapter.id)}><PenLine size={18} aria-hidden="true"/>Написать синтез</button>
    <button type="button" className="lesson-secondary" onClick={openPractice}><Target size={18} aria-hidden="true"/>Потренировать формы</button>
   </div>
  </section>}
  {firstChapter?<details className="lesson-full-explanation" open={theoryExpanded} onToggle={event=>setTheoryExpanded(event.currentTarget.open)}>
   <summary><BookOpen size={19} aria-hidden="true"/><span>Полное объяснение и примеры<small>Правила, таблицы, словарь и практика</small></span><ChevronDown size={18} aria-hidden="true"/></summary>
   {reading}
  </details>:reading}
 </article>;
}
