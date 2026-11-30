'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {ContentLoadError, loadChapter, loadIndex} from '../../lib/course/content-client.ts';
import {dailyStudyActivity} from '../../lib/course/daily-study.ts';
import {DEEP_VERSION, gradeDeepAnswer} from '../../lib/course/deep-grading.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {orderedOptions} from '../../lib/course/exercise-order.ts';
import type {StudyEvidence} from '../../lib/course/deep-types.ts';
import {buildLessonSteps, lessonEvidence, lessonFeedback, lessonPracticePayload, lessonRepair} from '../../lib/course/lesson-steps.ts';
import {emptyLessonDraft, emptyLessonSession, lessonRepairs, lessonResults, lessonStorageKey, matchesLessonReceipt,
  readLessonSession, rejectedLessonDraft, saveLessonSession, type LessonDraft, type LessonSession} from '../../lib/course/lesson-session.ts';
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
  const {accountScope, receipts, send, status, hasPending} = learning;
  const [storageKey] = useState(() => lessonStorageKey(accountScope, chapter.id, bundle));
  // Stable choice positions let an editable choice survive journal updates and reopen.
  const base = useMemo(() => buildLessonSteps(chapter, [], coverage), [chapter, coverage]);
  const lastTheoryIndex = base.findLastIndex(step => step.kind === 'theory');
  const chapterHistory = useMemo(() => learning.snapshot.study.filter(event =>
    event.chapterId === chapter.id && event.chapterVersion === DEEP_VERSION), [learning.snapshot.study, chapter.id]);
  const theoryRead = chapterHistory.some(event => event.action === 'read');
  const [saved] = useState(() => readLessonSession(accountScope, storageKey, base));
  const [checkpointState, setSession] = useState<LessonSession>(() => {
    if (!saved) return emptyLessonSession;
    if (!theoryRead && lastTheoryIndex >= 0 && saved.index > lastTheoryIndex) {
      return {...saved, index: lastTheoryIndex, draft: emptyLessonDraft};
    }
    return saved;
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [chapterTitles, setChapterTitles] = useState<ReadonlyMap<string, string>>();
  const [error, setError] = useState('');
  const [report, setReport] = useState('');
  const [reportSaved, setReportSaved] = useState(false);
  const [lookup, setLookup] = useState<{ids: string; events: Map<string, StudyEvidence>; hasPending: boolean}>();
  const viewed = useRef(false);
  const submitted = useRef<LessonSession>(null);
  const advanced = useRef<LessonSession>(null);
  const scene = useRef<HTMLElement>(null);

  useEffect(() => {
    if (status === 'loading' || viewed.current) return;
    viewed.current = true;
    if (saved && chapterHistory.some(event => event.action === 'view' && event.viewIntent === 'study')) return;
    try {
      send('study', {chapterId: chapter.id, action: 'view', viewIntent: 'study'});
    } catch (issue) {
      queueMicrotask(() => setError(issue instanceof Error ? issue.message : 'Не удалось сохранить открытие главы.'));
    }
  }, [chapter.id, chapterHistory, saved, send, status]);

  const repairs = useMemo(() => lessonRepairs(base, checkpointState.repairIds), [base, checkpointState.repairIds]);
  const steps = useMemo(() => [...base, ...repairs], [base, repairs]);
  const conflicts = useMemo(() => new Map(learning.conflicts.map(({event, reason}) => [event.id, {event, reason}])), [learning.conflicts]);
  const rejectedIndex = steps.findIndex((step, index) => index <= checkpointState.index
    && conflicts.has(checkpointState.receipts[step.id]));
  const rejectedStep = steps[rejectedIndex];
  let session = checkpointState;
  if (rejectedStep?.kind === 'practice') {
    const ids = {...checkpointState.receipts};
    const conflict = conflicts.get(ids[rejectedStep.id])!;
    delete ids[rejectedStep.id];
    const draft = rejectedIndex === checkpointState.index && checkpointState.draft.answer ? checkpointState.draft
      : rejectedLessonDraft(rejectedStep, lessonEvidence(conflict.event));
    session = {...checkpointState, index: rejectedIndex, draft, receipts: ids};
    setSession(session);
    setError(conflict.reason || 'Ответ отклонён сервером. Проверьте ответ и отправьте его снова.');
  }

  useEffect(() => {
    saveLessonSession(accountScope, storageKey, session);
  }, [accountScope, session, storageKey]);

  const history = useMemo(() => new Map(chapterHistory.map(event => [event.id, event])), [chapterHistory]);
  const missingIds = Object.values(session.receipts).filter(id => !history.has(id) && !conflicts.has(id)).join(' ');
  useEffect(() => {
    if (!missingIds || status === 'loading') return;
    let current = true;
    void receipts(missingIds.split(' ')).then(events => {
      if (current) setLookup({ids: missingIds, hasPending, events: new Map(events.filter(event => event.type === 'study')
        .map(event => [event.id, lessonEvidence(event)]))});
    }, () => {});
    return () => { current = false; };
  }, [missingIds, receipts, status, hasPending]);

  const attempts = new Map<string, StudyEvidence>();
  for (const step of steps) {
    if (step.kind !== 'practice') continue;
    const id = session.receipts[step.id];
    if (!id || conflicts.has(id)) continue;
    const receipt = history.get(id) ?? lookup?.events.get(id);
    if (matchesLessonReceipt(receipt, chapter.id, step)) attempts.set(step.id, receipt);
  }
  const {index, draft} = session;
  const step = steps[index];
  const practice = step?.kind === 'practice' ? step : undefined;
  const exercise = practice?.exercise;
  const receipt = practice && attempts.get(practice.id);
  const result = receipt && exercise ? lessonFeedback(receipt, exercise) : undefined;
  const pending = result?.status === 'pending';
  const submittedId = practice && session.receipts[practice.id];
  const waiting = Boolean(submittedId && !history.has(submittedId) && !receipt
    && (hasPending || lookup?.ids !== missingIds || lookup.hasPending));
  const lastTheory = index === lastTheoryIndex;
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
    if (!drawerOpen || !chapter.prerequisites.length || chapterTitles) return;
    let current = true;
    void loadIndex().then(index => {
      if (current) setChapterTitles(new Map(index.deep.map(entry => [entry.id, entry.title])));
    }, () => {});
    return () => { current = false; };
  }, [chapter.prerequisites.length, chapterTitles, drawerOpen]);

  useEffect(() => {
    if (pending) scene.current?.closest('dialog')?.querySelector<HTMLButtonElement>('.rl-ds-feedback-inner > button')
      ?.focus({preventScroll: true});
  }, [pending, receipt?.id]);

  function checkpoint(change: Partial<LessonSession>) {
    const next = {...session, ...change};
    saveLessonSession(accountScope, storageKey, next);
    setSession(next);
  }

  function editDraft(change: Partial<LessonDraft>) {
    if (!practice || result || waiting) return;
    const ids = {...session.receipts};
    if (change.answer !== undefined && change.answer !== draft.answer) delete ids[practice.id];
    checkpoint({draft: {...draft, ...change}, receipts: ids});
  }

  function advance() {
    if (advanced.current === session) return;
    try {
      if (lastTheory && !theoryRead) send('study', {chapterId: chapter.id, action: 'read'});
      const repair = practice && lessonRepair(practice, result?.status);
      const repairIds = repair && !session.repairIds.includes(repair.exercise.id)
        ? [...session.repairIds, repair.exercise.id] : session.repairIds;
      advanced.current = session;
      checkpoint({index: index + 1, draft: emptyLessonDraft, repairIds});
      setError('');
      setReport('');
      setReportSaved(false);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить чтение.');
    }
  }

  function check() {
    if (!practice || receipt || waiting || submitted.current === session || !answer.trim()) return;
    try {
      submitted.current = session;
      const event = send('study', lessonPracticePayload(chapter.id, practice, answer, hint || languageHelp || draft.retryAssisted === true));
      checkpoint({receipts: {...session.receipts, [practice.id]: event.id}});
      setError('');
      setReport('');
      setReportSaved(false);
    } catch (issue) {
      submitted.current = null;
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить ответ.');
    }
  }

  function revealHelp(kind: 'hint' | 'languageHelp') {
    if (!exercise || draft[kind] || receipt || waiting || (kind === 'languageHelp' && !help)) return;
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
    if (!step && !hasPending && attempts.size === Object.keys(session.receipts).length) {
      saveLessonSession(accountScope, storageKey);
    }
    onClose();
  }

  const segments: SegmentState[] = steps.map((entry, position) => {
    const attempt = attempts.get(entry.id);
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
  } : waiting ? {
    state: 'idle', actionLabel: 'Ожидает подтверждения', disabled: true, onAction: check,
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
            <WordBank tokens={tokens} selectedIndices={selected} checked={Boolean(result) || waiting} onChange={indices => {
              editDraft({selected: indices, answer: indices.map(position => tokens[position]).join(' ')});
            }} />
          ) : exercise.kind === 'explain' ? (
            <textarea className="rl-ds-input rl-lesson-open-answer" data-autofocus="" rows={5} maxLength={4000}
              aria-label="Объяснение своими словами" value={answer} readOnly={Boolean(result) || waiting}
              onChange={event => editDraft({answer: event.currentTarget.value})}
              onKeyDown={event => {
                if (event.key !== 'Enter') return;
                if (event.repeat) event.preventDefault();
                if (!isLessonShortcut(event.nativeEvent)) return;
                event.preventDefault();
                if (!feedback.disabled) feedback.onAction();
              }} />
          ) : (
            <TypedAnswer value={answer} readOnly={Boolean(result) || waiting} invalid={result?.status === 'incorrect'}
              onChange={value => editDraft({answer: value.slice(0, 4000)})} />
          )}
          {waiting && <p role="status">Ответ ожидает подтверждения.</p>}
          {!result && !waiting && <>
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
      {error && <p role="alert">{error}</p>}
      {!step && <LessonSummary chapterTitle={chapter.title} results={lessonResults(base, attempts, hasPending)}
        repairs={repairs.length} learning={learning} />}
      {drawerOpen && <DrawerPanel title="Полное объяснение" open onClose={() => setDrawerOpen(false)}>
        <LessonArticle chapter={chapter} visuals={visuals} sources={sources} chapterTitles={chapterTitles} navigate={navigate} />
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
