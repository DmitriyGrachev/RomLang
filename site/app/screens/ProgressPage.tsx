'use client';

import { useEffect, useMemo, useState } from 'react';
import { loadToday, onContentUpdated, type TodayProjection } from '../../lib/course/content-client.ts';
import { progressViewData, type ProgressData } from '../../lib/course/view-data/progress.ts';
import type { Navigate } from '../components/CourseApp';
import type { Learning } from '../components/useLearning';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';
import { BackupPanel } from './BackupPanel.tsx';
import '../ds/tokens.css';
import './progress.css';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const dateLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const none = 'ещё не было';

type Listening = ProgressData['skills']['listening'];

function ListeningGroups({ counts }: { counts: Pick<Listening, 'first' | 'repeats' | 'assisted'> }) {
  const rows = [
    ['Первые самостоятельные попытки', counts.first],
    ['Самостоятельные повторы', counts.repeats],
    ['С помощью', counts.assisted],
  ] as const;
  return rows.map(([label, group]) => <span key={label}>
    {label} — {group.submissions || none}
    {group.scored > 0 && `, верно ${group.score} из ${group.total}`}
    {group.scored < group.submissions && `, без оценки — ${group.submissions - group.scored}`}
  </span>);
}

function ListeningProgress({ listening }: { listening: Listening }) {
  return <>
    <span>Всего попыток — {listening.submissions}</span>
    <ListeningGroups counts={listening} />
    <details>
      <summary>По сценариям</summary>
      {listening.scenarios.map(row => <div key={row.chapterId + row.scenario + (row.edition ?? 1)}>
        <strong>{row.chapterId} · {row.scenario === 'main' ? 'Основной сценарий' : 'Другой вариант'}{row.edition && ' · редакция ' + row.edition}</strong>
        <ListeningGroups counts={row} />
      </div>)}
    </details>
  </>;
}

export function ProgressPageContent({ data, navigate }: { data: ProgressData; navigate: Navigate }) {
  const { activity, goals, skills, levels } = data;
  const { reading, listening, writing, speaking } = skills;
  const skillRows = [
    ['Чтение', reading.answers ? `Ответов на задания: ${reading.answers}` : none,
      reading.first > 0 && `Верно с первого раза без подсказки: ${reading.correctFirst} из ${reading.first}`],
    ['На слух', listening.submissions ? <ListeningProgress key="listening" listening={listening} /> : none],
    ['Письмо', writing.submissions ? `Сдано работ: ${writing.submissions}` : none,
      writing.submissions > 0 && `С отзывом преподавателя: ${writing.teacherFeedback || none}`,
      writing.assisted > 0 && `С подсказкой: ${writing.assisted}`],
    ['Говорение', speaking.submissions ? `Сдано устных работ: ${speaking.submissions}` : none,
      speaking.submissions > 0 && `С записью: ${speaking.recordings || none}`,
      speaking.assisted > 0 && `С подсказкой: ${speaking.assisted}`],
  ] as const;

  return <div className="rl-progress-grid">
    <Panel className="rl-progress-panel">
      <h2>Уроки по уровням</h2>
      <ul className="rl-progress-levels">
        {levels.map(({ id, total, retained, studying, productive }) => <li key={id}>
          <a className="rl-progress-level" href={`?page=course&id=${id}`} onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            navigate('course', id);
          }}>
            <strong>{id}</strong>
            <span className="rl-progress-level-main">
              <span>Правило усвоено в {retained} из {total} уроков</span>
              <span className="rl-progress-track" aria-hidden="true">
                <span style={{ width: total ? `${100 * retained / total}%` : 0 }} />
              </span>
            </span>
            <span>изучается {studying}</span>
          </a>
          {productive.done > 0 && <small>
            Письмо и речь · работы в {productive.done} из {total} уроков
            {productive.self > 0 && <><br />Самопроверка · {productive.self}</>}
            {productive.teacher > 0 && <><br />Оценка преподавателя со слов ученика · {productive.teacher}</>}
          </small>}
        </li>)}
      </ul>
      <p className="rl-progress-goals">Правил проверено без подсказок — {goals.independent} из {goals.total}. Повторно через несколько дней — {goals.retained}.</p>
    </Panel>
    <div className="rl-progress-aside">
      <Panel className="rl-progress-panel">
        <h2>Навыки</h2>
        <dl className="rl-progress-skills">
          {skillRows.map(([name, ...lines]) => <div key={name}>
            <dt>{name}</dt>
            <dd>{lines.filter(Boolean).map(line => typeof line === 'string' ? <span key={line}>{line}</span> : line)}</dd>
          </div>)}
        </dl>
      </Panel>
      <Panel className="rl-progress-panel">
        <h2>Активность</h2>
        <dl className="rl-progress-activity">
          <div><dt>Всего дней с занятиями</dt><dd>{activity.activeDaysAreMinimum ? 'не менее ' : ''}{activity.activeDays}</dd></div>
        </dl>
        <h3>Текущая неделя</h3>
        <ol className="rl-progress-week">
          {activity.week.map(({ date, total }, index) => {
            const label = `${dateLabel.format(new Date(date))}, ${total === undefined ? 'предстоящий день'
              : total > 0 ? 'были занятия' : 'без занятий'}`;
            return <li key={date} data-active={!!total} data-future={total === undefined}>
              <time dateTime={date} aria-label={label} title={label}>{weekdays[index]}</time>
            </li>;
          })}
        </ol>
      </Panel>
    </div>
  </div>;
}

export default function ProgressPage({ accountScope, learning, navigate, days }: {
  days?: { count: number; minimum: boolean };
  accountScope: string | null;
  learning: Pick<Learning, 'snapshot' | 'hasSnapshot' | 'derived' | 'watermark' | 'status' | 'retry' | 'exportProgress' | 'restore'>;
  navigate: Navigate;
}) {
  const [request, setRequest] = useState(0);
  const [result, setResult] = useState<{ projection: TodayProjection } | { error: true }>();
  const [now, setNow] = useState(() => new Date());
  const { snapshot, hasSnapshot, derived, watermark, status } = learning;
  useEffect(() => {
    let active = true;
    const unsubscribe = onContentUpdated(() => {
      setResult(undefined);
      setRequest(current => current + 1);
    });
    void loadToday().then(
      projection => { if (active) setResult({ projection }); },
      () => { if (active) setResult({ error: true }); },
    );
    return () => { active = false; unsubscribe(); };
  }, [request]);
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 60_000);
    window.addEventListener('focus', update);
    return () => { window.clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);
  const canShowHistory = hasSnapshot || (accountScope === null && status !== 'loading');
  const data = useMemo(() => canShowHistory && result && 'projection' in result
    ? progressViewData(result.projection, snapshot, now, derived ? { derived, watermark: watermark ?? null } : undefined)
    : undefined, [result, snapshot, now, derived, watermark, canShowHistory]);
  const historyFailed = accountScope !== null && !hasSnapshot && (status === 'error' || status === 'signin');

  return <section className="rl-ds rl-progress" aria-labelledby="rl-progress-title">
    <h1 id="rl-progress-title">Прогресс</h1>
    {data ? <ProgressPageContent navigate={navigate} data={days ? {
      ...data, activity: {...data.activity, activeDays: days.count, activeDaysAreMinimum: days.minimum},
    } : data} />
      : historyFailed ? <Panel className="rl-progress-panel">
        <p role="alert">Не удалось загрузить историю занятий.</p>
        {status === 'error' && <Button onClick={learning.retry}>Повторить</Button>}
      </Panel>
      : result && 'error' in result ? <Panel className="rl-progress-panel">
        <p role="alert">Не удалось загрузить прогресс.</p>
        <Button onClick={() => { setResult(undefined); setRequest(current => current + 1); }}>Повторить загрузку</Button>
      </Panel> : <p role="status">Загружаем прогресс…</p>}
    <BackupPanel accountScope={accountScope} learning={learning} />
    <p className="rl-progress-note">Правило усвоено, когда ты справляешься без помощи и повторяешь это через несколько дней. Письмо и речь считаются отдельно. Отправленная работа ещё не означает положительной оценки. Курс не присваивает уровень CEFR.</p>
    <a className="rl-progress-details" href="?page=legacy-progress" onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate('legacy-progress');
    }}>Подробный журнал, ошибки, экспорт и восстановление</a>
  </section>;
}
