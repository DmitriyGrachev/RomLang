'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Star } from 'lucide-react';
import type { ActiveStudySession } from '../../lib/course/active-study-session.ts';
import { ContentLoadError } from '../../lib/course/content-client.ts';
import { backupReminderDue, browserLocalStorage, readLastBackup } from '../../lib/course/backup.ts';
import { russianCount } from '../../lib/course/curriculum.ts';
import { isLessonShortcut } from '../../lib/course/ds-keyboard.ts';
import { DAILY_MINUTES } from '../../lib/course/daily-study.ts';
import { planSkips, readingStorage, skipPlanStep } from '../../lib/course/reading-place.ts';
import { subscribeTodayContent, type TodayLoadResult } from '../../lib/course/view-data/today-content.ts';
import { hasBackupProgress, minutesLabel, todayViewData, type TodayData } from '../../lib/course/view-data/today.ts';
import type { VocabularyWord } from '../../lib/course/view-data/today-visuals.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';
import { SayButton } from '../ds/SayButton.tsx';
import { QuickReview, type QuickSource } from './today/QuickReview.tsx';
import '../ds/tokens.css';
import './today/plan.css';

type Preferences = Pick<TodayData['speaking'], 'minutes' | 'route'>;

export function TodayPageContent({ data, navigate, retryReview, backupReminder, vocabulary, source, save, skip }: {
  data: TodayData;
  navigate: Navigate;
  retryReview?: () => void;
  backupReminder?: boolean;
  vocabulary?: readonly VocabularyWord[];
  source?: QuickSource;
  save?: (value: Preferences) => void;
  skip?: (id: string) => void;
}) {
  const { speaking: plan, awaitingResults } = data;
  const { steps, minutes, route, elapsed, skipId, nextId } = plan;
  const active = steps.findIndex(step => !step.done);
  const primary = useRef<HTMLButtonElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const [quick, setQuick] = useState<QuickSource>();
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<Preferences>({ minutes, route });
  useEffect(() => {
    if (editing) settings.current?.showModal();
  }, [editing]);
  const samples = data.samples.length ? data.samples : vocabulary ?? plan.examples;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isLessonShortcut(event) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable], [role="button"]')) return;
      if (event.key === 'Enter' && primary.current) {
        event.preventDefault();
        primary.current.click();
      } else if (event.key.toLowerCase() === 'r' && !awaitingResults && steps.some(s => s.page === 'review' && !s.done)) {
        event.preventDefault();
        navigate('review');
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [awaitingResults, steps, navigate]);

  return <section className="rl-ds rl-day" aria-labelledby="rl-day-title">
    <div className="rl-day-card">
      <h1 className="rl-day-label" id="rl-day-title">План на сегодня · {minutesLabel(minutes)}</h1>
      {awaitingResults ? <p role="status">Ждём подтверждения сохранения. План обновится после ответа сервера.</p> : <>
        <ol className="rl-day-steps" role="list">
          {steps.map((step, i) => <li key={[step.page, step.id, i].join()} className={active === i ? 'rl-day-now' : undefined}
            aria-current={active === i ? 'step' : undefined} data-done={step.done}>
            {active === i ? <>
              <p className="rl-day-label">{step.label}{step.minutes > 0 && ' · ' + minutesLabel(step.minutes)}</p>
              <h2>{step.title}</h2>
              <p>{step.description}</p>
              <div className="rl-day-go">
                <button className="rl-day-primary" ref={primary} aria-keyshortcuts="Enter"
                  onClick={() => navigate(step.page, step.id)}>{step.action} <kbd aria-hidden="true">Enter</kbd></button>
              </div>
            </> : <>
              <span className="rl-day-number" aria-hidden="true">{step.done ? <Check /> : i + 1}</span>
              <strong>{step.title}</strong>
              <span>{step.done ? step.note ?? 'сделано' : minutesLabel(step.minutes)}</span>
            </>}
          </li>)}
        </ol>
        <div className="rl-day-foot">
          {skipId && <button className="rl-day-link" onClick={() => {
            skip?.(skipId);
            if (!plan.showTopicAfterSkip && nextId) navigate('learn', nextId);
          }}>{plan.showTopicAfterSkip ? 'Пропустить разговор' : nextId ? 'Сразу к уроку' : 'Пропустить'}</button>}
          {source && (plan.examples.length > 0 || plan.vocabularyId || plan.wordIds.length > 0 || source.snapshot.savedWords.length > 0) && <button className="rl-day-link" onClick={() => setQuick(source)}>Есть только 3 минуты</button>}
          <button className="rl-day-link" onClick={() => navigate('course')}>Выбрать другой урок</button>
        </div>
      </>}
      {retryReview && <p role="status">Не удалось загрузить повторение. <button className="rl-day-link"
        onClick={retryReview}>Попробовать ещё раз</button></p>}
      {backupReminder && <button className="rl-day-link" onClick={() => navigate('progress')}>Сделать резервную копию прогресса</button>}
    </div>
    <aside aria-label="Учебный прогресс">
      {(samples.length > 0 || data.phrases > 0) && <div className="rl-day-card">
        <h2 className="rl-day-label">{data.phrases ? 'Уже умеешь сказать' : 'Послушай и повтори'}</h2>
        {data.phrases > 0 && <p className="rl-day-count">{russianCount(data.phrases, ['фраза', 'фразы', 'фраз'])}</p>}
        {data.phrases > 0 && !data.samples.length && samples.length > 0 && <p>Попробуй ещё</p>}
        <ul>{samples.slice(0, 2).map(({ ro, ru }, i) => <li className="rl-day-phrase" key={i}>
          <SayButton text={ro} label={'Послушать «' + ro + '»'} />
          <span><span lang="ro">{ro}</span><small>{ru}</small></span>
        </li>)}</ul>
      </div>}
      <div className="rl-day-card">
        <h2 className="rl-day-label">{data.streak > 1 && data.activityKnown
          ? russianCount(data.streak, ['день', 'дня', 'дней']) + ' подряд' : 'На этой неделе'}</h2>
        <div className="rl-day-week">{data.weekdays.map(day => <span key={day.date}
          aria-current={day.current ? 'date' : undefined} data-active={day.active}>
          <Star aria-hidden="true" />{day.label}
          {day.active && <span className="rl-ds-visually-hidden"> — день занятий</span>}
        </span>)}</div>
        {!awaitingResults && elapsed > 0 && <p role="status">{elapsed >= minutes
          ? 'Сегодня ' + minutesLabel(elapsed) + ' · План выполнен' : 'Сегодня ' + elapsed + ' из ' + minutes + ' минут'}</p>}
        <div className="rl-day-goal">
          <span>{minutesLabel(minutes)} в день · {route === 'fast' ? 'Быстрый путь' : 'Весь курс'}</span>
          {save && <button className="rl-day-link" onClick={() => {
            setChoice({ minutes, route });
            setEditing(true);
          }}>Изменить</button>}
        </div>
      </div>
    </aside>
    {save && editing && <dialog onClose={() => setEditing(false)} ref={settings} className="rl-day-modal" aria-labelledby="rl-day-settings">
      <h2 id="rl-day-settings">Сколько минут в день?</h2>
      <div role="group" aria-label="Минут в день">{DAILY_MINUTES.map(value =>
        <button key={value} aria-pressed={choice.minutes === value}
          onClick={() => setChoice({ ...choice, minutes: value })}>{value}</button>)}</div>
      <div role="group" aria-label="Порядок уроков">{(['fast', 'full'] as const).map(value =>
        <button key={value} aria-pressed={choice.route === value}
          onClick={() => setChoice({ ...choice, route: value })}>{value === 'fast' ? 'Быстрый путь' : 'Весь курс'}</button>)}</div>
      <p>{choice.route === 'fast' ? 'Сначала 41 урок для разговора, потом остальные.' : 'Все уроки идут по порядку.'}</p>
      <button className="rl-day-primary" onClick={() => {
        settings.current?.close();
        if (choice.minutes !== minutes || choice.route !== route) save(choice);
      }}>Сохранить</button>
      <button className="rl-day-link" onClick={() => settings.current?.close()}>Отмена</button>
    </dialog>}
    {quick && <QuickReview source={quick} close={() => setQuick(undefined)} />}
  </section>;
}

function scheduleTodayReview(nextDue: number, update: () => void) {
  if (!Number.isFinite(nextDue)) return;
  const delay = Math.min(2_147_483_647, Math.max(0, nextDue - Date.now()));
  const timer = setTimeout(update, delay);
  return () => clearTimeout(timer);
}

export default function TodayPage({ learning, navigate, sessionMemory }: {
  learning: Learning;
  navigate: Navigate;
  sessionMemory: ActiveStudySession;
}) {
  const { snapshot, accountScope, derived, watermark, status, pendingEventIds, pendingWorkbook } = learning;
  const ready = status !== 'loading';
  const [now, setNow] = useState(() => new Date());
  const [retry, setRetry] = useState(0);
  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [result, setResult] = useState<{
    snapshot: typeof snapshot; scope: typeof accountScope;
    retry: number; data: TodayLoadResult | undefined;
  }>();

  useEffect(() => {
    if (!ready) return;
    return subscribeTodayContent(
      { snapshot, accountScope, sessionMemory, storage: readingStorage() },
      data => {
        setNow(new Date());
        setResult({ snapshot, scope: accountScope, retry, data });
      },
    );
  }, [snapshot, accountScope, retry, ready, sessionMemory, reviewRefresh]);

  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);

  const loaded = ready && result?.snapshot === snapshot && result.scope === accountScope
    && result.retry === retry ? result.data : undefined;
  const [localSkip, setLocalSkip] = useState<{ scope: typeof accountScope; ids: Set<string> }>();
  const data = useMemo(() => {
    if (!loaded || !('content' in loaded)) return;
    const skipped = planSkips(accountScope, browserLocalStorage());
    if (localSkip?.scope === accountScope) localSkip.ids.forEach(id => skipped.add(id));
    return todayViewData({
      skipped, accountScope, status,
      content: loaded.content, snapshot, now, pendingEventIds, pendingWorkbook,
      daily: derived ? { derived, watermark: watermark ?? null } : undefined,
    });
  }, [loaded, snapshot, now, derived, watermark, pendingEventIds, pendingWorkbook, accountScope, status, localSkip]);
  const [lastBackup, setLastBackup] = useState<number | null | undefined>(undefined);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the per-browser backup date after hydration so the server render matches.
  useEffect(() => setLastBackup(readLastBackup(browserLocalStorage(), accountScope)), [accountScope]);
  const backupReminder = backupReminderDue({
    accountScope, hasProgress: hasBackupProgress(snapshot, watermark), last: lastBackup ?? null, now: now.getTime(),
  }) && lastBackup !== undefined;
  const nextReviewDue = data?.nextReviewDue ?? Infinity;
  useEffect(() => scheduleTodayReview(nextReviewDue, () => {
    setNow(new Date());
    setReviewRefresh(value => value + 1);
  }), [nextReviewDue, loaded]);
  if (data && loaded && 'content' in loaded) {
    return <TodayPageContent key={accountScope ?? 'guest'} data={data} navigate={navigate}
      retryReview={loaded.retryReview} backupReminder={backupReminder}
      source={{ plan: data.speaking, index: loaded.content.index, snapshot }}
      save={({ minutes, route }) => learning.send('preference', { ...snapshot.preferences, dailyMinutes: minutes, route })}
      skip={id => {
        const ids = skipPlanStep(accountScope, id, browserLocalStorage());
        if (localSkip?.scope === accountScope) localSkip.ids.forEach(item => ids.add(item));
        setLocalSkip({ scope: accountScope, ids });
      }} />;
  }

  return (
    <section className="rl-ds rl-day-loading" aria-labelledby="rl-today-title">
      <header className="rl-day-heading"><h1 id="rl-today-title">Сегодня</h1></header>
      {loaded && 'error' in loaded ? <Panel className="rl-day-card">
        <p role="alert">{loaded.error instanceof ContentLoadError && loaded.error.kind === 'network'
          ? 'Не удалось загрузить материалы. Проверь подключение.'
          : 'Не удалось загрузить материалы курса.'}</p>
        <Button onClick={() => setRetry(value => value + 1)}>Повторить загрузку</Button>
      </Panel> : <p role="status">Загружаем план на сегодня…</p>}
    </section>
  );
}
