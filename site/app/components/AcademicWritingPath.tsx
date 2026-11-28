import {universityWorkshops} from '../../lib/course/academy';
import type {Navigate} from './CourseApp';

export default function AcademicWritingPath({navigate}:{navigate:Navigate}) {
  return <section aria-label="Университетское письмо" className="university-path">
    <h2>Университетское письмо</h2>
    <p>От ответа по расписанию до обзора двух работ. У каждого задания есть источники, образец с разбором и новая ситуация для самостоятельной проверки.</p>
    <ol>{universityWorkshops.map(task=><li key={task.id}>
      <button type="button" onClick={()=>navigate('writing',task.id)}><small>{task.level}</small><span>{task.title}</span></button>
    </li>)}</ol>
  </section>;
}
