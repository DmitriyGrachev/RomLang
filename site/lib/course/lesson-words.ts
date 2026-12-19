import words from '../../content/lesson-words.json' with {type: 'json'};
import members from './lesson-members.json' with {type: 'json'};
import {DEEP_VERSION} from './deep-grading.ts';
import type {Snapshot} from './types.ts';

type Index = Readonly<Record<string, readonly string[]>>;

function ids(index: Index, chapterId: string): readonly string[] {
  return Object.hasOwn(index, chapterId) ? index[chapterId] : [];
}

export function lessonWordIds(chapterId: string): string[] {
  return [...new Set(ids(words, chapterId))];
}

// Completion records participation, including explanations and assisted answers.
// It grants no credit for correctness. Repeating an exercise cannot move the date.
export function lessonCompletions(snapshot: Snapshot, onlyChapter?: string) {
  const attempts = new Map<string, Map<string, number>>();
  for (const event of snapshot.study) {
    if (onlyChapter !== undefined && event.chapterId !== onlyChapter) continue;
    if (event.chapterVersion !== DEEP_VERSION || event.action !== 'attempt'
      || event.mode !== 'practice' || event.studyIntent === 'review' || event.intent === 'training'
      || !event.exerciseId) continue;
    const time = Date.parse(event.at);
    if (!Number.isFinite(time)) continue;
    const first = attempts.get(event.chapterId) ?? new Map<string, number>();
    first.set(event.exerciseId, Math.min(time, first.get(event.exerciseId) ?? Infinity));
    attempts.set(event.chapterId, first);
  }

  const completed = new Map<string, number>();
  for (const [chapterId, first] of attempts) {
    const required = ids(members, chapterId);
    if (!required.length || !required.every(id => first.has(id))) continue;
    completed.set(chapterId, Math.max(...required.map(id => first.get(id)!)));
  }
  return completed;
}

export function completedLesson(snapshot: Snapshot, chapterId: string): boolean {
  return lessonCompletions(snapshot, chapterId).has(chapterId);
}

export function learnedWordIds(snapshot: Snapshot): string[] {
  return [...new Set([...lessonCompletions(snapshot).keys()].flatMap(lessonWordIds))];
}
