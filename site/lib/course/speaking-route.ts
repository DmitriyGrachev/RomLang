import {bucharestDay, dailyEventKey, dialogueActivityKey, studyActivityKey, wordActivityKey} from './daily-event.ts';
import {isOptionalChapter, preferredRoute, type SpeakingRoute} from './learner-path.ts';
import type {Snapshot} from './types.ts';

function lessons(level: string, numbers: number[]) {
  return numbers.map(n => `G.${level}.${String(n).padStart(2, '0')}`);
}

export const fastLessonIds: readonly string[] = Object.freeze([
  ...lessons('A0', [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]),
  ...lessons('A1', [1, 2, 3, 25, 4, 5, 6, 10, 11, 15, 16, 17, 18, 19, 20, 21, 22, 26, 23]),
  ...lessons('A2', [2, 3, 8, 13, 14, 31, 33, 26, 27, 35]),
]);

export function routeLessonIds(ids: readonly string[], route: SpeakingRoute = 'fast'): string[] {
  if (route === 'full') return [...ids];
  const remaining = new Set(ids.filter(id => !isOptionalChapter(id)));
  const first = fastLessonIds.filter(id => remaining.delete(id));
  const rest = [...remaining];
  return [...first, ...rest.filter(id => !id.startsWith('G.B')), ...rest.filter(id => id.startsWith('G.B'))];
}

export function speakingPath(ids: readonly string[], preferences?: Parameters<typeof preferredRoute>[0]) {
  const route = preferredRoute(preferences);
  const optional = ids.filter(isOptionalChapter);
  const required = routeLessonIds(ids.filter(id => !isOptionalChapter(id)), route);
  return {route, required, optional};
}

export {dialogueActivityKey} from './daily-event.ts';

/** Only elapsed time between answers counts. A long break contributes nothing. */
export function activeMinutes(snapshot: Snapshot, now: number): number {
  const day = bucharestDay(now);
  if (!day) return 0;
  const times = new Set<number>();
  function add(at: string) {
    const time = Date.parse(at);
    // Filter distant history before formatting dates, including on 25-hour days.
    if (time <= now && now - time <= 25 * 3600000 && bucharestDay(time) === day) times.add(time);
  }
  for (const event of snapshot.events ?? []) {
    if (dailyEventKey(event)) {
      add(event.at);
    }
  }
  // Compact snapshots omit events. A partial journal may overlap these records.
  for (const item of snapshot.study ?? []) if (studyActivityKey(item)) add(item.at);
  for (const attempts of Object.values(snapshot.attempts ?? {})) {
    for (const attempt of attempts) add(attempt.at);
  }
  for (const [id, attempts] of Object.entries(snapshot.wordAttempts ?? {})) {
    for (const attempt of attempts) if (wordActivityKey(attempt.wordId || id, attempt.mode)) add(attempt.at);
  }
  if (snapshot.endingActivity) {
    for (const time of snapshot.endingActivity[day] ?? []) {
      if (Number.isFinite(time) && time <= now) times.add(time);
    }
  } else {
    for (const review of Object.values(snapshot.endingReviews ?? {})) add(review.lastAt);
  }
  for (const time of snapshot.workbookActivity?.[day] ?? []) if (Number.isFinite(time) && time <= now) times.add(time);
  for (const item of Object.values(snapshot.dialogues ?? {})) if (dialogueActivityKey(item)) add(item.at);

  for (const stamps of Object.values(snapshot.dialogueActivity?.[day] ?? {})) {
    for (const time of stamps) if (Number.isFinite(time) && time <= now) times.add(time);
  }

  let elapsed = 0;
  let previous: number | undefined;
  for (const time of [...times].sort((a, b) => a - b)) {
    if (previous !== undefined && time - previous <= 120000) elapsed += time - previous;
    previous = time;
  }
  return Math.floor(elapsed / 60000);
}
