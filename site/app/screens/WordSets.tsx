'use client';

import {useEffect, useMemo, useRef, useState, type PointerEvent} from 'react';
import {Check, Play, Volume2, VolumeX, X} from 'lucide-react';
import {chatGPTSignInPath} from '../../lib/auth-paths';
import {loadWordSet} from '../../lib/course/content-client';
import {russianCount} from '../../lib/course/curriculum';
import {isLessonShortcut} from '../../lib/course/ds-keyboard';
import {isReplayKey, useRomanianVoice} from '../../lib/course/lesson-sound';
import {
  answerCard, nextWordSet, startedWords, wordSetAnswer, wordSetRound, wordSets, wordSetStages, wordSetTotal,
  type WordSet, type WordSetCard,
} from '../../lib/course/word-sets';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button';
import {pageHref} from '../shell/routing';
import {useLessonSound} from './lesson-audio';
import './word-sets.css';

type Props = {learning: Learning; navigate: Navigate; id?: string};
type Sound = ReturnType<typeof useLessonSound>;
type Cards = Record<string, WordSetCard>;

const words = (count: number) => russianCount(count, ['слово', 'слова', 'слов']);

export function WordSets({learning, navigate, id}: Props) {
  if (learning.status === 'signin') return <section className="rl-sets">
    <h1>Войди, чтобы учить слова</h1>
    <p>Тогда твои ответы сохранятся, а слова попадут на повторение.</p>
    <a className="underline" target="_top" href={chatGPTSignInPath('/' + pageHref('sets', id))}>Войти через ChatGPT</a>
  </section>;
  if (!learning.hasSnapshot) return <section className="rl-sets" role="status">
    {learning.status === 'error'
      ? <Button onClick={() => void learning.retry()}>Загрузить ещё раз</Button>
      : 'Загружаем слова…'}
  </section>;
  const set = id ? wordSets.find(item => item.id === id) : undefined;
  return set ? <OpenSet key={learning.accountScope + ':' + set.id} {...{learning, navigate, set}} />
    : <SetList {...{learning, navigate}} />;
}

function SetList({learning, navigate}: Props) {
  const {snapshot} = learning;
  const started = useMemo(() => new Map(wordSets.map(set => [set.id, startedWords(snapshot, set).length])), [snapshot]);
  const next = nextWordSet(snapshot);
  const total = [...started.values()].reduce((sum, count) => sum + count, 0);
  return <section className="rl-sets" aria-labelledby="rl-sets-title">
    <h1 id="rl-sets-title">Слова в картинках</h1>
    <p>Самые частые слова разговорного румынского. В каждом наборе около десяти карточек с картинкой, примером и звуком.</p>
    <div className="rl-sets-next">
      <div>
        <strong>{total} из {words(wordSetTotal)}</strong>
        <progress max={wordSetTotal} value={total} aria-label="Начатые слова" />
      </div>
      {next ? <Button variant="primary" onClick={() => navigate('sets', next.id)}>
        {started.get(next.id) ? 'Продолжить' : 'Начать'} «{next.title}»
      </Button> : <span>Все наборы пройдены</span>}
    </div>
    {wordSetStages().map(stage => {
      const done = stage.sets.filter(set => started.get(set.id) === set.words.length).length;
      return <details key={stage.from} open={stage.sets.some(set => set.id === (next ?? wordSets[0]).id)}>
        <summary>Слова {stage.from}–{stage.to}<small>{done} из {russianCount(stage.sets.length, ['набора', 'наборов', 'наборов'])}</small></summary>
        <ul>{stage.sets.map(set => {
          const count = started.get(set.id)!;
          return <li key={set.id}>
            <a href={pageHref('sets', set.id)} data-done={count === set.words.length} onClick={event => {
              if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigate('sets', set.id);
            }}>
              <span>{set.title}</span>
              <small>{count === set.words.length ? <><Check size={16} aria-hidden="true" /> пройден</>
                : count ? count + ' из ' + set.words.length : words(set.words.length)}</small>
            </a>
          </li>;
        })}</ul>
      </details>;
    })}
  </section>;
}

function OpenSet({learning, navigate, set}: Props & {set: WordSet}) {
  const [cards, setCards] = useState<Cards | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void loadWordSet(set.id).then(
      value => { if (active) setCards(set.words.every(id => value[id]) ? value : null); },
      () => { if (active) setCards(null); },
    );
    return () => { active = false; };
  }, [set, attempt]);
  if (cards) return <Round {...{learning, navigate, set, cards}} />;
  return <section className="rl-sets">
    {cards === undefined ? <p role="status">Загружаем слова…</p> : <>
      <h1>Не удалось загрузить слова</h1>
      <div className="rl-sets-actions">
        <Button variant="primary" onClick={() => {
          setCards(undefined);
          setAttempt(value => value + 1);
        }}>Загрузить ещё раз</Button>
        <Button onClick={() => navigate('sets')}>Все наборы</Button>
      </div>
    </>}
  </section>;
}

function Round({learning, navigate, set, cards}: Props & {set: WordSet; cards: Cards}) {
  const [round, setRound] = useState(() => wordSetRound(learning.snapshot, set));
  const [queue, setQueue] = useState(round);
  // How many cards were answered: the same word may come up twice in a row, and its card must start closed.
  const [turn, setTurn] = useState(0);
  const [failed, setFailed] = useState(false);
  const sound = useLessonSound();
  const voice = useRomanianVoice();
  const current = queue[0];
  const known = round.length - queue.length;

  function answer(remembered: boolean, unaided: boolean) {
    const payload = wordSetAnswer(learning.snapshot, current, remembered, unaided, Date.now());
    try {
      if (payload) learning.send('wordReview', payload);
    } catch {
      setFailed(true);
      return;
    }
    setFailed(false);
    sound.stop();
    setQueue(answerCard(queue, remembered));
    setTurn(value => value + 1);
  }

  return <section className="rl-sets" aria-labelledby="rl-sets-title">
    <div className="rl-sets-top">
      <Button variant="icon" aria-label="Закрыть набор" onClick={() => navigate('sets')}><X /></Button>
      <progress max={round.length} value={known} aria-label="Пройденные карточки" />
      <span>{known} из {round.length}</span>
      <Button aria-pressed={sound.enabled} onClick={sound.toggle}>
        {sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />} Звук
      </Button>
    </div>
    <h1 id="rl-sets-title">{set.title}</h1>
    {current ? <Flashcard key={turn} {...{card: cards[current], sound, voice, answer}} />
      : <Finish {...{learning, navigate, set, cards, sound, voice}} again={() => {
        setRound([...set.words]);
        setQueue([...set.words]);
        setTurn(value => value + 1);
      }} />}
    {failed && <p role="alert">Не удалось сохранить ответ. Попробуй ещё раз.</p>}
  </section>;
}

function PlayButton({text, sound}: {text: string; sound: Sound}) {
  return <Button className="rl-sets-play" aria-label={'Послушать «' + text + '»'} onClick={() => sound.play(text)}>
    <Play size={20} aria-hidden="true" />
  </Button>;
}

/** A swipe counts after this many pixels. */
const swipeDistance = 90;

function Flashcard({card, sound, voice, answer}: {
  card: WordSetCard; sound: Sound; voice: boolean; answer: (known: boolean, unaided: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [unaided, setUnaided] = useState(false);
  const [shift, setShift] = useState(0);
  const start = useRef<{id: number; x: number}>(undefined);
  const area = useRef<HTMLDivElement>(null);
  const {say, play, enabled} = sound;

  useEffect(() => { area.current?.focus({preventScroll: true}); }, [open]);
  useEffect(() => {
    if (voice && enabled) say(card.ro);
  }, [card, voice, enabled, say]);

  function show(remembered: boolean) {
    setUnaided(remembered);
    setOpen(true);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      if (isReplayKey(event)) {
        event.preventDefault();
        if (voice) play(card.ro);
        return;
      }
      if (!isLessonShortcut(event)) return;
      const control = event.target instanceof Element && event.target.closest('button, a, input, textarea, select, summary');
      if (!open && !control && (event.key === ' ' || event.key === 'Enter')) {
        event.preventDefault();
        show(false);
      } else if (open && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        answer(event.key === 'ArrowRight', unaided);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const drag = {
    onPointerDown(event: PointerEvent) {
      if (!open || !event.isPrimary || (event.target as Element).closest('button')) return;
      start.current = {id: event.pointerId, x: event.clientX};
    },
    onPointerMove(event: PointerEvent<HTMLDivElement>) {
      if (start.current?.id !== event.pointerId) return;
      const distance = event.clientX - start.current.x;
      if (Math.abs(distance) > 8) event.currentTarget.setPointerCapture(event.pointerId);
      setShift(distance);
    },
    onPointerUp(event: PointerEvent) {
      if (start.current?.id !== event.pointerId) return;
      const distance = event.clientX - start.current.x;
      start.current = undefined;
      setShift(0);
      if (Math.abs(distance) >= swipeDistance) answer(distance > 0, unaided);
    },
    onPointerCancel() {
      start.current = undefined;
      setShift(0);
    },
  };

  return <>
    <div className="rl-sets-card" ref={area} tabIndex={-1} role="group" aria-label="Карточка" aria-live="polite" data-open={open}
      onClick={event => { if (!open && !(event.target as Element).closest('button')) show(false); }}
      data-side={Math.abs(shift) < swipeDistance ? undefined : shift > 0 ? 'known' : 'again'}
      style={shift ? {transform: `translateX(${shift}px) rotate(${shift / 40}deg)`} : undefined} {...drag}>
      {open && <div className="rl-sets-picture" aria-hidden="true">{card.picture}</div>}
      <div className="rl-sets-word">
        <span lang="ro">{card.ro}</span>
        {voice && <PlayButton text={card.ro} sound={sound} />}
      </div>
      {open ? <>
        <strong>{card.ru}</strong>
        {card.grammar && <small>{card.grammar}</small>}
        <div className="rl-sets-example">
          <p><span lang="ro">{card.example.ro}</span><small>{card.example.ru}</small></p>
          {voice && <PlayButton text={card.example.ro} sound={sound} />}
        </div>
      </> : <p>Скажи слово вслух и вспомни перевод.</p>}
    </div>
    {open ? <div className="rl-sets-actions">
      <Button aria-keyshortcuts="ArrowLeft" onClick={() => answer(false, unaided)}>Ещё учу <kbd aria-hidden="true">←</kbd></Button>
      <Button variant="primary" aria-keyshortcuts="ArrowRight" onClick={() => answer(true, unaided)}>Знаю <kbd aria-hidden="true">→</kbd></Button>
    </div> : <div className="rl-sets-actions">
      <Button onClick={() => show(true)}>Помню перевод</Button>
      <Button variant="primary" aria-keyshortcuts="Space" onClick={() => show(false)}>Показать перевод <kbd aria-hidden="true">Пробел</kbd></Button>
    </div>}
  </>;
}

function Finish({learning, navigate, set, cards, sound, voice, again}: Props & {
  set: WordSet; cards: Cards; sound: Sound; voice: boolean; again: () => void;
}) {
  const next = nextWordSet(learning.snapshot);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  return <>
    <h2 ref={title} tabIndex={-1}>Набор пройден</h2>
    <p>Завтра эти слова придут в «Повторение». Когда дважды вспомнишь перевод, попробуешь написать слово сам.</p>
    <ul className="rl-sets-words">{set.words.map(id => {
      const {ro, ru, picture} = cards[id];
      return <li key={id}>
        <span className="rl-sets-icon" aria-hidden="true">{picture}</span>
        <span><span lang="ro">{ro}</span><small>{ru}</small></span>
        {voice && <PlayButton text={ro} sound={sound} />}
      </li>;
    })}</ul>
    <div className="rl-sets-actions">
      <Button variant="primary" onClick={() => navigate('today')}>На сегодня хватит</Button>
      {next && <Button onClick={() => navigate('sets', next.id)}>Следующий набор</Button>}
      <Button onClick={again}>Пройти ещё раз</Button>
    </div>
  </>;
}
