'use client';

import { useEffect, useMemo, useState } from 'react';
import { browserLocalStorage } from '../../../lib/course/backup.ts';
import type { TodayProjection } from '../../../lib/course/content-client.ts';
import {
  completedMissionIds, createMissionStore, type DailyMission, type Mission,
} from '../../../lib/course/life-missions.ts';
import type { Snapshot } from '../../../lib/course/types.ts';
import { Button } from '../../ds/Button.tsx';
import { Panel } from '../../ds/Panel.tsx';
import { RomanianText } from '../../ds/RomanianText.tsx';
import { SayButton } from '../../ds/SayButton.tsx';
import './mission.css';

const forDay = createMissionStore();
type Props = { projection: TodayProjection; snapshot: Snapshot; accountScope: string | null; date: string };

export function LessonMission({ mission }: { mission?: Mission }) {
  if (!mission) return null;
  const { action, ro, ru } = mission;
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
  const catalog = props.projection.phraseMissions;
  if (!catalog || !props.snapshot.study.some(event => Object.hasOwn(catalog, event.chapterId))) return null;
  return <DayCard key={JSON.stringify([props.accountScope, props.date])} {...props} />;
}

function DayCard({ snapshot, accountScope, date, projection }: Props) {
  const { phraseMissions: catalog, chapters, chapterVersion } = projection;
  const [mission, setMission] = useState<DailyMission>();
  const { study } = snapshot;
  const ids = useMemo(
    () => catalog ? completedMissionIds(catalog, chapters, study, chapterVersion) : [],
    [catalog, chapters, study, chapterVersion],
  );

  useEffect(() => {
    if (!catalog) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Load the account's existing local choice after hydration.
    setMission(forDay(accountScope, date, browserLocalStorage(), catalog).select(ids));
  }, [accountScope, date, catalog, ids]);

  // При ответе может восстановиться миссия, ещё недоступная в этой вкладке.
  if (!catalog || !mission || !ids.includes(mission.chapterId)) return null;
  const { chapterId, result } = mission;
  function answer(value: 'done' | 'failed') {
    setMission(forDay(accountScope, date, browserLocalStorage(), catalog).save({ chapterId, result: value }));
  }

  return (
    <Panel className="rl-life-mission">
      <LessonMission mission={catalog[chapterId]} />
      <div className="rl-life-mission-row">
        <Button aria-pressed={result === 'done'} onClick={() => answer('done')}>Сделал</Button>
        <Button aria-pressed={result === 'failed'} onClick={() => answer('failed')}>Не получилось</Button>
      </div>
      <p role="status">
        {result === 'done' ? 'Задание на сегодня выполнено.'
          : result === 'failed' ? 'Сегодня не получилось. Можно попробовать ещё раз.'
          : 'По желанию. На оценку не влияет.'}
      </p>
    </Panel>
  );
}
