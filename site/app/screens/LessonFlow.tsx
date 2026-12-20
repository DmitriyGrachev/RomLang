'use client';

import {useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {ContentLoadError, loadChapter, loadIndex, loadToday, type ContentIndex, type TodayProjection} from '../../lib/course/content-client.ts';
import {BookText, CircleHelp, Languages, Lightbulb} from 'lucide-react';
import {lessonWordIds} from '../../lib/course/lesson-words.ts';
import {routeLessonIds} from '../../lib/course/speaking-route.ts';
import {isOptionalChapter, pathPrerequisites, lessonNeighbours} from '../../lib/course/learner-path.ts';
import {courseContinuation} from '../../lib/course/next-action.ts';
import {DEEP_VERSION, gradeDeepAnswer, normalizeForAnswerKey, punctuationSlip} from '../../lib/course/deep-grading.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {explainKeyTerms} from '../../lib/course/explain-check.ts';
import {gapWord} from '../../lib/course/gap-word.ts';
import type {StudyEvidence} from '../../lib/course/deep-types.ts';
import {buildLessonSteps, isVisibleLessonStep, lessonEvidence, lessonFeedback, lessonPracticePayload, lessonRepair, theoryScreens} from '../../lib/course/lesson-steps.ts';
import {editLessonReport, emptyLessonDraft, lessonAnswerSelection, lessonTokens, emptyLessonSession, firstUnansweredLessonStep, lessonResults, lessonCheckpointKey,
  lessonReportBudget, missingLessonAnswer, prepareLessonReport, readLessonSession, reconcileLessonSession, rejectedLessonDraft, saveLessonSession,
  finishLessonSession, lessonCursor, lessonStepIncluded, lessonExposureKey, lessonRepairs, readLessonExposure, saveLessonExposure, shouldKeepLessonCheckpoint,
  type LessonDraft, type LessonSession} from '../../lib/course/lesson-session.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button.tsx';
import {AnswerDetail} from '../components/AnswerDetail.tsx';
import {ChoiceOptions} from '../ds/ChoiceOptions.tsx';
import {LessonMission} from './today/MissionCard.tsx';
import AudioRecorder from '../components/AudioRecorder.tsx';
import {LessonReading} from './lesson-reading.tsx';
import {LessonAudio, audioChoiceLanguage} from './lesson-audio.tsx';
import {lessonPresentation, lessonQuestion, stressMarker} from '../../lib/course/exercise-presentation.ts';
import {workbookChapters} from '../../lib/course/workbook-index.ts';
import {plainAsk, plainChoice, plainTask} from '../../lib/course/plain-task.ts';
import {lessonHighlights, lessonOutcome, lessonNext, lessonSpeech, lessonDetail, lessonReason, shownLessonAnswer} from '../../lib/course/lesson-display.ts';
import type {FeedbackBarProps} from '../ds/FeedbackBar.tsx';
import {LessonShell} from '../ds/LessonShell.tsx';
import type {SegmentState} from '../ds/ProgressSegments.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {TypedAnswer} from '../ds/TypedAnswer.tsx';
import {WordBank} from '../ds/WordBank.tsx';
import {lessonStepCounter, speakablePrompt} from '../../lib/course/lesson-chrome.ts';
import {loadDictionaryWords} from '../../lib/course/word-lookup.ts';
import {lessonReturnLabel} from '../shell/routing.ts';
import {ExplainChecklist} from './explain-checklist.tsx';
import {LessonBrief, LessonExample} from './lesson-article.tsx';
import {LessonWords, LessonControls, lessonLanguageHelp, LessonLanguageHelp, type LessonTap, LessonPrompt, loadLessonLanguage} from './lesson-help.tsx';
import '../ds/tokens.css';
import './lesson-audio.css';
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

export default function LessonFlow({chapterId, learning, navigate, onClose, returnLabel, account}: {
  chapterId: string;
  learning: Learning;
  navigate: Navigate;
  /** Leaves the lesson; the shell returns to where the learner came from. Defaults to «Сегодня». */
  onClose?: () => void;
  returnLabel?: string;
  account?: ReactNode;
}) {
  return <LoadLesson key={JSON.stringify([learning.accountScope, chapterId])} chapterId={chapterId}
    learning={learning} navigate={navigate} onClose={onClose ?? (() => navigate('today'))}
    returnLabel={returnLabel ?? lessonReturnLabel(onClose ? undefined : 'today')} account={account} />;
}

function LoadLesson({chapterId, learning, navigate, onClose, returnLabel, account}: {
  chapterId: string; learning: Learning; navigate: Navigate; onClose: () => void;
  returnLabel: string; account?: ReactNode;
}) {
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
    return <LessonRun bundle={load.bundle} learning={learning} onClose={onClose} navigate={navigate}
      returnLabel={returnLabel} account={account} />;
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
      {account}
    </LessonShell>
  );
}

const marks = {correct: 'ok', spelling: 'warn', incorrect: 'bad', pending: 'done'} as const;
const lookupError = 'Не удалось проверить ответ на сервере';
const reportLookupError = 'Не удалось проверить вопрос на сервере';
type ReceiptLookup = {
  ids: string;
  snapshot: Learning['snapshot'];
  hasPending: boolean;
} & ({events: Map<string, StudyEvidence>; queuedEventIds: ReadonlySet<string>; error?: false} | {error: true});

export function LessonRun({bundle, learning, onClose, navigate, returnLabel = lessonReturnLabel(), account}: {
  bundle: ChapterBundle; learning: Learning; onClose: () => void; navigate?: Navigate;
  returnLabel?: string; account?: ReactNode;
}) {
  const {chapter, coverage, visuals, sources} = bundle;
  const {profile, soundChapterId, grammarChapterId} = chapter as typeof chapter & {
    profile?: string; soundChapterId?: string; grammarChapterId?: string;
  };
  const isPhrase = profile === 'phrase';
  const {accountScope, lookupReceipts, send, sendPrepared, status, hasPending, pendingEventIds, snapshot} = learning;
  const [storageKey] = useState(() => lessonCheckpointKey(accountScope, chapter.id, bundle));
  const exposureKey = lessonExposureKey(accountScope, chapter.id);
  // Stable choice positions let an editable choice survive journal updates and reopen.
  const base = useMemo(() => buildLessonSteps(chapter, [], coverage, 0, bundle.presentation), [chapter, coverage, bundle.presentation]);
  const lastTheoryIndex = base.findLastIndex(step => step.kind === 'theory' && isVisibleLessonStep(step));
  const chapterHistory = useMemo(() => learning.snapshot.study.filter(event =>
    event.chapterId === chapter.id && event.chapterVersion === DEEP_VERSION), [learning.snapshot.study, chapter.id]);
  const theoryRead = chapterHistory.some(event => event.action === 'read');
  const [saved] = useState(() => readLessonSession(accountScope, storageKey, base, chapter.id));
  const [checkpointState, setSession] = useState<LessonSession | null>(() => saved ?? emptyLessonSession);
  const checkpointSession = checkpointState ?? emptyLessonSession;
  const [restoreTheory, setRestoreTheory] = useState(() =>
    !theoryRead && lastTheoryIndex >= 0 && (saved?.index ?? 0) > lastTheoryIndex);
  const [readingOpen, setReadingOpen] = useState(false);
  const [catalog, setCatalog] = useState<ContentIndex['deep']>();
  const [today, setToday] = useState<TodayProjection>();
  const chapterTitles = useMemo(() => catalog && new Map(catalog.map(entry => [entry.id, entry.title])), [catalog]);
  const [voice, setVoice] = useState(false);
  const feedbackRef = useRef<((correct: boolean, text?: string) => void) | null>(null);
  const soundReceipt = useRef<string | null>(null);
  const [panel, setPanel] = useState<'hint' | 'languageHelp' | 'rule' | 'answer'>();
  const [played, setPlayed] = useState<string>();
  const [savingHelp, setSavingHelp] = useState(false);
  const helpPending = useRef(false);
  const [error, setError] = useState('');
  const [editingReport, setEditingReport] = useState<string>();
  const [lookup, setLookup] = useState<ReceiptLookup>();
  const [lookupRetry, setLookupRetry] = useState(0);
  const viewed = useRef(false);
  const submitted = useRef<LessonSession>(null);
  const submittingReport = useRef<LessonSession>(null);
  const advanced = useRef<LessonSession>(null);
  const scene = useRef<HTMLElement>(null);
  const exposed = useRef<Set<string>>(null);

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

  const history = useMemo(() => new Map(chapterHistory.map(event => [event.id, event])), [chapterHistory]);
  const conflicts = useMemo(() => new Map(learning.conflicts.map(({event, reason}) =>
    [event.id, {evidence: lessonEvidence(event), reason}])), [learning.conflicts]);
  const reportIds = Object.values(checkpointSession.drafts).flatMap(({reportEvent}) =>
    reportEvent && !(pendingEventIds?.has(reportEvent.id) ?? hasPending) ? [reportEvent.id] : []);
  const attemptIds = Object.values(checkpointSession.receipts).filter(id => !conflicts.has(id));
  const missingIds = [...new Set([...attemptIds, ...reportIds])].filter(id => !history.has(id)).join(' ');
  useEffect(() => {
    if (!missingIds || status === 'loading') return;
    let current = true;
    const request = {ids: missingIds, snapshot, hasPending};
    void lookupReceipts(missingIds.split(' ')).then(({events, queuedEventIds}) => {
      if (current) setLookup({...request, queuedEventIds, events: new Map(events.filter(event => event.type === 'study')
        .map(event => [event.id, lessonEvidence(event)]))});
    }, () => { if (current) setLookup({...request, error: true}); });
    return () => { current = false; };
  }, [missingIds, lookupReceipts, status, hasPending, snapshot, lookupRetry]);

  const currentLookup = lookup?.ids === missingIds && lookup.snapshot === snapshot
    && lookup.hasPending === hasPending ? lookup : undefined;
  const failedReceiptIds = currentLookup?.error ? new Set(missingIds.split(' ')) : undefined;
  const remote = currentLookup?.error ? undefined : currentLookup;
  const {session, steps, attempts, unconfirmedAttempts: queuedAttempts, rejected, savedReports} = useMemo(() => reconcileLessonSession(base, checkpointSession, {
    chapterId: chapter.id, history, conflicts, remote: remote?.events, queuedEventIds: remote?.queuedEventIds, hasPending, pendingEventIds,
  }), [base, checkpointSession, chapter.id, history, conflicts, remote, hasPending, pendingEventIds]);
  // A resumed read can be acknowledged without moving the saved queue position.
  const clamped = restoreTheory && !theoryRead;
  const index = clamped ? lastTheoryIndex : session.revisitId
    ? steps.findIndex(step => step.id === session.revisitId) : session.index;
  const step = steps[index];
  const visibleSteps = steps.filter(entry => lessonStepIncluded(entry, session));
  const visibleIndex = step ? visibleSteps.indexOf(step) : undefined;
  const deferred = visibleSteps.filter(entry => session.deferredIds?.includes(entry.id));
  const previous = lessonCursor(steps, session, index - 1, -1);
  const [part, setPart] = useState<{id: string; page: number}>();
  const page = part && part.id === step?.id ? part.page : 0;
  const brief = step?.kind === 'theory' ? step.brief : undefined;
  const screens = step?.kind === 'theory' && !brief ? theoryScreens(step) : [];
  const screen = screens[page];
  const parts = brief?.length ?? screens.length;
  const moreTheory = page + 1 < parts;
  const firstExample = isPhrase && index === 0 && !page ? chapter.examples[0] : undefined;
  const rejection = step && rejected.get(step.id);
  useEffect(() => {
    if (!checkpointState) return;
    saveLessonSession(accountScope, storageKey, session);
    if (session !== checkpointState) {
      // Commit the reconciled checkpoint so later snapshots cannot bring back discarded IDs.
      setSession(current => current === checkpointState ? session : current);
      if (rejection) setError(rejection);
    }
  }, [accountScope, checkpointState, rejection, session, storageKey]);

  const practice = step?.kind === 'practice' ? step : undefined;
  const draft = (practice && session.drafts[practice.id]) ?? emptyLessonDraft;
  const exercise = practice?.exercise;
  // Words on the screen. Grading, sound and saved answers keep the authored task.
  const shown = useMemo(() => exercise && plainTask(exercise), [exercise]);
  const needsPlayback = !!exercise?.audio && played !== practice?.id;
  const receipt = practice && attempts.get(practice.id);
  const result = receipt && exercise ? lessonFeedback(receipt, exercise) : undefined;
  const pending = result?.status === 'pending';
  const waiting = Boolean(practice && session.receipts[practice.id] && !receipt);
  // Use matched local answers for guest results. Questions still need a server receipt.
  const guest = accountScope === null && status === 'signin';
  const unconfirmedAttempts = guest ? new Set<string>() : queuedAttempts;
  const pendingAnswers = steps.filter(entry => session.receipts[entry.id]
    && (!attempts.has(entry.id) || unconfirmedAttempts.has(entry.id)));
  const waitingCount = pendingAnswers.filter(entry => visibleSteps.includes(entry)).length;
  const archivedWaiting = pendingAnswers.length - waitingCount;
  const lookupFailure = currentLookup?.error
    ? attemptIds.some(id => !history.has(id)) ? lookupError : reportLookupError : undefined;
  const progress = {attempts, savedReports, unconfirmedAttempts};
  const keepSummaryCheckpoint = !step && shouldKeepLessonCheckpoint(steps, session, progress);
  const lastTheory = index === lastTheoryIndex;
  const answer = receipt?.answer ?? draft.answer;
  const {selected, hint, languageHelp} = draft;
  const summaryQuestions = step ? [] : steps.flatMap(entry => {
    const report = session.drafts[entry.id]?.report;
    return entry.kind === 'practice' && (report?.trim() || editingReport === entry.id) ? [entry] : [];
  });
  const overlay = practice?.presentation;
  const listen = overlay?.as === 'listen' && voice ? overlay.say : undefined;
  const textOnly = draft.textOnly || (practice?.repair && session.drafts[practice.exercise.id]?.textOnly)
    || Boolean(overlay && practice && answer && !lessonAnswerSelection(practice, answer));
  const plainGap = overlay?.as === 'listen' && !voice && !answer && !receipt;
  const choices = !textOnly && !plainGap ? practice?.choices : undefined;
  const tokens = practice && !textOnly ? lessonTokens(practice) : undefined;
  const showingAnswer = panel === 'answer' && draft.skipped === true && !result && !waiting;
  const rule = chapter.brief?.find(screen => screen.tasks.some(task => chapter.id + '.' + task === exercise?.id))
    ?? chapter.brief?.find(screen => screen.section === practice?.sectionKey);
  const section = chapter.sections.find(section => section.key === practice?.sectionKey);
  const modelAnswer = exercise && (showingAnswer || result?.status === 'incorrect')
    ? shownLessonAnswer(exercise, textOnly || plainGap ? undefined : overlay, result?.canonical) : undefined;
  const displayedAnswer = overlay && !textOnly && modelAnswer ? modelAnswer : result?.canonical;
  const fullSpeech = exercise && result && displayedAnswer ? lessonSpeech(exercise, displayedAnswer,
    overlay?.as === 'listen' ? overlay.say : undefined) : undefined;
  useEffect(() => {
    if (!receipt || !result || soundReceipt.current !== receipt.id) return;
    soundReceipt.current = null;
    if (result.status !== 'pending') feedbackRef.current?.(result.status === 'correct', fullSpeech);
  }, [receipt, result, fullSpeech]);
  const confirmedSelection = receipt && practice ? lessonAnswerSelection(practice, answer) : undefined;
  const romanianChoices = !exercise || audioChoiceLanguage(exercise) === 'ro';
  const exposureId = result && exercise && (result.canonical || practice?.choices || exercise.explanation)
    ? exercise.id : undefined;
  useLayoutEffect(() => {
    const ids = exposed.current ?? readLessonExposure(accountScope, exposureKey, base);
    const previousSize = ids.size;
    if (!exposed.current) {
      // Older checkpoints already carry assistance for hints and retries.
      for (const step of [...base, ...lessonRepairs(base, saved?.repairIds ?? [])]) {
        const draft = saved?.drafts[step.id];
        if (step.kind === 'practice' && (draft?.hint || draft?.languageHelp || draft?.retryAssisted)) ids.add(step.exercise.id);
      }
      exposed.current = ids;
    }
    // Persist the feedback exposure before the learner can leave or reload.
    if (exposureId) ids.add(exposureId);
    if (ids.size !== previousSize) saveLessonExposure(accountScope, exposureKey, ids);
  }, [accountScope, base, exposureId, exposureKey, saved]);
  const ask = textOnly || (overlay?.as === 'listen' && !listen) ? undefined : overlay?.ask && plainAsk(overlay.ask);
  const presentation = shown ? lessonPresentation(shown, ask) : undefined;
  const singleWordGap = overlay?.as === 'listen' && !listen && presentation?.task
    && /^Вставьте только пропущенный фрагмент:/u.test(exercise?.prompt ?? '')
    && exercise?.answers.every(answer => !/\s/u.test(answer));
  const promptSpeech = exercise && !listen && !exercise.audio ? speakablePrompt(exercise.prompt, exercise.kind) : undefined;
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
  const [hintGrammar, setHintGrammar] = useState<{words: Awaited<ReturnType<typeof loadDictionaryWords>>} | {failed: true}>();
  const showWordHelp = panel === 'languageHelp' && languageHelp && !result && !waiting && !!help?.words.length;
  useEffect(() => {
    if (!showWordHelp || hintGrammar) return;
    let active = true;
    void loadDictionaryWords().then(words => {
      if (active) setHintGrammar({words});
    }, () => { if (active) setHintGrammar({failed: true}); });
    return () => { active = false; };
  }, [showWordHelp, hintGrammar]);

  useEffect(() => {
    if (catalog || (step && (!readingOpen || !chapter.prerequisites.length))) return;
    let current = true;
    void loadIndex().then(index => {
      if (current) setCatalog(index.deep);
    }, () => {});
    return () => { current = false; };
  }, [chapter.prerequisites.length, catalog, readingOpen, step]);

  useEffect(() => {
    if (step || today || !isOptionalChapter(chapter.id)) return;
    let current = true;
    void loadToday().then(value => { if (current) setToday(value); }, () => {});
    return () => { current = false; };
  }, [step, today, chapter.id]);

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
    checkpoint({drafts: {...session.drafts, [practice.id]: {...draft, ...change}}});
  }

  function reportDraft(entry: NonNullable<typeof practice>) {
    const attempt = attempts.get(entry.id);
    return session.drafts[entry.id] ?? (attempt ? rejectedLessonDraft(entry, attempt) : emptyLessonDraft);
  }

  function reportContext(entry: NonNullable<typeof practice>, previous: LessonDraft) {
    const attempt = attempts.get(entry.id);
    if (attempt) return {answer: attempt.answer ?? previous.answer, attemptId: attempt.id};
    return previous.reportContext ?? {answer: previous.answer};
  }

  function editReport(entry: NonNullable<typeof practice>, text: string) {
    const previous = reportDraft(entry);
    const next = editLessonReport(previous, text, reportContext(entry, previous));
    if (next !== previous) checkpoint({drafts: {...session.drafts, [entry.id]: next}});
  }

  function retryLookup() {
    // v1 answers lookups from its snapshot, so after a failed load the lookup needs a fresh load first.
    if (status === 'error') void learning.retry();
    setLookup(undefined);
    setLookupRetry(retry => retry + 1);
  }

  function advance(deferId?: string) {
    if (advanced.current === session || helpPending.current) return;
    const deferredIds = deferId ? [...new Set([...(session.deferredIds ?? []), deferId])] : session.deferredIds;
    try {
      if (lastTheory && !theoryRead) send('study', {chapterId: chapter.id, action: 'read'});
      advanced.current = session;
      setPanel(undefined);
      setPart(undefined);
      setPlayed(undefined);
      if (clamped) {
        setRestoreTheory(false);
        checkpoint({});
      } else if (session.revisitId) {
        checkpoint({deferredIds, revisitId: firstUnansweredLessonStep(steps.slice(0, session.index), session.receipts,
          {...session, deferredIds})});
      } else {
        checkpoint({deferredIds, index: lessonCursor(steps, session, session.index + 1)});
      }
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить чтение.');
    }
  }

  function check() {
    if (!practice || receipt || waiting || showingAnswer || needsPlayback || helpPending.current || submitted.current === session || !answer.trim()) return;
    try {
      submitted.current = session;
      const usedHelp = hint || languageHelp || draft.retryAssisted === true;
      const assisted = usedHelp || exposed.current?.has(practice.exercise.id) === true
        || chapterHistory.some(event => event.action === 'help' && event.targetId === practice.exercise.id);
      const event = send('study', lessonPracticePayload(chapter.id, practice, answer, assisted));
      soundReceipt.current = event.id;
      setPanel(undefined);
      checkpoint({receipts: {...session.receipts, [practice.id]: event.id},
        // Only disambiguate assistance we sent. Later server corrections still count.
        ...(assisted ? {runHelp: {...session.runHelp, [event.id]: usedHelp}} : {}),
        deferredIds: session.deferredIds?.filter(id => id !== practice.id)});
      setError('');
    } catch (issue) {
      submitted.current = null;
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить ответ.');
    }
  }

  // Edits can arrive while the audio help event is being written to the outbox.
  const activeStep = useRef<{id: string; session: LessonSession} | null>(null);
  useLayoutEffect(() => {
    activeStep.current = practice ? {id: practice.id, session} : null;
    return () => { activeStep.current = null; };
  }, [practice, session]);

  async function revealHelp(kind: 'hint' | 'languageHelp' | 'retryAssisted', show?: () => void) {
    if (!practice || !exercise || receipt || waiting || helpPending.current || (kind === 'languageHelp' && !help)) return false;
    if (draft[kind] && kind !== 'retryAssisted') return true;
    try {
      send('study', {chapterId: chapter.id, action: 'help', targetId: exercise.id});
      if (exercise.audio) {
        helpPending.current = true;
        setSavingHelp(true);
        if (!await learning.whenQueued()) throw new Error('Не удалось сохранить подсказку. Попробуй ещё раз.');
        if (activeStep.current?.id !== practice.id || activeStep.current.session.receipts[practice.id]) return false;
      }
      markExposure(exercise.id);
      const current = exercise.audio ? activeStep.current!.session : session;
      const updated = {...(current.drafts[practice.id] ?? emptyLessonDraft), [kind]: true};
      const next = {...current, drafts: {...current.drafts, [practice.id]: updated}};
      saveLessonSession(accountScope, storageKey, next);
      setSession(next);
      show?.();
      setError('');
      return true;
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось открыть подсказку.');
      return false;
    } finally {
      helpPending.current = false;
      setSavingHelp(false);
    }
  }

  function toggleHelp(next: 'hint' | 'languageHelp' | 'rule') {
    if (panel === next) return setPanel(undefined);
    const kind = next === 'rule' ? 'retryAssisted' : next;
    if (draft[kind]) setPanel(next);
    else return revealHelp(kind, () => setPanel(next));
  }

  function markExposure(exerciseId: string) {
    const ids = exposed.current ?? new Set<string>();
    ids.add(exerciseId);
    exposed.current = ids;
    saveLessonExposure(accountScope, exposureKey, ids);
  }

  function showAnswer() {
    if (!practice || !exercise || waiting || receipt || helpPending.current) return;
    markExposure(exercise.id);
    // No receipt: reconciliation returns this same step after the regular queue.
    editDraft({retryAssisted: true, skipped: true});
    setPanel('answer');
    setError('');
  }

  const tap = {chapterId: chapter.id, learning};
  const maskedOptions = [...(practice?.choices ?? []), ...(practice ? lessonTokens(practice) ?? [] : [])];
  const questionTap: LessonTap | undefined = result || showingAnswer ? tap : waiting ? undefined : {
    ...tap, mask: [...(exercise?.answers ?? []), ...maskedOptions],
    onHelp: () => {
      if (!exercise || draft.retryAssisted) return;
      // WordTap opens synchronously even if the outbox is temporarily unavailable.
      markExposure(exercise.id);
      void revealHelp('retryAssisted');
    },
  };

  function saveReport(entry: NonNullable<typeof practice>) {
    if (savedReports.has(entry.id) || submittingReport.current === session) return;
    const previous = reportDraft(entry);
    try {
      const next = prepareLessonReport(previous, chapter.id, entry, reportContext(entry, previous));
      if (!next?.reportEvent) return;
      submittingReport.current = session;
      if (next !== previous) checkpoint({drafts: {...session.drafts, [entry.id]: next}});
      sendPrepared(next.reportEvent);
      setError('');
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Не удалось сохранить вопрос.');
    } finally {
      // Suppress a duplicate invocation in this turn, even if React has not rendered the queue yet.
      queueMicrotask(() => {
        if (submittingReport.current === session) submittingReport.current = null;
      });
    }
  }

  function closeLesson() {
    if (!step && !keepSummaryCheckpoint) {
      finishLessonSession(accountScope, storageKey, chapter.id, steps, session);
    }
    onClose();
  }

  function restartLesson() {
    if (!window.confirm('Начать урок заново? Ответы, уже сохранённые в журнале, останутся там. '
      + 'Неподтверждённые ответы и вопросы, сохранённые на этом устройстве, будут удалены из урока.')) return;
    saveLessonSession(accountScope, storageKey);
    advanced.current = null;
    setPanel(undefined);
    setSession(null);
    setRestoreTheory(false);
    setEditingReport(undefined);
    setLookup(undefined);
    setError('');
  }

  function renderQuestion(entry: NonNullable<typeof practice>, inSummary = false) {
    const previous = reportDraft(entry);
    const {report = '', reportEvent} = previous;
    const reportSaved = savedReports.has(entry.id);
    const budget = lessonReportBudget((previous.reportContext ?? reportContext(entry, previous)).answer);
    const remaining = budget - report.length;
    const prompt = lessonStepIncluded(entry, session) ? plainTask(entry.exercise).prompt : 'Вопрос к прежнему заданию';
    const label = inSummary ? <LessonPrompt text={prompt.length > 120 ? prompt.slice(0, 119).trimEnd() + '…' : prompt} />
      : 'Почему ответ может быть верным';
    const reportPending = reportEvent && (remote?.queuedEventIds.has(reportEvent.id)
      || (pendingEventIds?.has(reportEvent.id) ?? hasPending));
    const failed = reportEvent && failedReceiptIds?.has(reportEvent.id);
    const conflict = reportEvent && conflicts.get(reportEvent.id);
    if (reportSaved) return <>
      {inSummary && <p>{label}</p>}
      <p role="status">Вопрос записан в журнал</p>
      <Button onClick={() => {
        editReport(entry, '');
        setEditingReport(entry.id);
      }}>Задать ещё вопрос</Button>
    </>;
    return <>
      <label className="rl-lesson-report">
        {label}
        <textarea className="rl-ds-input" rows={3} maxLength={budget} value={report}
          onFocus={inSummary ? () => setEditingReport(entry.id) : undefined}
          onBlur={inSummary ? () => setEditingReport(undefined) : undefined}
          onChange={event => editReport(entry, event.currentTarget.value)} />
      </label>
      {remaining <= 100 && <p>
        {remaining < 0 ? `Сократи вопрос на ${-remaining} симв.`
          : budget === 0 ? 'Длина ответа исчерпала лимит текста.'
          : `Осталось символов: ${remaining}`}
      </p>}
      <Button disabled={!report.trim() || remaining < 0 || Boolean(conflict || (reportPending && status !== 'error'))}
        onClick={() => saveReport(entry)}>
        {reportEvent ? 'Отправить снова' : 'Отправить'}
      </Button>
      {report.trim() && <>
        <Button onClick={() => {
          editReport(entry, '');
          setEditingReport(undefined);
          setError('');
        }}>Убрать из урока</Button>
        {reportEvent && <p>Если вопрос уже дошёл до журнала, он там останется</p>}
      </>}
      {conflict ? <p role="alert">{conflict.reason || 'Вопрос отклонён. Измени текст или убери вопрос из урока.'}</p>
        : failed && !inSummary ? <>
          <p role="alert">{reportLookupError}</p>
          <Button onClick={retryLookup}>Проверить снова</Button>
        </> : reportEvent && !failed && (reportPending || !currentLookup) &&
          <div role="status">Вопрос отправлен, ждёт подтверждения</div>}
    </>;
  }

  const segments: SegmentState[] = visibleSteps.map(entry => {
    const position = steps.indexOf(entry);
    const attempt = attempts.get(entry.id);
    if (entry.kind === 'practice' && attempt) return marks[lessonFeedback(attempt, entry.exercise).status];
    if (position === index) return 'current';
    const visited = entry.kind === 'theory' ? position < (clamped ? index : session.index) : session.receipts[entry.id];
    return visited ? 'done' : entry.kind === 'theory' ? 'theory' : 'pending';
  });
  // An old draft must survive navigation, but cannot require an answer to a withdrawn task.
  const confirmed = !step && (guest || (!hasPending && status === 'saved')) && !unconfirmedAttempts.size
    && attempts.size === Object.keys(session.receipts).length && !shouldKeepLessonCheckpoint(visibleSteps, session, progress);
  const route = confirmed && catalog ? routeLessonIds(catalog.map(entry => entry.id), snapshot.preferences?.route) : [];
  const nextId = lessonNeighbours(route, chapter.id)?.next
    ?? (confirmed && today ? courseContinuation({study: snapshot.study}, today)?.chapter.id : undefined);
  const destination = confirmed && navigate ? lessonNext(chapter, nextId) : undefined;
  const workbookId = confirmed && navigate ? workbookChapters.get(chapter.id) : undefined;
  const go = (page: string, id: string) => {
    if (!confirmed || !navigate) return;
    if (!keepSummaryCheckpoint) finishLessonSession(accountScope, storageKey, chapter.id, steps, session);
    navigate(page, id);
  };
  const reason = result && exercise && shown
    ? punctuationSlip(answer, exercise, receipt) ?? lessonReason(shown, answer, displayedAnswer ?? result.canonical, result.status) : '';
  const detail = shown && result ? lessonDetail(shown, reason) : '';
  const feedback: FeedbackBarProps = result && practice ? {
    state: result.status === 'pending' ? 'idle' : marks[result.status],
    title: result.status === 'pending' ? 'Ответ сохранён для самопроверки' : undefined,
    actionLabel: 'Дальше',
    onAction: () => advance(),
    body: <div className="rl-lesson-feedback-detail">
      {displayedAnswer && (!romanianChoices || /\p{Script=Cyrillic}/u.test(displayedAnswer)
        ? <span>{displayedAnswer}</span>
        : <GapAnswer tap={tap} speech={fullSpeech} prompt={practice.exercise.prompt} canonical={displayedAnswer} />)}
      <p><LessonPrompt tap={tap} text={reason} /></p>
      <details key={practice.id + ':' + receipt?.id}>
        <summary>Почему?</summary>
        {practice.exercise.kind === 'explain' && result.status === 'pending' && <ExplainChecklist answer={answer} terms={explainKeyTerms(practice.exercise)} />}
        {detail && <p><LessonPrompt tap={tap} text={detail} /></p>}
        {!unconfirmedAttempts.has(practice.id) && <AnswerDetail learning={learning} chapter={chapter} item={practice.exercise} receipt={receipt}/>}
      </details>
      {lessonRepair(practice, result.status) && <p>Задание вернётся в конце урока.</p>}
    </div>,
  } : showingAnswer && practice ? {
    state: 'idle', title: 'Посмотри разбор',
    actionLabel: session.revisitId ? 'Попробовать ещё раз' : 'Дальше',
    onAction: () => session.revisitId ? setPanel(undefined) : advance(),
  } : waiting && currentLookup?.error ? {
    state: 'idle', actionLabel: 'Проверить снова', onAction: retryLookup,
  } : waiting ? {
    state: 'idle', actionLabel: 'Ожидает подтверждения', disabled: true, onAction: check,
  } : step ? {
    state: 'idle',
    body: tokens ? 'Собери ответ из слов' : choices ? 'Выбери ответ' : undefined,
    actionLabel: !exercise ? (lastTheory && !moreTheory ? 'Понятно' : 'Дальше') : exercise.kind === 'explain' ? 'Сохранить ответ' : 'Проверить',
    disabled: Boolean(exercise && (!answer.trim() || needsPlayback || savingHelp)),
    onAction: exercise ? check : moreTheory ? () => setPart({id: step.id, page: page + 1}) : () => advance(),
  } : destination?.label ? {
    state: 'idle', actionLabel: destination.label,
    body: <Button onClick={() => {
      if (!keepSummaryCheckpoint) finishLessonSession(accountScope, storageKey, chapter.id, steps, session);
      navigate?.('today');
    }}>Хватит на сегодня</Button>,
    onAction: () => go(destination.page, destination.id),
  } : {state: 'idle', actionLabel: returnLabel, onAction: closeLesson};

  return (
    <LessonShell title={`${chapter.level} · Глава`} steps={segments} counter={lessonStepCounter(visibleSteps.length, visibleIndex)} stepKey={showingAnswer ? `${step.id}:answer` : page ? `${step.id}:${page}` : step?.id ?? 'summary'} feedback={feedback} onClose={closeLesson}>
      <LessonControls stepId={step?.id} onVoice={setVoice} feedbackRef={feedbackRef}>
        {step && (page > 0 || (previous >= 0 && !clamped && !session.revisitId && !waiting)) &&
          <Button className="rl-lesson-back" variant="icon" aria-label="Предыдущий шаг" disabled={savingHelp} onClick={() => {
            if (page > 0) return setPart({id: step.id, page: page - 1});
            setPart(undefined);
            setPanel(undefined);
            setPlayed(undefined);
            setError('');
            checkpoint({index: previous});
          }}>Предыдущий шаг</Button>}
      </LessonControls>
      {step?.kind === 'theory' && (
        <section className="rl-lesson-scene rl-lesson-theory">
          <p className="rl-lesson-label">Теория · {brief ? chapter.id.slice(2) : chapter.title}</p>
          {firstExample && <LessonExample tap={tap} example={firstExample} />}
          {brief ? <LessonBrief tap={tap} screen={brief[page]} /> : <h2>{step.section.title}</h2>}
          {parts > 1 && <p role="status">Часть {page + 1} из {parts}</p>}
          {!brief && <>
          {screen.paragraphs.map((paragraph, position) => <p key={position}>{paragraph}</p>)}
          {screen.rows.map(({form, cells}, index) => (
            <div className="rl-lesson-table" key={index} tabIndex={0} role="region" aria-label={form.title}>
              <table>
                <caption>{form.title}</caption>
                <thead><tr>{form.headers.map((header, column) => <th key={column} scope="col">{header}</th>)}</tr></thead>
                <tbody><tr>{cells.map((cell, column) => <td key={column}>{cell}</td>)}</tr></tbody>
              </table>
            </div>
          ))}
          <div className="rl-lesson-examples">
            {screen.examples.filter(example => !isPhrase || index !== 0 || example.ro !== chapter.examples[0]?.ro).map((example, position) => <LessonExample tap={tap} key={position} example={example} />)}
          </div>
          </>}
          <Button className="rl-lesson-more" onClick={() => setReadingOpen(true)}>Полное объяснение</Button>
        </section>
      )}
      {practice && exercise && shown && (
        <section className="rl-lesson-scene" ref={scene}>
          {(practice.repair || session.revisitId || exercise.audio || listen) &&
            <p className="rl-lesson-label">{practice.repair || session.revisitId ? 'Повтор задания' : 'На слух'}</p>}
          {presentation?.task && <div className="rl-lesson-prompt-row">
            {promptSpeech && <SayButton text={promptSpeech} />}
            <RomanianText className="rl-lesson-task">
              {questionTap ? <LessonWords {...questionTap} text={presentation.task} /> : presentation.task}
            </RomanianText>
          </div>}
          <h2 className="rl-lesson-prompt">
            <LessonPrompt tap={questionTap} text={singleWordGap ? 'Впиши одно слово.' : lessonQuestion(shown, ask, presentation)} />
            {stressMarker(exercise) && <span className="rl-ds-visually-hidden">{stressMarker(exercise)}</span>}
            {presentation?.task && presentation.translation && <span> · {presentation.translation}</span>}
          </h2>
          {!presentation?.task && promptSpeech && <SayButton text={promptSpeech} />}
          {shown.context && (!presentation?.task || presentation.context) && <p><LessonPrompt tap={questionTap} text={shown.context} /></p>}
          {listen && <LessonAudio key={`listen:${practice.id}`} item={{...exercise, audio: fullSpeech || listen}} answered={!!result || showingAnswer} />}
          {exercise.audio && <LessonAudio key={`audio:${practice.id}`} item={exercise} answered={!!result || showingAnswer} busy={savingHelp}
            onPlayback={ok => setPlayed(ok ? practice.id : undefined)}
            onDefer={waiting ? undefined : () => advance(practice.id)}
            onHelp={waiting ? undefined : () => revealHelp('retryAssisted')} />}
          {needsPlayback && !result && !waiting && !showingAnswer && <p>Перед проверкой прослушай запись.</p>}
          {showingAnswer ? <div role="status" className="rl-lesson-sticker">
            {modelAnswer && <LessonPrompt tap={tap} text={modelAnswer} />}
            <p><LessonPrompt tap={tap} text={shown.explanation} /></p>
            {!session.revisitId && <p>Задание вернётся в конце урока.</p>}
          </div> : choices ? (
            <ChoiceOptions options={choices.map(choice => plainChoice(exercise.id, choice))} selectedIndex={receipt ? choices.indexOf(answer) : selected[0] ?? null}
              romanian={romanianChoices}
              correctIndex={result && (result.status === 'correct' ? choices.indexOf(answer)
                : choices.findIndex(choice => choice !== answer && (displayedAnswer
                  ? normalizeForAnswerKey(choice, exercise) === normalizeForAnswerKey(displayedAnswer, exercise)
                  : gradeDeepAnswer(choice, exercise).status === 'correct')))}
              onSelect={choice => editDraft({selected: [choice], answer: choices[choice]})} />
          ) : tokens ? (
            <>
              <WordBank tokens={tokens} selectedIndices={receipt ? confirmedSelection ?? [] : selected} checked={Boolean(result) || waiting} onChange={indices => {
                editDraft({selected: indices, answer: indices.map(position => tokens[position]).join(' ')});
              }} />
              {receipt && !confirmedSelection && <p className="rl-lesson-answer-verbatim" lang="ro">{answer}</p>}
            </>
          ) : exercise.kind === 'explain' ? (<>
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
            {!result && <p className="rl-lesson-selfcheck-note">Сравни с образцом. Это для себя, без оценки.</p>}
          </>) : (
            <TypedAnswer label="Твой ответ" value={answer} readOnly={Boolean(result) || waiting} invalid={result?.status === 'incorrect'}
              onChange={value => editDraft({answer: value.slice(0, 4000), ...(plainGap && {textOnly: true})})} />
          )}
          {waiting && (currentLookup?.error
            ? <>
              <p role="alert">{lookupError}</p>
              <Button onClick={restartLesson}>Начать урок заново</Button>
            </>
            : <p role="status">Ответ ожидает подтверждения.</p>)}
          {session.revisitId === practice.id && !draft.skipped && !session.deferredIds?.includes(practice.id) && !receipt && !waiting && (rejection ?? error) !== missingLessonAnswer
            && <p role="status">{missingLessonAnswer}</p>}
          {!result && !waiting && !showingAnswer && <>
            <div className="rl-lesson-help" role="group" aria-label="Помощь">
              {exercise.hint && <span><Lightbulb aria-hidden="true" size={18} /><Button aria-expanded={panel === 'hint'} disabled={savingHelp}
                onClick={() => toggleHelp('hint')}>Подсказка</Button></span>}
              {help && <span><Languages aria-hidden="true" size={18} /><Button aria-expanded={panel === 'languageHelp'} disabled={savingHelp}
                onClick={() => toggleHelp('languageHelp')}>Перевод</Button></span>}
              <span><BookText aria-hidden="true" size={18} /><Button aria-expanded={panel === 'rule'} disabled={savingHelp}
                onClick={() => toggleHelp('rule')}>Правило</Button></span>
              <span><CircleHelp aria-hidden="true" size={18} /><Button disabled={savingHelp} onClick={showAnswer}>Не знаю</Button></span>
            </div>
            {practice === visibleSteps.find(entry => entry.kind === 'practice') && !session.revisitId &&
              <p className="rl-lesson-selfcheck-note">С помощью ответ не считается верным с первого раза.</p>}
            {panel === 'hint' && hint && <div role="status" className="rl-lesson-sticker">
              <p className="rl-lesson-hint"><LessonPrompt tap={questionTap} text={shown.hint} /></p>
            </div>}
            {panel === 'languageHelp' && languageHelp && help && <div className="rl-lesson-sticker" aria-live="polite">
              <LessonLanguageHelp help={help} exercise={exercise} options={maskedOptions}
                dictionary={hintGrammar && 'words' in hintGrammar ? hintGrammar.words : undefined} />
              {showWordHelp && hintGrammar && 'failed' in hintGrammar && <div>
                <p role="status">Не удалось загрузить грамматику.</p>
                <Button onClick={() => setHintGrammar(undefined)}>Повторить загрузку грамматики</Button>
              </div>}
            </div>}
            {panel === 'rule' && draft.retryAssisted && <div className="rl-lesson-sticker">
              {rule ? <LessonBrief tap={questionTap} screen={rule} /> : section && <>
                <h3>{section.title}</h3>
                {section.body.map((paragraph, i) => <p key={i}><LessonPrompt tap={questionTap} text={paragraph} /></p>)}
              </>}
              <Button onClick={() => setReadingOpen(true)}>Полное объяснение</Button>
            </div>}
            {languageError && <Button className="rl-lesson-more" onClick={() => {
              setLanguageError(false);
              setLanguageRetry(retry => retry + 1);
            }}>Повторить загрузку словаря</Button>}
          </>}
          {((result && result.status !== 'correct') || draft.report?.trim() || editingReport === practice.id) && <details key={`question:${practice.id}`}>
            <summary>Вопрос преподавателю</summary>
            {renderQuestion(practice)}
          </details>}
          {result && <Button className="rl-lesson-more" onClick={() => setReadingOpen(true)}>Полное объяснение</Button>}
        </section>
      )}

      {(rejection ?? error) && <p role="alert">{rejection ?? error}</p>}
      {!step && <LessonSummary chapter={chapter} deferred={deferred.length}
        results={lessonResults(base.filter(entry => lessonStepIncluded(entry, session)), attempts, unconfirmedAttempts,
          {chapter, history: snapshot.study, runHelp: session.runHelp})}
        corrected={visibleSteps.filter(entry => entry.kind === 'practice' && entry.repair
          && !unconfirmedAttempts.has(entry.id) && attempts.get(entry.id)?.status === 'correct').length}
        repairs={visibleSteps.filter(entry => entry.kind === 'practice' && entry.repair && attempts.has(entry.id)
          && !unconfirmedAttempts.has(entry.id)).length} waiting={waitingCount} archivedWaiting={archivedWaiting} lookupFailure={lookupFailure} learning={learning}
        retryLookup={currentLookup?.error ? retryLookup : undefined}>
        {deferred.map(entry => <Button key={entry.id} onClick={() => {
          setError('');
          checkpoint({revisitId: entry.id});
        }}>Вернуться к аудиозаданию · шаг {visibleSteps.indexOf(entry) + 1}</Button>)}
        {!guest && hasPending && <p role="status">Следующий шаг откроется после сохранения ответов.</p>}
        {status === 'error' && <Button onClick={() => void learning.retry()}>Повторить синхронизацию</Button>}
        {confirmed && navigate && destination?.page !== 'check' &&
          <Button className="rl-lesson-more" onClick={() => go('check', chapter.id)}>Проверить себя</Button>}
        {workbookId && <Button className="rl-lesson-more" onClick={() => go('workbook', workbookId)}>
          Задания из тетради
        </Button>}
        {isPhrase && confirmed && <details>
          <summary>Ещё по теме</summary>
          {chapter.speaking.model && <section className="rl-lesson-scene">
            <h3>Скажи вслух</h3>
            <p>Послушай образец, запиши себя и сравни звучание. Это для себя, без оценки.</p>
            <div className="rl-lesson-phrase">
              <RomanianText>{chapter.speaking.model}</RomanianText>
              <SayButton text={chapter.speaking.model}/>
            </div>
            <AudioRecorder scopeId={chapter.id}/>
          </section>}
          {confirmed && <LessonMission mission={bundle.mission}/>}
          {confirmed && navigate && <>
            {soundChapterId && <Button onClick={() => go('learn', soundChapterId)}>Подробнее о звуках</Button>}
            {grammarChapterId && <Button onClick={() => go('learn', grammarChapterId)}>Продолжить изучение правила</Button>}
          </>}
        </details>}
        {summaryQuestions.length > 0 && <section className="rl-lesson-scene">
          <h3>Вопросы преподавателю</h3>
          {summaryQuestions.map(entry => <div key={entry.id}>
            {renderQuestion(entry, true)}
          </div>)}
        </section>}
        {(keepSummaryCheckpoint || (guest && queuedAttempts.size > 0)) && <Button onClick={restartLesson}>Начать урок заново</Button>}
      </LessonSummary>}
      {account}
      {readingOpen && <LessonReading tap={practice ? questionTap : tap} chapter={{...chapter, prerequisites: pathPrerequisites(chapter, catalog?.[0]?.id ?? '')}} visuals={visuals} sources={sources}
        chapterTitles={chapterTitles} navigate={navigate} onClose={() => setReadingOpen(false)}
        sectionKey={step?.kind === 'theory' ? brief?.[page]?.readingSection ?? step.section.key : practice?.sectionKey}
        returnLabel={practice ? 'Вернуться к заданию' : 'Вернуться к уроку'} />}
    </LessonShell>
  );
}

function LessonSummary({chapter, results, repairs, corrected, deferred, waiting, archivedWaiting, lookupFailure, learning, retryLookup, children}: {
  chapter: ChapterBundle['chapter'];
  deferred: number;
  results: ReturnType<typeof lessonResults>;
  repairs: number;
  corrected: number;
  waiting: number;
  archivedWaiting: number;
  lookupFailure?: string;
  learning: Learning;
  retryLookup?: () => void;
  children?: ReactNode;
}) {
  const {total, firstRight, pending} = results;
  const words = lessonWordIds(chapter.id).length;
  const phrases = chapter.profile === 'phrase' ? chapter.vocabulary?.length : undefined;
  const tap = {learning, chapterId: chapter.id};
  return (
    <section className="rl-lesson-scene rl-lesson-summary">
      <p className="rl-lesson-label">{deferred ? 'В уроке остались задания' : waiting ? 'Сохраняем ответы' : 'Урок пройден'} · {chapter.title}</p>
      {!deferred && !waiting && <h2>{lessonOutcome(chapter)}</h2>}
      {!deferred && !waiting && <div className="rl-lesson-highlights">
        {lessonHighlights(chapter).map(example => <LessonExample key={example.ro} tap={tap} example={example} />)}
      </div>}
      <div className="rl-lesson-facts">
        {total > 0 && <span><b>{firstRight} из {total}</b> верно с первого раза без помощи</span>}
        {repairs > 0 && <span>Исправлено <b>{corrected} из {repairs}</b></span>}
        {words > 0 && !deferred && !waiting && <span>Слов для повторения <b>{words}</b></span>}
        {!!phrases && <span>Фраз в уроке <b>{phrases}</b></span>}
        {pending > 0 && <span>Самопроверка <b>{pending}</b></span>}
        {waiting > 0 && <span>Ждут подтверждения <b>{waiting}</b></span>}
        {deferred > 0 && <span>Без звука отложено <b>{deferred}</b></span>}
      </div>
      {archivedWaiting > 0 && <p role="status">Проверяем сохранённые ответы на прежние задания · {archivedWaiting}</p>}
      {retryLookup && <>
        <p role="alert">{lookupFailure}</p>
        <Button onClick={retryLookup}>Проверить снова</Button>
      </>}
      {children}
    </section>
  );
}

// A fragment answer (ă in «bun___») is shown and voiced as the whole word.
function GapAnswer({prompt, canonical, speech, tap}: {prompt: string; canonical: string; speech?: string; tap: LessonTap}) {
  const word = gapWord(prompt, canonical);
  return (
    <span className="rl-lesson-phrase">
      <RomanianText><LessonWords {...tap} text={speech ?? word ?? canonical} /></RomanianText>
      {speech && <SayButton text={speech} />}
      {(word || (speech && speech !== canonical)) && <small className="rl-lesson-gap-fill">в пропуске: <span lang="ro">{canonical}</span></small>}
    </span>
  );
}
