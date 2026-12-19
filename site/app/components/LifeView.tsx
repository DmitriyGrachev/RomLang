'use client';
import {useEffect,useState} from 'react';
import {ArrowRight,BookOpen,RotateCcw} from 'lucide-react';
import {exerciseMap,exerciseOwner,lifeUnits,lifeUnitMap,lessonMap} from '../../lib/course/data';
import {advanceBankRound,firstUnattempted,restoreBankRound,startBankRound,type BankRound} from '../../lib/course/life';
import {roundResults} from '../../lib/course/round';
import type {ExerciseItem,Production} from '../../lib/course/types';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
import { LifeLesson } from '../screens/LifeLesson';
import Exercise from './Exercise';
import {RomanianText} from './RomanianText';

import { readStored, saveStored } from '../screens/life-start';
export function Transfer({task}:{task:Production}){const [copied,setCopied]=useState(false);return <section className="life-block"><h2>Примени в новой ситуации</h2><p>{task.prompt}</p><p className="muted">Самостоятельная практика. Напиши ответ в своей заметке; эта самостоятельная письменная задача не сохраняет черновик на сайте и не получает автоматическую оценку.</p><ul>{task.checklist.map(x=><li key={x}>{x}</li>)}</ul><details><summary>Образец для сравнения</summary><p className="life-model" lang="ro"><RomanianText text={task.model}/></p><button className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(task.model);setCopied(true)}catch{setCopied(false)}}}>{copied?'Скопировано':'Скопировать образец'}</button></details></section>}

export function ObjectiveBank({bankId,title,items,learning,navigate,onClose,transfer}:{bankId:string;title:string;items:ExerciseItem[];learning:Learning;navigate:Navigate;onClose:()=>void;transfer?:Production}){
 const s=learning.snapshot;const ids=items.map(x=>x.id);const storageKey='romana-bank-v1:'+bankId;
 const [round,setRound]=useState<BankRound|null>(null);const [ready,setReady]=useState(false);const [run,setRun]=useState(0);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the browser session after hydration and freeze membership for this bank.
 useEffect(()=>{setRound(restoreBankRound(readStored(storageKey),bankId,ids,s)??null);setReady(true)},[bankId]); // One frozen round per mounted bank; history never changes its membership.
 const update=(next:BankRound)=>{setRound(next);saveStored(storageKey,JSON.stringify(next));window.scrollTo({top:0,behavior:'instant'})};
 const start=(resume:boolean)=>{if(!resume)for(const id of ids)learning.send('draft',{key:id,text:''});setRun(n=>n+1);update(startBankRound(bankId,ids,s,resume))};
 if(!ready)return <p>Открываем подход…</p>;
 if(!round){const answered=ids.length-firstUnattempted(ids,s);const attempted=ids.filter(id=>s.attempts[id]?.length).length;return <section className="life-round-intro"><h2>{title}</h2><p>Подборка фиксируется на старте: {ids.length} заданий. Ответы сохраняются в обычной истории; этот подход не завершает основной урок.</p>{attempted?<p>В истории есть ответы на {attempted} из {ids.length} заданий.</p>:null}<div className="life-actions"><button className="button green" onClick={()=>start(attempted>0)}>{attempted?(answered===0?'Посмотреть итоги':'Продолжить с первого задания без ответа'):'Начать подход'}<ArrowRight size={18}/></button>{attempted?<button className="button outline" onClick={()=>start(false)}>Новый подход с начала</button>:null}<button className="text-button" onClick={onClose}>К подготовке</button></div></section>}
 const results=roundResults(round.ids,round.baseline,s);const item=exerciseMap.get(round.ids[round.index]);
 if(round.finished)return <section className="life-results"><span className="finished-mark"><RotateCcw size={26}/></span><h2>Подход завершён</h2><p>Ответил на {results.answered} из {round.ids.length}. Верных последних ответов: {results.correct}; с повтором: {results.retried}; с помощью: {results.assisted}.</p><p>Это результат внутренней практики. Он не подтверждает уровень CEFR и не завершает основной урок.</p><div className="life-actions"><button className="button green" onClick={()=>start(false)}>Повторить подход<ArrowRight size={18}/></button><button className="button outline" onClick={onClose}>К подготовке и другим темам</button></div>{transfer?<Transfer task={transfer}/>:null}</section>;
 if(!item)return <p role="alert">Задание недоступно. <button className="text-button" onClick={onClose}>К подготовке</button></p>;
 const anchor=exerciseOwner.get(item.id);
 return <section className="life-round practice-page"><header className="practice-chrome"><button className="text-button" onClick={onClose}>К подготовке</button><div className="practice-meter" role="progressbar" aria-label="Прогресс подхода" aria-valuemin={0} aria-valuemax={round.ids.length} aria-valuenow={round.index}><span style={{width:round.index/round.ids.length*100+'%'}}/></div><span>{round.index+1} / {round.ids.length}</span><button className="practice-reference" aria-label="Открыть конспект" onClick={()=>{learning.send('assist',{key:item.id});navigate('reference',anchor)}}><BookOpen size={20}/><span>Конспект</span></button></header><p className="practice-topic">{title}</p><Exercise key={bankId+':'+run+':'+item.id} item={item} learning={learning} onNext={()=>update(advanceBankRound(round,s))} nextLabel={round.index+1===round.ids.length?'К итогам':'Дальше'}/></section>
}

type LifeProps = { id?: string; active?: boolean; learning: Learning; navigate: Navigate };

export default function LifeView({ id, active = true, learning, navigate }: LifeProps) {
  // RetainedTrainer hides the page and clears its route while the learner reads a rule.
  const [selected, setSelected] = useState(id);
  const [level, setLevel] = useState(lifeUnitMap.get(id ?? '')?.level ?? 'A1');
  if (active && id !== selected) {
    setSelected(id);
    const next = lifeUnitMap.get(id ?? '');
    if (next) setLevel(next.level);
  }
  const unit = lifeUnitMap.get(selected ?? '');
  const entries = lifeUnits.filter(entry => entry.level === level);
  const suggested = entries.find(entry =>
    entry.exercises.some(item => !learning.snapshot.attempts[item.id]?.length)
  ) ?? entries[0];
  const talk = () => navigate('talk');
  const list = () => navigate('life');

  return (
    <section className="rl-life">
      {unit ? (
        <LifeLesson key={unit.id} unit={unit} learning={learning} navigate={navigate}
          lessonTitle={key => lessonMap.get(key)?.shortTitle ?? 'Открыть тему'}
        />
      ) : (
        <>
          <button className="rl-life-link" onClick={talk}>← Говорить</button>
          {selected ? (
            <>
              <h1>Ситуация не найдена</h1>
              <button className="rl-life-primary" onClick={list}>Все ситуации</button>
            </>
          ) : (
            <>
              <h1>Жизненные ситуации</h1>
              <div className="rl-life-tabs" role="group" aria-label="Уровень">
                {(['A1', 'A2', 'B1', 'B2'] as const).map(value => (
                  <button key={value} aria-pressed={level === value} onClick={() => setLevel(value)}>
                    {value}
                  </button>
                ))}
              </div>
              {entries.map(entry => (
                <button className="rl-life-entry" key={entry.id} onClick={() => navigate('life', entry.id)}>
                  <span><small>{entry.domain}</small><strong>{entry.title}</strong>{entry.goal}</span>
                  {entry === suggested
                    ? <span className="rl-life-primary">Открыть</span>
                    : <ArrowRight size={20} aria-hidden />}
                </button>
              ))}
              <nav className="rl-life-row" aria-label="Другие занятия">
                <button className="rl-life-link" onClick={() => navigate('training')}>К тренировке</button>
                <button className="rl-life-link" onClick={() => navigate('examB2')}>Практика и готовность к B2</button>
              </nav>
            </>
          )}
        </>
      )}
    </section>
  );
}

export { LifeView };
