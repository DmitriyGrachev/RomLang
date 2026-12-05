import { useSyncExternalStore } from 'react';

function formatToday(): string {
  try {
    return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Bucharest' }).format(new Date());
  } catch {
    return '';
  }
}

const subscribe = () => () => {};

/** Today's date in the course time zone. Empty on the server and during hydration, so both renders match. */
export function TodayDate() {
  const date = useSyncExternalStore(subscribe, formatToday, () => '');
  return <span className="rl-topbar-date">{date}</span>;
}
