import { CONSTELLATION_HEIGHT, CONSTELLATION_WIDTH, constellation } from '../../../lib/course/view-data/today-visuals.ts';

type Day = { date: string; label: string; active: boolean; current: boolean };

function starPoints(cx: number, cy: number, outer: number) {
  const inner = outer * 0.45;
  return Array.from({ length: 10 }, (_, index) => {
    const radius = index % 2 ? inner : outer;
    const angle = (Math.PI / 5) * index - Math.PI / 2;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(' ');
}

/**
 * The practice week as a constellation. The drawing is decorative (aria-hidden); the list of days
 * below carries the same information as text.
 */
export function Constellation({ days }: { days: readonly Day[] }) {
  const { stars, links } = constellation(days);
  return (
    <div className="rl-today-sky">
      <svg viewBox={`0 0 ${CONSTELLATION_WIDTH} ${CONSTELLATION_HEIGHT}`} aria-hidden="true" focusable="false">
        {links.map(link => (
          <line key={link.from} className="rl-today-link" x1={link.x1} y1={link.y1} x2={link.x2} y2={link.y2} />
        ))}
        {stars.map(star => (
          <polygon
            key={star.date}
            className="rl-today-star"
            data-active={star.active}
            data-current={star.current}
            points={starPoints(star.x, star.y, star.active ? 24 : 15)}
          />
        ))}
      </svg>
      <ol className="rl-today-week" role="list" aria-label="Дни с практикой на этой неделе">
        {days.map(day => (
          <li key={day.date} data-active={day.active}>
            <time dateTime={day.date} aria-current={day.current ? 'date' : undefined}>
              {day.label}<span className="rl-ds-visually-hidden">{day.active ? ' · была практика' : ' · без практики'}</span>
            </time>
          </li>
        ))}
      </ol>
    </div>
  );
}
