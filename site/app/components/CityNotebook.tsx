'use client';
import {useState} from 'react';
import {ArrowRight,RotateCcw} from 'lucide-react';
import {RomanianText} from './RomanianText';
import type {Navigate} from './CourseApp';

const notices=[
 {name:'Публичная библиотека',title:'Biblioteca de cartier',category:'Program de weekend',
  lines:['Vineri: 10:00–18:00','Sâmbătă: închis','Cărțile se returnează la ghișeu.'],
  question:'Тебе нужно вернуть книгу у стойки. Когда можно зайти?',
  choices:['Vineri, la ora 11.','Sâmbătă, la ora 11.'],answer:0,
  feedback:'В пятницу в 11 стойка открыта. В субботу библиотека закрыта.',
  translation:'В пятницу с 10 до 18. В субботу закрыто. Книги возвращают у стойки.'},
 {name:'Университетская библиотека',title:'Biblioteca universitară',category:'Anunț pentru cititori',
  lines:['Vineri: închis pentru inventar','Sâmbătă: 09:00–13:00','Permisele se eliberează la intrare.'],
  question:'Ты хочешь получить читательский билет. В какое время приехать?',
  choices:['Vineri, la ora 10.','Sâmbătă, la ora 10.'],answer:1,
  feedback:'В пятницу библиотека закрыта на инвентаризацию. В субботу в 10 можно получить билет у входа.',
  translation:'В пятницу закрыто на инвентаризацию. В субботу с 9 до 13. Билеты выдают у входа.'},
];
export default function CityNotebook({navigate}:{navigate:Navigate}){
 const [index,setIndex]=useState(0);
 const [choice,setChoice]=useState<number|null>(null);
 const [checked,setChecked]=useState(false);
 const notice=notices[index];
 const reset=(next:number)=>{setIndex(next);setChoice(null);setChecked(false)};
 return <section className="city-notebook" aria-label="Чтение городского объявления">
  <div className="city-sheet">
   <span className="city-source">{notice.name} · учебное объявление</span>
   <h2 lang="ro"><RomanianText text={notice.title} navigate={navigate}/></h2>
   <p lang="ro" className="city-category"><RomanianText text={notice.category} navigate={navigate}/></p>
   <div className="city-source-lines">{notice.lines.map(line=><p key={line} lang="ro"><RomanianText text={line} navigate={navigate}/></p>)}</div>
  </div>
  <div className="city-task" key={index}><p className="edition-kicker">A1 <span>/</span> Чтение</p>
   <h2>{notice.question}</h2>
   <fieldset><legend className="sr-only">Выбери время посещения</legend>{notice.choices.map((text,i)=><label key={text}><input name="city-choice" type="radio" checked={choice===i} onChange={()=>{setChoice(i);setChecked(false)}}/><span lang="ro">{text}</span></label>)}</fieldset>
   {checked&&<p role="status" className="city-feedback"><strong>{choice===notice.answer?'Верно. ':'Сверься с расписанием. '}</strong>{notice.feedback}</p>}
   {checked&&choice===notice.answer?<button className="edition-primary" onClick={()=>reset(index===0?1:0)}>{index===0?'Другое объявление':'К первому объявлению'}{index===0?<ArrowRight size={16}/>:<RotateCcw size={16}/>}</button>:<button className="edition-primary" disabled={choice===null} onClick={()=>setChecked(true)}>Проверить <ArrowRight size={16}/></button>}
   <details><summary>Перевод объявления</summary><p>{notice.translation}</p></details>
  </div>
 </section>;
}
