'use client';

import {useId,useState} from 'react';
import {CheckCircle2} from 'lucide-react';
import {gradeDeepAnswer} from '../../lib/course/deep-engine';

/** A small introduction, deliberately separate from recorded practice and reading completion. */
export default function FirstQuestion(){
 const answerId=useId();
 const [answer,setAnswer]=useState('');
 const [feedback,setFeedback]=useState<{correct:boolean;text:string}|null>(null);
 const check=()=>{
  const result=gradeDeepAnswer(answer,{kind:'transform',answers:['Ana este aici?'],punctuationSensitive:true});
  if(result.status==='correct')setFeedback({correct:true,text:'Верно. Теперь мы спрашиваем, здесь ли Ана. Порядок слов остался прежним.'});
  else if(answer.trim().toLocaleLowerCase('ro').replace(/\.$/,'')==='ana este aici')setFeedback({correct:false,text:'Пока это сообщение. Замените точку на вопросительный знак после aici.'});
  else setFeedback({correct:false,text:'Сохраните три слова из образца в том же порядке. В конце поставьте один вопросительный знак.'});
 };

 return <section className="lesson-first-question" aria-labelledby="first-question-heading">
  <p className="lesson-first-question-label">Начнём с одного предложения</p>
  <h2 id="first-question-heading">Как спросить, здесь ли Ана?</h2>
  <p className="lesson-first-question-example" lang="ro">Ana este aici.</p>
  <p className="lesson-first-question-translation">Ана здесь.</p>
  <dl className="lesson-first-question-words">
   <div><dt lang="ro">Ana</dt><dd>Ана, имя</dd></div>
   <div><dt lang="ro">este</dt><dd>есть, находится</dd></div>
   <div><dt lang="ro">aici</dt><dd>здесь</dd></div>
  </dl>
  <p>На письме эти же слова станут вопросом, если заменить точку на вопросительный знак.</p>
  <form onSubmit={event=>{event.preventDefault();check()}}>
   <label htmlFor={answerId}>Напишите «Ана здесь?» по образцу</label>
   <input id={answerId} type="text" lang="ro" autoComplete="off" autoCapitalize="off" spellCheck={false} maxLength={100} value={answer} onChange={event=>{setAnswer(event.target.value);setFeedback(null)}} aria-describedby={answerId+'-hint'}/>
   <p id={answerId+'-hint'} className="lesson-first-question-hint">Измените только знак в конце предложения.</p>
   <button type="submit" className="lesson-primary" disabled={!answer.trim()}>Проверить вопрос</button>
  </form>
  <div className={'lesson-first-question-feedback'+(feedback?.correct?' is-correct':'')} role="status" aria-live="polite">
   {feedback&&<p>{feedback.correct&&<CheckCircle2 size={18} aria-hidden="true"/>}{feedback.text}</p>}
  </div>
 </section>;
}
