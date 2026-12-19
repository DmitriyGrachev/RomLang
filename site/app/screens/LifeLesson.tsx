'use client';

import { useState } from 'react';
import { ArrowLeft, BookOpen, Check } from 'lucide-react';
import type { Example, LifeUnit, Production } from '../../lib/course/types';
import { advanceBankRound, startBankRound, type BankRound } from '../../lib/course/life';
import { roundResults } from '../../lib/course/round';
import type { Learning } from '../components/useLearning';
import type { Navigate } from '../components/CourseApp';
import Exercise from '../components/Exercise';
import { RomanianText } from '../components/RomanianText';
import { SayButton } from '../ds/SayButton';
import { lifeStart, readStored, saveStored } from './life-start';
import './life-lesson.css';

type Props = {
  unit: LifeUnit;
  learning: Learning;
  navigate: Navigate;
  lessonTitle: (id: string) => string;
};

function Sample({ line, chapterId, navigate }: {
  line: Example & { speaker?: string };
  chapterId: string;
  navigate: Navigate;
}) {
  const [message, setMessage] = useState('');
  return (
    <div className="rl-life-sample" data-own={line.speaker === 'Ты'}>
      <SayButton text={line.ro} label={line.speaker ? 'Послушать реплику' : 'Послушать образец'}
        onFallback={setMessage} onPlay={() => setMessage('')} />
      <div>
        {line.speaker && <small>{line.speaker}</small>}
        <span lang="ro">
          <RomanianText text={line.ro} translation={line.ru} chapterId={chapterId} navigate={navigate} />
        </span>
        {line.ru && <small>{line.ru}</small>}
        <small role="status">{message}</small>
      </div>
    </div>
  );
}

function Theory({ unit, navigate, lessonTitle }: Pick<Props, 'unit' | 'navigate' | 'lessonTitle'>) {
  const { theory, anchorLessonId: chapterId } = unit;
  const text = (value: string) => <RomanianText text={value} chapterId={chapterId} navigate={navigate} />;
  const samples = (lines: Example[]) => lines.map((line, i) => (
    <Sample key={i} line={line} chapterId={chapterId} navigate={navigate} />
  ));
  return (
    <>
      <h2>Как это сказать</h2>
      <p className="rl-life-note">{text((theory.brief ?? theory).core)}</p>
      {samples((theory.brief ?? theory).examples)}
      {unit.dialogues?.map(dialogue => (
        <details key={dialogue.title}>
          <summary>{dialogue.title}</summary>
          {samples(dialogue.turns)}
        </details>
      ))}
      <details>
        <summary>Готовые фразы</summary>
        {samples(unit.phrases)}
      </details>
      <details>
        <summary>Слова и выражения</summary>
        {unit.words.map(({ ro, ru }, i) => (
          <p key={i}><strong lang="ro">{text(ro)}</strong> — {ru}</p>
        ))}
      </details>
      <details>
        <summary>Полное объяснение</summary>
        {theory.brief && <><p>{text(theory.core)}</p>{samples(theory.examples)}</>}
        {theory.detail.map((part, i) => <p key={i}>{text(part)}</p>)}
        {theory.comparison && <p>{text(theory.comparison)}</p>}
        {theory.mistakes.length > 0 && <h3>Частые ошибки</h3>}
        {theory.mistakes.map(({ wrong, right, why }, i) => (
          <div key={i}>
            <p lang="ro"><s>{text(wrong)}</s> → <strong>{text(right)}</strong></p>
            <p>{text(why)}</p>
          </div>
        ))}
        <h3>{theory.sheet.title}</h3>
        <p>{text(theory.sheet.formula)}</p>
        <table><tbody>{theory.sheet.rows.map((row, i) => (
          <tr key={i}>{row.map((cell, j) => <td key={j}>{text(cell)}</td>)}</tr>
        ))}</tbody></table>
        {theory.sheet.notes.map((note, i) => <p key={i}>{text(note)}</p>)}
        <p>{unit.fictionNote}</p>
      </details>
      <details>
        <summary>Что повторить</summary>
        {unit.prerequisites.map(key => (
          <button className="rl-life-link" key={key} onClick={() => navigate('theory', key)}>
            {key} · {lessonTitle(key)}
          </button>
        ))}
        <button className="rl-life-link" onClick={() => navigate('reference', chapterId)}>Конспект</button>
      </details>
    </>
  );
}

function Compare({ task, chapterId, navigate }: { task: Production; chapterId: string; navigate: Navigate }) {
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(task.model);
      setMessage('Скопировано');
    } catch {
      setMessage('Выдели образец и скопируй вручную.');
    }
  }
  return (
    <>
      <h2>Попробуй сам</h2>
      <p>{task.prompt}</p>
      <p>Напиши ответ в своих заметках и сравни с образцом. Это для себя, без оценки.</p>
      <ul>{task.checklist.map((line, i) => <li key={i}>{line}</li>)}</ul>
      <details>
        <summary>Показать образец</summary>
        <Sample line={{ ro: task.model, ru: '' }} chapterId={chapterId} navigate={navigate} />
        <button className="rl-life-link" onClick={copy}>Скопировать образец</button>
        <span role="status">{message}</span>
      </details>
    </>
  );
}

export function LifeLesson({ unit, learning, navigate, lessonTitle }: Props) {
  const [round, setRound] = useState<BankRound | null>(null);
  const { snapshot } = learning;
  const ids = unit.exercises.map(item => item.id);
  const key = 'romana-bank-v1:' + unit.id;
  const [stored, setStored] = useState(() => readStored(key));
  const talk = () => navigate('talk');

  function show(next: BankRound | null) {
    if (next) {
      const value = JSON.stringify(next);
      setStored(value);
      saveStored(key, value);
    }
    setRound(next);
    document.querySelector('.rl-shell-content')?.scrollTo({ top: 0, behavior: 'instant' });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function restart() {
    for (const id of ids) learning.send('draft', { key: id, text: '' });
    show(startBankRound(unit.id, ids, snapshot, false));
  }

  if (!round) {
    const start = lifeStart(unit.id, ids, snapshot, stored);
    return (
      <>
        <nav className="rl-life-row" aria-label="Жизненные ситуации">
          <button className="rl-life-link" onClick={talk}>← Говорить</button>
          <button className="rl-life-link" onClick={() => navigate('life')}>Все ситуации</button>
        </nav>
        <small>{unit.level} · {unit.domain}</small>
        <h1>{unit.title}</h1>
        <p>{unit.goal}</p>
        {ids.length ? (
          <div className="rl-life-row rl-life-panel">
            <span>{start.answered ? 'Ответов ' + start.answered + ' из ' + ids.length : 'Заданий ' + ids.length}</span>
            <button className="rl-life-primary" onClick={() => show(start.round)}>{start.label}</button>
          </div>
        ) : <p role="status">Заданий пока нет.</p>}
        {start.answered > 0 && <button className="rl-life-link" onClick={restart}>Начать заново</button>}
        <Theory unit={unit} navigate={navigate} lessonTitle={lessonTitle} />
      </>
    );
  }

  if (round.finished) {
    const results = roundResults(round.ids, round.baseline, snapshot);
    return (
      <>
        <button className="rl-life-link" onClick={() => show(null)}>← К объяснению</button>
        <h1><Check aria-hidden /> Все задания позади</h1>
        <p>{unit.title}</p>
        <p className="rl-life-note">Последний ответ верный в {results.correct} из {results.answered} заданий · С повтором {results.retried} · С помощью {results.assisted}</p>
        <Compare task={unit.transfer} chapterId={unit.anchorLessonId} navigate={navigate} />
        <div className="rl-life-row rl-life-panel">
          <button className="rl-life-link" onClick={restart}>Ещё раз</button>
          <button className="rl-life-primary" onClick={talk}>К разделу «Говорить»</button>
        </div>
      </>
    );
  }

  const item = unit.exercises[round.index];
  if (!item) return <button className="rl-life-link" onClick={() => show(null)}>К объяснению</button>;
  return (
    <>
      <header className="rl-life-top">
        <button aria-label="К объяснению" onClick={() => show(null)}><ArrowLeft size={20} /></button>
        <div className="rl-life-meter" role="progressbar" aria-label="Задания" aria-valuemin={0}
          aria-valuemax={ids.length} aria-valuenow={round.index + 1}>
          {ids.map((id, i) => <i key={id} data-step={i < round.index ? 'done' : i === round.index ? 'current' : undefined} />)}
        </div>
        <span>{round.index + 1} / {ids.length}</span>
        <button aria-label="Открыть конспект" onClick={() => {
          learning.send('assist', { key: item.id });
          navigate('reference', unit.anchorLessonId);
        }}><BookOpen size={20} /></button>
      </header>
      <h1 className="rl-life-context">{unit.title}</h1>
      <Exercise key={item.id} item={item} learning={learning}
        onNext={() => show(advanceBankRound(round, snapshot))}
        nextLabel={round.index + 1 === ids.length ? 'К итогу' : 'Дальше'} />
    </>
  );
}
