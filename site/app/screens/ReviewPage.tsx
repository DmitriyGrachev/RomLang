'use client';

import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {loadDictionary, loadPhrases} from '../../lib/course/content-client.ts';
import {russianCount} from '../../lib/course/curriculum.ts';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {endingCardMap} from '../../lib/course/ending-practice.ts';
import {checkTitle} from '../../lib/course/exercise-visibility.ts';
import {newLearningEvent} from '../../lib/course/learning-event.ts';
import {InvalidEventError} from '../../lib/course/learning-errors.ts';
import {relatedWordHelp} from '../../lib/course/review-queue.ts';
import {reviewCheckpointKey} from '../../lib/course/round-checkpoint.ts';
import {reviewBudgetMinutes} from '../../lib/course/day-plan.ts';
import {isPhraseAudio} from '../../lib/course/word-memory.ts';
import {recallQuestion} from '../../lib/course/word-ui.ts';
import {withShownMark} from '../../lib/course/recall-hints.ts';
import type {LearningEvent, Level, WordRecallItem} from '../../lib/course/types.ts';
import {
  deferWordBundle, gradeGuestReview, guestReviewSnapshot, loadReviewQueueData, parseReviewCheckpoint, preparePhraseReveal, prepareReviewAnswer,
  hasReviewHelp, isReviewPortionRecent, newReviewCheckpoint, phraseAudioExposure, phraseSolutionExposure,
  recentReviewHelp, restoreReviewPortion, reviewOutcome,
  reviewPortion, reviewSaveBase, reviewTarget, settleReviewCheckpoint, withReviewHelpShown, withReviewWrites, type ReviewCheckpoint, type ReviewPortion,
} from '../../lib/course/view-data/review.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button.tsx';
import {FeedbackBar} from '../ds/FeedbackBar.tsx';
import {Panel} from '../ds/Panel.tsx';
import {RomanianText} from '../ds/RomanianText.tsx';
import {SayButton} from '../ds/SayButton.tsx';
import {TypedAnswer} from '../ds/TypedAnswer.tsx';
import '../ds/tokens.css';
import {WordPicture} from './word-picture.tsx';
import './review.css';

type Props = {learning: Learning; navigate: Navigate};
type Loaded = Awaited<ReturnType<typeof loadReviewQueueData>>;
type WordDisplay = {ro: string; ru: string; recall?: Pick<WordRecallItem, 'prompt' | 'answers' | 'hint'>};

const names = {word: 'Слова и фразы', ending: 'Окончания и артикли', objective: 'Правила', legacy: 'Задания прежних уроков'};
const queueRetryDelays = [5_000, 30_000, 120_000];
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: DAILY_STUDY_TIME_ZONE,
});
let guestCheckpoint = newReviewCheckpoint();
let guestEvents: LearningEvent[] = [];

export default function ReviewPage(props: Props) {
  if (props.learning.accountScope && props.learning.status === 'signin') return <ReviewShell>
    <Panel className="rl-review-state"><p>Войди в свой аккаунт, чтобы продолжить повторение.</p></Panel>
  </ReviewShell>;
  return <ReviewScreen key={props.learning.accountScope ?? 'guest'} {...props} />;
}

function ReviewShell({children}: {children: ReactNode}) {
  return <section className="rl-ds rl-review" aria-labelledby="rl-review-title">
    <header className="rl-review-heading">
      <h1 id="rl-review-title">Повторение</h1>
    </header>
    {children}
  </section>;
}

function ReviewLoading() {
  return <Panel className="rl-review-state"><p role="status">Загружаем повторение…</p></Panel>;
}

function ReviewScreen({learning, navigate}: Props) {
  const {accountScope, snapshot: history, status} = learning;
  const storageKey = accountScope ? reviewCheckpointKey(accountScope) : null;
  const [localEvents, setLocalEvents] = useState(() => guestEvents);
  const progress = useReviewProgress(learning, storageKey, setLocalEvents);
  const snapshot = useMemo(() => accountScope ? history : guestReviewSnapshot(history, localEvents),
    [accountScope, history, localEvents]);
  const [loaded, setLoaded] = useState<Loaded | Error | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    async function load() {
      try {
        const result = await loadReviewQueueData(snapshot, Date.now(), accountScope);
        if (!active) return;
        setLoaded(result);
        failures = 0;
        if (Number.isFinite(result.data.nextDue)) {
          const delay = Math.min(2_147_483_647, Math.max(1_000, result.data.nextDue - Date.now()));
          timer = setTimeout(load, delay);
        }
      } catch {
        if (!active) return;
        setLoaded(previous => previous && !(previous instanceof Error) && previous.data.hasHistory
          ? previous : new Error('Не удалось загрузить очередь.'));
        timer = setTimeout(load, queueRetryDelays[Math.min(failures++, queueRetryDelays.length - 1)]);
      }
    }
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [accountScope, snapshot, loadAttempt]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !isLessonShortcut(event)
        || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      event.preventDefault();
      navigate('today');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  let content;
  if (status === 'loading') {
    content = <ReviewLoading />;
  } else if ((!loaded || loaded instanceof Error) && accountScope && status === 'error') {
    content = reviewHistoryError(learning);
  } else if (loaded instanceof Error) {
    content = <Panel className="rl-review-state">
      <p role="alert">{loaded.message}</p>
      <Button onClick={() => setLoadAttempt(value => value + 1)}>Загрузить снова</Button>
    </Panel>;
  } else if (!loaded) {
    content = <ReviewLoading />;
  } else {
    content = <ReviewRound loaded={loaded} storageKey={storageKey} learning={{...learning, snapshot}} navigate={navigate}
      progress={progress} />;
    return <ReviewShell>{content}</ReviewShell>;
  }
  return <ReviewShell>{content}{reviewSaveStatus(progress, learning, false)}</ReviewShell>;
}

function reviewHistoryError(learning: Learning) {
  return <Panel className="rl-review-state">
    <p role="alert">{learning.error || 'Не удалось загрузить историю повторения.'}</p>
    <Button onClick={() => void learning.retry()}>Повторить</Button>
  </Panel>;
}

function reviewSaveStatus(progress: ReturnType<typeof useReviewProgress>, learning: Learning, checking: boolean) {
  const count = progress.checkpoint.outbox.prepared.length;
  if (!count) return null;
  return <div>
    <p role="status">Записей ждут сохранения: {count}</p>
    {!checking && progress.syncError && <p role="status">{progress.syncError}</p>}
    {(progress.syncError || learning.status === 'error' || learning.recoveryWarning) &&
      <Button data-autofocus={checking ? '' : undefined} onClick={progress.retryWrites}>
        {checking ? 'Повторить' : 'Повторить сохранение'}
      </Button>}
  </div>;
}

function useReviewProgress(
  learning: Learning, storageKey: string | null, onGuestEvents: (events: LearningEvent[]) => void,
) {
  const {lookupReceipts, retry, sendPrepared, whenQueued, conflicts, pendingEventIds, status, snapshot,
    hasPending, hasSnapshot, hasServerSnapshot} = learning;
  const [checkpoint, setCheckpoint] = useState(() => {
    const now = Date.now();
    if (!storageKey) {
      const {portion, outbox} = guestCheckpoint;
      return {...guestCheckpoint, portion: portion && isReviewPortionRecent(portion, now)
        ? restoreReviewPortion(portion, outbox.prepared) : null};
    }
    try {
      return parseReviewCheckpoint(sessionStorage.getItem(storageKey), now);
    } catch {
      return newReviewCheckpoint();
    }
  });
  const current = useRef(checkpoint);
  const fresh = useRef(new Set<string>());
  const [provisional, setProvisional] = useState<ReadonlyMap<string, LearningEvent>>(() => new Map());
  const queuedLocally = useRef(provisional);
  const [attempt, setAttempt] = useState(0);
  const [syncError, setSyncError] = useState('');
  const [writeError, setWriteError] = useState('');

  const store = useCallback((next: ReviewCheckpoint) => {
    const now = Date.now();
    const saved = {
      ...next,
      outbox: {
        ...next.outbox, shownAt: recentReviewHelp(next.outbox.shownAt, now),
        endingShownAt: recentReviewHelp(next.outbox.endingShownAt, now),
      },
      // Keep the summary on screen until navigation, including updates from late receipts.
      portion: next.portion && next.portion.index < next.portion.keys.length ? next.portion : null,
    };
    if (storageKey) sessionStorage.setItem(storageKey, JSON.stringify(saved));
    else guestCheckpoint = saved;
    current.current = next;
    setCheckpoint(next);
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey) {
      if (guestCheckpoint.portion && !current.current.portion) guestCheckpoint = current.current;
      return;
    }
    try {
      if (sessionStorage.getItem(storageKey) !== null) store(current.current);
    } catch {
      setWriteError('Браузер не сохранил место в очереди.');
    }
  }, [storageKey, store]);

  const retryWrites = useCallback(() => {
    setSyncError('');
    void retry().then(() => setAttempt(value => value + 1));
  }, [retry]);

  const markHelpShown = useCallback((key: string) => {
    const previous = current.current;
    if (!previous.portion || previous.portion.keys[previous.portion.index] !== key) return;
    const next = {...previous, outbox: withReviewHelpShown(previous.outbox, key, Date.now())};
    try {
      store(next);
    } catch {
      current.current = next;
      setCheckpoint(next);
      setWriteError('Браузер не сохранил отметку о подсказке.');
    }
  }, [store]);

  useEffect(() => {
    if (!storageKey || !checkpoint.outbox.prepared.length) return;
    window.addEventListener('online', retryWrites);
    return () => window.removeEventListener('online', retryWrites);
  }, [storageKey, checkpoint.outbox.prepared.length, retryWrites]);

  const {prepared} = checkpoint.outbox;
  useEffect(() => {
    if (!storageKey || !prepared.length || status === 'loading') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function reconcile() {
      const received = new Map<string, LearningEvent>();
      const queued = new Map<string, LearningEvent>();
      const rejected = new Map<string, string>();
      const conflicting = new Map(conflicts.map(({event, reason}) => [event.id, reason]));
      const ids = prepared.filter(({event: {id}}) => !fresh.current.has(id)
        && !(pendingEventIds?.has(id) && queuedLocally.current.has(id))).map(({event}) => event.id);
      let lookupError = '';
      if (ids.length) {
        try {
          const receipts = await lookupReceipts(ids);
          for (const event of receipts.events) {
            (receipts.queuedEventIds.has(event.id) ? queued : received).set(event.id, event);
          }
        } catch (problem) {
          lookupError = problem instanceof Error ? problem.message : 'Не удалось проверить сохранение ответов.';
        }
      }
      if (!active) return;

      let sent = false;
      let nextAt = Infinity;
      for (const {event} of prepared) {
        if (received.has(event.id)) continue;
        const conflict = conflicting.get(event.id);
        if (conflict !== undefined) {
          rejected.set(event.id, conflict);
          continue;
        }
        if (queued.has(event.id)) continue;
        const at = Date.parse(event.at);
        if (at > Date.now()) {
          nextAt = Math.min(nextAt, at);
          continue;
        }
        if (!hasSnapshot) continue;
        if (pendingEventIds?.has(event.id) || (!fresh.current.has(event.id) && lookupError)) continue;
        try {
          queued.set(event.id, sendPrepared(event));
          sent = true;
          fresh.current.delete(event.id);
        } catch (problem) {
          if (!(problem instanceof InvalidEventError)) throw problem;
          if (at > Date.now()) nextAt = Math.min(nextAt, at);
          // A cached or optimistic snapshot may be missing a card that still exists on the server.
          else if (hasServerSnapshot && !hasPending) rejected.set(event.id, problem.message);
        }
      }
      const durable = !sent || await whenQueued();
      if (!active) return;

      const previous = current.current;
      const next = settleReviewCheckpoint(previous, received, new Set(rejected.keys()));
      if (next !== previous) store(next);
      if (rejected.size) {
        const deleted = previous.outbox.prepared.some(({event}) => rejected.get(event.id) === 'Неизвестное слово'
          && typeof event.payload.wordId === 'string' && event.payload.wordId.startsWith('custom.'));
        setWriteError(deleted ? 'Карточка удалена — ответ не сохранён' : 'Ответ не сохранён. Можно продолжить повторение.');
      }
      if (queued.size || received.size || rejected.size) {
        const events = new Map(queuedLocally.current);
        for (const [id, event] of queued) events.set(id, event);
        for (const id of [...received.keys(), ...rejected.keys()]) {
          events.delete(id);
          fresh.current.delete(id);
        }
        queuedLocally.current = events;
        setProvisional(events);
      }
      setSyncError(lookupError || (durable ? '' : 'Не удалось создать локальную копию.'));
      if (Number.isFinite(nextAt)) {
        timer = setTimeout(() => setAttempt(value => value + 1), Math.min(2_147_483_647, Math.max(0, nextAt - Date.now())));
      }
    }

    void reconcile().catch(problem => {
      if (active) setSyncError(problem instanceof Error ? problem.message : 'Не удалось сохранить подход.');
    });
    return () => { active = false; clearTimeout(timer); };
  }, [storageKey, prepared, status, snapshot, hasPending, hasSnapshot, hasServerSnapshot, pendingEventIds, conflicts,
    lookupReceipts, sendPrepared, whenQueued, store, attempt]);

  function save(expected: ReviewPortion | null, next: ReviewPortion, writes: LearningEvent[]) {
    const previous = current.current;
    const base = reviewSaveBase(expected, previous.portion, next);
    if (!base) return false;
    const now = Date.now();
    const portion = {...base, updatedAt: now};
    const updated = writes.length
      ? withReviewWrites(previous.outbox, portion, portion.keys[portion.index], writes, now, !storageKey)
      : {outbox: previous.outbox, portion};
    store({v: 3, ...updated});
    if (storageKey) {
      for (const event of writes) fresh.current.add(event.id);
    } else if (writes.length) {
      guestEvents = [...guestEvents, ...writes];
      onGuestEvents(guestEvents);
    }
    // Concurrent receipts may also report a failed write on a previous card.
    if (expected === previous.portion) setWriteError('');
    return true;
  }

  function recordAudio(key: string, initial: ReviewPortion, wordId: string) {
    // Playback may start after a draft edit. Keep the current draft and ignore a previous card's callback.
    const previous = current.current.portion;
    const portion = previous ?? initial;
    if (portion.keys[portion.index] !== key) return false;
    try {
      return save(previous, portion, [phraseAudioExposure(wordId)]);
    } catch {
      setWriteError('Браузер не сохранил отметку о прослушивании.');
      return false;
    }
  }

  return {checkpoint, provisional, syncError, writeError, retryWrites, markHelpShown, save, recordAudio};
}

function ReviewRound({loaded, storageKey, learning, navigate, progress}: Props & {
  loaded: Loaded;
  storageKey: string | null;
  progress: ReturnType<typeof useReviewProgress>;
}) {
  const {data, index, chapters, now} = loaded;
  const {checkpoint, provisional, syncError, writeError, markHelpShown} = progress;
  const {outbox, portion: savedPortion} = checkpoint;
  const initialPortion = useMemo<ReviewPortion>(() => ({
    startedAt: now, updatedAt: now, keys: data.items.map(item => item.key), previousKeys: [], shownWordIds: [], index: 0,
    pendingIds: [], feedback: [],
  }), [data.items, now]);
  const portion = savedPortion ?? initialPortion;
  const {keys, index: cursor, previousKeys} = portion;
  const key = keys[cursor];
  const pendingIds = new Set(portion.pendingIds);
  const pending = outbox.prepared.filter(write => pendingIds.has(write.event.id));
  const checking = pending.some(write => write.key === key && !isPhraseAudio(write.event) && !provisional.has(write.event.id));
  const pendingError = syncError || (!learning.hasSnapshot && learning.status === 'error' ? learning.error : '');
  const [pinnedContent, setPinnedContent] = useState<Loaded | null>(() => savedPortion ? loaded : null);
  const byKey = new Map([
    ...portion.feedback.map(write => write.event),
    ...pending.flatMap(write => provisional.get(write.event.id) ?? []),
  ].flatMap(event => {
    const outcome = reviewOutcome(event);
    return outcome ? [[outcome.key, outcome] as const] : [];
  }));
  const outcomes = keys.flatMap(key => byKey.get(key) ?? []);
  const feedback = key && !checking ? byKey.get(key) : undefined;
  const exposures = [...portion.feedback, ...pending].filter(write => write.key === key && write.event.type === 'wordExposure');
  const [translation, setTranslation] = useState<{id: string; lockedAt?: number}>();
  const target = key ? reviewTarget(key) : undefined;
  const phrase = target?.kind === 'word' && target.refId.startsWith('phrase.A0.');
  const revealed = exposures.some(({event}) => phrase ? event.id === translation?.id : event.payload.mode === 'recall');
  const textHelp = exposures.some(write => write.event.payload.mode === 'recognition');
  const [heardKey, setHeardKey] = useState<string>();
  const seen = new Set([...previousKeys, ...keys]);
  const remaining = data.dueItems.filter(item => !seen.has(item.key)).length;
  const current = target?.kind === 'objective' ? data.dueItems.find(item => item.key === key)
    ?? pinnedContent?.data.dueItems.find(item => item.key === key) : undefined;
  const chapterId = current?.route?.split('~')[0];
  const objective = chapterId ? chapters.get(chapterId) ?? pinnedContent?.chapters.get(chapterId) : undefined;
  const custom = target?.kind === 'word' ? learning.snapshot.customCards[target.refId] : undefined;
  const ending = target?.kind === 'ending' ? endingCardMap.get(target.refId) : undefined;
  const level = target?.kind === 'word' && !custom ? index.fragmentOwners.words[target.refId] : undefined;
  const [wordLoad, setWordLoad] = useState<{level: Level | 'A0'; contents: Map<string, WordDisplay> | Error} | null>(null);
  const dictionary = wordLoad && wordLoad.level === level ? wordLoad.contents : null;
  const [dictionaryAttempt, setDictionaryAttempt] = useState(0);
  const [unsavedDraft, setUnsavedDraft] = useState<{key: string | undefined; text: string}>();
  const answer = (unsavedDraft?.key === key ? unsavedDraft?.text : undefined) ?? portion.draft ?? '';
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const remember = useRef<HTMLButtonElement>(null);
  const forget = useRef<HTMLButtonElement>(null);
  const recognition = target?.kind === 'word' && target.mode === 'recognition';
  const canRate = revealed || (target?.kind === 'word' && !phrase && !portion.shownWordIds.includes(target.refId));
  const newWord = target?.kind === 'word' && recognition && !phrase
    && !learning.snapshot.wordReviews[key.slice(5)] && !feedback;
  const ownWord = target?.kind === 'word' && learning.snapshot.savedWords.includes(target.refId);
  const word = target?.kind === 'word'
    ? custom ? (!custom.deleted ? {ro: custom.ro, ru: custom.ru, recall: {prompt: custom.ru, answers: [custom.ro]}} : undefined)
      : dictionary instanceof Map ? dictionary.get(target.refId) : undefined
    : undefined;
  const solution = feedback?.grade.canonical || ending?.answers[0] || word?.recall?.answers[0];
  const showingHelp = !phrase && Boolean(recognition ? word && !checking && (revealed || feedback)
    : feedback && !feedback.self && solution);
  const lastShownKey = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!key) lastShownKey.current = undefined;
    if (!key || !showingHelp || lastShownKey.current === key) return;
    lastShownKey.current = key;
    markHelpShown(key);
  }, [key, showingHelp, markHelpShown]);

  useEffect(() => {
    if (!level) return;
    let active = true;
    const request = level === 'A0' ? loadPhrases() : loadDictionary(level);
    void request.then(shard => {
      if (!active) return;
      const words = new Map<string, WordDisplay>();
      const recall = new Map(shard.recall.map(item => [item.wordId, item]));
      for (const entry of shard.words) {
        const ro = 'ro' in entry ? entry.ro : entry.word;
        const question = recall.get(entry.id);
        words.set(entry.id, {ro, ru: entry.ru, recall: question && {...question, prompt: recallQuestion(question.prompt)}});
      }
      setWordLoad({level, contents: words});
    }).catch(() => {
      if (active) setWordLoad({level, contents: new Error(level === 'A0' ? 'Не удалось загрузить фразы.' : 'Не удалось загрузить слова.')});
    });
    return () => { active = false; };
  }, [level, dictionaryAttempt]);

  const waitingForWord = Boolean(level && !dictionary);
  useEffect(() => {
    if (waitingForWord || feedback || (checking && !pendingError)) return;
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({preventScroll: true});
  }, [key, waitingForWord, revealed, feedback, checking, pendingError]);

  function save(next: ReviewPortion, writes: LearningEvent[] = [], reset = false) {
    if (checking) return false;
    try {
      if (!progress.save(savedPortion, next, writes)) return false;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Браузер не сохранил место в очереди.');
      return false;
    }
    setPinnedContent(previous => reset ? loaded : previous ?? loaded);
    setError('');
    return true;
  }

  function next() {
    if (!key) return false;
    const saved = save({...portion, index: cursor + 1, draft: undefined});
    if (saved) setUnsavedDraft(undefined);
    return saved;
  }

  function write(writes: LearningEvent[]) {
    if (!key) return;
    const events = storageKey ? writes : writes.map(event =>
      gradeGuestReview(event, learning.snapshot, word?.recall?.answers));
    return save(portion, events);
  }

  function changeAnswer(value: string) {
    setUnsavedDraft(save({...portion, draft: value}) ? undefined : {key, text: value});
  }

  function showPhrase(action: 'compare' | 'text' | 'skip', now: number) {
    if (target?.kind !== 'word' || revealed || checking || feedback) return;
    if (action === 'compare' && !answer.trim()) return;
    const reveal = preparePhraseReveal(target, action, heardKey === key, textHelp, outbox, portion, learning.snapshot, now);
    if (reveal && write(reveal.writes)) setTranslation(reveal.translation);
  }

  function openTranslation() {
    if (target?.kind !== 'word' || revealed) return;
    try {
      // Showing the translation helps the opposite (RU → RO) direction.
      write([newLearningEvent('wordExposure', {wordId: target.refId, mode: 'recall'})]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Не удалось открыть перевод.');
    }
  }

  function submit(response: {recalled: boolean} | {reveal: boolean}, now: number) {
    if (!target || target.kind === 'objective' || target.kind === 'legacy' || feedback || checking) return;
    if (target.kind === 'ending' && !ending) return;
    const hasRecall = 'recalled' in response;
    const reveal = 'reveal' in response && response.reveal;
    const typed = reveal ? '' : withShownMark(answer.trim(), word?.recall?.hint);
    if (hasRecall ? !recognition || !canRate : recognition || (!typed && !reveal)) return;
    try {
      if (typed.length > 200) throw new Error('Ответ должен быть не длиннее 200 символов.');
      const locked = phrase && hasRecall && translation?.lockedAt !== undefined ? translation : undefined;
      const linkedHelp = target.kind === 'word' && !phrase
        && relatedWordHelp(learning.snapshot, target.refId, target.mode, now);
      const event = prepareReviewAnswer(target, typed, hasRecall ? response.recalled : undefined,
        phrase && hasRecall ? !locked
          : reveal || revealed || linkedHelp || hasReviewHelp(outbox, portion, target, now),
        learning.snapshot, locked?.lockedAt ?? now, locked?.id);
      const writes = [event];
      if (phrase && target.kind === 'word' && !hasRecall) {
        writes.push(phraseSolutionExposure(event));
      } else if (target.kind === 'word' && !phrase && !revealed) {
        // A replay of this answer must grade it before the solution it displays.
        writes.push(newLearningEvent('wordExposure', {wordId: target.refId, mode: 'recall'}, new Date(now + 1).toISOString()));
      }
      write(writes);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Не удалось записать ответ.');
    }
  }

  function openObjective() {
    if (current?.route && next()) navigate('deep-practice', current.route);
  }

  // Legacy exercises are graded by the existing legacy review screen (same engine, same `attempt` event).
  function openLegacy() {
    if (target?.kind === 'legacy' && next()) navigate('legacy-review', target.refId);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!isLessonShortcut(event) || document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) return;
      const focusedControl = event.target instanceof Element && event.target.closest('button, a, [role="button"]');
      const button = event.key === '1' ? forget.current : event.key === '2' ? remember.current
        : event.key === 'Enter' && !focusedControl ? panel.current?.querySelector<HTMLButtonElement>('[data-verdict-action]') : null;
      if (button) {
        event.preventDefault();
        button.click();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function more() {
    const history = [...seen];
    const next = reviewPortion(data.dueItems, now, history, reviewBudgetMinutes(learning.snapshot.preferences));
    if (save({
      ...initialPortion, keys: next.items.map(item => item.key), previousKeys: history,
    }, [], true)) setUnsavedDraft(undefined);
  }

  if (!savedPortion && !data.hasHistory && storageKey && !outbox.prepared.length) {
    if (learning.status === 'error') return reviewHistoryError(learning);
    if (learning.status === 'saving' && !learning.hasSnapshot) return <ReviewLoading />;
  }

  let card;
  if (checking && pendingError) {
    card = <p role="alert">{pendingError}</p>;
  } else if (checking) {
    card = <p role="status">Проверяем сохранение подхода…</p>;
  } else if (!target) {
    if (keys.length) {
      card = <>
        <h2 tabIndex={-1} data-autofocus="">Подход завершён</h2>
        <dl className="rl-review-results">
          <div><dt>Повторено</dt><dd>{outcomes.length}</dd></div>
          <div><dt>Верно без подсказок</dt><dd>{outcomes.filter(item => !item.self && item.grade.correct && !item.assisted).length}</dd></div>
          {outcomes.some(item => item.self) && <div><dt>Помню · самооценка</dt><dd>{outcomes.filter(item => item.self && item.grade.correct).length}</dd></div>}
          <div><dt>Вернётся сегодня</dt><dd>{outcomes.filter(item => !item.grade.correct).length}</dd></div>
        </dl>
        {remaining ? <Button variant="primary" onClick={more}>Ещё {remaining}</Button>
          : <Button onClick={() => navigate('today')}>На сегодня всё</Button>}
      </>;
    } else {
      card = <>
        <h2>{data.hasHistory ? 'На сегодня всё повторено' : 'Повторение появится после первого урока'}</h2>
        {Number.isFinite(data.nextDue) && <p>Ближайший срок · <time dateTime={new Date(data.nextDue).toISOString()}>
          {dateFormat.format(data.nextDue)}
        </time></p>}
      </>;
    }
  } else if (target.kind === 'objective' && objective && current) {
    const lastCheck = data.objectiveDates.get(target.refId);
    const days = lastCheck ? Math.max(1, Math.ceil((Date.parse(current.due) - Date.parse(lastCheck)) / 86_400_000)) : 1;
    card = <>
      <h2>{checkTitle(objective)}</h2>
      <p>{current.reason === 'maintenance' ? 'Поддерживающая проверка'
        : current.reason === 'failed-recently' ? 'Повторная проверка после ошибки'
        : lastCheck ? `Проверка через ${russianCount(days, ['день', 'дня', 'дней'])} после предыдущей проверки`
        : 'Первая проверка после урока'}</p>
      <Button variant="primary" data-autofocus="" onClick={openObjective}>Проверить</Button>
    </>;
  } else if (target.kind === 'legacy') {
    card = <>
      <h2>Задание прежнего урока</h2>
      <p>{data.dueItems.find(item => item.key === key)?.reason === 'failed-recently'
        ? 'Повторная проверка после ошибки' : 'Повторение по расписанию'}</p>
      <Button variant="primary" data-autofocus="" onClick={openLegacy}>Открыть задание</Button>
    </>;
  } else if (waitingForWord) {
    card = <p role="status">Загружаем слово…</p>;
  } else if (target.kind === 'word' && !custom && dictionary instanceof Error) {
    const available = deferWordBundle(portion, index.fragmentOwners.words, data.dueItems, now);
    card = <>
      <p role="alert">{dictionary.message}</p>
      <Button onClick={() => { setWordLoad(null); setDictionaryAttempt(value => value + 1); }}>Загрузить снова</Button>
      {available && <Button onClick={() => {
        if (save(available)) setUnsavedDraft(undefined);
      }}>Отложить и продолжить</Button>}
    </>;
  } else if (!ending && (!word || (!recognition && !word.recall))) {
    card = <>
      <p>Карточка больше недоступна.</p>
      <Button onClick={next}>Дальше</Button>
    </>;
  } else if (recognition && word) {
    card = <>
      {(revealed || feedback) && <WordPicture id={target.refId} />}
      <h2 className="rl-review-prompt">
        {phrase && !textHelp && !revealed && !feedback ? 'Послушай фразу' : <RomanianText>{word.ro}</RomanianText>}
        {' '}<SayButton key={key} text={word.ro}
          onPlay={phrase ? () => progress.recordAudio(key, initialPortion, target.refId) : undefined}
          onComplete={phrase ? () => setHeardKey(key) : undefined} />
      </h2>
      {phrase && !revealed && !feedback && <form className="rl-review-answer" onSubmit={event => {
        event.preventDefault();
        showPhrase('compare', Date.now());
      }}>
        <label>Что это значит по-русски?
          <input className="rl-ds-input" data-autofocus="" lang="ru" autoComplete="off" maxLength={200}
            value={answer} onChange={event => changeAnswer(event.currentTarget.value)} />
        </label>
        <div className="rl-review-actions">
          <Button type="submit" variant="primary" disabled={!answer.trim() || (!textHelp && heardKey !== key)}>Сравнить перевод</Button>
          {!textHelp && <Button onClick={() => showPhrase('text', Date.now())}>Без звука · показать текст</Button>}
          <Button onClick={() => showPhrase('skip', Date.now())}>Показать перевод</Button>
        </div>
        {textHelp && <p>С текстом ты тренируешь чтение.</p>}
      </form>}
      {phrase && answer && (revealed || feedback) && <p>Твой перевод · {answer}</p>}
      {revealed || feedback ? <p>{word.ru}</p> : !phrase && <p>Вспомни перевод и оцени себя.</p>}
      {!phrase && !revealed && !feedback && <Button data-autofocus={canRate ? undefined : ''} onClick={openTranslation}>Показать перевод</Button>}
      {canRate && !feedback && <div className="rl-review-actions">
        <Button ref={forget} data-autofocus="" onClick={() => submit({recalled: false}, Date.now())} aria-keyshortcuts="1">Не помню <kbd>1</kbd></Button>
        <Button ref={remember} variant="primary" onClick={() => submit({recalled: true}, Date.now())} aria-keyshortcuts="2">Помню <kbd>2</kbd></Button>
      </div>}
    </>;
  } else {
    card = <>
      {!ending && <WordPicture id={target.refId} />}
      <h2 className="rl-review-prompt">{ending ? <RomanianText>{ending.prompt}</RomanianText> : word?.recall?.prompt}</h2>
      {ending ? <p>{ending.cue} · {ending.ru}</p> : word?.recall?.hint && <p>{word.recall.hint}</p>}
      {!feedback && <form className="rl-review-answer" onSubmit={event => {
        event.preventDefault();
        submit({reveal: false}, Date.now());
      }} onKeyDown={event => {
        if (event.key === 'Enter' && !isLessonShortcut(event.nativeEvent)) event.preventDefault();
      }}>
        <TypedAnswer value={answer} onChange={changeAnswer} />
        <div className="rl-review-actions">
          <Button type="submit" variant="primary" disabled={!answer.trim()}>Проверить</Button>
          <Button onClick={() => submit({reveal: true}, Date.now())}>Показать ответ</Button>
        </div>
      </form>}
    </>;
  }

  return <div className="rl-review-layout" ref={panel}>
    <Panel className="rl-review-card">
      {target && <header className="rl-review-card-heading">
        <span>{newWord ? (ownWord ? 'Из моих слов' : 'Слово из урока') : target.kind === 'word'
          ? (recognition ? 'Вспомни перевод' : 'Напиши по-румынски') : names[target.kind]}</span>
        <span>{cursor + 1} / {keys.length}</span>
      </header>}
      <div className="rl-review-body">
        {card}
        {(error || writeError) && <p role="alert">{error || writeError}</p>}
        {reviewSaveStatus(progress, learning, checking)}
        {learning.accountScope && learning.status === 'error' && <p role="status">{learning.error}</p>}
      </div>
      {feedback && <FeedbackBar state={feedback.grade.correct ? 'ok' : feedback.grade.spelling ? 'warn' : 'bad'}
        title={feedback.self ? (feedback.grade.correct ? 'Помню · самооценка' : 'Не помню · самооценка') : undefined}
        body={<>
          {!feedback.self && solution && <div>Правильный ответ · <RomanianText>{solution}</RomanianText> <SayButton text={solution} /></div>}
          {feedback.assisted && <span>С подсказкой</span>}
        </>}
        onAction={next} />}
    </Panel>
    <aside className="rl-review-side" aria-labelledby="rl-review-queue">
      <h2 id="rl-review-queue">Сегодня в очереди</h2>
      <dl>
        {Object.entries(names).map(([kind, label]) => <div key={kind}>
          <dt>{label}</dt><dd>{data.breakdown[kind as keyof typeof names]}</dd>
        </div>)}
      </dl>
      <a href="?page=legacy-review" onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate('legacy-review');
      }}>Открыть <span className="sr-only">задания прежних уроков</span></a>
      <p>На следующий день здесь появятся слова пройденного урока, до 10 новых в день, до 5 из «Моих слов» и слова из набора.</p>
      <p>Когда ты дважды подряд вспомнишь перевод, слово вернётся с заданием написать его по-румынски. Свои карточки остаются с переводом.</p>
      <p>Слова, окончания и задания прежних уроков повторяются через 1, 3, 7, 14 и 30 дней. Правила — через 1, 7 и 21 день, затем через 60, 120 и 240 дней.</p>
    </aside>
  </div>;
}
