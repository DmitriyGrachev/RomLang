'use client';

import { useEffect, useMemo, useState } from 'react';
import type { Learning } from '../components/useLearning';
import type { Navigate } from '../components/CourseApp';
import { ChatTask, DialogueTrainer } from './DialogueTrainer';
import { chooseDialogue, dialogueStep, loadDialogues, type Dialogue } from '../../lib/course/dialogues';
import { loadIndex } from '../../lib/course/content-client';
import { listeningLevels, resourcesForLevel } from '../../lib/course/talk-resources';
import { lessonCompletions, listeningLesson } from '../../lib/course/lesson-words';
import { speakingPath } from '../../lib/course/speaking-route';
import { topicDone, topics } from '../../lib/course/topics';
import './talk.css';

type Props = { learning: Learning; navigate: Navigate; id?: string };

function OutsideCourse() {
  return <details className="rl-talk-panel">
    <summary>Послушать вне курса</summary>
    <p>Выбери одно задание на 15 минут. Числа показывают, сколько минут уделить каждому шагу.</p>
    {listeningLevels.map(level => <details key={level}>
      <summary>{level}</summary>
      {resourcesForLevel(level).map(([title, url, access, goal, task]) =>
        <article key={url}>
          <a href={url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{title} ↗</a>
          <p className="rl-talk-sub">{access}</p>
          <b>{goal}</b>
          <p>{task}</p>
        </article>)}
    </details>)}
  </details>;
}

function topicLevel(d: Dialogue) {
  return topics.find(t => t.id === d.chapterId)?.after.split('.')[1];
}

function Conversation({ id, learning, navigate, list, order }: Props & { list: Dialogue[]; order: string[] }) {
  // A chapter URL must not switch to its second conversation on the last answer.
  const [dialogue] = useState(() => chooseDialogue(learning.snapshot, list, id));
  const close = () => navigate('talk');
  if (!dialogue) return <section className="rl-talk">
    <h1>Этот разговор пока недоступен</h1>
    <button className="rl-talk-primary" onClick={close}>К другим разговорам</button>
  </section>;
  const { chapterId } = dialogue;
  const topic = topics.find(t => t.id === chapterId);
  const position = order.indexOf(topic?.after ?? chapterId);
  const next = position >= 0 ? order[position + 1] : undefined;
  const other = list.find(d => d.chapterId === chapterId && d.id !== dialogue.id);
  return <DialogueTrainer dialogue={dialogue} learning={learning} level={topicLevel(dialogue)}
    close={close} after={<div className="rl-talk-row">
      <button className="rl-talk-primary" onClick={() => next ? navigate('learn', next) : navigate('course')}>
        {next ? 'Следующий урок · ' + next.slice(2) : 'К пути'}</button>
      {other && <button className="rl-talk-second" onClick={() => navigate('talk', other.id)}>Ещё разговор · {other.title}</button>}
      {topic ? <button onClick={() => navigate('topic', chapterId)}>К теме</button>
        : <button onClick={() => navigate('check', chapterId)}>Проверить себя</button>}
      <button onClick={() => navigate('today')}>Хватит на сегодня</button>
    </div>}/>;
}

function Catalogue({ id, learning, navigate, list, chapters }: Props & { list: Dialogue[]; chapters: string[] }) {
  const { snapshot } = learning;
  const completed = useMemo(() => lessonCompletions(snapshot), [snapshot]);
  const order = useMemo(() => speakingPath(chapters, snapshot.preferences).required,
    [chapters, snapshot.preferences]);
  if (id) return <Conversation key={id} id={id} list={list} learning={learning} navigate={navigate} order={order}/>;
  const available = list.filter(d => completed.has(d.chapterId) || dialogueStep(snapshot, d.id)
    || topics.some(t => t.id === d.chapterId && topicDone(snapshot, t)))
    .sort((a, b) => (completed.get(b.chapterId) ?? 0) - (completed.get(a.chapterId) ?? 0));
  const withDialogue = new Set(list.map(d => d.chapterId));
  const firstChapter = order.find(key => withDialogue.has(key));
  const next = chooseDialogue(snapshot, available) ?? list.find(d => d.chapterId === firstChapter) ?? list[0];
  const listening = listeningLesson(completed, order);
  const label = (d: Dialogue) => {
    const saved = snapshot.dialogues?.[d.id];
    if (!saved) return 'Начать';
    return saved.step === 4 && saved.ok ? 'Повторить' : 'Продолжить';
  };
  return <section className="rl-talk">
    <h1>Говорить</h1>
    {next ? <div className="rl-talk-panel">
      <h2>{next.title}</h2>
      <p>{next.scene}</p>
      <button className="rl-talk-primary" onClick={() => navigate('talk', next.id)}>{label(next)} разговор · 2 мин</button>
    </div> : <p>Здесь появятся разговоры к урокам.</p>}
    {!!available.length && <details className="rl-talk-panel">
      <summary>Разговоры из уроков и тем</summary>
      {available.map(d => <button className="rl-talk-link" key={d.id} onClick={() => navigate('talk', d.id)}>
        {topics.find(t => t.id === d.chapterId)?.title ?? d.chapterId.slice(2)} · {d.title} · {label(d)}
      </button>)}
    </details>}
    <div className="rl-talk-panel">
      <button className="rl-talk-link" onClick={() => navigate('life')}>17 жизненных ситуаций →</button>
      {listening && <button className="rl-talk-link" onClick={() => navigate('listening', listening)}>
        На слух · урок {listening.slice(2)} →</button>}
    </div>
    {next && <ChatTask key={next.id} dialogue={next} level={topicLevel(next)}/>}
    <OutsideCourse/>
  </section>;
}

export function TalkPage(props: Props) {
  const [catalog, setCatalog] = useState<{ list: Dialogue[]; chapters: string[] }>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    Promise.all([loadDialogues(), loadIndex()]).then(([items, index]) => {
      if (active) setCatalog({
        list: items.filter(d => d.lines.some(l => l.who === d.you)),
        chapters: index.deep.map(entry => entry.id),
      });
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [attempt]);
  if (!props.learning.hasSnapshot && props.learning.status === 'loading') return <p role="status">Загружаем прогресс…</p>;
  if (!catalog && !failed) return <p role="status">Загружаем разговоры…</p>;
  if (!catalog) return <section className="rl-talk">
    <p role="alert">Не удалось загрузить разговоры.</p>
    <button className="rl-talk-primary" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Попробовать ещё раз</button>
  </section>;
  return <Catalogue key={props.learning.accountScope} {...props} {...catalog}/>;
}
