import type {DeepChapter,StudyLevel} from './deep-types.ts';
import {normalizeCourseSearch,preferredCourseChapter} from './course-search.ts';

export type TextbookLayer='core'|'full'|'depth';
export const textbookStrands:Record<string,string>={argument:'Аргументация',case:'Падежи',clitics:'Краткие местоимения',discourse:'Связность текста',evidence:'Достоверность и источники',genres:'Жанры текста',grammar:'Грамматика',integration:'Комплексная практика',interaction:'Взаимодействие',lexicon:'Лексика',modality:'Модальность',nonfinite:'Неличные формы глагола',pragmatics:'Смысл в ситуации',register:'Регистр речи',style:'Стиль',syntax:'Построение предложений',synthesis:'Обобщение',time:'Времена',voice:'Залог'};
export const textbookStrand=(value:string)=>textbookStrands[value]??value;
export const textbookAnchor=(key:string)=>`textbook-${key}`;

export function textbookSections(chapter:DeepChapter,layer:TextbookLayer){
 return chapter.sections.filter(section=>layer==='full'||(layer==='depth'?section.key==='depth':['meaning','formation','usage'].includes(section.key)));
}

export function textbookContents(chapter:DeepChapter,layer:TextbookLayer){
 const parts:{key:string;title:string}[]=[];
 const extra:Record<string,{key:string;title:string}[]>={};
 if(layer!=='depth'){
  if(chapter.forms.length)extra.formation=[{key:'forms',title:'Формы и сборка'}];
  if(chapter.examples.length)extra.usage=[{key:'examples',title:'Примеры с объяснением'}];
 }
 if(layer==='full'){
  if(chapter.contrasts.length)extra.contrasts=[{key:'comparison',title:'Сравни смысл'}];
  if(chapter.pitfalls.length)extra.limits=[{key:'mistakes',title:'Ошибки, смысл и регистр'}];
 }
 for(const section of textbookSections(chapter,layer)){
  parts.push({key:section.key,title:section.title},...(extra[section.key]??[]));
  delete extra[section.key];
 }
 // Keep supplemental content available even if a future chapter omits a section.
 parts.push(...Object.values(extra).flat());
 if(layer==='full')parts.push({key:'explain',title:'Объясни своими словами'});
 return parts;
}

type SearchField={label:string;value:string;key?:string;weight:number;normalized:string};
export type TextbookIndexEntry={chapter:DeepChapter;fields:SearchField[];normalized:string};
export type TextbookSearchResult={chapter:DeepChapter;matchedIn?:string;snippet?:string;anchor?:string;score:number};

// Accent folding is for finding a topic only. Answer grading still requires diacritics.
export function normalizeTextbookSearch(text:string){
 return normalizeCourseSearch(text);
}

export function buildTextbookIndex(chapters:DeepChapter[]):TextbookIndexEntry[]{
 return chapters.map(chapter=>{
  const raw:Omit<SearchField,'normalized'>[]=[
   {label:'Название главы',value:chapter.title,weight:12},
   {label:'Цель главы',value:chapter.summary,weight:7},
   {label:'Направление',value:textbookStrand(chapter.strand),weight:5},
   ...chapter.sections.map(section=>({label:section.title,value:section.body.join(' '),key:section.key,weight:4})),
   ...(chapter.vocabulary??[]).map(word=>({label:'Слова главы',value:[word.ro,word.ru,word.note].filter(Boolean).join(' — '),key:'vocabulary',weight:3})),
   ...chapter.forms.map(form=>({label:form.title,value:[form.title,form.headers.join(' '),...form.rows.map(row=>row.join(' — ')),form.note].join(' '),key:'forms',weight:5})),
   ...chapter.examples.map(example=>({label:'Пример с переводом',value:[example.ro,example.ru,example.why].join(' — '),key:'examples',weight:4})),
   ...chapter.contrasts.map(pair=>({label:'Сравнение',value:[pair.left.ro,pair.left.ru,pair.right.ro,pair.right.ru,pair.why].join(' — '),key:'comparison',weight:3})),
   ...chapter.pitfalls.map(item=>({label:'Разбор ошибки',value:[item.wrong,item.right,item.why].join(' — '),key:'mistakes',weight:3})),
  ];
  const fields=raw.map(field=>({...field,normalized:normalizeTextbookSearch(field.value)}));
  return {chapter,fields,normalized:fields.map(field=>field.normalized).join(' ')};
 });
}

export function searchTextbook(index:TextbookIndexEntry[],query:string,level:StudyLevel|'all'='all'):TextbookSearchResult[]{
 const terms=normalizeTextbookSearch(query.slice(0,200)).split(' ').filter(Boolean);
 const preferred=preferredCourseChapter(query.slice(0,200));
 return index.filter(entry=>(level==='all'||entry.chapter.level===level)&&(entry.chapter.id===preferred?.id||terms.every(term=>entry.normalized.includes(term)))).map(entry=>{
  if(!terms.length)return {chapter:entry.chapter,score:0};
  if(entry.chapter.id===preferred?.id)return {chapter:entry.chapter,matchedIn:preferred.label,snippet:preferred.explanation,anchor:textbookAnchor(preferred.key),score:1000};
  const matches=entry.fields.map(field=>({field,hits:terms.filter(term=>field.normalized.includes(term)).length})).filter(match=>match.hits>0).sort((a,b)=>(b.hits*20+b.field.weight)-(a.hits*20+a.field.weight));
  const field=matches[0].field;
  const at=Math.max(0,field.normalized.indexOf(terms.find(term=>field.normalized.includes(term))??terms[0])-45);
  const snippet=(at?'…':'')+field.value.slice(at,at+220)+(field.value.length>at+220?'…':'');
  return {chapter:entry.chapter,matchedIn:field.label,snippet,anchor:field.key?textbookAnchor(field.key):undefined,score:matches[0].hits*20+field.weight};
 }).sort((a,b)=>b.score-a.score);
}
