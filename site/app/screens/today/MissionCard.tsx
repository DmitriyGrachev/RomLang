'use client';

import { useEffect, useState } from 'react';
import missions from '../../../content/phrase-missions.json' with { type: 'json' };
import { browserLocalStorage } from '../../../lib/course/backup.ts';
import { loadToday } from '../../../lib/course/content-client.ts';
import {
  completedMissionIds, createMissionStore, type DailyMission, type Mission,
} from '../../../lib/course/life-missions.ts';
import type { Snapshot } from '../../../lib/course/types.ts';
import { Button } from '../../ds/Button.tsx';
import { Panel } from '../../ds/Panel.tsx';
import { RomanianText } from '../../ds/RomanianText.tsx';
import { SayButton } from '../../ds/SayButton.tsx';
import './mission.css';

const catalog: Record<string, Mission> = missions;
const forDay = createMissionStore(catalog);
type Props = { snapshot: Snapshot; accountScope: string | null; date: string };

export function LessonMission({ chapterId }: { chapterId: string }) {
  if (!Object.hasOwn(catalog, chapterId)) return null;
  const { action, ro, ru } = catalog[chapterId];
  return (
    <div className="rl-life-mission">
      <strong>Задание в жизни</strong>
      <p>{action}</p>
      <div className="rl-life-mission-row">
        <RomanianText>{ro}</RomanianText>
        <SayButton text={ro} />
      </div>
      <p>{ru}</p>
    </div>
  );
}

export function MissionCard(props: Props) {
  if (!props.snapshot.study.some(event => Object.hasOwn(catalog, event.chapterId))) return null;
  return <DayCard key={JSON.stringify([props.accountScope, props.date])} {...props} />;
}

function DayCard({ snapshot, accountScope, date }: Props) {
  const [mission, setMission] = useState<DailyMission>();
  const { study } = snapshot;

  useEffect(() => {
    let active = true;
    void loadToday().then(({ chapters, chapterVersion }) => {
      if (!active) return;
      const ids = completedMissionIds(catalog, chapters, study, chapterVersion);
      setMission(forDay(accountScope, date, browserLocalStorage()).select(ids));
    }, () => {
      // Без проекции нельзя подтвердить завершение практики.
    });
    return () => { active = false; };
  }, [study, accountScope, date]);

  if (!mission) return null;
  const { chapterId, result } = mission;
  function answer(value: 'done' | 'failed') {
    setMission(forDay(accountScope, date, browserLocalStorage()).save({ chapterId, result: value }));
  }

  return (
    <Panel className="rl-life-mission">
      <LessonMission chapterId={chapterId} />
      <div className="rl-life-mission-row">
        <Button aria-pressed={result === 'done'} onClick={() => answer('done')}>Сделал</Button>
        <Button aria-pressed={result === 'failed'} onClick={() => answer('failed')}>Не получилось</Button>
      </div>
      <p role="status">
        {result === 'done' ? 'Сегодня вы сделали задание.'
          : result === 'failed' ? 'Сегодня не получилось. Можно попробовать ещё раз.'
          : 'По желанию. На оценку не влияет.'}
      </p>
    </Panel>
  );
}
