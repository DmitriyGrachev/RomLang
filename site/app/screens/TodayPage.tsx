'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { ContentLoadError } from '../../lib/course/content-client.ts';
import { russianCount } from '../../lib/course/curriculum.ts';
import { isLessonShortcut } from '../../lib/course/ds-keyboard.ts';
import { loadTodayContent, todayQueue } from '../../lib/course/view-data/today-content.ts';
import { todayViewData, type TodayData } from '../../lib/course/view-data/today.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';
import { ProgressSegments } from '../ds/ProgressSegments.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { SayButton } from '../ds/SayButton.tsx';
import '../ds/tokens.css';
import './today.css';

export function TodayPageContent({ data, navigate }: { data: TodayData; navigate: Navigate }) {
  const { next, done, firstLesson, plan, minutes } = data;
  const startId = done ? undefined : next?.destination.id;
  const canReview = done || (!firstLesson && !plan[0].done);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isLessonShortcut(event) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable], [role="button"]')) return;
      if (event.key === 'Enter' && startId) {
        event.preventDefault();
        navigate('learn', startId);
      } else if (event.key.toLowerCase() === 'r' && canReview) {
        event.preventDefault();
        navigate('review');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canReview, navigate, startId]);

  return (
    <section className="rl-ds rl-today" aria-labelledby="rl-today-title">
      <header className="rl-today-heading">
        <time dateTime={data.date}>{data.dateLabel}</time>
        <h1 id="rl-today-title">Сегодня</h1>
      </header>
      <div className="rl-today-layout">
        <div className="rl-today-main">
          {done ? (
            <Panel className="rl-today-next">
              <h2>План на сегодня выполнен</h2>
              <Button aria-keyshortcuts="R" onClick={() => navigate('review')}>Повторить заранее <kbd>R</kbd></Button>
            </Panel>
          ) : next ? (
            <Panel className="rl-today-next">
              {firstLesson ? <h2>Начните с первого урока</h2> : <>
                <p className="rl-today-context">{next.context}</p>
                <ProgressSegments steps={next.steps} label="Прогресс раздела" />
                <h2>{next.title.split(/(\p{Script=Latin}+(?:[ ,/'-]+\p{Script=Latin}+)*)/u).map((part, index) =>
                  index % 2 ? <RomanianText key={index}>{part}</RomanianText> : part,
                )}</h2>
                <p className="rl-today-goal">{next.goal}</p>
                {next.example && <div className="rl-today-example">
                  <div><RomanianText>{next.example.ro}</RomanianText> <SayButton text={next.example.ro} label="Послушать пример" /></div>
                  <p>{next.example.ru}</p>
                </div>}
              </>}
              <Button variant="primary" aria-keyshortcuts="Enter" onClick={() => navigate('learn', next.destination.id)}>
                {next.action} <kbd>Enter</kbd>
              </Button>
            </Panel>
          ) : null}
          {!firstLesson && <Panel>
            <div className="rl-today-plan-heading">
              <h2 id="rl-today-plan">План на сегодня</h2>
              <span className="rl-ds-number">≈ {minutes} мин</span>
            </div>
            <ol className="rl-today-plan" role="list" aria-labelledby="rl-today-plan">
              {plan.map((item, index) => (
                <li key={item.destination.page}>
                  <span className="rl-today-check rl-ds-number" data-done={item.done} aria-hidden="true">
                    {item.done ? <Check size={15} /> : index + 1}
                  </span>
                  <div>
                    <span className="rl-ds-visually-hidden">{index + 1}. {item.done ? 'Выполнено. ' : ''}</span>
                    <strong>{item.title}</strong>
                    {item.detail && <p>{item.detail}</p>}
                  </div>
                  {!item.done && item.destination.page !== 'learn' && (
                    <Button
                      aria-label={item.title}
                      aria-keyshortcuts={item.destination.page === 'review' ? 'R' : undefined}
                      onClick={() => navigate(item.destination.page, item.destination.id)}
                    >
                      {item.destination.page === 'review' ? <>Начать <kbd>R</kbd></> : 'Открыть'}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </Panel>}
        </div>

        <aside className="rl-today-side" aria-label="Учебный прогресс">
          <section>
            <h2 id="rl-today-goal">Цель дня</h2>
            <p><strong className="rl-ds-number">{data.minutesDone}/{minutes}</strong> мин</p>
            <progress aria-labelledby="rl-today-goal" max={minutes || 1} value={done && !minutes ? 1 : data.minutesDone} />
          </section>
          <section>
            <h2>Серия</h2>
            <p><strong>{russianCount(data.streak, ['день', 'дня', 'дней'])}</strong></p>
            <ol className="rl-today-week" role="list" aria-label="Дни с практикой на этой неделе">
              {data.weekdays.map(day => (
                <li key={day.date} data-active={day.active}>
                  <time dateTime={day.date} aria-current={day.current ? 'date' : undefined}>
                    {day.label}<span className="rl-ds-visually-hidden">{day.active ? ' · была практика' : ' · без практики'}</span>
                  </time>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h2>До B2</h2>
            <p><strong className="rl-ds-number">{data.completed} из {data.chapterTotal}</strong> глав</p>
            {!firstLesson && <Button onClick={() => navigate('course')}>Весь путь <ArrowRight size={15} aria-hidden="true" /></Button>}
          </section>
        </aside>
      </div>
    </section>
  );
}

type LoadResult = { content: Awaited<ReturnType<typeof loadTodayContent>> } | { error: unknown };

export default function TodayPage({ learning, navigate }: { learning: Learning; navigate: Navigate }) {
  const { snapshot, accountScope, derived, watermark, status } = learning;
  const history = snapshot.study;
  const ready = status !== 'loading';
  const [now, setNow] = useState(() => new Date());
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState<{ history: typeof history; scope: typeof accountScope; retry: number; data: LoadResult }>();

  useEffect(() => {
    let active = true;
    if (ready) {
      const save = (data: LoadResult) => {
        if (active) setResult({ history, scope: accountScope, retry, data });
      };
      void loadTodayContent(history, accountScope).then(content => save({ content }), error => save({ error }));
    }
    return () => { active = false; };
  }, [history, accountScope, retry, ready]);

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);

  const loaded = result?.history === history && result.scope === accountScope && result.retry === retry ? result.data : undefined;
  const data = useMemo(() => {
    if (!loaded || !('content' in loaded)) return;
    const { content } = loaded;
    return todayViewData({
      ...content, snapshot, now,
      queue: todayQueue(content, snapshot, now, accountScope),
      daily: derived ? { derived, watermark: watermark ?? null } : undefined,
    });
  }, [loaded, snapshot, now, accountScope, derived, watermark]);
  if (data) return <TodayPageContent data={data} navigate={navigate} />;

  return (
    <section className="rl-ds rl-today" aria-labelledby="rl-today-title">
      <header className="rl-today-heading"><h1 id="rl-today-title">Сегодня</h1></header>
      {loaded && 'error' in loaded ? <Panel className="rl-today-next">
        <p role="alert">{loaded.error instanceof ContentLoadError && loaded.error.kind === 'network'
          ? 'Не удалось загрузить материалы. Проверьте подключение.'
          : 'Не удалось загрузить материалы курса.'}</p>
        <Button onClick={() => setRetry(value => value + 1)}>Повторить загрузку</Button>
      </Panel> : <p role="status">Загружаем план на сегодня…</p>}
    </section>
  );
}
