'use client';

import {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowRight, Check, Layers, RotateCcw} from 'lucide-react';
import {rateCard, startCardsRound, summarizeCardsRound} from '../../lib/course/cards';
import type {CardRoundOutcome, CardsRound} from '../../lib/course/cards';
import {russianCount} from '../../lib/course/curriculum';
import type {EndingCard, EndingGroup} from '../../lib/course/ending-cards';
import {buildEndingRound, endingCardMap, endingGroups, endingRoundSize, gradeEndingAnswer} from '../../lib/course/ending-practice';
import type {Grade, LearningEvent, Snapshot} from '../../lib/course/types';
import {scheduleWordPractice} from '../../lib/course/word-memory';
import type {Navigate} from './CourseApp';
import type {Learning} from './useLearning';
import {useRoundReceipts} from './useRoundReceipts';
import '../ending-trainer.css';

type Group = EndingGroup | 'all';
type Scope = 'all' | 'due';
type Props = {learning: Learning; navigate: Navigate; initialGroup?: EndingGroup};
type Feedback = Grade & {revealed: boolean};
type Checkpoint = {group: Group; scope: Scope; started: number; ids: string[]; events: string[]};
const groups: Group[] = ['all', ...endingGroups];
const label = (group: Group) => group === 'all' ? 'Все формы' : group === 'articles' ? 'Артикли' : `Глаголы на -${group}`;
const cardCount = (count: number) => russianCount(count, ['карточка', 'карточки', 'карточек']);
const day = 86_400_000;

function outcome(cardId: string, grade: Grade, assisted: boolean, at: string): CardRoundOutcome {
  return {cardId, correct: grade.correct, spelling: grade.spelling, assisted, at, mode: 'recall', source: 'checked'};
}

// Rebuild the queue from the actual account history. The tab stores only card and event IDs.
function restore(raw: string | null, history: LearningEvent[]) {
  if (!raw || raw.length > 12000) return null;
  try {
    const saved: Checkpoint = JSON.parse(raw);
    if (!saved || !groups.includes(saved.group) || !['all', 'due'].includes(saved.scope) || !Number.isFinite(saved.started)
      || Date.now() - saved.started > 7 * day || saved.started > Date.now() + 60000
      || !Array.isArray(saved.ids) || !saved.ids.length || saved.ids.length > endingRoundSize || new Set(saved.ids).size !== saved.ids.length
      || !Array.isArray(saved.events) || saved.events.length > saved.ids.length * 2 || new Set(saved.events).size !== saved.events.length) return null;
    if (saved.ids.some(id => !endingCardMap.has(id) || (saved.group !== 'all' && endingCardMap.get(id)?.group !== saved.group))) return null;
    let round = startCardsRound(saved.ids);
    const outcomes: CardRoundOutcome[] = [];
    const byId = new Map(history.map(event => [event.id, event]));
    for (const id of saved.events) {
      const event = byId.get(id);
      if (!event || event.type !== 'endingReview' || Date.parse(event.at) < saved.started) return null;
      const cardId = round.pending[0];
      const result = event.payload.result as Grade | undefined;
      if (!cardId || event.payload.cardId !== cardId || typeof result?.correct !== 'boolean') return null;
      outcomes.push(outcome(cardId, result, event.payload.assisted === true, event.at));
      round = rateCard(round, result.correct);
    }
    return {saved, round, outcomes};
  } catch { return null; }
}

export default function EndingTrainer(props: Props) {
  if (props.learning.status === 'loading') return <section className="ending-trainer"><h1>Тренажёр окончаний</h1><p role="status">Загружаем карточки…</p></section>;
  if (props.learning.accountScope && props.learning.status === 'signin') return <section className="ending-trainer"><h1>Тренажёр окончаний</h1><p>Войди в свой аккаунт, чтобы вернуться к сохранённым карточкам.</p></section>;
  return <TrainerRecovery key={`${props.learning.accountScope ?? 'guest'}:${props.initialGroup ?? 'all'}`} {...props}/>;
}

function TrainerRecovery(props: Props) {
  const {learning, initialGroup} = props;
  const key = learning.accountScope ? `romana:endings:v1:${learning.accountScope}:${initialGroup ?? 'all'}` : null;
  const {result, retry} = useRoundReceipts(key, 'events', 12_000, endingRoundSize * 2, learning.receipts);
  if (result instanceof Error) return <section className="ending-trainer"><h1>Тренажёр окончаний</h1><p role="alert">{result.message}</p><button onClick={retry}>Повторить загрузку</button></section>;
  if (!result) return <section className="ending-trainer"><h1>Тренажёр окончаний</h1><p role="status">Загружаем сохранённый подход…</p></section>;
  return <TrainerWorkspace {...props} checkpointKey={key} history={result}/>;
}

function TrainerWorkspace({learning, navigate, initialGroup, checkpointKey: key, history}: Props & {checkpointKey: string | null; history: {raw: string | null; events: LearningEvent[]}}) {
  const guest = !learning.accountScope;
  const [restored] = useState(() => restore(history.raw, history.events));
  const [group, setGroup] = useState<Group>(restored?.saved.group ?? initialGroup ?? 'all');
  const [scope, setScope] = useState<Scope>(restored?.saved.scope ?? 'all');
  const [round, setRound] = useState<CardsRound | null>(restored?.round ?? null);
  const [outcomes, setOutcomes] = useState<CardRoundOutcome[]>(restored?.outcomes ?? []);
  const [guestReviews, setGuestReviews] = useState<Snapshot['endingReviews']>({});
  const reviews = guest ? guestReviews : learning.snapshot.endingReviews;
  const [answer, setAnswer] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(restored ? 'Сохранённые ответы этого подхода учтены.' : '');
  const [now, setNow] = useState(Date.now);
  const checkpoint = useRef<Checkpoint | null>(restored?.saved ?? null);
  const submitted = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const finishHeading = useRef<HTMLHeadingElement>(null);
  const current = round && endingCardMap.get(round.pending[0]);
  const finished = !!round && !current;

  useEffect(() => {
    if (current && !feedback) field.current?.focus();
    if (feedback) nextButton.current?.focus();
    if (finished) finishHeading.current?.focus();
  }, [current, feedback, finished]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  function save(value: Checkpoint | null) {
    checkpoint.current = value;
    if (!key) return;
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value));
      else sessionStorage.removeItem(key);
    } catch { setNotice('Браузер не сохранил место в подходе. Проверенные ответы видны в истории аккаунта после синхронизации.'); }
  }

  function clearAnswer() {
    submitted.current = false;
    setAnswer('');
    setFeedback(null);
    setError('');
  }

  function start(selected: EndingCard[]) {
    const ids = selected.slice(0, endingRoundSize).map(card => card.id);
    if (!ids.length) return;
    clearAnswer();
    setNotice('');
    setRound(startCardsRound(ids));
    setOutcomes([]);
    save({group, scope, started: Date.now(), ids, events: []});
  }

  function check(revealed: boolean) {
    if (!current || !round || submitted.current || (!revealed && !answer.trim())) return;
    submitted.current = true;
    try {
      const typed = revealed ? '' : answer.trim();
      let result = gradeEndingAnswer(typed, current);
      let assisted = revealed || round.missedIds.includes(current.id);
      let at = new Date().toISOString();
      if (guest) {
        const previous = guestReviews[current.id];
        const elapsed = Date.parse(at) - (previous?.lastHelpAt ?? -Infinity);
        if (elapsed >= 0 && elapsed < day) assisted = true;
        const scheduled = scheduleWordPractice(previous, result.correct, assisted, at);
        const lastHelpAt = result.correct ? previous?.lastHelpAt : Date.parse(at);
        setGuestReviews(prev => ({...prev, [current.id]: {...scheduled, lastHelpAt}}));
      } else {
        const event = learning.send('endingReview', {cardId: current.id, answer: typed, assisted});
        at = event.at;
        result = event.payload.result as Grade;
        assisted = event.payload.assisted === true;
        if (checkpoint.current) save({...checkpoint.current, events: [...checkpoint.current.events, event.id]});
      }
      const checked = outcome(current.id, result, assisted, at);
      setOutcomes(prev => [...prev, checked]);
      setFeedback({...result, revealed});
      setError('');
      setNow(Date.now());
    } catch (problem) {
      submitted.current = false;
      setError(problem instanceof Error ? problem.message : 'Не удалось проверить ответ. Попробуй ещё раз.');
    }
  }

  function advance() {
    if (!round || !feedback || !submitted.current) return;
    setRound(rateCard(round, feedback.correct));
    clearAnswer();
    setNotice('');
  }

  function choose() {
    clearAnswer();
    setNotice('');
    save(null);
    setRound(null);
    setNow(Date.now());
  }

  function insert(letter: string) {
    const input = field.current;
    if (!input) return;
    const start = input.selectionStart ?? answer.length;
    const end = input.selectionEnd ?? start;
    const changed = answer.slice(0, start) + letter + answer.slice(end);
    if (changed.length > input.maxLength) return;
    setAnswer(changed);
    input.focus();
    requestAnimationFrame(() => input.setSelectionRange(start + 1, start + 1));
  }

  const available = current ? [] : buildEndingRound(group, scope, reviews, now);
  const summary = finished && round ? summarizeCardsRound(round.ids, outcomes) : null;
  const difficultDue = finished && round ? round.deferred.filter(id => Date.parse(reviews[id]?.due ?? '') <= now).map(id => endingCardMap.get(id)!) : [];
  const saveStatus = guest ? 'Гостевой режим. Ответы и сроки повторения доступны до выхода из тренажёра или обновления страницы.'
    : learning.status === 'saving' ? 'Сохраняем ответы…' : learning.status === 'error' ? 'Ответы ждут синхронизации.'
    : outcomes.length ? 'Ответы сохранены в аккаунте.' : 'Результаты сохраняются в аккаунте.';

  return <section className="ending-trainer">
    <header className="ending-head">
      <button type="button" onClick={() => navigate('training')}><ArrowLeft size={16} aria-hidden="true"/>К тренировке</button>
      {current ? <button type="button" onClick={choose}>Сменить подборку</button> : round && <span>{label(group)}</span>}
    </header>
    <h1 className={round ? 'ending-compact-title' : ''}>Тренажёр окончаний</h1>
    {!round && <>
      <p className="ending-intro">Впиши форму слова в румынскую фразу. За один подход ты пройдёшь до десяти карточек. Формы, в которых ошибёшься, встретятся ещё раз.</p>
      <div className="ending-sheet ending-setup">
        <fieldset><legend>Какие формы тренировать?</legend>
          <div className="ending-options">{groups.map(item => <label key={item}>
            <input type="radio" name="ending-group" checked={group === item} onChange={() => setGroup(item)}/>
            <span>{label(item)}</span>
          </label>)}</div>
        </fieldset>
        <fieldset><legend>Какие карточки включить?</legend>
          <div className="ending-options">{(['all', 'due'] as const).map(item => <label key={item}>
            <input type="radio" name="ending-scope" checked={scope === item} onChange={() => setScope(item)}/>
            <span>{item === 'all' ? 'Новые и на повторение' : 'Пора повторить'}</span>
          </label>)}</div>
        </fieldset>
        <div className="ending-start">
          <p role="status">{available.length ? <><Layers size={17} aria-hidden="true"/>{cardCount(available.length)} в подходе</> : scope === 'due' ? 'В этой группе пока нет карточек, которые пора повторить.' : 'Ты уже прошёл все карточки этой группы. Возвращайся, когда подойдёт срок повторения.'}</p>
          <button className="ending-primary" type="button" disabled={!available.length} onClick={() => start(buildEndingRound(group, scope, reviews, Date.now()))}>Начать подход<ArrowRight size={17} aria-hidden="true"/></button>
        </div>
      </div>
    </>}
    {current && round && <div className="ending-sheet">
      <div className="ending-progress"><span>{round.missedIds.includes(current.id) ? `Повтор ${round.attempts - round.ids.length + 1} из ${round.missedIds.length}` : `Карточка ${round.attempts + 1} из ${round.ids.length}`}</span><span>{label(current.group)}</span></div>
      <div className="ending-context">
        <h2 lang="ro">{current.prompt.split('___')[0]}{feedback ? <strong className="ending-filled">{feedback.canonical}</strong> : <span className="ending-blank"><span className="ending-sr" lang="ru">пропуск</span></span>}{current.prompt.split('___')[1]}</h2>
        <p>{current.ru}</p>
      </div>
      <p className="ending-cue">{current.cue}</p>
      {feedback ? <>
        <div className={`ending-feedback ${feedback.correct ? 'ending-correct' : 'ending-miss'}`} role="status">
          <h3>{feedback.correct ? <Check aria-hidden="true" size={19}/> : <RotateCcw aria-hidden="true" size={17}/>}{feedback.revealed ? 'Ответ открыт' : feedback.spelling ? 'Проверь диакритику' : feedback.correct ? 'Верно' : 'Проверь форму'}</h3>
          {!feedback.correct && !feedback.revealed && <p>Твой ответ — <span lang="ro">{answer.trim()}</span></p>}
          <p>Правильная форма — <b lang="ro">{feedback.canonical}</b>.</p>
          <p>{current.explanation}</p>
        </div>
        <button type="button" ref={nextButton} className="ending-primary" onKeyDown={e => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); }} onClick={advance}>
          {round.pending.length === 1 && (feedback.correct || round.missedIds.includes(current.id)) ? 'К результатам' : 'Следующая карточка'}<ArrowRight size={17} aria-hidden="true"/>
        </button>
      </> : <form onSubmit={e => { e.preventDefault(); check(false); }} onKeyDown={e => { if (e.key === 'Enter' && (e.repeat || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229)) e.preventDefault(); }}>
        <label className="ending-field-label" htmlFor="ending-form">Впиши слово целиком</label>
        <input id="ending-form" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done" lang="ro" ref={field} maxLength={160} value={answer} onChange={e => setAnswer(e.target.value)}/>
        <div className="ending-letters" role="group" aria-label="Румынские буквы">{Array.from('ăâîșț').map(letter => <button key={letter} type="button" aria-label={`Вставить ${letter}`} onMouseDown={e => e.preventDefault()} onClick={() => insert(letter)}>{letter}</button>)}</div>
        <div className="ending-actions"><button type="submit" className="ending-primary" disabled={!answer.trim()}>Проверить<Check size={17} aria-hidden="true"/></button><button type="button" className="ending-secondary" onClick={() => check(true)}>Показать ответ</button></div>
      </form>}
    </div>}
    {round && summary && <div className="ending-sheet ending-results">
      <h2 tabIndex={-1} ref={finishHeading}>Подход завершён</h2>
      <dl className="ending-stats">
        <div><dt>С первого раза без подсказки</dt><dd>{summary.firstChecked.correctWithoutHelp} <small>из {round.ids.length}</small></dd></div>
        <div><dt>Исправлено при повторе</dt><dd>{summary.repairedCards}</dd></div>
        <div><dt>Ещё требуют практики</dt><dd>{summary.stillDifficult}</dd></div>
      </dl>
      {summary.firstChecked.correct > summary.firstChecked.correctWithoutHelp && <p>Верных первых ответов после недавней подсказки или ошибки — {summary.firstChecked.correct - summary.firstChecked.correctWithoutHelp}.</p>}
      {summary.stillDifficult > 0 && <details><summary>Посмотреть трудные формы</summary><ul>{summary.results.filter(item => !item.latest.correct).map(item => {
        const card = endingCardMap.get(item.cardId)!;
        return <li key={card.id}><strong lang="ro">{card.prompt.replace('___', card.answers[0])}</strong><span>{card.explanation}</span></li>;
      })}</ul></details>}
      <div className="ending-actions">
        {difficultDue.length > 0 && <button type="button" className="ending-primary" onClick={() => start(difficultDue)}><RotateCcw size={16} aria-hidden="true"/>Повторить трудные формы</button>}
        {!difficultDue.length && available.length > 0 && <button type="button" className="ending-primary" onClick={() => start(buildEndingRound(group, scope, reviews, Date.now()))}>Ещё один подход<ArrowRight size={17} aria-hidden="true"/></button>}
        <button type="button" className="ending-secondary" onClick={choose}>Выбрать подборку</button>
      </div>
    </div>}
    {error && <p role="alert" className="ending-error">{error}</p>}
    {notice && <p role="status" className="ending-note">{notice}</p>}
    <p className="ending-save" role="status">{saveStatus}</p>
  </section>;
}
