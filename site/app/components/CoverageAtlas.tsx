'use client';

import {useMemo,useState} from 'react';
import {deepChapterMap,deepChapters,deepSources,studyLevels} from '../../lib/course/deep';
import {SavedStudyAnswer} from './SavedStudyAnswer';
import {buildCoverage} from '../../lib/course/coverage';
import type {StudyLevel} from '../../lib/course/deep-types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';

const materialLabels:Record<string,string>={
 missing:'Требуется материал',unlinked:'Материал есть, часть связей предстоит указать',available:'Материалы связаны с целью',
};
const evidenceLabels:Record<string,string>={
 'needs-review':'Есть ошибка на самостоятельной проверке',unconfirmed:'Самостоятельность ещё предстоит проверить',practiced:'Была тренировка',assisted:'Выполнено с помощью',
 independent:'Выполнено самостоятельно на контроле',spaced:'Подтверждено после перерыва на знакомом задании',fresh:'Подтверждено позже на новом примере',
};

export default function CoverageAtlas({learning,navigate}:{learning:Learning;navigate:Navigate}) {
 const [opened,setOpened]=useState(false);
 const [level,setLevel]=useState<StudyLevel>('A0');
 const [filter,setFilter]=useState('all');
 const [expanded,setExpanded]=useState<ReadonlySet<string>>(()=>new Set());
 const catalogue=useMemo(()=>!opened?[]:deepChapters.filter(c=>c.level===level).map(chapter=>({
  chapter,goals:buildCoverage(chapter,learning.snapshot.study),
 })),[opened,level,learning.snapshot.study]);
 const visible=catalogue.map(entry=>({...entry,goals:entry.goals.filter(row=>
  filter==='all'||filter==='review'&&!row.retained||filter===row.editorial||filter===row.evidenceState
 )})).filter(entry=>entry.goals.length);
 return <details className="deep-related coverage-atlas" id="atlas" onToggle={e=>{if(e.target===e.currentTarget)setOpened(e.currentTarget.open)}}>
  <summary>Атлас грамматики и чтения</summary>
  <p>Открой цель, чтобы найти её пример, подготовить слова и пройти проверку. В каждой строке отдельно указаны материалы курса и твой результат.</p>
  <div className="deep-filter">
   <label>Ступень <select value={level} onChange={e=>setLevel(e.target.value as StudyLevel)}>{studyLevels.map(l=><option key={l}>{l}</option>)}</select></label>
   <label>Показать <select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="all">Все цели</option><option value="review">Предстоит проверить позже</option>
    <option value="needs-review">После ошибки на проверке</option><option value="fresh">Подтверждено на новом примере</option><option value="spaced">Подтверждено после перерыва на знакомом</option>
    <option value="missing">Требуется материал</option><option value="unlinked">Нужна связь с целью</option><option value="available">Материалы связаны</option>
   </select></label>
  </div>
  <p className="fine-print" role="status">Целей в списке · {visible.reduce((n,e)=>n+e.goals.length,0)}</p>
  {visible.map(({chapter,goals})=><details key={chapter.id} className="deep-version" open={expanded.has(chapter.id)} onToggle={event=>{
   if(event.target!==event.currentTarget)return;
   const open=event.currentTarget.open;
   setExpanded(previous=>{
    if(previous.has(chapter.id)===open)return previous;
    const next=new Set(previous);
    if(open)next.add(chapter.id);else next.delete(chapter.id);
    return next;
   });
  }}>
   <summary>{chapter.title}</summary>{expanded.has(chapter.id)&&<>
   {chapter.prerequisites.length>0&&<p><strong>Для подготовки к главе </strong>{chapter.prerequisites.map(id=><button key={id} className="text-button" onClick={()=>navigate('deep',id)}>{deepChapterMap.get(id)?.title??id}</button>)}</p>}
   {goals.map(row=><details key={row.objective.id} className="deep-related">
    <summary>{row.objective.label} <small> · {evidenceLabels[row.evidenceState]}</small></summary>
    <p className="fine-print">{row.objective.id} · {row.objective.skill==='reading'?'Чтение':'Грамматика'}{row.genre?' · '+row.genre:''}</p>
    {row.example&&<div className="deep-example"><p lang="ro">{row.example.ro}</p><p>{row.example.ru}</p><p className="fine-print">{row.example.why}</p>
     <button className="text-button" onClick={()=>navigate('deep',chapter.id+'~textbook-example-'+(row.exampleIndex+1))}>Пример в учебнике →</button>
    </div>}
    {row.rule&&<button className="text-button" onClick={()=>navigate('deep',chapter.id+'~textbook-'+row.rule!.anchor)}>{row.rule.label} →</button>}
    {!!row.vocabulary.length&&<details><summary>Слова для этой цели</summary><dl>{row.vocabulary.slice(0,12).map(w=><div key={w.ro}><dt lang="ro">{w.ro}</dt><dd>{w.ru}</dd></div>)}</dl></details>}
    {row.instruction&&<details><summary>Задание с разбором</summary><p>{row.instruction.context}</p><p>{row.instruction.prompt}</p><p>{row.instruction.explanation}</p></details>}
    {(row.contrast||row.pitfall||row.correction)&&<details><summary>С чем сравнить и что исправить</summary>
     {row.contrast&&<><p lang="ro">{row.contrast.left.ro} / {row.contrast.right.ro}</p><p>{row.contrast.why}</p></>}
     {row.pitfall?<><p><strong>Ошибка · </strong><span lang="ro">{row.pitfall.wrong}</span></p><p><strong>Исправление · </strong><span lang="ro">{row.pitfall.right}</span></p><p>{row.pitfall.why}</p></>:
      row.correction&&<><p>{row.correction.prompt}</p><p>{row.correction.explanation}</p></>}
    </details>}
    <div className="deep-footer">
     {!!row.practice.length&&<button className="button outline" onClick={()=>navigate('deep-practice',chapter.id+'~practice~'+row.objective.id)}>Тренировка цели</button>}
     {!!row.controls.length&&<button className="button outline" onClick={()=>navigate('deep-practice',chapter.id+'~control~'+row.objective.id)}>Контроль цели</button>}
     {!!row.delayed.length&&<button className="text-button" onClick={()=>navigate('deep-practice',chapter.id+'~retention~'+row.objective.id)}>Отсроченная проверка</button>}
    </div>
    <p className="fine-print">Контрольных семейств · {new Set(row.controls.map(t=>t.familyId)).size}. Отдельных заданий на повторение · {row.delayed.length}.</p>
    <details><summary>Как проверяется цель</summary>
     <p>Контроль сравнивает ответ с допустимыми формами. Учитываются румынские буквы и диакритика. Для самостоятельной отметки нужны ответы без подсказок в разных семействах заданий.</p>
     <p>Отсроченный ответ учитывается после установленного интервала. Новый пример и знакомое задание после перерыва отмечаются отдельно. У свободного письменного ответа сохраняется статус «без оценки» до разбора.</p>
    </details>
    {!!row.evidence.length&&<details><summary>Мои проверенные ответы · {row.evidence.length}</summary><ol>{row.evidence.slice().reverse().map(e=><li key={e.id}>
     {new Date(e.at).toLocaleDateString('ru-RU')} · {e.mode==='retention'?'Повторение':'Контроль'} · {e.reassessment?'после перерыва':'новый пример'} · {e.status==='correct'?'верно':e.status==='spelling'?'ошибка в написании':'ошибка'}
     <SavedStudyAnswer learning={learning} chapter={chapter} exerciseId={e.exerciseId} receipt={e}><div lang="ro">{e.answer}</div></SavedStudyAnswer><small>{e.exerciseId}</small>
    </li>)}</ol></details>}
    {row.transfer&&<details><summary>Письменное применение</summary><p>{row.transfer}</p>
     {row.ownTransfer?<GoalWriting key={row.objective.id} chapterId={chapter.id} objectiveId={row.objective.id} initial={row.submission?.answer??''} learning={learning}/>:<button className="text-button" onClick={()=>navigate('portfolio',chapter.id+'~transfer')}>Открыть новую ситуацию →</button>}
    </details>}
    <details><summary>{materialLabels[row.editorial]}</summary>
     {!!row.gaps.length&&<p>Требуется добавить · {row.gaps.join(', ')}.</p>}
     {!!row.unlinked.length&&<p>Нужно связать с этой целью · {row.unlinked.join(', ')}.</p>}
     {row.source&&<p>{row.source.note} <a href={row.source.url} target="_blank" rel="noreferrer">{row.source.title} ↗</a></p>}
    </details>
   </details>)}
   <details><summary>Материалы главы</summary><p>Письменные работы главы оцениваются по своей рубрике. В историю контроля цели входят только ответы на её задания.</p>
    {chapter.writing.transferPrompt&&<p>{chapter.writing.transferPrompt}</p>}
    <button className="text-button" onClick={()=>navigate('portfolio',chapter.id)}>Открыть письмо главы →</button>
    <p>{chapter.ruleReferences?.map(ref=><a key={ref.url+ref.title} href={ref.url} target="_blank" rel="noreferrer">{ref.title} ↗</a>)}</p>
    <p>{chapter.sourceIds.filter(id=>deepSources[id]).map(id=><a key={id} href={deepSources[id].url} target="_blank" rel="noreferrer">{deepSources[id].title} ↗</a>)}</p>
   </details>
   </>}
  </details>)}
 </details>;
}

function GoalWriting({chapterId,objectiveId,initial,learning}:{chapterId:string;objectiveId:string;initial:string;learning:Learning}){
 const [answer,setAnswer]=useState(initial);
 const [error,setError]=useState('');
 const save=()=>{
  try{learning.send('study',{chapterId,action:'review',objectiveId,answer});setError('')}
  catch(e){setError((e as Error).message)}
 };
 return <div><label htmlFor={objectiveId+'-text'}>Мой ответ</label>
  <textarea lang="ro" id={objectiveId+'-text'} rows={4} maxLength={4000} value={answer} onChange={e=>setAnswer(e.target.value)}/>
  <button className="button outline" disabled={!answer.trim()||answer===initial} onClick={save}>Сохранить ответ</button>
  <p className="fine-print" role="status">{initial?'Ответ записан. Оценка не выставлена.':'Открытый ответ сохраняется для разбора.'}</p>
  {error&&<p role="alert">{error}</p>}
 </div>
}
