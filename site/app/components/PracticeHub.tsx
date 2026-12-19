'use client';
import { useState } from 'react';
import { ArrowRight, BookOpen, ChevronRight, Languages, NotebookPen, RotateCcw, WholeWord } from 'lucide-react';
import { deepChapters, deepChapterMap } from '../../lib/course/deep';
import { studyContinuation, dueStudyChapters, dailyStudyTarget } from '../../lib/course/daily-study';
import { chapterLearningState, resumableStudySession } from '../../lib/course/study-navigation';
import {
  readStoredStudySession, selectStudyMistakes, studySessionReport, studySessionStep,
} from '../../lib/course/study-session';
import type { ActiveStudySession } from '../../lib/course/active-study-session';
import type { Learning } from './useLearning';
import type { Navigate } from './CourseApp';
import '../screens/practice-hub.css';

const skills = [
  { page: 'endings', title: 'Окончания и артикли', detail: 'Выбери нужную форму слова.', Icon: WholeWord },
  { page: 'contexts', title: 'Румынский в жизни', detail: 'Разбери диалоги и короткие тексты.', Icon: BookOpen },
  { page: 'writing', title: 'Письмо', detail: 'Напиши предложение или целый текст.', Icon: NotebookPen },
  { page: 'cards', title: 'Мои слова', detail: 'Вспомни перевод и напиши слово.', Icon: Languages },
];

const more = [
  ['diagnostic', 'Узнать свой уровень'],
  ['portfolio', 'Письменные работы и разбор'],
  ['readings', 'Чтение по темам'],
  ['speaking', 'Речь'],
  ['listening', 'На слух'],
  ['exam-lab', 'Подготовка к B2'],
  ['clinic', 'Работа над ошибками по темам'],
];

type Props = { learning: Learning; navigate: Navigate; sessionMemory: ActiveStudySession };

export default function PracticeHub({ learning, navigate, sessionMemory }: Props) {
  const { snapshot, accountScope } = learning;
  const history = snapshot.study;
  const [remembered] = useState(() => {
    const active = resumableStudySession(sessionMemory.read(), accountScope);
    if (active) return active;
    try {
      return readStoredStudySession(window.sessionStorage, accountScope, history);
    } catch {
      return null;
    }
  });
  const saved = resumableStudySession(remembered, accountScope);
  const savedStep = saved && studySessionStep(saved);
  const savedChapter = saved && (deepChapterMap.get(saved.route.source)
    ?? deepChapterMap.get(savedStep?.item.chapterId ?? saved.items[0]?.chapterId));
  const chapter = savedChapter ?? studyContinuation(deepChapters, history)?.chapter ?? deepChapters[0];
  const state = chapterLearningState(chapter, history);
  const due = dueStudyChapters(deepChapters, history);
  const target = dailyStudyTarget(snapshot.preferences);
  const reviewingMistakes = saved?.route.source === 'mistakes';
  const mistakes = !reviewingMistakes && selectStudyMistakes(history, deepChapters).length > 0;
  const report = saved && studySessionReport(saved);
  const description = saved && report
    ? saved.phase === 'repair' ? `Осталось разобрать заданий — ${report.repairRemaining}.`
      : `Готово ${report.answered} из ${report.total}. Продолжи с текущего задания.`
    : state.independent ? 'Проверка пройдена. Вспомни правило и попробуй ещё раз.'
    : state.practiceComplete ? 'Практика позади. Попробуй ответить без подсказок.'
    : 'После каждого ответа ты увидишь разбор.';
  const label = saved ? (reviewingMistakes ? 'Продолжить разбор' : 'Продолжить занятие')
    : state.independent ? 'Повторить тему' : state.practiceComplete ? 'Проверить себя' : 'Начать практику';

  function continuePractice() {
    if (saved) return navigate('session', saved.route.id);
    if (state.independent) return navigate('deep-practice', chapter.id + '~retention');
    if (state.practiceComplete) return navigate('deep-practice', chapter.id + '~control');
    navigate('session', chapter.id + '~' + target);
  }

  return (
    <section className="rl-ds rl-practice">
      <h1>Практика</h1>
      <section className="rl-practice-now">
        <p>{saved ? 'Незавершённое занятие' : 'Текущая тема'} · {chapter.level}</p>
        <h2>{reviewingMistakes ? 'Разбор ошибок' : chapter.title}</h2>
        <p>{description}</p>
        <div className="rl-practice-actions">
          <button type="button" className="rl-practice-primary" onClick={continuePractice}>
            {label}<ArrowRight size={18} aria-hidden />
          </button>
          <button type="button" className="rl-practice-link" onClick={() => navigate('deep', chapter.id + '~study')}>
            {saved ? 'Правило текущего задания' : 'Сначала прочитать правило'}
          </button>
        </div>
      </section>

      {(mistakes || due.length > 0) && (
        <section>
          <h2>Пора повторить</h2>
          {mistakes && (
            <button type="button" className="rl-practice-row" onClick={() => navigate('session', 'mistakes~' + target)}>
              <span><RotateCcw size={20} aria-hidden /></span><strong>Работа над ошибками</strong><ChevronRight aria-hidden />
            </button>
          )}
          {due.slice(0, 6).map(({ chapter: topic, mode }) => (
            <button type="button" className="rl-practice-row" key={topic.id}
              onClick={() => navigate('deep-practice', topic.id + '~' + mode)}>
              <span>{topic.level}</span>
              <span>
                <strong>{topic.title}</strong>
                <small>{mode === 'retention' ? 'Проверка через несколько дней'
                  : mode === 'control' ? 'Проверить себя' : 'Повторить задания'}</small>
              </span>
              <ChevronRight aria-hidden />
            </button>
          ))}
        </section>
      )}

      <section>
        <h2>Выбрать навык</h2>
        {skills.map(({ page, title, detail, Icon }) => (
          <button type="button" className="rl-practice-row" key={page} onClick={() => navigate(page)}>
            <span><Icon size={22} aria-hidden /></span>
            <span><strong>{title}</strong><small>{detail}</small></span>
            <ChevronRight aria-hidden />
          </button>
        ))}
      </section>
      <details>
        <summary>Другие занятия и проверка уровня</summary>
        {more.map(([page, title]) => (
          <button type="button" className="rl-practice-link" key={page}
            onClick={() => navigate(page, page === 'speaking' || page === 'listening' ? chapter.id : undefined)}>
            {title}<ArrowRight size={16} aria-hidden />
          </button>
        ))}
      </details>
    </section>
  );
}
