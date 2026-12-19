'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import type { ActiveStudySession } from '../../lib/course/active-study-session.ts';
import { ContentLoadError } from '../../lib/course/content-client.ts';
import { backupReminderDue, browserLocalStorage, readLastBackup } from '../../lib/course/backup.ts';
import { russianCount } from '../../lib/course/curriculum.ts';
import { isLessonShortcut } from '../../lib/course/ds-keyboard.ts';
import { readingStorage } from '../../lib/course/reading-place.ts';
import { loadVocabulary, subscribeTodayContent, vocabularySourceIds, type TodayLoadResult } from '../../lib/course/view-data/today-content.ts';
import { todayViewData, type TodayData } from '../../lib/course/view-data/today.ts';
import { altitudeShare, planSegments, wordsOfDay, type VocabularyWord } from '../../lib/course/view-data/today-visuals.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';
import { ProgressSegments } from '../ds/ProgressSegments.tsx';
import { RomanianText } from '../ds/RomanianText.tsx';
import { SayButton } from '../ds/SayButton.tsx';
import { referenceLink } from './reference-text.tsx';
import { MissionCard } from './today/MissionCard.tsx';
import { Constellation } from './today/Constellation.tsx';
import { WordChips } from './today/WordChips.tsx';
import '../ds/tokens.css';
import './today.css';

export function TodayPageContent({ data, navigate, retryReview, backupReminder, vocabulary, mission }: {
  mission?: React.ReactNode;
  data: TodayData; navigate: Navigate; retryReview?: () => void; backupReminder?: boolean;
  /** Vocabulary of the current (or previous) chapter; the words of the day are picked from it. */
  vocabulary?: readonly VocabularyWord[];
}) {
  const { next, extra, done, firstLesson, plan } = data;
  const words = useMemo(() => wordsOfDay(vocabulary, data.date), [vocabulary, data.date]);
  const segments = useMemo(() => planSegments(plan), [plan]);
  const startButton = useRef<HTMLButtonElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isLessonShortcut(event) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable], [role="button"]')) return;
      const button = event.key === 'Enter' ? startButton.current
        : event.key.toLowerCase() === 'r' ? reviewButton.current : null;
      if (button) {
        event.preventDefault();
        button.click();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <section className="rl-ds rl-today" aria-labelledby="rl-today-title">
      {/* The visible heading is the greeting; the h1 stays for the page outline and screen readers. */}
      <header className="rl-today-heading">
        <h1 id="rl-today-title" className={firstLesson ? undefined : 'rl-ds-visually-hidden'}>Сегодня</h1>
        {!firstLesson && <p className="rl-today-greeting">
          <RomanianText>{data.greeting.ro}</RomanianText>
          <span>{data.greeting.ru}</span>
        </p>}
      </header>
      <div className="rl-today-layout">
        <div className="rl-today-main">
          {data.awaitingResults && <Panel>
            <p role="status">Ждём подтверждения сохранения. План обновится после ответа сервера.</p>
          </Panel>}
          {done && (
            <Panel className="rl-today-next">
              <h2>План на сегодня выполнен</h2>
              {!next && <Button onClick={() => navigate('training')}>{data.waitingForCheck ? 'Дополнительная тренировка' : 'Открыть тренировку'}</Button>}
            </Panel>
          )}
          {data.waitingForCheck && !data.awaitingResults && <p>{data.waitingForCheck}</p>}
          {next && (
            <Panel className="rl-today-next" data-first={firstLesson || undefined}>
              <div className="rl-today-next-text">
                {firstLesson ? <>
                  <div className="rl-today-example">
                    <p className="rl-today-phrase">
                      <RomanianText>Bună ziua!</RomanianText> <SayButton text="Bună ziua!" label="Послушать «Bună ziua!»" />
                    </p>
                    <p>Добрый день!</p>
                  </div>
                  <h2>Начните с первого урока</h2>
                </> : <>
                  <p className="rl-today-context">{next.optional && 'Дополнительно · '}{next.context}</p>
                  <ProgressSegments steps={next.steps} label="Прогресс раздела" />
                  {next.example && <div className="rl-today-example">
                    <p className="rl-today-phrase">
                      <RomanianText>{next.example.ro}</RomanianText> <SayButton text={next.example.ro} label="Послушать пример" />
                    </p>
                    <p>{next.example.ru}</p>
                  </div>}
                  <h2>{next.title.split(/(\p{Script=Latin}+(?:[ ,/'-]+\p{Script=Latin}+)*)/u).map((part, index) =>
                    index % 2 ? <RomanianText key={index}>{part}</RomanianText> : part,
                  )}</h2>
                  <p className="rl-today-goal">{next.goal}</p>
                </>}
              </div>
              <Button ref={startButton} variant="go" progress={firstLesson ? 0 : next.progress} aria-keyshortcuts="Enter"
                aria-label={next.destination.page === 'deep-practice' ? next.action : undefined}
                onClick={() => navigate(next.destination.page, next.destination.id)}>
                {next.action} <kbd aria-hidden="true">Enter</kbd>
              </Button>
              {firstLesson && <nav className="rl-today-links" aria-label="С чего начать">
                <a {...referenceLink(navigate, 'diagnostic')}>Уже учил румынский</a>
                <a {...referenceLink(navigate, 'reference', 'romanian-map')}>Карта румынского</a>
              </nav>}
            </Panel>
          )}
          {!firstLesson && !data.awaitingResults && <Panel>
            <div className="rl-today-plan-heading">
              <h2 id="rl-today-plan">План на сегодня</h2>
              {data.minutesRemaining > 0 && <span className="rl-ds-number">Осталось ≈ {data.minutesRemaining} мин</span>}
            </div>
            <div className="rl-today-strip" aria-hidden="true">
              {segments.map((segment, index) => (
                <span key={index} data-state={segment.state} style={{ flexGrow: segment.share }} />
              ))}
            </div>
            <ol className="rl-today-plan" role="list" aria-labelledby="rl-today-plan">
              {plan.map((item, index) => (
                <li key={`${item.destination.page}:${item.destination.id ?? ''}`} data-state={segments[index].state}>
                  <span className="rl-today-check rl-ds-number" data-done={item.done} aria-hidden="true">
                    {item.done ? <Check size={15} /> : index + 1}
                  </span>
                  <div>
                    <span className="rl-ds-visually-hidden">{index + 1}. {item.done ? 'Выполнено. ' : ''}</span>
                    <strong>{item.title}</strong>
                    {item.destination.page === 'deep-practice' && <p>≈ {item.minutes} мин</p>}
                    {item.detail && <p>{item.detail}</p>}
                  </div>
                  {item.destination.page === 'review' && retryReview ? (
                    <Button onClick={retryReview}>Повторить</Button>
                  ) : !item.done && item.destination !== next?.destination ? (
                    <Button
                      ref={item.destination.page === 'review' ? reviewButton : undefined}
                      aria-label={item.destination.page === 'review' ? 'Начать повторение' : `Открыть «${item.title}»`}
                      aria-keyshortcuts={item.destination.page === 'review' ? 'R' : undefined}
                      onClick={() => navigate(item.destination.page, item.destination.id)}
                    >
                      {item.destination.page === 'review' ? <>Начать повторение <kbd aria-hidden="true">R</kbd></> : 'Открыть'}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ol>
          </Panel>}
          {!data.awaitingResults && mission}
          {!firstLesson && !data.awaitingResults && extra && <Panel>
            <h2>Дополнительно · {extra.title}</h2>
            <p>{extra.detail}</p>
            {extra.done ? <p>Выполнено</p> : (
              <Button onClick={() => navigate(extra.destination.page, extra.destination.id)}>
                Открыть · {extra.minutes} мин
              </Button>
            )}
          </Panel>}
          {backupReminder && <Panel className="rl-today-backup">
            <p>Сделай резервную копию прогресса</p>
            <Button onClick={() => navigate('progress')}>Открыть копию</Button>
          </Panel>}
        </div>

        <aside className="rl-today-side" aria-label="Учебный прогресс">
          <Panel className="rl-today-card">
            <section>
              <h2 id="rl-today-goal">Дневная порция</h2>
              {data.activityKnown ? <>
                <p>{data.awaitingResults ? 'Заданий подтверждено ' : 'Заданий выполнено '}<strong className="rl-ds-number">{data.tasks}</strong> · цель {data.target}</p>
                <progress aria-labelledby="rl-today-goal" max={data.target} value={Math.min(data.tasks, data.target)} />
              </> : <p>Цель — {data.target} заданий. Ждём подтверждения.</p>}
            </section>
          </Panel>
          {data.activityKnown && <Panel className="rl-today-card">
            <section>
              <h2>Серия</h2>
              <p className="rl-today-streak"><strong>{data.streak}</strong> <span>{russianCount(data.streak, ['день', 'дня', 'дней']).split(' ')[1]}</span></p>
              <Constellation days={data.weekdays} />
            </section>
          </Panel>}
          <Panel className="rl-today-card">
            <section className="rl-today-altitude">
              <h2>{data.allRetained ? 'Формы всех глав закреплены' : 'Мой путь'}</h2>
              <div className="rl-today-altitude-body">
                <div className="rl-today-meter" aria-hidden="true">
                  <span style={{ height: `${(altitudeShare(data.completed, data.chapterTotal) * 100).toFixed(1)}%` }} />
                </div>
                <div>
                  <p>Пройдено ситуаций <strong>{data.practiced}</strong></p>
                  <p>Самостоятельных проверок пройдено <strong>{data.independent}</strong></p>
                  <p>Закреплено глав <strong>{data.completed}</strong></p>
                  <p className="rl-today-goal">После повторной проверки через сутки</p>
                  <p>Фраз без подсказок <strong>{data.phrases}</strong></p>
                  {!firstLesson && <Button onClick={() => navigate('course')}>Весь путь <ArrowRight size={15} aria-hidden="true" /></Button>}
                </div>
              </div>
            </section>
          </Panel>
          <WordChips words={words} />
        </aside>
      </div>
    </section>
  );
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
  const { snapshot, accountScope, derived, watermark, status, pendingEventIds } = learning;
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
  const data = useMemo(() => {
    if (!loaded || !('content' in loaded)) return;
    return todayViewData({
      content: loaded.content, snapshot, now, pendingEventIds,
      daily: derived ? { derived, watermark: watermark ?? null } : undefined,
    });
  }, [loaded, snapshot, now, derived, watermark, pendingEventIds]);
  const [lastBackup, setLastBackup] = useState<number | null | undefined>(undefined);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the per-browser backup date after hydration so the server render matches.
  useEffect(() => setLastBackup(readLastBackup(browserLocalStorage(), accountScope)), [accountScope]);
  const backupReminder = backupReminderDue({
    accountScope, hasProgress: snapshot.events.length > 0, last: lastBackup ?? null, now: now.getTime(),
  }) && lastBackup !== undefined;
  const nextReviewDue = data?.nextReviewDue ?? Infinity;
  useEffect(() => scheduleTodayReview(nextReviewDue, () => {
    setNow(new Date());
    setReviewRefresh(value => value + 1);
  }), [nextReviewDue, loaded]);
  // The words of the day are decoration: loaded after the plan, silently absent on failure.
  const content = loaded && 'content' in loaded ? loaded.content : undefined;
  const vocabularyIds = useMemo(() => {
    const id = content?.continuation?.chapter.id;
    return content && id ? vocabularySourceIds(content.projection, id) : [];
  }, [content]);
  const [vocabulary, setVocabulary] = useState<{ ids: string; words: readonly VocabularyWord[] }>();
  const vocabularyKey = vocabularyIds.join();
  useEffect(() => {
    if (!vocabularyKey) return;
    let current = true;
    void loadVocabulary(vocabularyKey.split(',')).then(words => { if (current) setVocabulary({ ids: vocabularyKey, words }); });
    return () => { current = false; };
  }, [vocabularyKey]);
  if (data && loaded && 'content' in loaded) {
    return <TodayPageContent data={data} navigate={navigate} retryReview={loaded.retryReview} backupReminder={backupReminder}
      mission={<MissionCard projection={loaded.content.projection} snapshot={snapshot} accountScope={accountScope} date={data.date}/>}
      vocabulary={vocabulary?.ids === vocabularyKey ? vocabulary.words : undefined} />;
  }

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
