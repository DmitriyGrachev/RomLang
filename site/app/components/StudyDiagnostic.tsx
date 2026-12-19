'use client';
import {requiredPath} from '../../lib/course/learner-path';
import {ArrowRight,RotateCcw} from 'lucide-react';
import {deepChapters} from '../../lib/course/deep';
import {studyContinuation} from '../../lib/course/daily-study';
import {nextStudyReview,studyReviewMode} from '../../lib/course/deep-engine';
import type {Learning} from './useLearning';
import type {Navigate} from './CourseApp';
export function StudyTraining({learning,navigate}:{learning:Learning;navigate:Navigate}){
 const chapter=studyContinuation(deepChapters,learning.snapshot.study)?.chapter??deepChapters[0];
 // eslint-disable-next-line react-hooks/purity -- Check due reviews against the current time on each render.
 const reviews=requiredPath(deepChapters).map(c=>({chapter:c,due:nextStudyReview(c.id,learning.snapshot.study,c)})).filter(x=>x.due).sort((a,b)=>a.due!.localeCompare(b.due!));const due=reviews.filter(x=>Date.parse(x.due!)<=Date.now());
 return <section className="deep-page"><p className="study-context">Разные способы применить язык</p><h1>Практика с понятной целью</h1><p className="deep-lead">Продолжи последнюю тему или выбери навык. Проверяй не только знакомые формы, но и способность ответить в новом контексте.</p><div className="deep-training-grid">{[
 ['session','Короткое занятие','Десять заданий, объяснение и один круг работы над ошибками',chapter.id+'~10'],
 ['session','Мои ошибки','Вернуться к трудным заданиям из уже знакомых тем','mistakes~10'],
 ['endings','Карточки окончаний и артиклей','Потренируй спряжение в настоящем времени и употребление артиклей',''],
 ['deep-practice','Самостоятельно построить фразу','Задания, объяснение ошибок и отдельный контроль',chapter.id],
 ['listening','Понять на слух','Учебная озвучка, вопросы и записи носителей',chapter.id],
 ['speaking','Сказать своими словами','Запись ответа, вопросы партнёра и разбор',chapter.id],
 ['contexts','Язык для жизни','Магазин, кафе, тренажёрный зал и другие ситуации с переводом',''],
 ['portfolio','Написать связный текст','Версии, критерии и новая задача после правки',''],
 ['diagnostic','Найти точку входа','Короткая проверка предпосылок по выбранному уровню',''],
 ['exam-lab','Проверить подготовку к B2','Чтение, язык и письмо с отдельными результатами',''],
 ].map(([page,title,description,id])=><button key={page+id} onClick={()=>navigate(page,id||undefined)}><strong>{title}</strong><span>{description}</span><ArrowRight size={20}/></button>)}</div><h2>Вернуться спустя время</h2><p>Сначала попробуй вспомнить самостоятельно. Если понадобилось объяснение, отметь помощь и возвращайся к новому контексту позже.</p>{due.length?<ol className="deep-chapter-list">{due.slice(0,12).map(x=><li key={x.chapter.id}><RotateCcw size={20}/><div><button className="deep-chapter-title" onClick={()=>navigate('deep-practice',x.chapter.id+'~'+studyReviewMode(x.chapter.id,learning.snapshot.study,Date.now(),x.chapter))}>{x.chapter.title}</button><p>{x.chapter.level} · пора повторить</p></div><button className="deep-open" aria-label={'Повторить '+x.chapter.title} onClick={()=>navigate('deep-practice',x.chapter.id+'~'+studyReviewMode(x.chapter.id,learning.snapshot.study,Date.now(),x.chapter))}><ArrowRight size={17}/></button></li>)}</ol>:<p className="deep-notice">{reviews[0]?`Следующее возвращение: ${new Date(reviews[0].due!).toLocaleDateString('ru-RU')} — ${reviews[0].chapter.title}.`:'После самостоятельных ответов здесь появится очередь повторения.'}</p>}<div className="button-row"><button className="button outline" onClick={()=>navigate('cards')}>Повторить слова</button><button className="button outline" onClick={()=>navigate('readings')}>Читать тексты по темам</button><button className="button outline" onClick={()=>navigate('life')}>Практика в Бухаресте</button></div></section>
}

export { DiagnosticPage as StudyDiagnostic } from '../screens/DiagnosticPage.tsx';
