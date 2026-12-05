'use client';

import {useEffect, useRef, useState, type ReactNode} from 'react';
import {loadDictionary} from '../../lib/course/content-client.ts';
import {russianCount} from '../../lib/course/curriculum.ts';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event.ts';
import {isLessonShortcut} from '../../lib/course/ds-keyboard.ts';
import {endingCardMap, gradeEndingAnswer} from '../../lib/course/ending-practice.ts';
import {newLearningEvent} from '../../lib/course/learning-event.ts';
import type {LearningEvent, Level, WordRecallItem} from '../../lib/course/types.ts';
import {
  loadReviewQueueData, parseReviewCheckpoint, reviewCheckpointMaxBytes, reviewCheckpointMaxIds,
  reviewOutcome, reviewPortion, reviewTarget, type ReviewCheckpoint,
} from '../../lib/course/view-data/review.ts';
import {wordIsAssisted} from '../../lib/course/word-ui.ts';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {useRoundReceipts} from '../components/useRoundReceipts';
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
type WordDisplay = {ro: string; ru: string; recall?: Pick<WordRecallItem, 'prompt' | 'answers'>};

const names = {word: 'Слова и фразы', ending: 'Окончания и артикли', objective: 'Правила'};
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: DAILY_STUDY_TIME_ZONE,
});
let guestRound: SavedRound | null = null;
function saveGuestRound(round: SavedRound | null) {
  guestRound = round;
}

export default function ReviewPage(props: Props) {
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
  const {accountScope, snapshot, status} = learning;
  const storageKey = accountScope ? `romana:review:v1:${encodeURIComponent(accountScope)}` : null;
  const {result: receipts, retry: retryReceipts} = useRoundReceipts(
    storageKey, 'eventIds', reviewCheckpointMaxBytes, reviewCheckpointMaxIds, learning.receipts,
    status === 'error' ? learning.retry : undefined,
  );
  const [loaded, setLoaded] = useState<Loaded | Error | null>(null);

  useEffect(() => {
    if (loaded) return;
    let active = true;
    void loadReviewQueueData(snapshot, Date.now(), accountScope).then(
      data => { if (active) setLoaded(data); },
      () => { if (active) setLoaded(new Error('Не удалось загрузить очередь.')); },
    );
    return () => { active = false; };
  }, [accountScope, loaded, snapshot]);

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
  if (loaded instanceof Error || receipts instanceof Error) {
    const problem = loaded instanceof Error ? loaded : receipts as Error;
    content = <Panel className="rl-review-state">
      <p role="alert">{problem.message}</p>
      <Button onClick={() => {
        if (loaded instanceof Error) setLoaded(null);
        if (receipts instanceof Error) void retryReceipts();
      }}>Загрузить снова</Button>
    </Panel>;
  } else if (!loaded || !receipts) {
    content = <ReviewLoading />;
  } else {
    content = <ReviewRound loaded={loaded} receipts={receipts} storageKey={storageKey} learning={learning} navigate={navigate} />;
  }
  return <ReviewShell>{content}</ReviewShell>;
}

function ReviewRound({loaded, receipts, storageKey, learning, navigate}: Props & {
  loaded: Loaded;
  receipts: {raw: string | null; events: LearningEvent[]};
  storageKey: string | null;
}) {
  const {data, index, chapters, now} = loaded;
  const [round, setRound] = useState<SavedRound>(() => {
    const raw = storageKey ? receipts.raw : JSON.stringify(guestRound?.checkpoint ?? null);
    const checkpoint = parseReviewCheckpoint(raw, now);
    if (checkpoint) return {checkpoint, events: storageKey ? receipts.events : guestRound?.events ?? []};
    return {
      checkpoint: {
        startedAt: now, keys: data.items.map(item => item.key), previousKeys: [], eventIds: [],
        index: 0, feedback: false, revealed: false,
      },
      events: [],
    };
  });
  const {checkpoint, events} = round;
  const {keys, index: cursor, revealed, previousKeys} = checkpoint;
  const receiptIds = new Set(checkpoint.eventIds);
  const byKey = new Map(events.filter(event => receiptIds.has(event.id)).flatMap(event => {
    const outcome = reviewOutcome(event);
    return outcome ? [[outcome.key, outcome] as const] : [];
  }));
  const outcomes = keys.flatMap(key => byKey.get(key) ?? []);
  const unconfirmed = checkpoint.eventIds.length - outcomes.length;
  const feedbackKey = checkpoint.feedback ? keys[cursor - 1] : undefined;
  const feedback = feedbackKey ? byKey.get(feedbackKey) : undefined;
  const key = feedback ? feedbackKey! : keys[cursor];
  const target = key ? reviewTarget(key) : undefined;
  const seen = new Set([...previousKeys, ...keys]);
  const remaining = data.dueItems.filter(item => !seen.has(item.key)).length;
  const current = target?.kind === 'objective' ? data.dueItems.find(item => item.key === key) : undefined;
  const objective = current?.route ? chapters.get(current.route.split('~')[0]) : undefined;
  const custom = target?.kind === 'word' ? learning.snapshot.customCards[target.refId] : undefined;
  const ending = target?.kind === 'ending' ? endingCardMap.get(target.refId) : undefined;
  const [dictionary, setDictionary] = useState<Map<string, WordDisplay> | Error | null>(null);
  const [dictionaryAttempt, setDictionaryAttempt] = useState(0);
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const submitted = useRef(false);
  const translationSent = useRef(false);
  const panel = useRef<HTMLDivElement>(null);
  const remember = useRef<HTMLButtonElement>(null);
  const forget = useRef<HTMLButtonElement>(null);
  const recognition = target?.kind === 'word' && target.mode === 'recognition';
  const word = target?.kind === 'word'
    ? custom ? (!custom.deleted ? {ro: custom.ro, ru: custom.ru, recall: {prompt: custom.ru, answers: [custom.ro]}} : undefined)
      : dictionary instanceof Map ? dictionary.get(target.refId) : undefined
    : undefined;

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
      setDictionary(words);
    }, () => {
      if (active) setDictionary(new Error('Не удалось загрузить слова.'));
    });
    return () => { active = false; };
  }, [keys, index.fragmentOwners.words, dictionaryAttempt]);

  const waitingForWord = target?.kind === 'word' && !custom && !dictionary;
  useEffect(() => {
    if (waitingForWord || feedback) return;
    panel.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({preventScroll: true});
  }, [key, waitingForWord, revealed, feedback]);

  function save(next: ReviewCheckpoint, nextEvents = events, completed = false) {
    const value = {checkpoint: next, events: nextEvents};
    if (storageKey) {
      try {
        if (completed) sessionStorage.removeItem(storageKey);
        else sessionStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        setStorageError(true);
      }
    } else {
      saveGuestRound(completed ? null : value);
    }
    setRound(value);
  }

  function clearCard() {
    setAnswer('');
    setError('');
    submitted.current = false;
    translationSent.current = false;
  }

  function next() {
    const index = feedback ? cursor : cursor + 1;
    save({...checkpoint, index, feedback: false, revealed: false}, events, index === keys.length && !remaining);
    clearCard();
  }

  function expose(wordId: string) {
    learning.send('wordExposure', {wordId, mode: 'recall'});
  }

  function openTranslation() {
    if (target?.kind !== 'word' || revealed || translationSent.current) return;
    translationSent.current = true;
    try {
      // Showing the translation helps the opposite (RU → RO) direction.
      expose(target.refId);
      save({...checkpoint, revealed: true});
      setError('');
    } catch (problem) {
      translationSent.current = false;
      setError(problem instanceof Error ? problem.message : 'Не удалось открыть перевод.');
    }
  }

  function submit(response: {recalled: boolean} | {reveal: boolean}, now: number) {
    if (!target || target.kind === 'objective' || feedback || submitted.current) return;
    if (target.kind === 'ending' && !ending) return;
    const hasRecall = 'recalled' in response;
    const reveal = 'reveal' in response && response.reveal;
    const typed = reveal ? '' : answer.trim();
    if (hasRecall ? !recognition || !revealed : recognition || (!typed && !reveal)) return;
    submitted.current = true;
    try {
      let event: LearningEvent;
      if (target.kind === 'word') {
        const {refId: wordId, mode} = target;
        const assisted = reveal || wordIsAssisted(
          wordId, mode, new Map(), [], learning.snapshot.wordAttempts[wordId] ?? [], now, learning.snapshot.wordExposures,
        );
        event = learning.send('wordReview', {
          wordId, mode, assisted, ...(hasRecall ? {recalled: response.recalled} : {answer: typed}),
        });
      } else {
        const payload = {cardId: target.refId, answer: typed, assisted: reveal};
        event = learning.accountScope
          ? learning.send('endingReview', payload)
          : newLearningEvent('endingReview', {...payload, result: gradeEndingAnswer(typed, ending!)}, new Date(now).toISOString());
      }
      save({
        ...checkpoint, index: cursor + 1, eventIds: [...checkpoint.eventIds, event.id],
        feedback: true, revealed: false,
      }, [...events, event]);
      setError('');
    } catch (problem) {
      submitted.current = false;
      setError(problem instanceof Error ? problem.message : 'Не удалось записать ответ.');
      return;
    }
    if (target.kind === 'word' && !hasRecall) {
      try {
        expose(target.refId);
      } catch {
        setError('Не удалось записать показ ответа.');
      }
    }
  }

  function openObjective() {
    if (!current?.route) return;
    next();
    navigate('deep-practice', current.route);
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
    setDictionary(null);
    save({
      startedAt: checkpoint.startedAt, keys: portion.items.map(item => item.key), previousKeys: history, eventIds: [],
      index: 0, feedback: false, revealed: false,
    }, []);
    clearCard();
  }

  let card;
  if (!target) {
    if (keys.length) {
      card = <>
        <h2>Подход завершён</h2>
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
      <Button onClick={() => { setDictionary(null); setDictionaryAttempt(value => value + 1); }}>Загрузить снова</Button>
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
        <TypedAnswer value={answer} onChange={setAnswer} />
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
        <span>{feedback ? cursor : cursor + 1} / {keys.length}</span>
      </header>}
      <div className="rl-review-body">
        {card}
        {error && <p role="alert">{error}</p>}
        {learning.accountScope && learning.status === 'error' && <p role="status">{learning.error}</p>}
        {storageError && <p role="status">Браузер не сохранил место в очереди.</p>}
        {unconfirmed > 0 && <p role="status">Не удалось подтвердить ответы из сохранённого подхода · {unconfirmed}</p>}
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
