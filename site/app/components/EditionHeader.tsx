'use client';
import {ArrowRight} from 'lucide-react';
import type {Location,Navigate} from './CourseApp';

const primary=[
 {page:'today',label:'Сегодня'},
 {page:'course',label:'Курс'},
 {page:'training',label:'Практика'},
 {page:'cards',label:'Слова'},
 {page:'progress',label:'Прогресс'},
];
function section(page:string){
 if(page==='today'||page==='progress')return page;
 if(['cards','words','dictionary'].includes(page))return 'cards';
 if(['training','legacy-training','session','deep-practice','endings','diagnostic','clinic','review','writing','portfolio','speaking','listening','exam-lab','examB2','lesson','mission','life'].includes(page))return 'training';
 return 'course';
}
export default function EditionHeader({loc,navigate,guest}:{loc:Location;navigate:Navigate;guest:boolean}){
 const active=section(loc.page);
 const returnPath=typeof window!=='undefined'?window.location.pathname+window.location.search:'/';
 const links=primary.map(({page,label})=><a key={page} href={'?page='+page} aria-current={active===page?'page':undefined} onClick={event=>{
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button!==0)return;
  event.preventDefault();navigate(page);
 }}>{label}</a>);
 return <>
  <header className="edition-masthead workspace-masthead"><div className="edition-masthead-inner">
   <a className="edition-brand" href="?page=today" aria-label="Română — на главную" onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();navigate('today')}}><span lang="ro">Română</span></a>
   <nav className="edition-top-nav" aria-label="Основные разделы">{links}</nav>
   {guest?<a className="workspace-account" href={'/signin-with-chatgpt?return_to='+encodeURIComponent(returnPath)} target="_top">Войти <ArrowRight size={15} aria-hidden="true"/></a>:<span className="workspace-account">A0–B2 · мой курс</span>}
  </div></header>
  <nav className="workspace-bottom-nav" aria-label="Основные разделы на телефоне">{links}</nav>
 </>;
}
