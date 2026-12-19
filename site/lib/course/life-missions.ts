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
  if (saved) return ids.includes(saved.chapterId) ? saved : undefined;
  const day = Date.parse(date) / 86_400_000;
  if (!ids.length || !Number.isInteger(day)) return;
  return { chapterId: ids[((day % ids.length) + ids.length) % ids.length] };
}

function parseMission(raw: string | null): DailyMission | undefined {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (typeof value?.chapterId !== 'string') return;
    const { chapterId, result } = value;
    return result === 'done' || result === 'failed' ? { chapterId, result } : { chapterId };
  } catch {
    return;
  }
}

export function createMissionStore(initial: Readonly<Record<string, Mission>> = {}) {
  const memory = new Map<string, { value: DailyMission; pending: boolean }>();

  return function forDay(scope: string | null, date: string, storage: StorageLike | null, catalog = initial) {
    const key = 'romlang:phrase-mission:' + JSON.stringify([scope, date]);
    const local = scope ? storage : null;

    function save(value: DailyMission) {
      if (local) {
        try {
          local.setItem(key, JSON.stringify(value));
          memory.set(key, { value, pending: false });
          return value;
        } catch {
          // При следующем чтении повторим запись ответа.
        }
      }
      memory.set(key, { value, pending: true });
      return value;
    }

    function select(ids: readonly string[]) {
      const cached = memory.get(key);
      let disk: DailyMission | undefined;
      let readable = false;
      if (local) {
        try {
          disk = parseMission(local.getItem(key));
          readable = true;
        } catch {
          // Не записываем новый выбор поверх непрочитанной миссии.
        }
      }

      // Только несохранённый ответ на ту же миссию имеет приоритет над диском.
      const retry = cached?.pending && cached.value.result && cached.value.chapterId === disk?.chapterId;
      if (disk && Object.hasOwn(catalog, disk.chapterId) && !retry) {
        memory.set(key, { value: disk, pending: false });
        return chooseMission(ids, date, disk);
      }

      const saved = cached?.value;
      const known = saved && Object.hasOwn(catalog, saved.chapterId) ? saved : undefined;
      const choice = chooseMission(ids, date, known);
      if (!choice) return;
      if (readable) return save(choice);
      if (known) return known;
      memory.set(key, { value: choice, pending: true });
      return choice;
    }

    return { select, save };
  };
}
