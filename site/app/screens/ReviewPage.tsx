'use client';

import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from 'react';
import {loadDictionary} from '../../lib/course/content-client.ts';
import {russianCount} from '../../lib/course/curriculum.ts';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {endingCardMap} from '../../lib/course/ending-practice.ts';
import {newLearningEvent} from '../../lib/course/learning-event.ts';
import {InvalidEventError} from '../../lib/course/learning-errors.ts';
import {reviewCheckpointKey} from '../../lib/course/round-checkpoint.ts';
import type {LearningEvent, Level, WordRecallItem} from '../../lib/course/types.ts';
import {
  gradeGuestReview, guestReviewSnapshot, loadReviewQueueData, parseReviewCheckpoint, prepareReviewAnswer,
  reviewOutcome, reviewPortion, reviewTarget, settleReviewCheckpoint, withReviewWrites, type ReviewCheckpoint,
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
import './review.css';

type Props = {learning: Learning; navigate: Navigate};
type Loaded = Awaited<ReturnType<typeof loadReviewQueueData>>;
type SavedRound = {checkpoint: ReviewCheckpoint; events: LearningEvent[]};
type SaveRequest = {checkpoint: ReviewCheckpoint; writes?: LearningEvent[]; reload?: boolean};
type WordDisplay = {ro: string; ru: string; recall?: Pick<WordRecallItem, 'prompt' | 'answers'>};

const names = {word: 'Слова и фразы', ending: 'Окончания и артикли', objective: 'Правила'};
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: DAILY_STUDY_TIME_ZONE,
});
let guestRound: SavedRound | null = null;
let guestEvents: LearningEvent[] = [];

function saveGuestProgress(round: SavedRound | null, writes: LearningEvent[]) {
  guestRound = round;
  if (writes.length) guestEvents = [...guestEvents, ...writes];
  return guestEvents;
}

export default function ReviewPage(props: Props) {
  if (props.learning.accountScope && props.learning.status === 'signin') return <ReviewShell>
    <Panel className="rl-review-state"><p>Войди в свой аккаунт, чтобы продолжить повторение.</p></Panel>
  </ReviewShell>;
  if (props.learning.status === 'loading') return <ReviewShell><ReviewLoading /></ReviewShell>;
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
  const snapshot = useMemo(() => accountScope ? history : guestReviewSnapshot(history, localEvents),
    [accountScope, history, localEvents]);
  const [loaded, setLoaded] = useState<Loaded | Error | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void loadReviewQueueData(snapshot, Date.now(), accountScope).then(
      data => { if (active) setLoaded(data); },
      () => {
        if (active) setLoaded(previous => previous && !(previous instanceof Error) && previous.data.hasHistory
          ? previous : new Error('Не удалось загрузить очередь.'));
      },
    );
    return () => { active = false; };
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
  if ((!loaded || loaded instanceof Error) && accountScope && status === 'error') {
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
      onGuestEvents={setLocalEvents} />;
  }
  return <ReviewShell>{content}</ReviewShell>;
}

function reviewHistoryError(learning: Learning) {
  return <Panel className="rl-review-state">
    <p role="alert">{learning.error || 'Не удалось загрузить историю повторения.'}</p>
    <Button onClick={() => void learning.retry()}>Повторить</Button>
  </Panel>;
}

function storeReviewCheckpoint(key: string, checkpoint: ReviewCheckpoint) {
  sessionStorage.setItem(key, JSON.stringify(checkpoint));
}

function ReviewRound({loaded, storageKey, learning, navigate, onGuestEvents}: Props & {
  loaded: Loaded;
  storageKey: string | null;
  onGuestEvents: (events: LearningEvent[]) => void;
}) {
  const {data, index, chapters, now} = loaded;
  const {lookupReceipts, retry, sendPrepared, whenQueued, conflicts, pendingEventIds, status} = learning;
  const [round, setRound] = useState<SavedRound | null>(() => {
    if (!storageKey) return guestRound;
    try {
      const checkpoint = parseReviewCheckpoint(sessionStorage.getItem(storageKey), now);
      return checkpoint ? {checkpoint, events: []} : null;
    } catch {
      return null;
    }
  });
  const initialCheckpoint = useMemo<ReviewCheckpoint>(() => ({
    v: 2, startedAt: now, keys: data.items.map(item => item.key), previousKeys: [], shownWordIds: [], index: 0, prepared: [],
  }), [data.items, now]);
  const checkpoint = round?.checkpoint ?? initialCheckpoint;
  const {keys, index: cursor, previousKeys} = checkpoint;
  const key = keys[cursor];
  const [request, setRequest] = useState<SaveRequest | null>(() => storageKey && round
    && checkpoint.prepared.some(write => !write.confirmed) ? {checkpoint} : null);
  const [writeError, setWriteError] = useState('');
  const [syncNote, setSyncNote] = useState('');
  const checking = Boolean(request && request.checkpoint.prepared.some(write => !write.confirmed && write.key === key
    && (!request.writes || request.writes.some(event => event.id === write.event.id))));
  const actedOn = useRef<ReviewCheckpoint | null>(null);
  const replayedInBackground = useRef(new Set<string>());
  const [pinnedContent, setPinnedContent] = useState<Loaded | null>(() => round ? loaded : null);
  const provisional = new Map(round?.events.map(event => [event.id, event]));
  const byKey = new Map(checkpoint.prepared.flatMap(write => {
    const event = write.confirmed ? write.event : provisional.get(write.event.id);
    const outcome = event && reviewOutcome(event);
    return outcome ? [[outcome.key, outcome] as const] : [];
  }));
  const outcomes = keys.flatMap(key => byKey.get(key) ?? []);
  const feedback = key && !checking && !writeError ? byKey.get(key) : undefined;
  const revealed = checkpoint.prepared.some(write => write.key === key && write.event.type === 'wordExposure');
  const target = key ? reviewTarget(key) : undefined;
  const seen = new Set([...previousKeys, ...keys]);
  const remaining = data.dueItems.filter(item => !seen.has(item.key)).length;
  const current = target?.kind === 'objective' ? data.dueItems.find(item => item.key === key)
    ?? pinnedContent?.data.dueItems.find(item => item.key === key) : undefined;
  const chapterId = current?.route?.split('~')[0];
  const objective = chapterId ? chapters.get(chapterId) ?? pinnedContent?.chapters.get(chapterId) : undefined;
  const custom = target?.kind === 'word' ? learning.snapshot.customCards[target.refId] : undefined;
  const ending = target?.kind === 'ending' ? endingCardMap.get(target.refId) : undefined;
  const [wordLoad, setWordLoad] = useState<{keys: string[]; contents: Map<string, WordDisplay> | Error} | null>(null);
  const dictionary = wordLoad?.keys === keys ? wordLoad.contents : null;
  const [dictionaryAttempt, setDictionaryAttempt] = useState(0);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const remember = useRef<HTMLButtonElement>(null);
  const forget = useRef<HTMLButtonElement>(null);
  const recognition = target?.kind === 'word' && target.mode === 'recognition';
  const word = target?.kind === 'word'
    ? custom ? (!custom.deleted ? {ro: custom.ro, ru: custom.ru, recall: {prompt: custom.ru, answers: [custom.ro]}} : undefined)
      : dictionary instanceof Map ? dictionary.get(target.refId) : undefined
    : undefined;

  const applyReceipts = useCallback((
    current: ReviewCheckpoint, received: ReadonlyMap<string, LearningEvent>, rejected: ReadonlySet<string>,
    queued: LearningEvent[] = [],
  ) => {
    const next = received.size || rejected.size ? settleReviewCheckpoint(current, received, rejected) : current;
    if (rejected.size) {
      const deleted = current.prepared.some(({event}) => rejected.has(event.id)
        && typeof event.payload.wordId === 'string' && event.payload.wordId.startsWith('custom.'));
      setError(deleted ? 'Карточка удалена — ответ не сохранён' : 'Ответ не сохранён. Можно продолжить повторение.');
      if (current.index !== next.index) setAnswer('');
    }
    if (storageKey && next !== current) {
      try {
        storeReviewCheckpoint(storageKey, next);
      } catch {
        setError('Браузер не сохранил место в очереди.');
      }
    }
    setRound(previous => {
      const events = new Map(previous?.events.map(event => [event.id, event]));
      for (const event of queued) events.set(event.id, event);
      for (const id of [...received.keys(), ...rejected]) events.delete(id);
      return {checkpoint: next, events: [...events.values()]};
    });
    return next;
  }, [storageKey]);

  useEffect(() => {
    if (!storageKey || !request) return;
    const pending = request;
    let active = true;
    async function settle() {
      const current = pending.checkpoint;
      if (pending.reload) await retry();
      const writes = pending.writes ?? current.prepared.filter(write => !write.confirmed).map(write => write.event);
      const receipts = !pending.writes && writes.length ? await lookupReceipts(writes.map(event => event.id)) : undefined;
      if (!active || actedOn.current === current) return;

      const received = new Map<string, LearningEvent>();
      const queued = new Map<string, LearningEvent>();
      for (const event of receipts?.events ?? []) {
        (receipts?.queuedEventIds.has(event.id) ? queued : received).set(event.id, event);
      }
      const conflicted = new Set(conflicts.map(({event}) => event.id));
      const rejected = new Set<string>();
      let sent = false;
      for (const event of writes) {
        if (received.has(event.id) || queued.has(event.id)) continue;
        if (conflicted.has(event.id)) {
          rejected.add(event.id);
          continue;
        }
        try {
          queued.set(event.id, sendPrepared(event));
          sent = true;
        } catch (problem) {
          if (!(problem instanceof InvalidEventError)) throw problem;
          rejected.add(event.id);
        }
      }
      const durable = !sent || await whenQueued();
      if (!active || actedOn.current === current) return;
      applyReceipts(current, received, rejected, [...queued.values()]);
      setSyncNote(durable ? '' : 'Ответы ждут сохранения.');
      setRequest(null);
    }

    void settle().catch(problem => {
      if (!active || actedOn.current === pending.checkpoint) return;
      const message = problem instanceof Error ? problem.message : 'Не удалось сохранить подход.';
      if (checking) setWriteError(message);
      else setSyncNote(message);
      setRequest(null);
    });
    return () => { active = false; };
  }, [storageKey, request, checking, conflicts, lookupReceipts, retry, sendPrepared, whenQueued, applyReceipts]);

  useEffect(() => {
    if (!storageKey || request || writeError) return;
    const outstanding = new Set(checkpoint.prepared.flatMap(write => write.confirmed ? [] : [write.event.id]));
    const rejected = new Set(conflicts.flatMap(({event}) => outstanding.has(event.id) ? [event.id] : []));
    const ids = [...outstanding].filter(id => !rejected.has(id) && !pendingEventIds?.has(id));
    if (!ids.length && !rejected.size) return;
    let active = true;
    const isCurrent = () => active && actedOn.current !== checkpoint;
    void Promise.resolve().then(async () => {
      if (!isCurrent()) return;
      const receipts = ids.length ? await lookupReceipts(ids) : undefined;
      if (!isCurrent()) return;
      const received = new Map(receipts?.events.filter(event => !receipts.queuedEventIds.has(event.id))
        .map(event => [event.id, event]));
      const next = received.size || rejected.size ? applyReceipts(checkpoint, received, rejected) : checkpoint;
      if (status !== 'saved') return;
      // A lookup for a previous portion can be interrupted when the learner submits a new answer.
      const absent = new Set(ids);
      for (const event of receipts?.events ?? []) absent.delete(event.id);
      const writes = next.prepared.filter(({key, event}) => !next.keys.includes(key) && absent.has(event.id)
        && !replayedInBackground.current.has(event.id)).map(write => write.event);
      if (writes.length) {
        for (const event of writes) replayedInBackground.current.add(event.id);
        setRequest({checkpoint: next, writes});
      }
    }).catch(() => {
      if (!isCurrent()) return;
      if (rejected.size) applyReceipts(checkpoint, new Map(), rejected);
      setSyncNote('Не удалось проверить сохранение ответов.');
    });
    return () => { active = false; };
  }, [storageKey, checkpoint, request, writeError, conflicts, pendingEventIds, status, lookupReceipts, applyReceipts]);

  useEffect(() => {
    if (!storageKey || request || !checkpoint.prepared.some(write => !write.confirmed)) return;
    function onOnline() {
      setWriteError('');
      setRequest({checkpoint, reload: true});
    }
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [storageKey, checkpoint, request]);

  useEffect(() => {
    const levels = new Set<Level>();
    for (const key of keys) {
      const target = reviewTarget(key);
      if (target?.kind !== 'word') continue;
      const level = index.fragmentOwners.words[target.refId];
      if (level) levels.add(level);
    }
    let active = true;
    void Promise.all([...levels].map(loadDictionary)).then(shards => {
      if (!active) return;
      const words = new Map<string, WordDisplay>();
      for (const shard of shards) {
        const recall = new Map(shard.recall.map(item => [item.wordId, item]));
        for (const entry of shard.words) words.set(entry.id, {ro: entry.word, ru: entry.ru, recall: recall.get(entry.id)});
      }
      setWordLoad({keys, contents: words});
    }, () => {
      if (active) setWordLoad({keys, contents: new Error('Не удалось загрузить слова.')});
    });
    return () => { active = false; };
  }, [keys, index.fragmentOwners.words, dictionaryAttempt]);

  const waitingForWord = target?.kind === 'word' && !custom && !dictionary;
  useEffect(() => {
    if (waitingForWord || feedback || checking) return;
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({preventScroll: true});
  }, [key, waitingForWord, revealed, feedback, checking, writeError]);

  function save(next: ReviewCheckpoint, writes: LearningEvent[] = [], reset = false) {
    if (actedOn.current === checkpoint || checking || writeError) return false;
    const finished = next.index === next.keys.length && !remaining;
    try {
      if (storageKey) {
        if (finished && next.prepared.every(write => write.confirmed)) sessionStorage.removeItem(storageKey);
        else storeReviewCheckpoint(storageKey, next);
      }
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Браузер не сохранил место в очереди.');
      return false;
    }
    const value = {checkpoint: next, events: [
      ...(reset ? [] : round?.events ?? []), ...(storageKey ? [] : writes),
    ]};
    actedOn.current = checkpoint;
    setPinnedContent(previous => reset ? loaded : previous ?? loaded);
    setRound(value);
    setError('');
    if (storageKey) {
      if (writes.length) setRequest({checkpoint: next, writes});
      else if (request) setRequest({checkpoint: next});
    } else {
      onGuestEvents(saveGuestProgress(finished ? null : value, writes));
    }
    return true;
  }

  function next() {
    if (!key) return false;
    const saved = save({...checkpoint, index: cursor + 1});
    if (saved) setAnswer('');
    return saved;
  }

  function write(writes: LearningEvent[]) {
    if (!key) return;
    const events = storageKey ? writes : writes.map(event =>
      gradeGuestReview(event, learning.snapshot, word?.recall?.answers));
    save(withReviewWrites(checkpoint, key, events), events);
  }

  function openTranslation() {
    if (target?.kind !== 'word' || revealed || actedOn.current === checkpoint) return;
    try {
      // Showing the translation helps the opposite (RU → RO) direction.
      write([newLearningEvent('wordExposure', {wordId: target.refId, mode: 'recall'})]);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Не удалось открыть перевод.');
    }
  }

  function submit(response: {recalled: boolean} | {reveal: boolean}, now: number) {
    if (!target || target.kind === 'objective' || feedback || actedOn.current === checkpoint) return;
    if (target.kind === 'ending' && !ending) return;
    const hasRecall = 'recalled' in response;
    const reveal = 'reveal' in response && response.reveal;
    const typed = reveal ? '' : answer.trim();
    if (hasRecall ? !recognition || !revealed : recognition || (!typed && !reveal)) return;
    try {
      if (typed.length > 200) throw new Error('Ответ должен быть не длиннее 200 символов.');
      const event = prepareReviewAnswer(target, typed, hasRecall ? response.recalled : undefined,
        reveal || revealed || (target.kind === 'word' && checkpoint.shownWordIds.includes(target.refId)),
        learning.snapshot, now);
      const writes = [event];
      if (target.kind === 'word' && !hasRecall) {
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
    const portion = reviewPortion(data.dueItems, now, history);
    if (save({
      ...checkpoint, keys: portion.items.map(item => item.key), previousKeys: history, shownWordIds: [], index: 0,
      prepared: storageKey ? checkpoint.prepared.filter(write => !write.confirmed) : [],
    }, [], true)) setAnswer('');
  }

  if (!round && !data.hasHistory && storageKey) {
    if (learning.status === 'error') return reviewHistoryError(learning);
    if (learning.status === 'saving') return <ReviewLoading />;
  }

  let card;
  if (checking) {
    card = <p role="status">Проверяем сохранение подхода…</p>;
  } else if (writeError) {
    card = <>
      <p role="alert">{writeError}</p>
      <Button data-autofocus="" onClick={() => {
        setRequest({checkpoint, reload: learning.status === 'error'});
        setWriteError('');
      }}>Повторить</Button>
    </>;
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
      <h2>{objective.title}</h2>
      <p>{objective.objectives.find(goal => goal.id === target.refId)?.label}</p>
      <p>{current.reason === 'maintenance' ? 'Поддерживающая проверка'
        : current.reason === 'failed-recently' ? 'Повторная проверка после ошибки'
        : `Проверка через ${russianCount(days, ['день', 'дня', 'дней'])} после ${lastCheck ? 'предыдущей проверки' : 'изучения'}`}</p>
      <Button variant="primary" data-autofocus="" onClick={openObjective}>Проверить</Button>
    </>;
  } else if (waitingForWord) {
    card = <p role="status">Загружаем слово…</p>;
  } else if (target.kind === 'word' && !custom && dictionary instanceof Error) {
    card = <>
      <p role="alert">{dictionary.message}</p>
      <Button onClick={() => { setWordLoad(null); setDictionaryAttempt(value => value + 1); }}>Загрузить снова</Button>
    </>;
  } else if (!ending && (!word || (!recognition && !word.recall))) {
    card = <>
      <p>Карточка больше недоступна.</p>
      <Button onClick={next}>Дальше</Button>
    </>;
  } else if (recognition && word) {
    card = <>
      <h2 className="rl-review-prompt"><RomanianText>{word.ro}</RomanianText> <SayButton text={word.ro} /></h2>
      {revealed || feedback ? <p>{word.ru}</p> : <Button data-autofocus="" onClick={openTranslation}>Показать перевод</Button>}
      {revealed && !feedback && <div className="rl-review-actions">
        <Button ref={forget} data-autofocus="" onClick={() => submit({recalled: false}, Date.now())} aria-keyshortcuts="1">Не помню <kbd>1</kbd></Button>
        <Button ref={remember} variant="primary" onClick={() => submit({recalled: true}, Date.now())} aria-keyshortcuts="2">Помню <kbd>2</kbd></Button>
      </div>}
    </>;
  } else {
    card = <>
      <h2 className="rl-review-prompt">{ending ? <RomanianText>{ending.prompt}</RomanianText> : word?.recall?.prompt}</h2>
      {ending && <p>{ending.cue} · {ending.ru}</p>}
      {!feedback && <form className="rl-review-answer" onSubmit={event => {
        event.preventDefault();
        submit({reveal: false}, Date.now());
      }} onKeyDown={event => {
        if (event.key === 'Enter' && !isLessonShortcut(event.nativeEvent)) event.preventDefault();
      }}>
        <TypedAnswer value={answer} onChange={value => {
          if (!round) {
            setRound({checkpoint, events: []});
            setPinnedContent(loaded);
          }
          setAnswer(value);
        }} />
        <div className="rl-review-actions">
          <Button type="submit" variant="primary" disabled={!answer.trim()}>Проверить</Button>
          <Button onClick={() => submit({reveal: true}, Date.now())}>Показать ответ</Button>
        </div>
      </form>}
    </>;
  }

  const solution = feedback?.grade.canonical || ending?.answers[0] || word?.recall?.answers[0];
  return <div className="rl-review-layout" ref={panel}>
    <Panel className="rl-review-card">
      {target && <header className="rl-review-card-heading">
        <span>{target.kind === 'word' ? (recognition ? 'Узнавание · RO → RU' : 'Вспоминание · RU → RO') : names[target.kind]}</span>
        <span>{cursor + 1} / {keys.length}</span>
      </header>}
      <div className="rl-review-body">
        {card}
        {error && <p role="alert">{error}</p>}
        {!request && !writeError && storageKey && checkpoint.prepared.some(write => !write.confirmed
          && (syncNote || status === 'error' || (!keys.includes(write.key) && !pendingEventIds?.has(write.event.id)))) &&
          <div>
            <p role="status">{syncNote || 'Ответы ждут сохранения.'}</p>
            <Button onClick={() => setRequest({checkpoint, reload: true})}>Повторить сохранение</Button>
          </div>}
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
        <div><dt>Задания прежних уроков</dt><dd>{data.legacyCount}</dd></div>
      </dl>
      <a href="?page=legacy-review" onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate('legacy-review');
      }}>Открыть <span className="sr-only">задания прежних уроков</span></a>
      <p>Слова и окончания повторяются через 1, 3, 7, 14 и 30 дней. Правила — через 1, 7 и 21 день, затем через 60, 120 и 240 дней.</p>
    </aside>
  </div>;
}
