'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {ContentLoadError, loadChapter} from '../../lib/course/content-client.ts';
import {dailyStudyActivity} from '../../lib/course/daily-study.ts';
import {gradeDeepAnswer} from '../../lib/course/deep-grading.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {orderedOptions} from '../../lib/course/exercise-order.ts';
import type {StudyEvidence} from '../../lib/course/deep-types.ts';
import {buildLessonSteps, lessonEvidence, lessonFeedback, lessonPracticePayload, lessonRepair} from '../../lib/course/lesson-steps.ts';
import {emptyLessonDraft, lessonRepairs, lessonResults, lessonStorageKey, matchesLessonReceipt,
  readLessonSession, saveLessonSession, type LessonDraft, type LessonSession} from '../../lib/course/lesson-session.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button.tsx';
import {ChoiceOptions} from '../ds/ChoiceOptions.tsx';
import {DrawerPanel} from '../ds/DrawerPanel.tsx';
import type {FeedbackBarProps} from '../ds/FeedbackBar.tsx';
import {LessonShell} from '../ds/LessonShell.tsx';
import type {SegmentState} from '../ds/ProgressSegments.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {TypedAnswer} from '../ds/TypedAnswer.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {LessonArticle, LessonExample} from './lesson-article.tsx';
import {LessonLanguageHelp, LessonPrompt} from './lesson-help.tsx';
import '../ds/tokens.css';
import './lesson.css';

type ChapterBundle = Awaited<ReturnType<typeof loadChapter>>;
type LoadState = {bundle: ChapterBundle} | {error: string} | null;

function chapterLoadMessage(error: unknown) {
  if (error instanceof ContentLoadError) {
    if (error.kind === 'missing') return 'Глава недоступна.';
    if (error.kind === 'integrity') return 'Не удалось проверить данные главы.';
  }
  return 'Не удалось загрузить главу.';
}

export default function LessonFlow({chapterId, learning, navigate}: {
  chapterId: string;
  learning: Learning;
  navigate: Navigate;
}) {
  return <LoadLesson key={JSON.stringify([learning.accountScope, chapterId])} chapterId={chapterId}
    learning={learning} onClose={() => navigate('today')} />;
}

function LoadLesson({chapterId, learning, onClose}: {chapterId: string; learning: Learning; onClose: () => void}) {
  const [load, setLoad] = useState<LoadState>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let current = true;
    void loadChapter(chapterId).then(
      bundle => { if (current) setLoad({bundle}); },
      error => { if (current) setLoad({error: chapterLoadMessage(error)}); },
    );
    return () => { current = false; };
  }, [chapterId, retry]);

  if (load && 'bundle' in load && learning.status !== 'loading') {
    return <LessonRun bundle={load.bundle} learning={learning} onClose={onClose} />;
  }

  const error = load && 'error' in load ? load.error : undefined;
  return (
    <LessonShell title="Глава" steps={[]} stepKey={retry} onClose={onClose} feedback={{
      state: 'idle', actionLabel: error ? 'Повторить загрузку' : 'Загрузка…', disabled: !error,
      onAction: () => {
        setLoad(null);
        setRetry(attempt => attempt + 1);
      },
    }}>
      <p role={error ? 'alert' : 'status'}>{error ?? 'Загружаем главу…'}</p>
    </LessonShell>
  );
}

const marks = {correct: 'ok', spelling: 'warn', incorrect: 'bad', pending: 'done'} as const;

export function LessonRun({bundle, learning, onClose}: {bundle: ChapterBundle; learning: Learning; onClose: () => void}) {
  const {chapter, coverage, visuals, sources} = bundle;
  const [storageKey] = useState(() => lessonStorageKey(learning.accountScope, chapter.id, bundle));
  const [session, setSession] = useState<LessonSession>(() => {
    const {study, xp} = learning.snapshot;
    return readLessonSession(storageKey, chapter.id, buildLessonSteps(chapter, study, coverage)) ?? {
      updatedAt: Date.now(), index: 0, choiceSeed: study.length, startXp: xp, draft: emptyLessonDraft, attempts: {}, confirmedIds: [],
    };
  });
  const {index, choiceSeed} = session;
  const base = useMemo(() => buildLessonSteps(chapter, [], coverage, choiceSeed), [chapter, coverage, choiceSeed]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [retrieved, setRetrieved] = useState<Record<string, StudyEvidence>>({});
  const [error, setError] = useState('');
  const [report, setReport] = useState('');
  const [reportSaved, setReportSaved] = useState(false);
  const viewed = useRef(false);
  const submitted = useRef('');
  const advanced = useRef(-1);
  const scene = useRef<HTMLElement>(null);
  const history = useMemo(() => new Map(learning.snapshot.study.map(event => [event.id, event])), [learning.snapshot.study]);
  const missingIds = Object.values(session.attempts).filter(event => !history.has(event.id)).map(event => event.id).join(' ');
  const {receipts, send, status, hasPending} = learning;

  useEffect(() => {
    if (viewed.current || status === 'loading') return;
    viewed.current = true;
    try {
      send('study', {chapterId: chapter.id, action: 'view', viewIntent: 'study'});
    } catch (issue) {
      queueMicrotask(() => setError(issue instanceof Error ? issue.message : 'Не удалось сохранить открытие главы.'));
    }
  }, [chapter.id, send, status]);

  useEffect(() => {
    if (!missingIds || status === 'loading') return;
    let current = true;
    void receipts(missingIds.split(' ')).then(events => {
      if (current) setRetrieved(Object.fromEntries(events.filter(event => event.type === 'study')
        .map(event => [event.id, lessonEvidence(event)])));
    }, () => {});
    return () => { current = false; };
  }, [missingIds, receipts, status, hasPending]);

  const attempts = {...session.attempts};
  const confirmed = new Set(session.confirmedIds);
  const practiceSteps = new Map(base.filter(step => step.kind === 'practice').map(step => [step.id, step]));
  for (const [stepId, optimistic] of Object.entries(attempts)) {
    const step = practiceSteps.get(stepId.replace(/:repair$/, ''));
    const accepted = history.get(optimistic.id) ?? retrieved[optimistic.id];
    if (step && accepted && matchesLessonReceipt(accepted, chapter.id, step)) {
      attempts[stepId] = accepted;
      if (!hasPending) confirmed.add(accepted.id);
    }
  }
  const repairs = lessonRepairs(base, attempts);
  const steps = [...base, ...repairs];
  const step = steps[index];
  const practice = step?.kind === 'practice' ? step : undefined;
  const exercise = practice?.exercise;
  const receipt = practice && attempts[practice.id];
  const result = receipt && exercise ? lessonFeedback(receipt, exercise) : undefined;
  const pending = result?.status === 'pending';
  const lastTheory = step?.kind === 'theory' && !base.slice(index + 1).some(item => item.kind === 'theory');
  const draft = practice && session.draft.stepId === practice.id ? session.draft : emptyLessonDraft;
  const answer = receipt?.answer ?? draft.answer;
  const {selected, hint, languageHelp} = draft;
  const tokens = practice && exercise?.tokens ? orderedOptions(exercise.tokens, practice.id) : undefined;
  const romanianChoices = exercise?.choicesInRomanian ?? !practice?.choices?.some(choice => /\p{Script=Cyrillic}/u.test(choice));

  useEffect(() => {
    if (pending) scene.current?.closest('dialog')?.querySelector<HTMLButtonElement>('.rl-ds-feedback-inner > button')
      ?.focus({preventScroll: true});
  }, [pending, receipt?.id]);

  function checkpoint(change: Partial<LessonSession>) {
    const next = {...session, attempts, confirmedIds: [...confirmed], ...change, updatedAt: Date.now()};
    saveLessonSession(storageKey, next, lessonRepairs(base, next.attempts));
    setSession(next);
  }

  function editDraft(change: Partial<LessonDraft>) {
    if (practice && !result) checkpoint({draft: {...draft, ...change, stepId: practice.id}});
  }

  function advance() {
    if (advanced.current === index) return;
    try {
      if (lastTheory) send('study', {chapterId: chapter.id, action: 'read'});
      advanced.current = index;
      checkpoint({index: index + 1, draft: emptyLessonDraft});
      setError('');
      setReport('');
      setReportSaved(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить чтение.');
    }
  }

  function check() {
    if (!practice || receipt || submitted.current === practice.id || !answer.trim()) return;
    try {
      submitted.current = practice.id;
      const event = send('study', lessonPracticePayload(chapter.id, practice, answer, hint || languageHelp));
      checkpoint({attempts: {...attempts, [practice.id]: lessonEvidence(event)}});
      setError('');
    } catch (issue) {
      submitted.current = '';
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить ответ.');
    }
  }

  function revealHelp(kind: 'hint' | 'languageHelp') {
    if (!exercise || draft[kind] || receipt) return;
    try {
      send('study', {chapterId: chapter.id, action: 'help', targetId: exercise.id});
      editDraft({[kind]: true});
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось открыть подсказку.');
    }
  }

  function saveReport() {
    if (!exercise || !receipt || !report.trim() || reportSaved) return;
    try {
      send('study', {chapterId: chapter.id, action: 'review', targetId: exercise.id,
        answer: `Мой ответ: ${answer}\nВопрос к проверке: ${report}`});
      setReportSaved(true);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить вопрос.');
    }
  }

  function closeLesson() {
    if (!step && !hasPending && confirmed.size === Object.keys(attempts).length) {
      try { window.sessionStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
    }
    onClose();
  }

  const segments: SegmentState[] = steps.map((entry, position) => {
    const attempt = attempts[entry.id];
    if (entry.kind === 'practice' && attempt) return marks[lessonFeedback(attempt, entry.exercise).status];
    if (position === index) return 'current';
    return position < index ? 'done' : 'pending';
  });
  const feedback: FeedbackBarProps = result && practice ? {
    state: result.status === 'pending' ? 'idle' : marks[result.status],
    title: result.status === 'pending' ? 'Ответ сохранён для самопроверки' : undefined,
    actionLabel: 'Дальше',
    onAction: advance,
    body: <div className="rl-lesson-feedback-detail">
      {result.canonical && (!romanianChoices || /\p{Script=Cyrillic}/u.test(result.canonical)
        ? <span>{result.canonical}</span>
        : <span className="rl-lesson-phrase"><RomanianText>{result.canonical}</RomanianText><SayButton text={result.canonical} /></span>)}
      {practice.exercise.explanation && <p>{practice.exercise.explanation}</p>}
      {result.status === 'pending' && <p>Свободное объяснение требует проверки по смыслу.</p>}
      {lessonRepair(practice, result.status) && <p>Задание вернётся в конце урока.</p>}
    </div>,
  } : step ? {
    state: 'idle',
    actionLabel: !exercise ? (lastTheory ? 'Понятно' : 'Дальше') : exercise.kind === 'explain' ? 'Сохранить ответ' : 'Проверить',
    disabled: Boolean(exercise && !answer.trim()),
    onAction: exercise ? check : advance,
  } : {state: 'idle', actionLabel: 'Вернуться к Сегодня', onAction: closeLesson};

  return (
    <LessonShell title={`${chapter.level} · Глава`} steps={segments} stepKey={step?.id ?? 'summary'} feedback={feedback} onClose={closeLesson}>
      {step?.kind === 'theory' && (
        <section className="rl-lesson-scene">
          <p className="rl-lesson-label">Теория · {chapter.title}</p>
          <h2>{step.section.title}</h2>
          {step.paragraphs.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
          <div className="rl-lesson-examples">
            {step.examples.map((example, position) => <LessonExample key={position} example={example} />)}
          </div>
          <Button className="rl-lesson-more" onClick={() => setDrawerOpen(true)}>Полное объяснение</Button>
        </section>
      )}
      {practice && exercise && (
        <section className="rl-lesson-scene" ref={scene}>
          <p className="rl-lesson-label">{practice.repair ? 'Повтор задания' : exercise.audio ? 'Аудирование' : 'Практика'}</p>
          {exercise.audio && <div className="rl-lesson-listen"><SayButton text={exercise.audio} /></div>}
          <h2><LessonPrompt text={exercise.prompt} /></h2>
          {exercise.context && <p><LessonPrompt text={exercise.context} /></p>}
          {practice.choices ? (
            <ChoiceOptions options={practice.choices} selectedIndex={receipt ? practice.choices.indexOf(answer) : selected[0] ?? null}
              romanian={romanianChoices}
              correctIndex={result && (result.status === 'correct' ? practice.choices.indexOf(answer)
                : practice.choices.findIndex(choice => choice !== answer && (choice === result.canonical
                  || (!result.canonical && gradeDeepAnswer(choice, exercise).status === 'correct'))))}
              onSelect={choice => editDraft({selected: [choice], answer: practice.choices![choice]})} />
          ) : tokens ? (
            <WordBank tokens={tokens} selectedIndices={selected} checked={Boolean(result)} onChange={indices => {
              editDraft({selected: indices, answer: indices.map(position => tokens[position]).join(' ')});
            }} />
          ) : exercise.kind === 'explain' ? (
            <textarea className="rl-ds-input rl-lesson-open-answer" data-autofocus="" rows={5} maxLength={4000}
              aria-label="Объяснение своими словами" value={answer} readOnly={Boolean(result)}
              onChange={event => editDraft({answer: event.currentTarget.value})}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                if (event.repeat) event.preventDefault();
                if (!isLessonShortcut(event.nativeEvent)) return;
                event.preventDefault();
                if (!feedback.disabled) feedback.onAction();
              }} />
          ) : (
            <TypedAnswer value={answer} readOnly={Boolean(result)} invalid={result?.status === 'incorrect'}
              onChange={value => editDraft({answer: value.slice(0, 4000)})} />
          )}
          {!result && <>
            {exercise.hint && (hint
              ? <p className="rl-lesson-hint"><LessonPrompt text={exercise.hint} /></p>
              : <Button className="rl-lesson-more" onClick={() => revealHelp('hint')}>Подсказка</Button>)}
            {languageHelp ? <LessonLanguageHelp key={practice.id} chapter={chapter} exercise={exercise} />
              : <Button className="rl-lesson-more" onClick={() => revealHelp('languageHelp')}>Слова и перевод задания</Button>}
          </>}
          {result && result.status !== 'correct' && <details key={practice.id}>
            <summary>Вопрос преподавателю</summary>
            <label className="rl-lesson-report">Почему ответ может быть верным
              <textarea className="rl-ds-input" rows={3} maxLength={4000} value={report}
                onChange={event => { setReport(event.currentTarget.value); setReportSaved(false); }} />
            </label>
            <Button disabled={!report.trim() || reportSaved} onClick={saveReport}>
              {reportSaved ? 'Вопрос записан в журнал' : 'Сохранить вопрос к проверке'}
            </Button>
          </details>}
        </section>
      )}
      {error && <p role="alert">{error}</p>}
      {!step && <LessonSummary chapterTitle={chapter.title} results={lessonResults(base, attempts, confirmed)}
        startXp={session.startXp} learning={learning} />}
      {drawerOpen && <DrawerPanel title="Полное объяснение" open onClose={() => setDrawerOpen(false)}>
        <LessonArticle chapter={chapter} visuals={visuals} sources={sources} />
      </DrawerPanel>}
    </LessonShell>
  );
}

function LessonSummary({chapterTitle, results, startXp, learning}: {
  chapterTitle: string;
  results: ReturnType<typeof lessonResults>;
  startXp: number;
  learning: Learning;
}) {
  const {total, firstRight, pending} = results;
  const {snapshot, derived, watermark} = learning;
  const {streak} = dailyStudyActivity(snapshot, new Date(), derived ? {derived, watermark: watermark ?? null} : undefined);
  return (
    <section className="rl-lesson-scene">
      <p className="rl-lesson-label">Урок завершён</p>
      <h2>{chapterTitle}</h2>
      <dl className="rl-lesson-facts">
        <div><dt>С первого раза</dt><dd>{firstRight} из {total}</dd></div>
        <div><dt>Очки за урок</dt><dd>{snapshot.xp - startXp}</dd></div>
        {pending > 0 && <div><dt>На самопроверке</dt><dd>{pending}</dd></div>}
        <div><dt>Серия, дней</dt><dd>{streak}</dd></div>
      </dl>
      <p>Освоение темы засчитается после самостоятельной проверки и проверки через сутки.</p>
    </section>
  );
}
