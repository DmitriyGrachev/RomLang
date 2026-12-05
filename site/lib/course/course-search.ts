import type {AcademyUnit} from './academy-types.ts';
import type {StudyLevel} from './deep-types.ts';

export function normalizeCourseSearch(text:string){
 return text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('ro')
  .replace(/[‐‑‒–—−]/g,'-').replace(/\s*-\s*/g,'-')
  .replace(/[^\p{L}\p{N}-]+/gu,' ').trim();
}

type ChapterSuggestion={id:string;key:string;label:string;explanation:string};
const chapterRoutes:{queries:string[];target:ChapterSuggestion}[]=[
 {
  queries:['te-am','te am','te-am sunat','te am sunat','eu te-am sunat','m-ai','m ai','m-ai sunat','m ai sunat','tu m-ai sunat','mi-ai','mi ai','mi-ai scris','mi ai scris','tu mi-ai scris'],
  target:{id:'G.A2.09',key:'formation',label:'Как устроены te-am, m-ai и mi-ai',explanation:'Te-am sunat — я тебе позвонил(а). M-ai sunat — ты мне позвонил(а). Mi-ai scris — ты мне написал(а). Разберите, кто действует и к кому относится местоимение.'},
 },
 {
  queries:['mi-e','mi e','mi-e frig','mi e frig','mi-e foame','mi e foame'],
  target:{id:'G.A1.23',key:'formation',label:'Как сказать «мне холодно»',explanation:'Mi-e frig — мне холодно. В mi-e соединяются îmi и este: в главе есть разбор формы и других способов сказать о самочувствии.'},
 },
 {
  queries:['citești','tu citești'],
  target:{id:'G.A1.10',key:'formation',label:'Почему citi превращается в citești',explanation:'Tu citești — ты читаешь. Сравните спряжение a citi и a dormi и разберите, как выбрать нужное окончание.'},
 },
];
const chapterByQuery=new Map(chapterRoutes.flatMap(route=>route.queries.map(query=>[normalizeCourseSearch(query),route.target] as const)));

export const preferredCourseChapter=(query:string)=>chapterByQuery.get(normalizeCourseSearch(query));

const housingQueries=new Set([
 'квартира','квартиру','квартиры','квартире','в квартире','снять квартиру','аренда','аренда квартиры','жильё','жилье',
 'apartament','apartamentul','chirie','închiriere',
].map(normalizeCourseSearch));

export type CourseSituationSuggestion={page:'academy';id:string;level:StudyLevel;title:string;description:string};

// Resolve against the actual catalogue: a renamed or removed lesson cannot leave a dead link.
export function suggestedCourseSituations(query:string,level:StudyLevel|'all',units:readonly Pick<AcademyUnit,'id'|'level'|'title'|'goals'>[]):CourseSituationSuggestion[]{
 if(!housingQueries.has(normalizeCourseSearch(query)))return [];
 const unit=['ACA.A2.04','ACA.A1.05'].map(id=>units.find(item=>item.id===id))
  .find(item=>item&&(level==='all'||item.level===level));
 return unit?[{page:'academy',id:unit.id,level:unit.level,title:unit.title,description:unit.goals.slice(0,3).join('. ')+'.'}]:[];
}

export function courseSearchLevel(query:string,level:StudyLevel|'all',explicitLevel:boolean):StudyLevel|'all'{
 return query.trim()&&!explicitLevel?'all':level;
}
