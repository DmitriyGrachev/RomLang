'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { chapterCode } from '../../lib/course/exercise-visibility.ts';
import { plainTask } from '../../lib/course/plain-task.ts';
import { requiredPath } from '../../lib/course/learner-path.ts';
import { controlSeries } from '../../lib/course/deep-progress.ts';
import { orderedOptions } from '../../lib/course/exercise-order.ts';
import { deepChapters, studyLevels } from '../../lib/course/deep.ts';
import type { DeepChapter, DeepExercise, StudyLevel } from '../../lib/course/deep-types';
import type { Learning } from '../components/useLearning';
import type { Navigate } from '../components/CourseApp';
import './diagnostic.css';

type Props = { learning: Learning; navigate: Navigate; levelId?: string; id?: string };
type Question = { chapter: DeepChapter; exercise: DeepExercise };
type Result = { chapter: DeepChapter; correct: boolean; familiar: boolean; assisted: boolean };

export function DiagnosticPage({ learning, navigate, levelId, id }: Props) {
  const [level, setLevel] = useState<StudyLevel>(() =>
    studyLevels.find(value => value === (levelId ?? id)) ?? 'A0'
  );
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [answers, setAnswers] = useState<Result[]>([]);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  const index = answers.length;
  const item = questions?.[index];

  useEffect(() => {
    heading.current?.focus();
  }, [questions, index]);

  function start() {
    const seed = Date.now().toString();
    const chapters = requiredPath(deepChapters).filter(c => c.level === level);
    const stride = Math.max(1, Math.floor(chapters.length / 8));
    const chosen = chapters.filter((_, i) => i % stride === 0).slice(0, 8);
    const pool = chosen.flatMap(chapter => {
      const exercise = controlSeries(chapter, learning.snapshot.study).find(e => e.kind !== 'explain' && !e.audio);
      if (!exercise) return [];
      return [{
        chapter,
        exercise: exercise.choices
          ? { ...exercise, choices: orderedOptions(exercise.choices, seed + exercise.id) }
          : exercise,
      }];
    });
    if (!pool.length) {
      setError('Для этого уровня пока нет заданий. Выбери другой уровень или открой урок.');
      return;
    }
    setQuestions(pool);
    setAnswers([]);
    setAnswer('');
    setError('');
  }

  function next() {
    if (!item || !answer.trim()) return;
    try {
      const { payload } = learning.send('study', {
        chapterId: item.chapter.id,
        action: 'attempt',
        exerciseId: item.exercise.id,
        answer,
        assisted: false,
      });
      setAnswers(previous => [...previous, {
        chapter: item.chapter,
        correct: payload.status === 'correct',
        familiar: payload.novel !== true,
        assisted: payload.assisted === true,
      }]);
      setAnswer('');
      setError('');
    } catch (reason) {
      setError(reason instanceof Error && reason.message || 'Не удалось сохранить ответ. Попробуй ещё раз.');
    }
  }

  const route = () => navigate('route', level);
  const alert = error && <p role="alert">{error}</p>;
  const arrow = <ArrowRight size={18} aria-hidden="true" />;

  if (!questions) return (
    <section className="rl-diagnostic">
      <h1 ref={heading} tabIndex={-1}>Узнать свой уровень</h1>
      <div className="rl-diag-card">
        <p>Ответь на несколько вопросов без подсказок. Их будет не больше восьми. В конце увидишь, какие темы стоит повторить.</p>
        <label>Какой уровень попробуешь?
          <select value={level} onChange={event => {
            setLevel(event.target.value as StudyLevel);
            setError('');
          }}>
            {studyLevels.map(value => (
              <option key={value} value={value}>{value === 'A0' ? 'A0 · С нуля, первые фразы' : value}</option>
            ))}
          </select>
        </label>
        <p className="rl-diag-note">Это ориентир для выбора урока. Проверка не присваивает уровень CEFR.</p>
        {alert}
      </div>
      <div className="rl-diag-actions">
        <button className="rl-diag-primary" onClick={start}>Начать проверку {arrow}</button>
        <button className="rl-diag-link" onClick={route}>Выбрать тему самому</button>
      </div>
    </section>
  );

  if (!item) {
    const gaps = answers.filter(a => !a.correct);
    const independent = answers.filter(a => a.correct && !a.familiar && !a.assisted);
    const familiar = answers.filter(a => a.familiar);
    const first = gaps[0]?.chapter;
    return (
      <section className="rl-diagnostic">
        <p className="rl-diag-note">Проверка {level} завершена</p>
        <h1 ref={heading} tabIndex={-1}>Верно {answers.length - gaps.length} из {answers.length}</h1>
        <div className="rl-diag-card">
          <p>Новых заданий решено без помощи — {independent.length}. Знакомых заданий — {familiar.length}.</p>
          {first ? <>
            <h2>Что стоит повторить</h2>
            <ol>
              {gaps.map(({ chapter }) => (
                <li key={chapter.id}>
                  <button className="rl-diag-link" onClick={() => navigate('deep', chapter.id)}>
                    {chapterCode(chapter)} · {chapter.title}
                  </button>
                </li>
              ))}
            </ol>
          </> : <p>Все ответы верны. Продолжай занятия на уровне {level} или попробуй другой уровень.</p>}
          <p className="rl-diag-note">Ответы сохранены в истории уроков. Речь, письмо, чтение и понимание на слух стоит проверить отдельно.</p>
        </div>
        <div className="rl-diag-actions">
          {first && <button className="rl-diag-primary" onClick={() => navigate('deep', first.id)}>
            Повторить {chapterCode(first)} {arrow}
          </button>}
          <button className={first ? 'rl-diag-link' : 'rl-diag-primary'} onClick={route}>
            К урокам {level} {!first && arrow}
          </button>
          <button className="rl-diag-link" onClick={() => setQuestions(null)}>Выбрать другой уровень</button>
        </div>
      </section>
    );
  }

  const { chapter, exercise } = item;
  const shown = plainTask(exercise);
  const position = `Задание ${index + 1} из ${questions.length}`;
  return (
    <section className="rl-diagnostic rl-diag-task">
      <div className="rl-diag-top">
        <button aria-label="Закрыть проверку и выбрать тему" onClick={route}><X aria-hidden="true" /></button>
        <div className="rl-diag-bar" aria-hidden="true">
          {questions.map(({ exercise: step }, i) => (
            <i key={step.id} data-step={i < index ? 'done' : i === index ? 'current' : 'next'} />
          ))}
        </div>
        <span>{index + 1} / {questions.length}</span>
        <span>{chapterCode(chapter)}</span>
      </div>
      <h1 className="sr-only" ref={heading} tabIndex={-1}>Проверка {level}. {position}</h1>
      {shown.context && <blockquote lang="ro">{shown.context}</blockquote>}
      <h2 id="rl-diag-prompt">{shown.prompt}</h2>
      <form key={exercise.id} onSubmit={event => { event.preventDefault(); next(); }}>
        {exercise.kind === 'choice' ? (
          <fieldset aria-describedby="rl-diag-prompt">
            <legend className="sr-only">Выбери ответ</legend>
            {exercise.choices?.map(value => (
              <label key={value}>
                <input type="radio" name="diagnostic" value={value} checked={answer === value}
                  onChange={() => setAnswer(value)} />
                <span lang="ro">{value}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <label>Ответ на румынском
            <textarea lang="ro" rows={3} value={answer} onChange={event => setAnswer(event.target.value)}
              aria-describedby="rl-diag-prompt" autoComplete="off" autoCapitalize="off" spellCheck={false} />
          </label>
        )}
        {alert}
        <div className="rl-diag-footer">
          <button type="button" className="rl-diag-link" onClick={route}>Выбрать тему</button>
          <button type="submit" className="rl-diag-primary" disabled={!answer.trim()}>
            {index + 1 === questions.length ? 'Показать итог' : 'Дальше'} {arrow}
          </button>
        </div>
      </form>
    </section>
  );
}
