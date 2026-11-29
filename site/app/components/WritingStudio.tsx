'use client';
import {useState} from 'react';
import {ArrowRight,Check,Save} from 'lucide-react';
import {academyWritingTasks} from '../../lib/course/academy';
import {examB2} from '../../lib/course/data';
import {russianCount} from '../../lib/course/curriculum';
import {hasWritingDraft,rubricRating,withRubricRating,workshopTextParts,withEditorialNote,writingChecks,writingWorkspace} from '../../lib/course/writing';
import type {WritingScenario} from '../../lib/course/types';
import type {WorkshopTask} from '../../lib/course/academy-types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
import AcademicWritingPath from './AcademicWritingPath';
import {AcademySources} from './AcademySources';

export const writingTasks=[...academyWritingTasks,...examB2.writing.map(t=>({...t,level:'B2',unitId:''}))];

export function WritingEditor({task,learning}:{task:WorkshopTask;learning:Learning}){
 const record=learning.snapshot.writing[task.id];
 const text=record?.text??'';
 const criteria=record?.criteria??[];
 const [notice,setNotice]=useState('');
 const scenario=record?.scenario??'main';
 const transfer=scenario==='transfer';
 const workspace=writingWorkspace(task,scenario);
 const parts=workshopTextParts(task.id,scenario,text);
 const checks=writingChecks(parts.body,task.targetWords);
 const hasSavedVersion=record?.revisions.some(revision=>revision.scenario===scenario);
 const romanian=!/[А-Яа-яЁё]/.test(workspace.prompt);
 const isB2=task.id.includes('.B2.');
 const [low,high]=task.targetWords;
 const save=(value=text,marks=criteria,modelViewed=record?.modelViewed??false,action:'draft'|'revision'='draft',nextScenario:WritingScenario=scenario)=>{
  try{
   learning.send('writing',{taskId:task.id,scenario:nextScenario,action,text:value,criteria:marks,modelViewed});
   setNotice(action==='revision'?'Редакция сохранена в портфолио.':'');
  }catch(error){setNotice((error as Error).message)}
 };
 const switchScenario=(next:WritingScenario)=>{
  if(next===scenario)return;
  const draft=record?.drafts[next];
  save(draft?.text??'',draft?.criteria??[],record?.modelViewed??false,'draft',next);
 };
 const scores=workspace.ratingBands?.map((_,i)=>rubricRating(criteria,i));
 const fullyRated=!!scores?.every(score=>score!==undefined);
 const total=scores?.reduce<number>((sum,score)=>sum+(score??0),0)??0;
 const markModelViewed=()=>{if(!record?.modelViewed)save(text,criteria,true)};
 return <div className="writing-editor">
  <section className="academy-block workshop-task">
   <p className="workshop-byline">Письменная мастерская</p><h2>{task.title}</h2>
   <div className="workshop-tabs" role="group" aria-label="Ситуация для письма">
    <button type="button" aria-pressed={!transfer} onClick={()=>switchScenario('main')}>Первая работа</button>
    <button type="button" aria-pressed={transfer} onClick={()=>switchScenario('transfer')}>Новая ситуация</button>
   </div>
   <p className="workshop-prompt" lang={romanian?'ro':'ru'}>{workspace.prompt}</p>
   <p className="academy-caption">Учебный объём · {low}–{high} слов</p>
   {workspace.translation&&<details key={'translation-'+scenario}><summary>Условие по-русски</summary><p>{workspace.translation}</p></details>}
   {isB2&&<details key={'commands-'+scenario}><summary>Глаголы в условиях</summary><dl className="workshop-verbs">
    <dt lang="ro">Rezumați</dt><dd>Передайте главное своими словами.</dd><dt lang="ro">Precizați</dt><dd>Укажите конкретную деталь.</dd>
    <dt lang="ro">Comparați</dt><dd>Сопоставьте по общему признаку.</dd><dt lang="ro">Justificați / argumentați</dt><dd>Подкрепите решение доводом или данными.</dd>
    <dt lang="ro">Atribuiți</dt><dd>Покажите, кто сообщил факт или высказал мнение.</dd>
   </dl></details>}
   <div className={workspace.sources.length?'workshop-spread':'workshop-single'}>
    {workspace.sources.length>0&&<AcademySources sources={workspace.sources}/>}
    <div className="workshop-composition">
     <label className="academy-field" htmlFor={'write-'+task.id}>Твой текст на румынском
      <textarea id={'write-'+task.id} value={parts.body} onChange={e=>save(withEditorialNote(e.target.value,parts.note))} rows={10} maxLength={20000} lang="ro" spellCheck autoComplete="off" placeholder="Începe aici…"/>
     </label>
     {parts.separateNote&&<label className="academy-field editorial-note">Notă editorială · отдельно от объёма письма
      <textarea aria-label="Notă editorială" lang="ro" rows={3} value={parts.note} onChange={e=>save(withEditorialNote(parts.body,e.target.value))}/>
     </label>}
     <p className="academy-caption" aria-live="off">{russianCount(checks.words,['слово','слова','слов'])} · {russianCount(checks.paragraphs,['абзац','абзаца','абзацев'])}</p>
     <button className="button green" disabled={!parts.body.trim()} onClick={()=>save(text,criteria,record?.modelViewed??false,'revision')}><Save size={17}/>Сохранить редакцию</button>
     <p className="academy-caption">{learning.accountScope?'Черновик сохраняется при вводе.':'В гостевом режиме текст доступен в этой вкладке до перезагрузки.'} У каждой ситуации свой черновик.</p>
     {notice&&<p role="status">{notice}</p>}
    </div>
   </div>
   <details key={'plan-'+scenario}><summary>План текста</summary><ol>{workspace.plan.map((p,i)=><li key={i}>{p}</li>)}</ol></details>
  </section>
  <section className="academy-block">
   <h2>Самопроверка по критериям</h2>
   {workspace.rubric.map((r,i)=>workspace.ratingBands?<fieldset className="workshop-score" key={r.criterion}>
    <legend>{r.criterion}</legend><p>{r.description}</p>
    {workspace.ratingBands[i].map((description,score)=><label key={score}>
     <input type="radio" name={task.id+'-criterion-'+i} checked={rubricRating(criteria,i)===score} onChange={()=>save(text,withRubricRating(criteria,i,score))}/>
     <span><b>{score}</b> · {description}</span>
    </label>)}
   </fieldset>:<label className="writing-criterion" key={r.criterion}>
    <input type="checkbox" checked={criteria.includes(i)} onChange={e=>save(text,e.target.checked?[...criteria,i]:criteria.filter(x=>x!==i))}/>
    <span><strong>{r.criterion}</strong><small>{r.description}</small></span>
   </label>)}
   {scores&&<p className="workshop-verdict" role="status">{fullyRated
    ? 'Твоя оценка · '+total+'/8. '+(total>=6&&scores[0]===2?'Учебный ориентир достигнут. Вернись к новой ситуации после перерыва.':'Вернись к критериям и сохрани ещё одну редакцию.')
    : 'Выбери 0, 1 или 2 по каждому критерию. Ориентир этой работы — 6 из 8 при точности данных 2 из 2.'}</p>}
   <p className="academy-caption">Отметки ставишь ты. Проверка преподавателем проходит отдельно.</p>
   {workspace.revisionFocus.length>0&&<details key={'revision-'+scenario}><summary>Что проверить при редактуре</summary><ul>{workspace.revisionFocus.map((focus,i)=><li key={i}>{focus}</li>)}</ul></details>}
   <details><summary>Автоматические наблюдения о тексте</summary>
    <p>Объём {checks.inRange?'в пределах учебного ориентира':'стоит сверить с условием'}. Подсчёт отмечает абзацы, повторы и некоторые связки.</p>
    <p>Связки из списка · {checks.connectors.join(', ')||'пока не найдены'}</p>
    {checks.repeated.length>0&&<p>Повторяются · {checks.repeated.map(([word,count])=>word+' ×'+count).join(', ')}</p>}
   </details>
   {(!transfer||workspace.benchmarks.length>0)&&(hasSavedVersion||(!transfer&&record?.modelViewed)
    ? <details className="workshop-model" key={'model-'+scenario} onToggle={e=>{if(e.currentTarget.open)markModelViewed()}}>
     <summary>{workspace.benchmarks.length?'Сравнить с авторскими примерами':'Открыть образец с разбором'}</summary>
     {!transfer&&<article><h3>{workspace.benchmarks.length?'Полный пример · цель достигнута':'Возможный ответ'}</h3>
      <p lang="ro" className="academy-reading">{task.model}</p>{task.annotations.map((note,i)=><p key={i}>{note}</p>)}</article>}
     {workspace.benchmarks.map(example=><article key={example.label}><h3>{example.label}</h3><p lang="ro" className="academy-reading">{example.text}</p><p>{example.comment}</p></article>)}
    </details>
    : <p className="academy-caption">Сохрани первую редакцию, чтобы открыть образцы и сравнить решения.</p>)}
  </section>
  <section className="academy-block">
   <h2>Портфолио редакций · {record?.revisions.length??0}</h2>
   {record?.revisions.length?<div className="writing-revisions">{[...record.revisions].reverse().map((r,i)=>{
    const revisionWorkspace=writingWorkspace(task,r.scenario);
    const savedScores=revisionWorkspace.ratingBands?.map((_,index)=>rubricRating(r.criteria,index));
    return <details key={r.id}><summary>Редакция {record.revisions.length-i} · {r.scenario==='transfer'?'Новая ситуация':'Первая работа'} · {new Date(r.at).toLocaleDateString('ru-RU')} · {russianCount(writingChecks(workshopTextParts(task.id,r.scenario,r.text).body,task.targetWords).words,['слово','слова','слов'])}</summary>
     <p className="academy-reading" lang="ro">{r.text}</p>
     <p>Самооценка · {savedScores?savedScores.map(score=>score===undefined?'—':score).join(' + ')+' из 8':r.criteria.length+'/'+revisionWorkspace.rubric.length+' критериев отмечено'}. {r.modelViewed?'Образец задания уже открывался.':'До открытия образца.'}</p>
     <button className="button outline" onClick={()=>save(r.text,r.criteria,record?.modelViewed??false,'draft',r.scenario)}>Взять как новый черновик</button>
    </details>;
   })}</div>:<p>Здесь появятся твои версии до и после правок. В портфолио остаются последние 30 редакций задания.</p>}
  </section>
 </div>;
}
export default function WritingStudio({id,learning,navigate}:{id?:string;learning:Learning;navigate:Navigate}){
 const [level,setLevel]=useState(learning.snapshot.preferences.level as string);
 const task=writingTasks.find(t=>t.id===id);
 if(id&&!task)return <section className="empty-state"><h1>Задание не найдено</h1><button className="button green" onClick={()=>navigate('writing')}>К письменным работам</button></section>;
 return <section className="academy-page"><button className="text-button back" onClick={()=>navigate(task?'writing':'academy')}>← {task?'Все письменные работы':'Полная программа'}</button>{task?<><p className="study-context">Письменная мастерская · {task.level}</p><WritingEditor key={task.id} task={task} learning={learning}/>{task.unitId?<button className="button outline" onClick={()=>navigate('academy',task.unitId)}>К теме и теории<ArrowRight size={17}/></button>:null}</>:<><p className="study-context">План → черновик → самопроверка → новая редакция</p><h1>Письменная мастерская</h1><p className="subtitle">Пиши внутри курса. Сравнивай собственные версии с полными образцами и сохраняй портфолио.</p><AcademicWritingPath navigate={navigate}/><div className="small-level-tabs" role="group" aria-label="Уровень письменных работ">{['A1','A2','B1','B2'].map(l=><button key={l} aria-pressed={level===l} onClick={()=>setLevel(l)} className={level===l?'selected':''}>{l}</button>)}</div><div className="academy-grid">{writingTasks.filter(t=>t.level===level&&!t.id.startsWith('UNI.')).map(t=><button className="academy-unit-card" key={t.id} onClick={()=>navigate('writing',t.id)}><span className="academy-caption">{t.level} · {t.targetWords.join('–')} слов</span><strong>{t.title}</strong><span>{t.prompt}</span><small>{hasWritingDraft(learning.snapshot.writing[t.id])?<><Check size={14}/> Есть черновик · {learning.snapshot.writing[t.id].revisions.length} редакций</>:'Начать первый вариант'} <ArrowRight size={16}/></small></button>)}</div></>}</section>;
}
