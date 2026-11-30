'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {ContentLoadError, loadChapter} from '../../lib/course/content-client.ts';
import {dailyStudyActivity} from '../../lib/course/daily-study.ts';
import {gradeDeepAnswer} from '../../lib/course/deep-grading.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {orderedOptions} from '../../lib/course/exercise-order.ts';
import type {StudyEvidence} from '../../lib/course/deep-types.ts';
import {buildLessonSteps, lessonEvidence, lessonFeedback, lessonPracticePayload, lessonRepair} from '../../lib/course/lesson-steps.ts';
import {clearLessonSession, emptyLessonDraft, lessonRepairs, lessonResults, lessonStorageKey, readLessonSession,
  recoverLessonAttempt, rejectedLessonDraft, resolveLessonSession, saveLessonSession,
  type LessonDraft, type LessonSession} from '../../lib/course/lesson-session.ts';
import {chapterLearningState} from '../../lib/course/study-navigation.ts';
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
import {lessonLanguageHelp, LessonLanguageHelp, LessonPrompt, loadLessonLanguage} from './lesson-help.tsx';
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
    learning={learning} navigate={navigate} />;
}

function LoadLesson({chapterId, learning, navigate}: {chapterId: string; learning: Learning; navigate: Navigate}) {
  const [load, setLoad] = useState<LoadState>(null);
  const [retry, setRetry] = useState(0);
  const onClose = () => navigate('today');

  useEffect(() => {
    let current = true;
    void loadChapter(chapterId).then(
      bundle => { if (current) setLoad({bundle}); },
      error => { if (current) setLoad({error: chapterLoadMessage(error)}); },
    );
    return () => { current = false; };
  }, [chapterId, retry]);

  if (load && 'bundle' in load && learning.status !== 'loading') {
    return <LessonRun bundle={load.bundle} learning={learning} onClose={onClose} navigate={navigate} />;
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

export function LessonRun({bundle, learning, onClose, navigate}: {
  bundle: ChapterBundle; learning: Learning; onClose: () => void; navigate?: Navigate;
}) {
  const {chapter, coverage, visuals, sources} = bundle;
  const [storageKey] = useState(() => lessonStorageKey(learning.accountScope, chapter.id, bundle));
  const conflicts = useMemo(() => new Map(learning.conflicts.map(({event, reason}) => [event.id, reason])), [learning.conflicts]);
  const [checkpointState, setSession] = useState<LessonSession>(() => {
    const {study} = learning.snapshot;
    const steps = buildLessonSteps(chapter, study, coverage);
    const saved = readLessonSession(storageKey, chapter.id, steps);
    if (saved) return recoverLessonAttempt(saved, chapter.id, steps, study, conflicts);
    return {
      updatedAt: Date.now(), index: 0, choiceSeed: study.length, draft: emptyLessonDraft, attempts: {}, confirmedIds: [],
    };
  });
  const {choiceSeed} = checkpointState;
  const base = useMemo(() => buildLessonSteps(chapter, [], coverage, choiceSeed), [chapter, coverage, choiceSeed]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [retrieved, setRetrieved] = useState<Record<string, StudyEvidence>>({});
  const [error, setError] = useState('');
  const [report, setReport] = useState('');
  const [reportSaved, setReportSaved] = useState(false);
  const view = useRef(checkpointState.view);
  const persistedState = useRef<LessonSession>(null);
  const submitted = useRef('');
  const advanced = useRef<LessonSession>(null);
  const scene = useRef<HTMLElement>(null);
  const history = useMemo(() => new Map(learning.snapshot.study.map(event => [event.id, event])), [learning.snapshot.study]);
  const {receipts, send, status, hasPending} = learning;
  const session = useMemo(() => resolveLessonSession(checkpointState, chapter.id, base, history, retrieved, conflicts, hasPending),
    [checkpointState, chapter.id, base, history, retrieved, conflicts, hasPending]);
  if (session !== checkpointState) setSession(session);
  const {index, attempts} = session;
  const confirmed = new Set(session.confirmedIds);
  const rejected = new Set(session.rejectedIds);
  const missingIds = Object.values(attempts).filter(event => !rejected.has(event.id) && !history.has(event.id))
    .map(event => event.id).join(' ');

  useEffect(() => {
    if (status === 'loading') return;
    try {
      if (!view.current) {
        view.current = lessonEvidence(send('study', {chapterId: chapter.id, action: 'view', viewIntent: 'study'}));
      }
      if (session !== persistedState.current) {
        saveLessonSession(storageKey, {...session, view: view.current}, lessonRepairs(base, session.attempts));
        persistedState.current = session;
      }
    } catch (issue) {
      queueMicrotask(() => setError(issue instanceof Error ? issue.message : 'Не удалось сохранить открытие главы.'));
    }
  }, [base, chapter.id, send, session, status, storageKey]);

  useEffect(() => {
    if (!missingIds || status === 'loading') return;
    let current = true;
    void receipts(missingIds.split(' ')).then(events => {
      if (current) setRetrieved(Object.fromEntries(events.filter(event => event.type === 'study')
        .map(event => [event.id, lessonEvidence(event)])));
    }, () => {});
    return () => { current = false; };
  }, [missingIds, receipts, status, hasPending]);

  const repairs = lessonRepairs(base, attempts);
  const steps = [...base, ...repairs];
  const step = steps[index];
  const practice = step?.kind === 'practice' ? step : undefined;
  const exercise = practice?.exercise;
  const currentAttempt = practice && attempts[practice.id];
  const rejectedAttempt = currentAttempt && rejected.has(currentAttempt.id) ? currentAttempt : undefined;
  const receipt = rejectedAttempt ? undefined : currentAttempt;
  const result = receipt && exercise ? lessonFeedback(receipt, exercise) : undefined;
  const pending = result?.status === 'pending';
  const lastTheory = step?.kind === 'theory' && !base.slice(index + 1).some(item => item.kind === 'theory');
  const draft = practice && session.draft.stepId === practice.id ? session.draft
    : practice && rejectedAttempt ? rejectedLessonDraft(practice, rejectedAttempt) : emptyLessonDraft;
  const answer = receipt?.answer ?? draft.answer;
  const {selected, hint, languageHelp} = draft;
  const tokens = practice && exercise?.tokens ? orderedOptions(exercise.tokens, practice.id) : undefined;
  const romanianChoices = exercise?.choicesInRomanian ?? !practice?.choices?.some(choice => /\p{Script=Cyrillic}/u.test(choice));
  const hasExercise = Boolean(exercise);
  const [language, setLanguage] = useState<Awaited<ReturnType<typeof loadLessonLanguage>>>();
  const [languageError, setLanguageError] = useState(false);
  const [languageRetry, setLanguageRetry] = useState(0);
  useEffect(() => {
    if (!hasExercise || language) return;
    let current = true;
    void loadLessonLanguage().then(matcher => { if (current) setLanguage(matcher); },
      () => { if (current) setLanguageError(true); });
    return () => { current = false; };
  }, [hasExercise, language, languageRetry]);
  const help = useMemo(() => exercise && lessonLanguageHelp(exercise, chapter.id, language), [exercise, chapter.id, language]);

  useEffect(() => {
    if (pending) scene.current?.closest('dialog')?.querySelector<HTMLButtonElement>('.rl-ds-feedback-inner > button')
      ?.focus({preventScroll: true});
  }, [pending, receipt?.id]);

  function checkpoint(change: Partial<LessonSession>) {
    const next = {...session, view: view.current, ...change, updatedAt: Date.now()};
    saveLessonSession(storageKey, next, lessonRepairs(base, next.attempts));
    persistedState.current = next;
    setSession(next);
  }

  function editDraft(change: Partial<LessonDraft>) {
    if (practice && !result) checkpoint({draft: {...draft, ...change, stepId: practice.id}});
  }

  function advance() {
    if (advanced.current === session) return;
    try {
      let read = session.read;
      if (lastTheory && (!read || conflicts.has(read.id)) && !chapterLearningState(chapter, learning.snapshot.study).theoryRead) {
        read = lessonEvidence(send('study', {chapterId: chapter.id, action: 'read'}));
      }
      advanced.current = session;
      checkpoint({index: index + 1, draft: emptyLessonDraft, read});
      setError('');
      setReport('');
      setReportSaved(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить чтение.');
    }
  }

  function check() {
    const submission = JSON.stringify([practice?.id, rejectedAttempt?.id]);
    if (!practice || receipt || submitted.current === submission || !answer.trim()) return;
    try {
      submitted.current = submission;
      const event = send('study', lessonPracticePayload(chapter.id, practice, answer, hint || languageHelp || rejectedAttempt?.assisted === true));
      checkpoint({
        attempts: {...attempts, [practice.id]: lessonEvidence(event)},
        rejectedIds: session.rejectedIds?.filter(id => id !== rejectedAttempt?.id),
      });
      setError('');
      setReport('');
      setReportSaved(false);
    } catch (issue) {
      submitted.current = '';
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить ответ.');
    }
  }

  function revealHelp(kind: 'hint' | 'languageHelp') {
    if (!exercise || draft[kind] || receipt || (kind === 'languageHelp' && !help)) return;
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
      clearLessonSession(storageKey);
    }
    onClose();
  }

  const segments: SegmentState[] = steps.map((entry, position) => {
    const attempt = attempts[entry.id];
    if (entry.kind === 'practice' && attempt && !rejected.has(attempt.id)) return marks[lessonFeedback(attempt, entry.exercise).status];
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
            {help && (languageHelp ? <LessonLanguageHelp help={help} />
              : <Button className="rl-lesson-more" onClick={() => revealHelp('languageHelp')}>Слова и перевод задания</Button>)}
            {languageError && <Button className="rl-lesson-more" onClick={() => {
              setLanguageError(false);
              setLanguageRetry(retry => retry + 1);
            }}>Повторить загрузку словаря</Button>}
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
      {(error || rejectedAttempt) && <p role="alert">{error || (rejectedAttempt && conflicts.get(rejectedAttempt.id))
        || 'Ответ отклонён сервером. Проверьте ответ и отправьте его снова.'}</p>}
      {!step && <LessonSummary chapterTitle={chapter.title} results={lessonResults(base, attempts, confirmed)}
        repairs={repairs.length} learning={learning} />}
      {drawerOpen && <DrawerPanel title="Полное объяснение" open onClose={() => setDrawerOpen(false)}>
        <LessonArticle chapter={chapter} visuals={visuals} sources={sources} navigate={navigate} />
      </DrawerPanel>}
    </LessonShell>
  );
}

function LessonSummary({chapterTitle, results, repairs, learning}: {
  chapterTitle: string;
  results: ReturnType<typeof lessonResults>;
  repairs: number;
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
        {pending > 0 && <div><dt>На самопроверке</dt><dd>{pending}</dd></div>}
        {repairs > 0 && <div><dt>Повторено заданий</dt><dd>{repairs}</dd></div>}
        <div><dt>Серия, дней</dt><dd>{streak}</dd></div>
      </dl>
      <p>Освоение темы засчитается после самостоятельной проверки и проверки через сутки.</p>
    </section>
  );
}
