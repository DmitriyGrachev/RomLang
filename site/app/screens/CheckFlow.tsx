'use client';

import {useEffect, useRef, useState} from 'react';
import {X} from 'lucide-react';
import {loadChapter} from '../../lib/course/content-client.ts';
import {
  awaitingCheck, checkChoices, checkFeedback, checkMode, checkRoute, checkSummary, completedReceipts, writtenAlternatives,
  checkReplyMeaning, needsSavedReview, nextCheckExample, previousCheck,
} from '../../lib/course/check-flow.ts';
import type {DeepChapter} from '../../lib/course/deep-types.ts';
import {retentionAccess, nextStudyReview} from '../../lib/course/deep-progress.ts';
import {draftEditionNote} from '../../lib/course/editions.ts';
import {answerSentence} from '../../lib/course/exercise-feedback.ts';
import {normalizeRomanianDiacritics} from '../../lib/course/engine.ts';
import {orderedOptions} from '../../lib/course/exercise-order.ts';
import {stressMarker} from '../../lib/course/exercise-presentation.ts';
import {DAILY_STUDY_TIME_ZONE} from '../../lib/course/daily-event.ts';
import {CLOCK_RETRY, newLearningEvent, studyContactTime} from '../../lib/course/learning-event.ts';
import {
  archiveAssistedInput, assistedInput, changePracticeItem, insertPracticeLetter, needsDraftChoice,
  PRACTICE_ANSWER_LIMIT, practiceTiles, preparePracticeAttempt, readPracticeDraft, savePracticeDraft,
  unfinishedCheckMode, type PracticeDraft,
} from '../../lib/course/practice-draft.ts';
import {queueStudyHelp, SavedStudyAnswer} from '../components/SavedStudyAnswer';
import {AnswerDetail} from '../components/AnswerDetail.tsx';
import ChoiceOptions from '../components/ChoiceOptions';
import {WordBank} from '../ds/WordBank.tsx';
import {LessonAudio, audioChoiceLanguage, savedMarksNote} from './lesson-audio.tsx';
import type {Learning} from '../components/useLearning';
import type {Navigate} from '../components/CourseApp';
import './check-flow.css';

type Props = {learning: Learning; navigate: Navigate; id?: string; legacy?: boolean};

function submitAnswer(event: React.SyntheticEvent, submit: (at: number) => void) {
  event.preventDefault();
  submit(Date.now());
}

export function CheckFlow(props: Props) {
  const id = props.id || props.learning.snapshot.study.findLast(e => e.action === 'attempt'
    || e.viewIntent === 'study')?.chapterId || 'G.A0.09';
  return <LoadCheck key={JSON.stringify([props.learning.accountScope, id, props.legacy])} {...props} id={id}/>;
}

function LoadCheck({id, learning, navigate, legacy}: Props & {id: string}) {
  const [chapterId] = id.split('~');
  const [chapter, setChapter] = useState<DeepChapter>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    void loadChapter(chapterId).then(
      bundle => { if (current) setChapter(bundle.chapter); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [chapterId, retry]);

  if (failed) return <section className="rl-ds rl-check">
    <p role="alert">Не удалось загрузить задания.</p>
    <button className="rl-check-main" onClick={() => { setFailed(false); setRetry(retry + 1); }}>Попробовать снова</button>
    <button onClick={() => navigate('course')}>К урокам</button>
  </section>;
  if (!chapter || learning.status === 'loading') return <p role="status">Загружаем задания…</p>;
  return <CheckRun chapter={chapter} learning={learning} navigate={navigate} id={id} legacy={legacy}/>;
}

function dateLabel(at: number) {
  return new Date(at).toLocaleString('ru-RU', {timeZone: DAILY_STUDY_TIME_ZONE, dateStyle: 'short', timeStyle: 'short'});
}

export function CheckRun({chapter, learning, navigate, id, legacy}: Props & {
  chapter: DeepChapter; id: string;
}) {
  const {requested, objectiveId, draftKey} = checkRoute(id, legacy);
  const history = learning.snapshot.study;
  const [now, setNow] = useState(() => Date.now());
  const automatic = !requested && !legacy && !objectiveId;
  const [initialMode] = useState(() => {
    const resumeMode = automatic ? unfinishedCheckMode(learning.accountScope, chapter) : undefined;
    return checkMode(chapter, history, now, requested || resumeMode, objectiveId);
  });
  const route = draftKey(initialMode);
  const [draft, setDraft] = useState(() => {
    const saved = readPracticeDraft(learning.accountScope, route, chapter, initialMode, history, objectiveId, now);
    return {...saved, runReceipts: saved.runReceipts ?? [], choiceRun: Number.isFinite(saved.choiceRun) ? saved.choiceRun : history.length};
  });
  const [restore, setRestore] = useState(() => needsDraftChoice(draft));
  const [liveReceipt, setLiveReceipt] = useState('');
  const [played, setPlayed] = useState(false);
  const [deferred, setDeferred] = useState<string[]>([]);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<number[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');
  const [reported, setReported] = useState(false);
  const lock = useRef(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const top = useRef<HTMLElement>(null);
  const {mode, index, ids, answer, receipt, inputs} = draft;
  const item = chapter.exercises.find(e => e.id === ids[index]);
  const pending = awaitingCheck(learning.accountScope, receipt, learning.pendingEventIds, learning.hasPending);
  const rejected = learning.conflicts.some(c => c.event.id === receipt);
  const result = item && checkFeedback(item, draft, history, chapter.id, pending || rejected);
  const assisted = assistedInput(draft);
  const access = item && retentionAccess(chapter, item, history, now, assisted);
  const waiting = mode === 'retention' && !receipt && !assisted && !access?.available;
  const tiles = item && mode === 'practice' && practiceTiles(item, answer, selected);
  const [typing, setTyping] = useState(false);
  const options = item && !typing && checkChoices(item, mode, answer);
  const alternatives = item && writtenAlternatives(item, mode);
  const seed = item?.id + ':' + (draft.choiceRun ?? history.length);
  const choices = item && options
    ? orderedOptions(options, seed) : undefined;
  const blocked = !!receipt || busy || !answer.trim() || (!!item?.audio && !played)
    || (!!tiles && tiles.selectedIndices === null);
  const close = () => navigate('course', chapter.level);

  useEffect(() => {
    savePracticeDraft(learning.accountScope, route, {...draft, automatic});
  }, [learning.accountScope, route, draft, automatic]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  useEffect(() => {
    top.current?.focus({preventScroll: true});
    top.current?.scrollIntoView?.({block: 'start'});
  }, [item?.id, index]);

  function update(patch: Partial<PracticeDraft>) {
    setDraft(current => ({...current, ...patch}));
  }

  function move(nextIndex: number, nextIds = ids) {
    setNow(Date.now);
    setLiveReceipt('');
    const next = changePracticeItem(draft, {mode, ids: nextIds, index: nextIndex});
    setDraft({...next, runReceipts: result ? completedReceipts(draft) : draft.runReceipts, choiceRun: draft.choiceRun});
    setTyping(false);
    setRestore(needsDraftChoice(next));
    setPlayed(false);
    setSelected(undefined);
    setError('');
    setReport('');
    setReported(false);
    lock.current = false;
  }

  function defer() {
    if (!item || receipt || lock.current) return;
    const parked = [...new Set([...deferred, item.id])];
    const tail = [...ids.slice(index + 1), item.id];
    setDeferred(parked);
    move(index, [...ids.slice(0, index), ...tail]);
    setPaused(tail.every(value => parked.includes(value)));
  }

  function startClean() {
    if (!item) return;
    update({answer: '', help: false, wordHelp: false, retrying: false, receipt: '',
      inputs: assisted ? archiveAssistedInput(inputs, mode, item.id, {
        answer, help: draft.help, wordHelp: draft.wordHelp, retrying: draft.retrying,
      }) : inputs});
    setRestore(false);
    setError('');
  }

  async function resume() {
    if (!item || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      await queueStudyHelp(learning, chapter, item);
      const old = !assisted && inputs?.find(entry => entry.archived && entry.mode === mode && entry.id === item.id);
      update({retrying: true, ...(old && {answer: old.answer, wordHelp: old.wordHelp, help: old.help,
        inputs: inputs?.filter(entry => entry !== old)})});
      setRestore(false);
      setError('');
    } catch (issue) {
      setError((issue as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function submit(submittedAt: number) {
    if (!item || !access || blocked || waiting || restore || paused || lock.current) return;
    const at = studyContactTime(chapter, item.objectiveId, history, submittedAt);
    if (at === undefined) return setError(CLOCK_RETRY);
    const payload = preparePracticeAttempt(chapter, item, history, at, access.role, answer, assisted);
    if (!payload) {
      setNow(at);
      return setError('Теперь доступна проверка без помощи. Нажми «Проверить» ещё раз.');
    }
    lock.current = true;
    try {
      const sent = learning.sendPrepared(newLearningEvent('study', payload, new Date(at).toISOString()));
      setLiveReceipt(sent.id);
      update({receipt: sent.id, choiceRun: draft.choiceRun ?? history.length});
      setError('');
    } catch (issue) {
      lock.current = false;
      setError((issue as Error).message);
    }
  }

  function insert(letter: string) {
    const input = field.current;
    if (!input || receipt) return;
    const start = input.selectionStart;
    const next = insertPracticeLetter(answer, letter, start, input.selectionEnd);
    setTyping(true);
    update({answer: next});
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + 1, start + 1); });
  }

  function saveQuestion() {
    if (!item) return;
    try {
      learning.send('study', {chapterId: chapter.id, action: 'review', targetId: item.id,
        answer: ('Вопрос к проверке: ' + report + '\nМой ответ: ' + answer).slice(0, 4000)});
      setReported(true);
      setError('');
    } catch (issue) {
      setError((issue as Error).message);
    }
  }

  const title = mode === 'practice' ? 'Тренировка'
    : mode === 'control' ? 'Проверить себя' : 'Проверка через несколько дней';
  const header = <div className="rl-check-top">
    <button aria-label="Закрыть" disabled={busy} onClick={close}><X size={20}/></button>
    <div className="rl-check-segments" aria-hidden="true">
      {ids.map((value, i) => <i key={value} data-step={i < index ? 'done' : i === index ? 'now' : undefined}/>)}
    </div>
    <span>{Math.min(index + 1, ids.length)} из {ids.length}</span>
  </div>;

  const priorId = draft.previousReceipt;
  const previous = priorId && !awaitingCheck(learning.accountScope, priorId, learning.pendingEventIds, learning.hasPending)
    && !learning.conflicts.some(c => c.event.id === priorId) && previousCheck(chapter, history, priorId);
  const prior = previous && previous.receipt;
  const earlier = previous && previous.item;
  const reviewPanel = previous && prior && earlier && <details key={JSON.stringify([prior.id, index, item?.id])}>
    <summary>Предыдущий разбор</summary>
    <SavedStudyAnswer chapter={chapter} exerciseId={earlier.id} learning={learning} receipt={prior}>
      <p>{earlier.prompt}</p>
      <p>Твой ответ — {prior.answer}</p>
      <p>{prior.status === 'correct' ? 'Верно' : prior.status === 'spelling' ? 'Проверь написание'
        : prior.status === 'incorrect' ? 'Неверно' : 'Для самопроверки'}</p>
      {previous.canonical && <p lang="ro">{previous.canonical}</p>}
      {savedMarksNote(earlier, prior)}
      <p>{earlier.explanation}</p>
    </SavedStudyAnswer>
  </details>;

  if (!item) {
    const summary = checkSummary(history, draft.runReceipts);
    const review = nextStudyReview(chapter.id, history, chapter, now);
    const canCheck = mode === 'practice' && checkMode(chapter, history, now, undefined, objectiveId) !== 'practice';
    return <section ref={top} tabIndex={-1} className="rl-ds rl-check">
      {!!ids.length && header}
      <div className="rl-check-card">
        <h1>{summary.total ? mode === 'practice' ? 'Тренировка завершена' : 'Проверка завершена'
          : 'Сейчас нет заданий для проверки'}</h1>
        <p>{chapter.title}</p>
        {!!summary.total && <p>Верно за этот раз — {summary.correct} из {summary.total}</p>}
        {!!summary.pending && <p>Для самопроверки — {summary.pending}</p>}
        {!!summary.training && <p>Ответов для тренировки — {summary.training}.</p>}
        {review && Date.parse(review) > now && <p>Следующее повторение — {dateLabel(Date.parse(review))} по Бухаресту.</p>}
        {canCheck ? <button className="rl-check-main" onClick={() => navigate('deep-practice',
          [chapter.id, checkMode(chapter, history, Date.now(), undefined, objectiveId), objectiveId].filter(Boolean).join('~'))}>
          Проверить себя</button> : <button className="rl-check-main" onClick={close}>К урокам</button>}
        <button className="rl-check-link" onClick={() => navigate('today')}>Хватит на сегодня</button>
        {reviewPanel}
      </div>
    </section>;
  }

  const training = assisted || access?.role === 'training';
  const alternative = mode === 'retention' && (result?.status === 'incorrect' || result?.status === 'spelling')
    ? nextCheckExample(chapter, item, history, now) : undefined;
  const next = () => move(index + 1);
  const meaning = checkReplyMeaning(item, mode);
  const protect = result && needsSavedReview(item, result.receipt, liveReceipt, now);
  return <section className="rl-ds rl-check" ref={top} tabIndex={-1} aria-label={title}>
    {header}
    <p className="rl-check-label">{title}{receipt && <> · {chapter.title}</>}</p>
    {!receipt && reviewPanel}
    {draft.droppedDraft && <p role="status">{draftEditionNote}</p>}
    {error && <p role="alert">{error}</p>}
    {paused ? <div className="rl-check-card">
      <p>Остались задания со звуком. Вернись к ним, когда сможешь послушать.</p>
      <button className="rl-check-main" onClick={() => { setPaused(false); setDeferred([]); }}>Попробовать снова</button>
      <button className="rl-check-link" onClick={close}>Продолжить позже</button>
    </div> : restore && !receipt ? <div className="rl-check-card">
      <p>Остался черновик с подсказкой. Если откроешь его, помощь запишется снова.</p>
      <button className="rl-check-main" disabled={busy} onClick={startClean}>Начать самостоятельно</button>
      <button className="rl-check-link" disabled={busy} onClick={resume}>Продолжить с помощью</button>
    </div> : waiting ? <div className="rl-check-card">
      <p>{access?.readyAt ? 'Проверка откроется ' + dateLabel(access.readyAt) + ' по Бухаресту.'
        : 'Сначала ответь на другом примере без помощи.'}</p>
      <button className="rl-check-main" onClick={next}>{index + 1 < ids.length ? 'Дальше' : 'К итогу'}</button>
    </div> : <>
      {initialMode === 'retention' && mode === 'practice' && !receipt && <p>
        {access?.readyAt && access.readyAt > now ? 'Проверка откроется ' + dateLabel(access.readyAt) + ' по Бухаресту.'
          : 'Проверка через несколько дней пока недоступна.'} Сейчас можно потренироваться.
      </p>}
      {(!receipt || result) && <SavedStudyAnswer key={receipt} chapter={chapter} learning={learning}
        exerciseId={protect ? item.id : undefined} receipt={result?.receipt} skip={next}>
      {item.context && <div className="rl-check-bubble" lang={/[а-яё]/i.test(item.context) ? 'ru' : 'ro'}>{item.context}</div>}
      <h1>{item.prompt}{stressMarker(item) && <span className="rl-ds-visually-hidden">{stressMarker(item)}</span>}</h1>
      {item.audio && <LessonAudio key={item.id} item={item} answered={!!result}
        onPlayback={setPlayed} onDefer={receipt ? undefined : defer}/>}
      <form onSubmit={event => submitAnswer(event, submit)}>
        {meaning && <p className="rl-check-options-text">Составь фразу по образцу урока. Передай по-румынски «{meaning}»
          {item.id === 'G.A0.11.control.01' && ' Используй сокращённое отрицание.'}
          {item.id === 'G.A0.14.control.01' && ' Задай вопрос с глаголом a chema.'}</p>}
        {tiles ? <>
          <WordBank tokens={tiles.tokens} selectedIndices={tiles.selectedIndices ?? []} checked={!!receipt}
            onChange={positions => { setSelected(positions); update({answer: tiles.phrase(positions)}); }}/>
          {tiles.selectedIndices === null && <p>{receipt ? 'Твой ответ' : 'Собери фразу заново. Прежний черновик'} — <span lang="ro">{answer}</span></p>}
        </> : choices ? <fieldset disabled={!!receipt} className="rl-check-options">
          <legend className="rl-ds-visually-hidden">Выбери ответ</legend>
          <ChoiceOptions name={item.id} choices={choices} answer={answer} lang={audioChoiceLanguage(item)}
            onChange={value => update({answer: value})}
            gradeChoice={result ? value => value === answer ? result.status
              : value === result.canonical ? 'correct' : 'incorrect' : undefined}/>
        </fieldset> : <>
          {alternatives ? <p className="rl-check-options-text">
            Напиши подходящий вариант.
            {orderedOptions(alternatives, seed).map(value => <span key={value} lang="ro"><br/>{value}</span>)}
          </p> : item.kind === 'choice' && <p className="rl-check-options-text">Учитывай заглавные буквы, знаки препинания и диакритику.</p>}
          <textarea aria-label="Твой ответ" placeholder={item.kind === 'explain' ? 'Объясни своими словами' : 'Твой ответ'}
            lang={item.kind === 'explain' ? 'ru' : 'ro'} ref={field} disabled={!!receipt}
            rows={item.kind === 'explain' ? 5 : 2} autoComplete="off" autoCorrect="off" spellCheck={false}
            maxLength={PRACTICE_ANSWER_LIMIT} value={answer}
            onChange={event => {
              setTyping(true);
              update({answer: event.target.value.slice(0, PRACTICE_ANSWER_LIMIT)});
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                if (event.repeat) event.preventDefault();
                else submitAnswer(event, submit);
              }
            }}/>
          {!receipt && <div className="rl-check-letters" aria-label="Румынские буквы">
            {['ă','â','î','ș','ț'].map(letter => <button key={letter} type="button" lang="ro"
              onMouseDown={e => e.preventDefault()} onClick={() => insert(letter)}>{letter}</button>)}
          </div>}
        </>}
        {!receipt && <div className="rl-check-footer">
          <span>{item.audio && !played ? 'Сначала послушай запись' : assisted ? 'Ответ с помощью · только тренировка'
            : training ? 'Только тренировка' : 'Ответь без помощи'}</span>
          <button type="submit" className="rl-check-main" disabled={blocked}>Проверить <kbd>Enter</kbd></button>
        </div>}
      </form>
      {result && <>
        <div className="rl-check-footer" data-grade={result.status}>
          <div role="status">
            <strong>{result.status === 'correct' ? 'Верно' : result.status === 'pending' ? 'Сравни с образцом. Это для себя, без оценки.'
              : result.status === 'spelling' ? 'Проверь написание' : 'Разберём ответ'}</strong>
            {result.canonical && <p lang="ro">{normalizeRomanianDiacritics(answerSentence(item, result.canonical))}</p>}
            {savedMarksNote(item, result.receipt)}
            <AnswerDetail chapter={chapter} item={item} receipt={result.receipt} learning={learning}/>
            <p>{item.explanation}</p>
            {(result.receipt.assisted || result.receipt.intent === 'training') && <p>Этот ответ — только для тренировки.</p>}
          </div>
          <button className="rl-check-main" onClick={next}>{index + 1 === ids.length ? 'Итог' : 'Дальше'}</button>
        </div>
        {result.status !== 'correct' && <details>
          <summary>Есть вопрос к оценке?</summary>
          <textarea aria-label="Вопрос к оценке" value={report} maxLength={1800}
            onChange={event => { setReport(event.target.value); setReported(false); }}/>
          <button className="rl-check-link" disabled={!report.trim() || reported} onClick={saveQuestion}>
            {reported ? 'Вопрос сохранён' : 'Сохранить вопрос'}</button>
        </details>}
        {alternative && !ids.slice(0, index + 1).includes(alternative.id) &&
          <button className="rl-check-link" onClick={() => move(index + 1, [
            ...ids.slice(0, index + 1), alternative.id, ...ids.slice(index + 1).filter(id => id !== alternative.id),
          ])}>Проверить на новом примере</button>}
        {(result.status === 'incorrect' || result.status === 'spelling') &&
          <button className="rl-check-link" onClick={() => {
            lock.current = false;
            update({answer: '', receipt: '', retrying: true, previousReceipt: receipt, runReceipts: completedReceipts(draft)});
            setPlayed(false);
            setSelected(undefined);
            setReport('');
            setReported(false);
          }}>Исправить после разбора · только тренировка</button>}
      </>}
      </SavedStudyAnswer>}
      {receipt && !result && <div className="rl-check-footer" role="status">
        {rejected || !pending ? <>
          <span>Не удалось подтвердить ответ. Текст сохранён.</span>
          <button className="rl-check-main" onClick={() => {
            lock.current = false;
            setRestore(needsDraftChoice(draft));
            update({receipt: ''});
          }}>Вернуться к ответу</button>
        </> : <>
          <span>{learning.status === 'error' ? 'Нет связи. Ответ ждёт отправки.' : 'Проверяем ответ…'}</span>
          {learning.status === 'error' && <button className="rl-check-main" onClick={() => learning.retry()}>Повторить отправку</button>}
        </>}
      </div>}
    </>}
  </section>;
}
