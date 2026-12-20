'use client';
import {LessonAudio, audioChoiceLanguage, hasLessonAudio, savedMarksNote} from '../screens/lesson-audio.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {practiceTiles} from '../../lib/course/practice-draft';

import {AnswerDetail} from './AnswerDetail.tsx';
import {answerSentence} from '../../lib/course/exercise-feedback';
import {attemptAlternatives} from '../../lib/course/answer-notes/index';
import {exercisePresentation, exerciseRuleTable, phraseInstruction, stressMarker} from '../../lib/course/exercise-presentation';
import {plainTask} from '../../lib/course/plain-task';
import {chapterCode, objectiveMarker} from '../../lib/course/exercise-visibility';
import {orderedOptions} from '../../lib/course/exercise-order';
import {useCallback, useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, BookOpen, CheckCircle2, Pause, RotateCcw, X} from 'lucide-react';
import {deepChapterMap, deepChapters} from '../../lib/course/deep';
import {chapterNeighbors} from '../../lib/course/deep-navigation';
import {chapterLearningState} from '../../lib/course/study-navigation';
import {gradeDeepAnswer} from '../../lib/course/deep-engine';
import {
  advanceStudySession, reconcileStudySession, sessionArchive as archivedEditions,
  recordStudySessionAttempt, selectStudyMistakes, startStudySession, studySessionReport,
  studySessionStep, studySessionStorageKey, studySessionPreparation,
} from '../../lib/course/study-session';
import {openStudySession, saveStoredStudySession} from '../../lib/course/study-session-core';
import type {StudySessionAttempt, StudySessionSize, StudySessionState} from '../../lib/course/study-session';
import type {ActiveStudySession} from '../../lib/course/active-study-session';
import type {DeepChapter, StudyEvidence} from '../../lib/course/deep-types';
import type {Navigate} from './CourseApp';
import type {Learning} from './useLearning';
import {ExerciseLanguageHelp} from './CourseLanguageHelp';
import {RomanianText} from './RomanianText';
import {queueStudyHelp, SavedStudyAnswer} from './SavedStudyAnswer';
import StudyStages from './StudyStages';
import ChoiceOptions from './ChoiceOptions';
import '../screens/lesson-audio.css';

type Props = {id?: string; learning: Learning; navigate: Navigate; sessionMemory:ActiveStudySession};
const sizes: StudySessionSize[] = [5, 10, 15];
const kindLabels = {choice: 'Выбери вариант', gap: 'Восстанови форму', transform: 'Преобразуй пример', edit: 'Исправь запись', explain: 'Объясни своими словами'};

function initializeRound(id: string | undefined, learning: Learning, memory:StudySessionState|null) {
  let storage: Storage | null = null;
  let storageWarning = false;
  try {
    if (typeof window !== 'undefined' && studySessionStorageKey(learning.accountScope)) storage = window.sessionStorage;
  } catch {storageWarning = true;}
  return {
    ...openStudySession(id, learning.snapshot.study, learning.accountScope, memory, storage, {chapters: deepChapters, archive: archivedEditions}),
    storageWarning,
  };
}

function sessionArchive(round: StudySessionState) {
  const inputs = round.retiredInputs?.filter(input => input.draft || input.helped || input.hintOpen);
  if (!inputs?.length) return null;
  return <details className="session-prep-support">
    <summary>Архив снятых заданий</summary>
    <p>Эти задания больше не входят в практику. Твой ввод и отметки о помощи остались здесь.</p>
    <ul>{inputs.map(input => <li key={input.exerciseId}>
      {round.route.source === 'mistakes' && <strong>{deepChapterMap.get(input.chapterId)?.title} </strong>}
      {input.pass === 'repair' ? 'Повтор' : 'Задание'}
      {input.draft && <> — <span className="session-saved-answer">{input.draft}</span></>}
      {(input.helped || input.hintOpen) && <small className="session-help-label">с помощью</small>}
    </li>)}</ul>
  </details>;
}

function feedbackTitle(result: StudySessionAttempt) {
  if (result.status === 'pending') return 'Объяснение для самопроверки';
  if (result.status === 'spelling') return 'Проверь диакритику';
  if (result.status === 'incorrect') return result.pass === 'repair' ? 'Оставим тему для разбора' : 'Разберём этот пример';
  return result.pass === 'repair' ? 'Получилось исправить' : result.assisted ? 'Верно — с подсказкой' : 'Верно';
}

function SessionHeader({chapter, title, navigate, helpNavigate, task = false}: {
  chapter: DeepChapter; title: string; navigate: Navigate; helpNavigate: Navigate; task?: boolean;
}) {
  return <header className={'session-page-header' + (task ? ' is-task' : '')}>
    <nav className="session-breadcrumb" aria-label="Путь к теме"><button type="button" onClick={() => navigate('route')}>Курс</button><span aria-hidden="true">/</span><span>{chapter.level}</span><span aria-hidden="true">/</span><span aria-current="page">{task ? chapterCode(chapter) : chapter.title}</span></nav>
    <div className="session-page-heading"><h1>{title}</h1><StudyStages chapterId={chapter.id} active="practice" navigate={navigate} onNavigate={helpNavigate}/></div>
  </header>;
}

/** Move only when the next reading target is outside the unobscured viewport. */
export function focusSessionHeading(heading: HTMLHeadingElement | null, result = false) {
  if (!heading) return;
  heading.focus({preventScroll: true});
  const pane = heading.closest('.rl-shell-content');
  const scroller = pane && getComputedStyle(pane).overflowY === 'auto' ? pane : window;
  const frame = scroller === window ? null : pane?.getBoundingClientRect();
  const viewport = window.visualViewport;
  const visibleTop = Math.max(frame?.top ?? 0, viewport?.offsetTop ?? 0) + 24;
  const navigation = document.querySelector('.workspace-bottom-nav')?.getBoundingClientRect();
  const visibleBottom = Math.min((viewport?.offsetTop ?? 0) + (viewport?.height ?? window.innerHeight),
    frame?.bottom ?? Infinity, navigation?.height ? navigation.top : Infinity) - 24;
  const target = result ? heading.closest('.learning-session') ?? heading : heading;
  const bounds = target.getBoundingClientRect();
  if (!result && bounds.top >= visibleTop && bounds.bottom <= visibleBottom) return;
  // Keep some preceding answer/progress visible when bringing feedback or a new task into view.
  const available = visibleBottom - visibleTop;
  const contextSpace = result ? 0 : Math.max(0, Math.min(72, available / 4, available - bounds.height));
  scroller.scrollBy({top: bounds.top - visibleTop - contextSpace, behavior: 'instant'});
}

/** A different account or route gets its own mounted workspace, never another user's draft. */
export default function LearningSession(props: Props) {
  if (props.learning.status === 'loading') return <section className="learning-session"><p role="status">Загружаем историю практики…</p></section>;
  if (props.learning.status === 'signin' && props.learning.accountScope) return <section className="learning-session session-empty"><BookOpen size={30}/><h1>Вернись к практике после входа</h1><p>Продолжение подхода привязано к тому аккаунту, в котором ты его начал.</p></section>;
  return <SessionWorkspace key={`${props.learning.accountScope ?? 'unsaved'}:${props.id ?? 'resume'}`} {...props}/>;
}

function SessionWorkspace({id, learning, navigate, sessionMemory}: Props) {
  const [initial] = useState(() => initializeRound(id, learning, sessionMemory.read()));
  const [round, setRound] = useState(initial.round);
  const [selectedTiles, setSelectedTiles] = useState<number[]>();
  const [prepared, setPrepared] = useState(() => !!initial.resumed && !!initial.round
    && (initial.round.attempts.length > 0 || !!initial.round.draft.trim() || initial.round.helpedExerciseIds.length > 0));
  const roundRef = useRef(round);
  const [resumed, setResumed] = useState(initial.resumed);
  const [storageWarning, setStorageWarning] = useState(initial.storageWarning);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [ruleOpen, setRuleOpen] = useState(false);
  const checking = useRef(false);
  const recording = useRef(false);
  const [recordingHelp, setRecordingHelp] = useState(false);
  const [played, setPlayed] = useState<string>();
  const [openedHint, setOpenedHint] = useState<string>();
  const answerRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const ruleHeadingRef = useRef<HTMLHeadingElement>(null);
  const ruleToggleRef = useRef<HTMLButtonElement>(null);
  const taskHeadingRef = useRef<HTMLHeadingElement>(null);
  const feedbackHeadingRef = useRef<HTMLHeadingElement>(null);
  const resultHeadingRef = useRef<HTMLHeadingElement>(null);
  const priorFocus = useRef('');
  const history = learning.snapshot.study;
  const route = round?.route ?? initial.route;
  const {accountScope, whenQueued} = learning;
  const guest = !accountScope;
  const guestNotice = guest ? <p className="session-guest-note" role="status">Черновик доступен до обновления страницы. Войди, чтобы сохранить результаты в аккаунте.</p> : null;

  const persist = useCallback((value: StudySessionState) => {
    sessionMemory.remember(value);
    const key = studySessionStorageKey(accountScope);
    if (!key || value.accountScope !== accountScope) return;
    void whenQueued().then(durable => {
      if (!durable || roundRef.current !== value) return;
      try {
        saveStoredStudySession(window.sessionStorage, value);
        setStorageWarning(false);
      } catch {setStorageWarning(true);}
    });
  }, [accountScope,whenQueued,sessionMemory]);

  const commit = useCallback((value: StudySessionState) => {
    roundRef.current = value;
    setRound(value);
    persist(value);
  }, [persist]);

  useEffect(() => {if (roundRef.current) persist(roundRef.current);}, [persist]);
  useEffect(() => {
    const current = roundRef.current;
    if (!current) return;
    try {
      const next = reconcileStudySession(current, history);
      if (next !== current) commit(next);
    } catch {setError('История этого ответа изменилась. Открой «Сегодня» и вернись к подходу, чтобы обновить его.');}
  }, [history, commit]);

  const step = round ? studySessionStep(round) : null;
  const chapter = step ? deepChapterMap.get(step.item.chapterId) : route && route.source !== 'mistakes' ? deepChapterMap.get(route.source) : undefined;
  const item = step && chapter ? chapter.exercises.find(exercise => exercise.id === step.item.exerciseId) : undefined;
  const feedback = step?.feedback;
  const tiles = item && round && practiceTiles(item, feedback?.answer ?? round.draft, selectedTiles, step?.pass === 'repair');
  const invalidTiles = tiles?.selectedIndices === null;
  const feedbackText = feedback && item ? answerSentence(item,feedback.canonical) : '';
  const receiptFor = (attempt: StudySessionAttempt) => history.find(entry => entry.id === attempt.eventId
    && entry.status === attempt.status && entry.answer === attempt.answer);
  const feedbackReceipt = feedback && receiptFor(feedback);
  const alternatives = feedback && item && chapter
    ? attemptAlternatives(chapter, item, feedback.canonical, feedbackReceipt) : [];
  const languageTexts = item ? [item.prompt, item.context ?? '', ...(item.choices ?? [])] : [];
  const report = round ? studySessionReport(round) : null;
  const focusKey = round ? `${round.id}:${round.acknowledged}:${feedback?.eventId ?? round.phase}` : '';
  const needsPlayback = !!item?.audio && played !== focusKey;
  const hintOpen = round?.hintOpen && (!item?.audio || openedHint === focusKey);
  useEffect(() => {
    if (!focusKey || priorFocus.current === focusKey) return;
    const firstRender = !priorFocus.current;
    priorFocus.current = focusKey;
    if (feedback) focusSessionHeading(feedbackHeadingRef.current);
    else if (round?.phase === 'complete') {
      focusSessionHeading(resultHeadingRef.current, true);
    }
    else if (!firstRender) focusSessionHeading(taskHeadingRef.current);
  }, [focusKey, feedback, round?.phase]);

  const editDraft = (draft: string) => {
    const current = roundRef.current;
    if (!current || studySessionStep(current)?.feedback) return;
    commit({...current, draft, updatedAt: new Date().toISOString()});
    setError('');
  };

  const markHelp = (showHint = false) => {
    const current = roundRef.current;
    const currentStep = current && studySessionStep(current);
    if (!current || !currentStep || currentStep.feedback) return;
    const {chapterId, exerciseId} = currentStep.item;
    const alreadyMarked = current.helpedExerciseIds.includes(exerciseId);
    commit({...current, helpedExerciseIds: alreadyMarked ? current.helpedExerciseIds : [...current.helpedExerciseIds, exerciseId],
      hintOpen: current.hintOpen || showHint, updatedAt: new Date().toISOString()});
    if (alreadyMarked && !showHint) return true;
    // Keep the local assistance flag even if saving the help event fails.
    try {learning.send('study', {chapterId, action: 'help', targetId: exerciseId}); return true;}
    catch (cause) {setError((cause as Error).message);}
  };

  const revealAudioHelp = async (showHint = false) => {
    if (!chapter || !item || !round || feedback || recording.current) return false;
    recording.current = true;
    setRecordingHelp(true);
    try {
      await queueStudyHelp(learning, chapter, item);
      const current = roundRef.current;
      if (!current || current.id !== round.id || current.acknowledged !== round.acknowledged
        || studySessionStep(current)?.item.exerciseId !== item.id || studySessionStep(current)?.feedback) return false;
      commit({...current, helpedExerciseIds: [...new Set([...current.helpedExerciseIds, item.id])],
        hintOpen: current.hintOpen || showHint, updatedAt: new Date().toISOString()});
      if (showHint) setOpenedHint(focusKey);
      setError('');
      return true;
    } catch (cause) {
      setError((cause as Error).message);
      return false;
    } finally {
      recording.current = false;
      setRecordingHelp(false);
    }
  };

  const helpNavigate: Navigate = (page, target) => {
    if (page === 'deep') markHelp();
    navigate(page, target);
  };

  const check = () => {
    const current = roundRef.current;
    const currentStep = current && studySessionStep(current);
    if (!current || !currentStep || currentStep.feedback || !current.draft.trim() || checking.current
      || recording.current || needsPlayback || invalidTiles) return;
    checking.current = true;
    const {chapterId, exerciseId} = currentStep.item;
    const assisted = (current.route.source==='mistakes'&&deepChapterMap.get(chapterId)?.exercises.find(e=>e.id===exerciseId)?.mode!=='practice') || currentStep.pass === 'repair' || current.helpedExerciseIds.includes(exerciseId)
      || history.some(evidence => evidence.action === 'help' && evidence.chapterId === chapterId && evidence.targetId === exerciseId);
    try {
      const event = learning.send('study', {chapterId, action: 'attempt', ...(current.route.source==='mistakes'?{studyIntent:'review'}:{}), exerciseId, answer: current.draft, assisted});
      const evidence = {...event.payload, id: event.id, at: event.at} as StudyEvidence;
      commit(recordStudySessionAttempt(current, evidence));
      setError('');
      setResumed(false);
    } catch (cause) {setError((cause as Error).message);}
    finally {checking.current = false;}
  };

  const advance = () => {
    const current = roundRef.current;
    if (!current) return;
    commit(advanceStudySession(current));
    setSelectedTiles(undefined);
    setRuleOpen(false);
    setError('');
    setResumed(false);
  };

  const insertLetter = (letter: string) => {
    const current = roundRef.current;
    if (!current || studySessionStep(current)?.feedback) return;
    const field = answerRef.current;
    const start = field?.selectionStart ?? current.draft.length;
    const end = field?.selectionEnd ?? start;
    const next = current.draft.slice(0, start) + letter + current.draft.slice(end);
    if (next.length > 4000) return;
    editDraft(next);
    requestAnimationFrame(() => {answerRef.current?.focus({preventScroll: true}); answerRef.current?.setSelectionRange(start + 1, start + 1);});
  };

  const openRule = () => {
    markHelp();
    setRuleOpen(true);
    requestAnimationFrame(() => ruleHeadingRef.current?.focus());
  };

  const closeRule = () => {
    setRuleOpen(false);
    requestAnimationFrame(() => ruleToggleRef.current?.focus({preventScroll: true}));
  };

  const startFresh = (size: StudySessionSize) => {
    if (!route) return;
    const target = `${route.source}~${size}`;
    const next = startStudySession({source: route.source, size, id: target}, history, learning.accountScope);
    if (!next) {setNotice('Все ошибки из этой очереди уже разобраны. Можно продолжить свой маршрут.'); return;}
    // Remember the explicit choice before navigation can resume the old size.
    // A generic ~10 link may already be showing a parked ~5 or ~15 round at this URL.
    commit(round?.retiredInputs ? {...next, retiredInputs: round.retiredInputs} : next);
    if (target !== route.id && target !== id) {navigate('session', target); return;}
    setPrepared(false); setError(''); setNotice(''); setResumed(false); setRuleOpen(false);
  };

  if (!route) return <section className="learning-session session-empty"><BookOpen size={30}/><h1>Выбери тему для практики</h1><p>Открой тему в курсе или вернись к плану на сегодня.</p><div className="session-actions"><button className="button green" onClick={() => navigate('route')}>Открыть курс<ArrowRight size={18}/></button><button className="text-button" onClick={() => navigate('today')}>На сегодня</button></div></section>;

  if (!round || !report) return <section className="learning-session session-empty">
    <BookOpen size={30}/>
    <p className="session-eyebrow">Короткая практика</p>
    <h1>{route.source === 'mistakes' ? 'Нет ошибок для повторения' : 'В этой теме пока нет короткой практики'}</h1>
    <p>{route.source === 'mistakes' ? 'Здесь появятся неверные ответы и формы, в которых нужно поправить диакритику. Сейчас подход не начат: 0 ответов.' : 'Ответов пока нет. Правило, примеры и полный материал доступны в теме.'}</p>
    <div className="session-actions"><button className="button green" onClick={() => navigate(route.source === 'mistakes' ? 'today' : 'deep', route.source === 'mistakes' ? undefined : route.source + '~study')}>{route.source === 'mistakes' ? 'К плану на сегодня' : 'Открыть тему'}<ArrowRight size={18}/></button><button className="text-button" onClick={() => navigate('route')}>Весь курс</button></div>
  </section>;

  if (route.source === 'mistakes' && !round.items.length) {
    return <section className="learning-session session-empty">
      <h1 ref={resultHeadingRef} tabIndex={-1}>Все задания этого разбора сняты</h1>
      {sessionArchive(round)}
      {storageWarning && <p role="status">После обновления страницы архив может быть недоступен.</p>}
      <div className="session-actions">
        {selectStudyMistakes(history).length > 0 &&
          <button className="button green" onClick={() => startFresh(route.size)}>Разобрать другие ошибки</button>}
        <button className="text-button" onClick={() => navigate('today')}>К плану на сегодня</button>
      </div>
    </section>;
  }

  if (round.phase === 'complete') {
    const canRepeat = route.source !== 'mistakes' || selectStudyMistakes(history).length > 0;
    const firstErrors = round.attempts.filter(answer => answer.pass === 'first' && (answer.status === 'incorrect' || answer.status === 'spelling')).length;
    const state = chapter ? chapterLearningState(chapter, history) : null;
    const nextChapter = chapter ? chapterNeighbors(chapter.id).next : undefined;
    const repeatErrors = () => route.source === 'mistakes' ? startFresh(5) : navigate('session', 'mistakes~5');
    const nextAction = report.answered === 0
      ? {title: 'Начни с первого задания', description: 'В этом подходе пока нет ответов. Результат появится после практики.', label: 'Начать практику', run: () => startFresh(route.size)}
      : report.deferred > 0
        ? {title: 'Вернись к сложным примерам', description: `После разбора осталось повторить: ${report.deferred}. Правило можно открыть рядом с заданием.`, label: 'Повторить ошибки', run: repeatErrors}
        : chapter && state?.practiceComplete && !state.independent
          ? {title: 'Проверь себя без подсказок', description: 'Ты закончил практику. Попробуй применить правило на новых примерах.', label: 'Проверить себя', run: () => navigate('deep-practice', chapter.id + '~control')}
          : chapter && state?.independent && nextChapter
            ? {title: `Следующая тема: ${nextChapter.title}`, description: 'Ты уже проверил себя. Можно идти дальше. Повторение останется в плане.', label: 'Открыть следующую тему', run: () => navigate('deep', nextChapter.id + '~study')}
            : chapter && !state?.practiceComplete
              ? {title: 'Продолжи практику по теме', description: `В теме выполнено ${state?.practiceAnswered ?? 0} из ${state?.practiceTotal ?? 0} заданий. Следующий подход начнётся с тех, которые ещё не встречались.`, label: 'Продолжить практику', run: () => startFresh(route.size)}
              : {title: 'Вернись к своему плану', description: 'На сегодня собраны следующая тема и повторения, которым уже подошло время.', label: 'На сегодня', run: () => navigate('today')};
    const metrics = [
      {value: report.independent, label: 'Верно без помощи', detail: 'с первого ответа'},
      {value: report.assisted, label: 'Верно с помощью', detail: 'с первого ответа'},
      {value: firstErrors, label: 'С ошибкой', detail: 'в первом ответе'},
    ];
    return <section className="learning-session session-results">
      {chapter ? <SessionHeader chapter={chapter} title="Результат практики" navigate={navigate} helpNavigate={helpNavigate}/> : <button className="text-button session-back" onClick={() => navigate('today')}><ArrowLeft size={17}/>На сегодня</button>}
      <div className="session-result-body">
        <p className="session-eyebrow">{route.source === 'mistakes' ? 'Разбор ошибок' : 'Короткий подход'}</p>
        {chapter ? <h2 className="session-result-title" ref={resultHeadingRef} tabIndex={-1}>{report.answered ? 'Подход завершён' : 'Пока нет ответов'}</h2> : <h1 className="session-result-title" ref={resultHeadingRef} tabIndex={-1}>{report.answered ? 'Подход завершён' : 'Пока нет ответов'}</h1>}
        <p className="session-result-count">Выполнено <strong>{report.answered} из {report.total}</strong> заданий</p>
        {guestNotice}
        {sessionArchive(round)}
        <dl className="session-result-grid">{metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd><span>{metric.detail}</span></div>)}</dl>
        {(report.repaired > 0 || report.deferred > 0 || report.pending > 0) && <p className="session-result-repairs">{report.repaired > 0 && <span>Исправлено после разбора: <strong>{report.repaired}</strong>.</span>}{report.deferred > 0 && <span>Нужно повторить: <strong>{report.deferred}</strong>.</span>}{report.pending > 0 && <span>Объяснений для самопроверки: <strong>{report.pending}</strong>. Они не получают автоматической оценки.</span>}</p>}
        <p className="session-result-note">Верные ответы без помощи и исправления сохраняются отдельно. Повтори правило через несколько дней.</p>
        {storageWarning && <p className="session-storage-note" role="status">Продолжение после обновления сейчас недоступно. Ответы сохраняются отдельно в истории курса.</p>}
        {error && <p className="session-error" role="alert">{error}</p>}
        <section className="session-next-step" aria-labelledby="session-next-title"><p className="session-eyebrow">Следующий шаг</p><h3 id="session-next-title">{nextAction.title}</h3><p>{nextAction.description}</p><button className="button green" onClick={nextAction.run}>{nextAction.label}<ArrowRight size={18}/></button></section>
        <div className="session-result-links"><button className="text-button" onClick={() => navigate('today')}>К плану на сегодня</button>{chapter && <button className="text-button" onClick={() => navigate('deep', chapter.id + '~study')}><BookOpen size={16}/>Открыть правило</button>}</div>
        {canRepeat && <details className="session-new-round"><summary>Выбрать другой размер подхода</summary><p>{route.source === 'mistakes' ? 'В новом подходе будут только ошибки, которые ещё нужно исправить.' : 'Сначала возьмём задания этой темы, которые ещё не встречались.'}</p><div role="group" aria-label="Размер нового подхода">{sizes.map(size => <button type="button" key={size} onClick={() => startFresh(size)}>{size}<span>заданий</span><ArrowRight size={16}/></button>)}</div></details>}
        {notice && <p role="status" className="session-notice">{notice}</p>}
        <section className="session-report"><h3>Все ответы и объяснения</h3><p>Первый ответ и повтор показаны отдельно. Можно открыть любой пример.</p>
          {round.items.map((reference, index) => {
            const owner = deepChapterMap.get(reference.chapterId);
            const exercise = owner?.exercises.find(value => value.id === reference.exerciseId);
            if (!owner || !exercise) return null;
            const shownExercise = plainTask(exercise);
            const answers = round.attempts.filter(value => value.exerciseId === reference.exerciseId);
            const last = answers.at(-1);
            const label = !last ? 'Пока без ответа' : last.status === 'pending' ? 'Самопроверка' : last.status !== 'correct' ? 'Нужно повторить' : last.pass === 'repair' ? 'Исправлено после разбора' : last.assisted ? 'Верно с помощью' : 'Верно без помощи';
            return <details key={reference.exerciseId} className={'session-report-item ' + (last?.status ?? 'unanswered')}>
              <summary><span className="session-report-number">{index + 1}</span><span>{owner.title}<small>{phraseInstruction(exercise.template) ?? kindLabels[exercise.kind]}</small></span><strong>{label}</strong></summary>
              <div className="session-report-content"><p className="session-report-prompt"><RomanianText text={shownExercise.prompt} chapterId={owner.id} navigate={navigate}/></p>
                {shownExercise.context && <p><RomanianText text={shownExercise.context} chapterId={owner.id} navigate={navigate}/></p>}
                <SavedStudyAnswer learning={learning} chapter={owner} exerciseId={last?.exerciseId}>
                {answers.map((answer, answerIndex) => <p key={answer.eventId}><strong>{answerIndex ? 'Повторный ответ' : 'Первый ответ'}:</strong> <span className="session-saved-answer">{answer.answer}</span>{answer.assisted && <small className="session-help-label">с помощью</small>}</p>)}
                {last?.canonical && <p><strong>Принятый вариант:</strong> <RomanianText text={answerSentence(exercise, last.canonical)} chapterId={owner.id} navigate={navigate}/></p>}
                {last && savedMarksNote(exercise, receiptFor(last))}
                {last && <AnswerDetail learning={learning} chapter={owner} item={exercise} receipt={receiptFor(last)}/>}
                {last && <p><RomanianText text={shownExercise.explanation} chapterId={owner.id} navigate={navigate}/></p>}
                </SavedStudyAnswer>
                {last?.status === 'pending' && <p className="session-fine-print">Сопоставь своё объяснение с ориентиром выше. Автоматическая правильность здесь не выставляется.</p>}
                <button className="text-button" onClick={() => navigate('deep', owner.id + '~study')}><BookOpen size={16}/>Полный разбор темы<ArrowRight size={16}/></button>
              </div>
            </details>;
          })}
        </section>
      </div>
    </section>;
  }

  if (!step || !item || !chapter) return <section className="learning-session session-empty"><h1>Обновим этот подход</h1><p>Материалы темы изменились. Вернись к плану и открой практику заново.</p><button className="button green" onClick={() => navigate('today')}>На сегодня</button></section>;

  if (!prepared) {
    const topics = [...new Set(round.items.map(reference => reference.chapterId))].map(chapterId => deepChapterMap.get(chapterId)!);
    const texts = round.items.flatMap(reference => {
      const exercise = deepChapterMap.get(reference.chapterId)!.exercises.find(value => value.id === reference.exerciseId)!;
      return [exercise.prompt, exercise.context ?? '', ...(exercise.choices ?? [])];
    });
    const support = route.source === 'mistakes' ? null : studySessionPreparation(chapter, item, texts);
    return <section className="learning-session session-preparation">
      <SessionHeader chapter={chapter} title={route.source === 'mistakes' ? 'Разбор ошибок' : 'Практика по теме'} navigate={navigate} helpNavigate={helpNavigate}/>
      <div className="session-prep-body">
        <p className="session-eyebrow">{chapter.level} · короткий подход</p>
        <h2>{route.source === 'mistakes' ? 'Вернёмся к сложным примерам' : chapter.title}</h2>
        {sessionArchive(round)}
        <p className="session-lead">{route.source === 'mistakes' ? 'Повторим ошибки из знакомых тем. После каждого ответа будет объяснение.' : 'Один пример за раз. Проверь ответ, прочитай объяснение и двигайся дальше.'} Правило и перевод можно открыть в любой момент.</p>
        {guestNotice}
        <section className="session-prep-goals"><h3>{route.source === 'mistakes' ? 'Темы подхода' : 'Что потренируем'}</h3>
          {route.source === 'mistakes' ? <ul>{topics.map(topic => <li key={topic.id}><span>{topic.level} · {topic.title}</span><button className="text-button" onClick={() => helpNavigate('deep', topic.id + '~study')}>Правило<ArrowRight size={15}/></button></li>)}</ul> : <ul>{chapter.objectives.slice(0, 3).map(objective => <li key={objective.id}>{objective.label}</li>)}</ul>}
        </section>
        {support && (support.vocabulary.length > 0 || support.example) && <details className="session-prep-support" onToggle={event => {if (event.currentTarget.open) markHelp();}}><summary>Вспомнить слова и пример из темы</summary>
          {support.vocabulary.length > 0 && <dl>{support.vocabulary.map(word => <div key={word.ro}><dt lang="ro"><RomanianText text={word.ro} chapterId={chapter.id} onLookup={() => markHelp()} navigate={helpNavigate}/></dt><dd>{word.ru}</dd></div>)}</dl>}
          {support.example && <div className="session-prep-example"><strong lang="ro"><RomanianText text={support.example.ro} chapterId={chapter.id} onLookup={() => markHelp()} navigate={helpNavigate}/></strong><p>{support.example.ru}</p><p className="session-fine-print"><RomanianText text={support.example.why} chapterId={chapter.id} onLookup={() => markHelp()} navigate={helpNavigate}/></p></div>}
        </details>}
        <div className="session-prep-start"><h3>Сколько заданий возьмём?</h3><div className="session-size-choice" role="group" aria-label="Количество заданий в подходе">{sizes.map(size => <button type="button" key={size} className={route.size === size ? 'selected' : ''} aria-pressed={route.size === size} onClick={() => {if (route.size !== size) startFresh(size);}}>{size}<span>заданий</span></button>)}</div>
          <p className="session-fine-print">{round.items.length < route.size ? `Сейчас доступно ${round.items.length} заданий. ` : ''}Каждый сложный пример вернётся ещё один раз после разбора.</p>
          <button className="button green" onClick={() => {setPrepared(true); setResumed(false); requestAnimationFrame(() => focusSessionHeading(taskHeadingRef.current));}}>Начать практику<ArrowRight size={18}/></button>
        </div>
        {error && <p className="session-error" role="alert">{error}</p>}
        {storageWarning && <p className="session-storage-note" role="status">Продолжение после обновления сейчас недоступно. Ответы сохраняются отдельно в истории курса.</p>}
      </div>
    </section>;
  }

  const helped = step.pass === 'repair' || round.helpedExerciseIds.includes(item.id)
    || history.some(evidence => evidence.action === 'help' && evidence.chapterId === chapter.id && evidence.targetId === item.id);
  const familiar = history.some(evidence => evidence.action === 'attempt' && evidence.chapterId === chapter.id && evidence.familyId === item.familyId
    && !round.attempts.some(answer => answer.eventId === evidence.id));
  const progress = step.position - (feedback ? 0 : 1);
  const nextLabel = step.position < step.total ? 'Дальше' : step.pass === 'first' && report.repairRemaining ? 'К повтору ошибок' : 'Посмотреть результат';
  const shown = plainTask(item);
  const presentation = tiles
    ? {instruction: 'Собери фразу', conditions: shown.prompt, context: shown.context, task: '', translation: '', gap: undefined, input: 'long'}
    : exercisePresentation(shown);
  const ruleTable = exerciseRuleTable(chapter, item);
  const ruleObjective = feedback && objectiveMarker(chapter, item.objectiveId, true);
  const shortField = <input ref={element => {answerRef.current = element;}} id="session-answer" type="text" lang="ro" className={'session-short-input' + (presentation.gap?.fragment ? ' is-fragment' : '')} maxLength={4000} autoComplete="off" autoCapitalize="off" spellCheck={false} value={round.draft} disabled={!!feedback} aria-label={presentation.gap?.fragment ? 'Пропущенный фрагмент' : 'Твой ответ'} onChange={event => editDraft(event.target.value)} onKeyDown={event => {if (event.key === 'Enter' && !event.nativeEvent.isComposing) {event.preventDefault(); check();}}}/>;
  const translatedText = (text: string) => <RomanianText text={text} chapterId={chapter.id} onLookup={() => markHelp()} navigate={helpNavigate}/>;

  return <section className="learning-session">
    <SessionHeader chapter={chapter} title={route.source === 'mistakes' ? 'Разбор ошибок' : 'Практика по теме'} navigate={navigate} helpNavigate={helpNavigate} task/>
    <div className={'session-workspace' + (ruleOpen ? ' has-rule' : '')}>
      <div className="session-main">
        <div className="session-progress"><div className="session-progress-label"><span>{step.pass === 'repair' ? 'Повтор' : 'Задание'} {step.position} из {step.total}</span><span>{step.pass === 'repair' ? 'После разбора' : 'Практика с опорой'}</span></div><progress max={step.total} value={progress} aria-label={step.pass === 'repair' ? 'Прогресс повтора ошибок' : 'Прогресс практики'}/></div>
        {guestNotice}
        {resumed && <p className="session-notice" role="status">Продолжаем сохранённый подход.</p>}
        {sessionArchive(round)}
        {storageWarning && <p className="session-storage-note" role="status">Продолжение после обновления сейчас недоступно. Ответы сохраняются отдельно в истории курса.</p>}
        <SavedStudyAnswer learning={learning} chapter={chapter}
          exerciseId={resumed ? feedback?.exerciseId : undefined} skip={advance}>
        <article className="session-task" key={item.id + ':' + step.pass} aria-labelledby="session-task-title">
          <h2 id="session-task-title" ref={taskHeadingRef} tabIndex={-1}>{translatedText(presentation.instruction)}{stressMarker(item) && <span className="rl-ds-visually-hidden">{stressMarker(item)}</span>}</h2>
          {hasLessonAudio(item) && <LessonAudio key={item.id + ':' + step.pass} item={item} answered={!!feedback}
            busy={recordingHelp} onPlayback={ok => setPlayed(ok ? focusKey : undefined)}
            onHelp={() => revealAudioHelp()} onDefer={() => {
              if (!recording.current && roundRef.current) {
                persist(roundRef.current);
                navigate('today');
              }
            }}/>}
          {needsPlayback && !feedback && <p>Перед проверкой прослушай запись. Можно отложить подход и продолжить с этого места.</p>}
          {presentation.conditions && <div className="session-conditions">{translatedText(presentation.conditions)}</div>}
          {presentation.translation && <p className="session-visible-translation"><span>Значение:</span> {presentation.translation}</p>}
          {presentation.context && <div className="session-context">{translatedText(presentation.context)}</div>}
          <form onSubmit={event => {event.preventDefault(); check();}}>
            {tiles ? <>
              <WordBank tokens={tiles.tokens} selectedIndices={tiles.selectedIndices ?? []} checked={!!feedback}
                onChange={indices => {
                  setSelectedTiles(indices);
                  editDraft(tiles.phrase(indices));
                }}/>
              {invalidTiles && <p>{feedback ? 'Твой ответ' : 'Собери фразу заново. Прежний черновик'} — <span lang="ro">{feedback?.answer ?? round.draft}</span></p>}
            </> : presentation.gap ? <div className={'session-sentence' + (presentation.gap.fragment ? ' has-fragment' : '')} lang="ro"><span>{translatedText(presentation.gap.before)}</span>{shortField}<span>{translatedText(presentation.gap.after)}</span></div> : <>
              {presentation.task && <p className="session-prompt" lang="ro">{translatedText(presentation.task)}</p>}
              {item.kind === 'choice' && item.choices ? <fieldset className="session-options"><legend className="sr-only">Выбери один ответ</legend><ChoiceOptions name={`answer-${item.id}`} choices={orderedOptions(item.choices, round.id + ':' + item.id)} answer={round.draft} onChange={editDraft} gradeChoice={feedback ? choice => choice === feedback.answer ? feedback.status : gradeDeepAnswer(choice,item).status : undefined} renderChoice={choice => audioChoiceLanguage(item) === "ru" ? <span lang="ru">{choice}</span> : <RomanianText text={choice} chapterId={chapter.id} interactive={false}/>}/></fieldset> : <div className="session-written-answer">
                <label htmlFor="session-answer">{item.kind === 'explain' ? 'Твоё объяснение' : presentation.input === 'long' ? 'Твой ответ целиком' : 'Твой ответ'}</label>
                {presentation.input === 'short' ? shortField : <textarea ref={element => {answerRef.current = element;}} id="session-answer" lang={item.kind === 'explain' ? 'ru' : 'ro'} rows={item.kind === 'explain' ? 5 : 3} maxLength={4000} autoComplete="off" autoCapitalize="off" spellCheck={false} value={round.draft} disabled={!!feedback} onChange={event => editDraft(event.target.value)} onKeyDown={event => {if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {event.preventDefault(); check();}}}/>}
                {item.kind === 'explain' && <p className="session-input-note">Можно по-русски. После ответа появится ориентир для самопроверки.</p>}
                {presentation.input === 'long' && <p className="session-keyboard-note">Ctrl / ⌘ + Enter — проверить · Enter — новая строка</p>}
              </div>}
            </>}
            {!tiles && item.kind !== 'choice' && item.kind !== 'explain' && <div className="session-diacritics" role="group" aria-label="Вставить румынскую букву">{['ă', 'â', 'î', 'ș', 'ț'].map(letter => <button key={letter} type="button" lang="ro" aria-label={`Вставить ${letter}`} disabled={!!feedback} onMouseDown={event => event.preventDefault()} onClick={() => insertLetter(letter)}>{letter}</button>)}</div>}
            <div className="session-help-actions">
              {!feedback && <button className="text-button" type="button" disabled={recordingHelp} aria-expanded={hintOpen} aria-controls="session-hint" onClick={() => {
                const current = roundRef.current;
                if (!current) return;
                if (hintOpen) commit({...current, hintOpen: false, updatedAt: new Date().toISOString()});
                else if (item.audio) void revealAudioHelp(true);
                else markHelp(true);
              }}>Подсказка</button>}
              <button ref={ruleToggleRef} className="text-button" type="button" aria-expanded={ruleOpen} aria-controls="session-rule" onClick={() => ruleOpen ? closeRule() : openRule()}>{ruleOpen ? 'Скрыть правило' : 'Посмотреть правило'}</button>
            </div>
            {hintOpen && <aside id="session-hint" className="session-hint"><strong>Подсказка</strong><p>{translatedText(shown.hint)}</p></aside>}
            {!feedback && <div className="session-submit"><button className="button green" type="submit" disabled={needsPlayback||recordingHelp||invalidTiles||!round.draft.trim()}>{item.kind === 'explain' ? 'Сохранить и сверить' : 'Проверить'}</button></div>}
          </form>
          {!feedback && <p className="session-help-note" role={helped ? 'status' : undefined}>{helped ? step.pass === 'repair' ? 'Повтор после разбора учитывается как практика с опорой.' : 'Для этого ответа открыта помощь. Он учитывается как практика с опорой.' : 'Ответ с подсказкой учитывается как практика с опорой.'}</p>}
          {error && <p role="alert" className="session-error">{error}</p>}
          {feedback && <section className={'session-feedback ' + feedback.status} aria-labelledby="session-feedback-title">
            <div className="session-feedback-title"><span aria-hidden="true">{feedback.status === 'correct' ? <CheckCircle2 size={24}/> : feedback.status === 'pending' ? <BookOpen size={24}/> : <RotateCcw size={24}/>}</span><h3 id="session-feedback-title" ref={feedbackHeadingRef} tabIndex={-1}>{feedbackTitle(feedback)}</h3></div>
            {feedback.canonical && <div className="session-canonical"><span>{feedbackText === feedback.canonical ? 'Возможный ответ' : 'Фраза целиком'}</span><strong><RomanianText text={feedbackText} chapterId={chapter.id} navigate={helpNavigate}/></strong></div>}
            {savedMarksNote(item, feedbackReceipt)}
            <AnswerDetail learning={learning} chapter={chapter} item={item} receipt={feedbackReceipt}/>
            <div className="session-explanation"><strong>{feedback.status === 'pending' ? 'Ориентир для самопроверки' : 'Почему так'}</strong><p><RomanianText text={shown.explanation} chapterId={chapter.id} navigate={helpNavigate}/></p></div>
            {alternatives.length > 0 && <details className="session-accepted"><summary>Другие допустимые варианты</summary><ul>{alternatives.map(answer => <li key={answer}><RomanianText text={answer} chapterId={chapter.id} navigate={helpNavigate}/></li>)}</ul></details>}
            <p className="session-feedback-note" role="status">{feedback.status === 'pending' ? 'Свободное объяснение требует проверки по смыслу и не получает автоматическую оценку.' : feedback.status !== 'correct' ? step.pass === 'first' ? 'Этот пример вернётся ещё один раз в конце подхода.' : 'Пример остаётся в отчёте. К нему можно вернуться после чтения правила.' : step.pass === 'repair' ? 'Исправление отмечено отдельно от первого ответа.' : feedback.assisted ? 'Верный ответ отмечен как практика с помощью.' : 'Верно с первого ответа в этом подходе.'}</p>
            <div className="session-feedback-actions"><button className="button green" onClick={advance}>{nextLabel}<ArrowRight size={18}/></button></div>
          </section>}
          <ExerciseLanguageHelp key={item.id + ':' + step.pass + ':language'} texts={languageTexts} chapterId={chapter.id} translation={item.translation} onHelp={() => markHelp()} navigate={helpNavigate}/>
          {familiar && !feedback && <p className="session-fine-print">Этот пример уже встречался. Сейчас ты тренируешь знакомый материал.</p>}
        </article>
        </SavedStudyAnswer>
        <footer className="session-footer"><button className="text-button" onClick={() => navigate('today')}><Pause size={15}/>Продолжить позже</button><span>{guest ? 'Черновик доступен в этой вкладке.' : 'Место и ответ сохраняются.'}</span></footer>
      </div>
      {ruleOpen && <aside id="session-rule" className="session-rule" aria-labelledby="session-rule-title" onKeyDown={event => {if (event.key === 'Escape') {event.preventDefault(); closeRule();}}}>
        <div className="session-rule-topline"><p className="session-eyebrow">Правило рядом</p><button className="session-rule-close" type="button" aria-label="Закрыть правило" onClick={closeRule}><X size={20}/></button></div>
        <h2 id="session-rule-title" ref={ruleHeadingRef} tabIndex={-1}>{chapter.title}</h2>
        {ruleObjective && <p className="session-rule-objective">{ruleObjective}</p>}
        <p>{translatedText(chapter.summary)}</p>
        {ruleTable && <section className="session-rule-table"><h3>{ruleTable.title}</h3><div className="session-rule-scroll" tabIndex={0} role="region" aria-label={ruleTable.title}><table><thead><tr>{ruleTable.headers.map((heading, index) => <th scope="col" key={index}>{translatedText(heading)}</th>)}</tr></thead><tbody>{ruleTable.rows.map((row, rowIndex) => <tr key={rowIndex}>{row.map((cell, columnIndex) => <td key={columnIndex}>{translatedText(cell)}</td>)}</tr>)}</tbody></table></div>{ruleTable.note && <p className="session-fine-print">{translatedText(ruleTable.note)}</p>}</section>}
        <button className="text-button" type="button" onClick={() => helpNavigate('deep', chapter.id + '~study')}><BookOpen size={16}/>Открыть полное правило<ArrowRight size={16}/></button>
        <p className="session-fine-print">Текущий ответ сохранён. Вернись в практику, чтобы продолжить с этого места.</p>
      </aside>}
    </div>
  </section>;
}
