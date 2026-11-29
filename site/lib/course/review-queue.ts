import {bucharestDay, DAILY_STUDY_TIME_ZONE, shiftCalendarDay} from './daily-study.ts';
import {objectiveReviewSchedules} from './deep-engine.ts';
import type {StudyEvidence} from './deep-types.ts';
import {endingCardMap} from './ending-practice.ts';
import type {Catalog} from './records.ts';
import type {Snapshot, WordReviewState} from './types.ts';

export type ReviewKind = 'word' | 'ending' | 'objective';
export type ReviewItem = {
  key: string;
  kind: ReviewKind;
  refId: string;
  exerciseId?: string;
  due: string;
  overdueDays: number;
  estSeconds: number;
  reason: 'due' | 'maintenance' | 'failed-recently';
};
export interface ReviewSource {
  kind: ReviewKind;
  items(snapshot: Snapshot, now: number, catalog: Catalog): ReviewItem[];
}

export const maintenanceSteps = [60, 120, 240] as const;
const dayMs = 86_400_000;
const zoneOffset = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_STUDY_TIME_ZONE,
  timeZoneName: 'longOffset',
});

function calendarDays(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

function bucharestMidnight(day: string): string {
  const offset = zoneOffset.formatToParts(new Date(day)).find(part => part.type === 'timeZoneName')!.value;
  return new Date(`${day}T00:00:00${offset.slice(3)}`).toISOString();
}

function dueItem(
  kind: ReviewKind, refId: string, due: string, now: number, estSeconds: number,
  reason: ReviewItem['reason'], scheduleKey = refId,
): ReviewItem[] {
  if (!(Date.parse(due) <= now)) return [];
  const overdueDays = calendarDays(bucharestDay(due)!, bucharestDay(now)!);
  return [{key: `${kind}:${scheduleKey}`, kind, refId, due, overdueDays, estSeconds, reason}];
}

function cardReason(state: WordReviewState): ReviewItem['reason'] {
  return state.lastIndependentCheck?.correct === false ? 'failed-recently' : 'due';
}

export const wordSource: ReviewSource = {
  kind: 'word',
  items(snapshot, now, catalog) {
    return Object.entries(snapshot.wordReviews).flatMap(([key, state]) => {
      const separator = key.lastIndexOf(':');
      const id = key.slice(0, separator);
      const mode = key.slice(separator + 1);
      if (separator < 0 || (mode !== 'recognition' && mode !== 'recall')) return [];
      const custom = snapshot.customCards[id];
      if (custom ? custom.deleted : !catalog.wordIds.has(id)) return [];
      return dueItem('word', id, state.due, now, mode === 'recall' ? 20 : 10, cardReason(state), key);
    });
  },
};

export const endingSource: ReviewSource = {
  kind: 'ending',
  items(snapshot, now) {
    return Object.entries(snapshot.endingReviews).flatMap(([id, state]) =>
      endingCardMap.has(id) ? dueItem('ending', id, state.due, now, 20, cardReason(state)) : [],
    );
  },
};

function nextMaintenance(anchor: StudyEvidence, evidence: StudyEvidence[]): string {
  const anchorDay = bucharestDay(anchor.at)!;
  const repeat = maintenanceSteps[2];
  let offset: number = maintenanceSteps[0];
  for (const check of evidence) {
    if (check.mode !== 'retention' || check.status !== 'correct') continue;
    const days = calendarDays(anchorDay, bucharestDay(check.at)!);
    if (days < offset) continue;
    offset = maintenanceSteps.find(step => step > days) ?? (Math.floor(days / repeat) + 1) * repeat;
  }
  return bucharestMidnight(shiftCalendarDay(anchorDay, offset));
}

export const objectiveSource: ReviewSource = {
  kind: 'objective',
  items(snapshot, now, catalog) {
    const historyByChapter = new Map<string, StudyEvidence[]>();
    const chapterIds = new Set<string>();
    for (const event of snapshot.study) {
      if (!(Date.parse(event.at) <= now)) continue;
      const chapterId = event.chapterId;
      const history = historyByChapter.get(chapterId);
      if (history) history.push(event);
      else historyByChapter.set(chapterId, [event]);
      if (event.action === 'attempt') chapterIds.add(chapterId);
    }
    return [...chapterIds].flatMap(chapterId => {
      const chapter = catalog.studyChapters?.get(chapterId);
      if (!chapter) return [];
      return objectiveReviewSchedules(chapter, historyByChapter.get(chapterId)!, now).flatMap(({id, review, failed, maintenanceAnchor, evidence, selection}) => {
        if (!selection?.canEarnCredit) return [];
        const due = maintenanceAnchor ? nextMaintenance(maintenanceAnchor, evidence) : new Date(review.at).toISOString();
        const reason = maintenanceAnchor ? 'maintenance' : failed ? 'failed-recently' : 'due';
        return dueItem('objective', id, due, now, 60, reason).map(item => ({...item, exerciseId: selection.exercise.id}));
      });
    });
  },
};

function comparePriority(a: ReviewItem, b: ReviewItem): number {
  return Number(b.reason === 'failed-recently') - Number(a.reason === 'failed-recently')
    || b.overdueDays - a.overdueDays;
}

function compareDuration(a: ReviewItem, b: ReviewItem): number {
  return a.estSeconds - b.estSeconds || a.key.localeCompare(b.key);
}

export function buildDailyQueue(
  sources: ReviewSource[], snapshot: Snapshot, catalog: Catalog, now: number, budgetMinutes: number,
): {items: ReviewItem[]; totalDue: number; minutes: number} {
  const byKind = new Map<ReviewKind, ReviewItem[]>();
  let totalDue = 0;
  for (const source of sources) {
    for (const item of source.items(snapshot, now, catalog)) {
      if (!(Date.parse(item.due) <= now)) continue;
      const group = byKind.get(item.kind);
      if (group) group.push(item);
      else byKind.set(item.kind, [item]);
      totalDue++;
    }
  }
  // The top-ranked item is at the end so each removal is constant time.
  for (const group of byKind.values()) {
    group.sort((a, b) => comparePriority(b, a) || compareDuration(b, a));
  }

  const items: ReviewItem[] = [];
  let seconds = 0;
  let run = 0;
  while (items.length < totalDue) {
    const previousKind = items.at(-1)?.kind;
    let next: ReviewItem | undefined;
    for (const [kind, group] of byKind) {
      if (kind === previousKind && run === 5) continue;
      const candidate = group.at(-1);
      if (!candidate) continue;
      const rank = next && (comparePriority(candidate, next)
        || Number(candidate.kind === previousKind) - Number(next.kind === previousKind)
        || compareDuration(candidate, next));
      if (rank === undefined || rank < 0) next = candidate;
    }
    if (!next || (items.length && seconds + next.estSeconds > budgetMinutes * 60)) break;
    byKind.get(next.kind)!.pop();
    run = next.kind === previousKind ? run + 1 : 1;
    seconds += next.estSeconds;
    items.push(next);
  }
  return {items, totalDue, minutes: seconds / 60};
}
