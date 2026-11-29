import type {CourseSituationSuggestion} from '../../lib/course/course-search';
import type {Navigate} from './CourseApp';

export default function CourseSearchSuggestions({items,navigate}:{items:CourseSituationSuggestion[];navigate:Navigate}){
 if(!items.length)return null;
 return <section className="course-search-suggestions" aria-label="Подходящая жизненная ситуация">
  {items.map(item=><article key={item.id}>
   <p>{item.level} · Жизненная ситуация</p>
   <h2><button onClick={()=>navigate(item.page,item.id)}>{item.title}</button></h2>
   <p>{item.description}</p>
   <button className="course-search-open" onClick={()=>navigate(item.page,item.id)}>Открыть ситуацию</button>
  </article>)}
 </section>;
}
