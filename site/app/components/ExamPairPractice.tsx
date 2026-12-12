'use client';

import { useEffect, useState } from 'react';
import { pairSecondsLeft, pairSteps, type PairMode } from '../../lib/course/exam-pair-practice';

function ConversationTimer() {
  const [seconds, setSeconds] = useState(240);
  useEffect(() => {
    const start = performance.now();
    const timer = setInterval(() => {
      const left = pairSecondsLeft(start, performance.now());
      setSeconds(left);
      if (!left) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return seconds
    ? <strong role="timer">Осталось {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</strong>
    : <strong role="status">Четыре минуты прошли. Можно закончить разговор без таймера.</strong>;
}

function Round({ mode }: { mode: PairMode }) {
  const [index, setIndex] = useState(0);
  const [exchange, setExchange] = useState<boolean | null>(null);
  const step = pairSteps(mode)[index];
  return <section className="exam-block">
    <p>{mode === 'solo' ? 'Самостоятельная имитация · ты играешь A' : 'С партнёром · роли A и B'}</p>
    {step?.timed && <ConversationTimer/>}
    {step ? <>
      <div aria-live="polite">
        <h3>{step.title}</h3>
        {step.line && <p lang="ro">{step.line}</p>}
        <p>{step.prompt}</p>
      </div>
      <button key={index} className="button green" onClick={() => setIndex(index + 1)}>{step.button}</button>
    </> : <>
      <h3>После разговора</h3>
      <p>Получилось ли учесть оба ограничения и подтвердить решение вслух?</p>
      {mode === 'solo' ? <p>Реального обмена не было. Реплики B заданы сценарием.</p> :
        <fieldset>
          <legend>Вы действительно обменялись вопросами и ответами с другим человеком?</legend>
          { [true, false].map(value => <label key={String(value)} className="block">
            <input type="radio" name="pair-exchange" checked={exchange === value} onChange={() => setExchange(value)}/>
            {value ? ' Да, был реальный обмен' : ' Нет, обмена не было'}
          </label>) }
        </fieldset>}
      <p>Отметка видна только здесь и сбросится при выходе или повторе.</p>
    </>}
  </section>;
}

export default function ExamPairPractice() {
  const [mode, setMode] = useState<PairMode | null>(null);
  return <details className="deep-related" onToggle={event => {
    if (!event.currentTarget.open) setMode(null);
  }}>
    <summary>Тренировка устной части B2 · разговор в паре · 4 минуты</summary>
    <p>Выберите студию для субботней мастерской. Говорите по-румынски. На вопросы и первый план отведите две минуты, ещё две оставьте на обсуждение и итог.</p>
    <p>Курс не проверяет реальный обмен и не засчитывает парную часть экзамена. Проверка с партнёром запланирована на волну 7. Баллы не начисляются, записи в журнале не будет.</p>
    {mode ? <>
      <Round mode={mode}/>
      <button className="text-button" onClick={() => setMode(null)}>Сбросить и выбрать режим</button>
    </> : <>
      <p>В паре читайте карточки по очереди, скрывая экран от собеседника. Начинает A. При самостоятельной имитации за B отвечает сценарий.</p>
      <div className="button-row">
        <button className="button green" onClick={() => setMode('partner')}>С партнёром · открыть A</button>
        <button className="text-button" onClick={() => setMode('solo')}>Самостоятельная имитация</button>
      </div>
    </>}
  </details>;
}
