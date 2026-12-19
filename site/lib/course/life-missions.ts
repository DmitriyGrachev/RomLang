import type { StudyEvidence } from './deep-types.ts';
import { chapterPracticeProgress } from './practice-progress.ts';

export type Mission = { action: string; ro: string; ru: string };
export type DailyMission = { chapterId: string; result?: 'done' | 'failed' };
type Chapter = Parameters<typeof chapterPracticeProgress>[0];
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function completedMissionIds(
  missions: Readonly<Record<string, Mission>>,
  chapters: readonly Chapter[],
  history: readonly StudyEvidence[],
  version: string,
): string[] {
  return chapters
    .filter(chapter => Object.hasOwn(missions, chapter.id)
      && chapterPracticeProgress(chapter, history, version).practiceComplete)
    .map(chapter => chapter.id)
    .sort();
}

// date — календарный день из «Сегодня» (Europe/Bucharest), без времени.
export function chooseMission(ids: readonly string[], date: string, saved?: DailyMission) {
  if (saved && ids.includes(saved.chapterId)) return saved;
  const day = Date.parse(date) / 86_400_000;
  if (!ids.length || !Number.isInteger(day)) return;
  return { chapterId: ids[((day % ids.length) + ids.length) % ids.length] };
}

function readMission(storage: StorageLike, key: string): DailyMission | undefined {
  try {
    const value = JSON.parse(storage.getItem(key) ?? 'null');
    if (typeof value?.chapterId !== 'string') return;
    const { chapterId, result } = value;
    return result === 'done' || result === 'failed' ? { chapterId, result } : { chapterId };
  } catch {
    return;
  }
}

export function createMissionStore() {
  const memory = new Map<string, DailyMission>();

  return function forDay(scope: string | null, date: string, storage: StorageLike | null) {
    const key = 'romlang:phrase-mission:' + JSON.stringify([scope, date]);
    const local = scope ? storage : null;

    function save(value: DailyMission) {
      memory.set(key, value);
      try {
        local?.setItem(key, JSON.stringify(value));
        if (local) memory.delete(key);
      } catch {
        // При переполнении хранилища ответ в памяти новее записи на диске.
      }
      return value;
    }

    function select(ids: readonly string[]) {
      const saved = memory.get(key) ?? (local ? readMission(local, key) : undefined);
      const choice = chooseMission(ids, date, saved);
      if (!choice || choice === saved) return choice;
      return save(choice);
    }

    return { select, save };
  };
}
