'use client';

import {useEffect, useRef, useState} from 'react';
import {Check, House, Play, Users, Volume2, VolumeX, X} from 'lucide-react';
import {chatGPTSignInPath} from '../../lib/auth-paths';
import {pageHref} from '../shell/routing';
import {loadDictionary, loadIndex, loadTopicCards} from '../../lib/course/content-client';
import {useRomanianVoice} from '../../lib/course/lesson-sound';
import {
  answeredAll, assembled, matchPair, recognition, topicDone, topicParts, topicPlan, topics, written,
  type Topic, type TopicTask,
} from '../../lib/course/topics';
import type {Grade} from '../../lib/course/types';
import type {Navigate} from '../components/CourseApp';
import type {Learning} from '../components/useLearning';
import {Button} from '../ds/Button';
import {ChoiceOptions} from '../ds/ChoiceOptions';
import {TypedAnswer} from '../ds/TypedAnswer';
import {WordBank} from '../ds/WordBank';
import {useLessonSound} from './lesson-audio';
import './topic-lesson.css';

type Props = {learning: Learning; navigate: Navigate; id?: string};
type Sound = ReturnType<typeof useLessonSound>;
type Plan = ReturnType<typeof topicPlan>;
type Result = {correct: boolean; ro: string; ru: string; spelling?: boolean};

export function TopicLesson({learning, navigate, id}: Props) {
  if (learning.status === 'signin') return <section className="rl-topic">
    <h1>Войди, чтобы пройти тему</h1>
    <p>Тогда твои ответы сохранятся, а слова попадут на повторение.</p>
    <a className="underline" target="_top" href={chatGPTSignInPath('/' + pageHref('topic', id))}>Войти через ChatGPT</a>
  </section>;
  if (!learning.hasSnapshot) return <section className="rl-topic" role="status">
    {learning.status === 'error'
      ? <Button onClick={() => void learning.retry()}>Загрузить ещё раз</Button>
      : 'Загружаем слова…'}
  </section>;
  return <SelectedTopic key={learning.accountScope + ':' + id} {...{learning, navigate, id}} />;
}

function SelectedTopic({learning, navigate, id}: Props) {
  // Keep the summary open when the last word changes topicDone.
  const [summary] = useState(() => id ? topics.find(t => t.id === id)
    : topics.find(t => !topicDone(learning.snapshot, t)) ?? topics[0]);
  const [topic, setTopic] = useState<Topic | null>();
  useEffect(() => {
    if (!summary?.words.length) return;
    let active = true;
    void loadTopicCards(summary.id).then(cards => {
      if (!active) return;
      const complete = summary.words.every(id => {
        const card = cards?.[id];
        return [card?.ro, card?.ru, card?.example?.ro, card?.example?.ru]
          .every(text => typeof text === 'string' && text.trim());
      });
      setTopic(complete ? {...summary, cards} : null);
    }).catch(() => { if (active) setTopic(null); });
    return () => { active = false; };
  }, [summary]);

  if (summary?.words.length && topic === undefined) {
    return <section className="rl-topic" role="status">Загружаем слова…</section>;
  }
  if (!topic) {
    return <section className="rl-topic"><h1>Тема пока недоступна</h1>
      <Button onClick={() => navigate('course')}>К урокам</Button></section>;
  }
  return <Session {...{learning, navigate, topic}} />;
}

async function makePlan(topic: Topic, words: string[]) {
  const index = await loadIndex();
  const levels = new Set(words.map(id => index.fragmentOwners.words[id]));
  const shards = await Promise.all([...levels].map(level =>
    level && level !== 'A0' ? loadDictionary(level) : undefined));
  const items = shards.flatMap(shard => shard?.recall ?? []).filter(item => words.includes(item.wordId));
  return topicPlan(topic, words, new Map(items.map(item => [item.wordId, item])));
}

function Session({topic, learning, navigate}: Props & {topic: Topic}) {
  const [parts] = useState(() => topicParts(topic));
  const [part, setPart] = useState(() => Math.max(0, parts.findIndex(ids => !answeredAll(learning.snapshot, ids))));
  const words = parts[part];
  const [plan, setPlan] = useState<Plan>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [step, setStep] = useState(-1);
  const [score, setScore] = useState(0);
  const sound = useLessonSound();
  const voice = useRomanianVoice();
  const top = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    void makePlan(topic, words).then(value => {
      if (active) setPlan(value);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [topic, words, retry]);

  useEffect(() => {
    if (plan) top.current?.focus();
  }, [step, plan]);

  const task = plan?.tasks[step];
  const end = plan && step === plan.tasks.length;
  const more = part + 1 < parts.length;
  const title = topic.title + (parts.length > 1 ? ' · Часть ' + (part + 1) : '');
  function advance(correct: boolean) {
    sound.stop();
    if (correct) setScore(value => value + 1);
    setStep(value => value + 1);
  }

  return <section className="rl-topic">
    <div className="rl-topic-top">
      <Button variant="icon" aria-label="Закрыть тему" onClick={() => navigate('course')}><X /></Button>
      <div className="rl-topic-progress" aria-hidden="true">
        {plan?.tasks.map((_, i) => <i key={i} data-step={i < step ? 'done' : i === step ? 'here' : undefined} />)}
      </div>
      {task && plan && <span>{step + 1} из {plan.tasks.length}</span>}
      <Button aria-pressed={sound.enabled} onClick={sound.toggle}>
        {sound.enabled ? <Volume2 size={18} /> : <VolumeX size={18} />} Звук
      </Button>
    </div>
    <h1 ref={top} tabIndex={-1}>
      {topic.id === 'T.FAMILY' && <Users aria-hidden="true" />}
      {topic.id === 'T.HOME' && <House aria-hidden="true" />}
      {' '}{title}
    </h1>
    {failed ? <div role="alert">Не удалось загрузить слова. <Button onClick={() => {
      setFailed(false);
      setRetry(value => value + 1);
    }}>Попробовать снова</Button></div> : !plan ? <p role="status">Загружаем слова…</p>
      : step < 0 ? <>
        <h2>Прочитай слова вслух</h2>
        <div className="rl-topic-list">{words.map(id => {
          const card = topic.cards[id];
          const writing = plan.tasks.find(t => t.kind === 'write');
          return <div key={id}>
            {voice && <PlayButton text={card.ro} sound={sound} />}
            <div><span lang="ro">{card.ro}</span><small>{card.ru}</small>
              {writing?.kind === 'write' && writing.id === id && writing.form !== card.ro &&
                <small>Для письма — <span lang="ro">{writing.form}</span> ({writing.prompt})</small>}
            </div>
          </div>;
        })}</div>
        <div className="rl-topic-bar"><span>До 10 минут</span>
          <Button variant="primary" onClick={() => advance(false)}>К заданиям</Button>
        </div>
      </> : end ? <>
        <h2>Скажи вслух три фразы</h2>
        <div className="rl-topic-list">{plan.phrases.map(({ro, ru}) => <div key={ro}>
          {voice && <PlayButton text={ro} sound={sound} />}
          <div><span lang="ro">{ro}</span><small>{ru}</small></div>
        </div>)}</div>
        <p>{score} из {plan.tasks.length} верно с первого раза</p>
        <div className="rl-topic-actions">
          <Button variant="primary" onClick={() => {
            sound.stop();
            if (!more) return navigate('talk', topic.id);
            setPlan(undefined);
            setStep(-1);
            setScore(0);
            setPart(part + 1);
          }}>{more ? 'Ко второй части' : 'К разговору'}</Button>
          <Button onClick={() => navigate('today')}>Хватит на сегодня</Button>
        </div>
      </> : task && <Exercise key={step} {...{task, topic, learning, sound, voice, advance}} />}
  </section>;
}

function PlayButton({text, sound}: {text: string; sound: Sound}) {
  return <Button className="rl-topic-play" aria-label={'Послушать «' + text + '»'} onClick={() => sound.play(text)}>
    <Play size={20} aria-hidden="true" />
  </Button>;
}

function Exercise({topic, task, learning, sound, voice, advance}: {
  topic: Topic; task: TopicTask; learning: Learning; sound: Sound; voice: boolean;
  advance: (correct: boolean) => void;
}) {
  const [result, setResult] = useState<Result>();
  const [choice, setChoice] = useState<number | null>(null);
  const [indices, setIndices] = useState<number[]>([]);
  const [answer, setAnswer] = useState('');
  const [visible, setVisible] = useState(!voice || !sound.enabled);
  const [failed, setFailed] = useState(false);
  const auto = useRef(false);
  const {cards} = topic;
  const listen = task.kind === 'listen' ? cards[task.id].ro : '';
  const {enabled, play} = sound;

  useEffect(() => {
    if (!listen || !voice || !enabled || visible || result || auto.current) return;
    auto.current = true;
    play(listen);
  }, [listen, voice, enabled, visible, result, play]);

  function record(payload: ReturnType<typeof recognition | typeof written>) {
    try {
      const event = learning.send('wordReview', payload);
      setFailed(false);
      return event.payload.result as Grade;
    } catch {
      setFailed(true);
      return undefined;
    }
  }

  function finish(value: Result) {
    setResult(value);
    if (enabled) sound.feedback(value.correct, voice ? value.ro : undefined);
    else sound.stop();
  }

  const ready = task.kind === 'listen' ? choice !== null : task.kind === 'tiles'
    ? indices.length === task.tokens.length : !!answer.trim();

  function check(skip: boolean) {
    if (result || (!ready && !skip)) return;
    if (task.kind === 'tiles') {
      finish({...task.phrase, correct: !skip && assembled(task, indices)});
    } else if (task.kind === 'listen' || task.kind === 'write') {
      const grade = record(task.kind === 'listen'
        ? recognition(task.id, !skip && choice !== null && task.options[choice] === task.id)
        : written(task.id, skip ? '' : answer));
      if (grade) finish({
        correct: grade.correct, spelling: grade.spelling,
        ro: grade.canonical || cards[task.id].ro,
        ru: task.kind === 'write' ? task.prompt : cards[task.id].ru,
      });
    }
  }

  return <>
    {task.kind === 'pairs' && <Pairs {...{task, cards, record, finish, sound}} />}
    {task.kind === 'listen' && <>
      <div className="rl-topic-ask">
        {voice && <>
          <Button className="rl-topic-play" aria-label="Послушать слово" onClick={() => play(listen)}><Play /></Button>
          <Button onClick={() => play(listen, true)}>Медленнее</Button>
        </>}
        {(!voice || visible) && <span className="rl-topic-bubble" lang="ro">{listen}</span>}
        {voice && !visible && !result && <Button onClick={() => setVisible(true)}>Показать слово</Button>}
      </div>
      <h2>{voice && !visible ? 'Услышь и выбери' : 'Выбери перевод'}</h2>
      <ChoiceOptions romanian={false} selectedIndex={choice} onSelect={setChoice}
        options={task.options.map(id => cards[id].ru)} correctIndex={result ? task.options.indexOf(task.id) : undefined} />
    </>}
    {task.kind === 'tiles' && <>
      <div className="rl-topic-ask"><span className="rl-topic-bubble">{task.phrase.ru}</span></div>
      <h2>Собери фразу</h2>
      <WordBank tokens={task.tokens} selectedIndices={indices} onChange={setIndices} checked={!!result} />
    </>}
    {task.kind === 'write' && <>
      <div className="rl-topic-ask"><span className="rl-topic-bubble">{task.prompt}</span></div>
      <h2>Напиши слово</h2>
      <form onSubmit={event => { event.preventDefault(); if (!result) check(false); }}>
        <TypedAnswer label="Ответ по-румынски" value={answer} onChange={v => setAnswer(v.slice(0, 200))}
          readOnly={!!result} invalid={result && !result.correct} />
      </form>
    </>}
    {failed && <p role="alert">Не удалось сохранить ответ. Попробуй ещё раз.</p>}
    {!result && task.kind !== 'pairs' && <div className="rl-topic-bar">
      <Button onClick={() => check(true)}>Не знаю</Button>
      <Button variant="primary" disabled={!ready} onClick={() => check(false)}>Проверить</Button>
    </div>}
    {result && <div className="rl-topic-bar" data-correct={result.correct}>
      <div role="status">
        <strong>{result.correct ? 'Верно' : task.kind === 'pairs' ? 'Все пары найдены' : 'Правильный ответ'}</strong>
        {result.spelling && <small>Обрати внимание на буквы со знаками.</small>}
        <span lang="ro">{result.ro}</span> <small>{result.ru}</small>
      </div>
      {result.ro && voice && <PlayButton text={result.ro} sound={sound} />}
      <Button variant="primary" onClick={() => advance(result.correct)}>Дальше</Button>
    </div>}
  </>;
}

function Pairs({task, cards, record, finish, sound}: {
  task: Extract<TopicTask, {kind: 'pairs'}>; cards: Topic['cards']; sound: Sound;
  record: (payload: ReturnType<typeof recognition>) => Grade | undefined;
  finish: (value: Result) => void;
}) {
  const [selected, setSelected] = useState('');
  const [attempted, setAttempted] = useState<string[]>([]);
  const [matched, setMatched] = useState<string[]>([]);
  const [missed, setMissed] = useState(false);
  const [message, setMessage] = useState('Выбери слово слева, затем перевод справа.');

  function choose(id: string) {
    if (!selected || matched.includes(id)) return;
    const {correct, review} = matchPair(attempted, selected, id);
    if (review) {
      if (!record(review)) return;
      setAttempted([...attempted, selected]);
    }
    if (!correct) {
      setMissed(true);
      setMessage('Пока не совпало. Выбери другой перевод.');
    } else {
      setMatched([...matched, id]);
      setSelected('');
      setMessage('Верно. Выбери следующую пару.');
      if (matched.length + 1 === task.left.length) {
        finish({correct: !missed, ro: '', ru: missed ? 'Ошибки исправлены.' : ''});
        return;
      }
    }
    if (sound.enabled) sound.feedback(correct);
  }

  return <>
    <h2>Соедини пары</h2>
    <p role="status">{matched.length < task.left.length && message}</p>
    <div className="rl-topic-pairs">
      {(['ro', 'ru'] as const).map(lang => <div key={lang}>
        {(lang === 'ro' ? task.left : task.right).map(id => {
          const done = matched.includes(id);
          return <Button key={id} lang={lang} data-done={done}
            disabled={done || (lang === 'ru' && !selected)}
            aria-pressed={lang === 'ro' ? selected === id : undefined}
            onClick={() => {
              if (lang === 'ru') return choose(id);
              setSelected(id);
              setMessage('Выбери перевод справа.');
            }}>
            {done && <Check size={16} aria-hidden="true" />}{cards[id][lang]}
          </Button>;
        })}
      </div>)}
    </div>
  </>;
}
