import words from './lesson-word-index.json' with {type: 'json'};
import members from './lesson-members.json' with {type: 'json'};
import {DEEP_VERSION} from './deep-grading.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {Snapshot} from './types.ts';

type Index = Readonly<Record<string, readonly string[]>>;

function ids(index: Index, chapterId: string): readonly string[] {
  return Object.hasOwn(index, chapterId) ? index[chapterId] : [];
}

export function lessonWordIds(chapterId: string): string[] {
  return [...new Set(ids(words, chapterId))];
}

type Chapter = Parameters<typeof chapterPracticeProgress>[0];

// Extra keys keep the existing chapter -> exercise IDs lookup intact.
const revisions = new Map<string, number>();
for (const [key, exercises] of Object.entries(members)) {
  if (/^\$\d+$/.test(key)) for (const id of exercises) revisions.set(id, Number(key.slice(1)));
}

const aliases = new Map<string, string[]>();
for (const group of ids(members, '$aliases')) {
  const entries = group.split(' ');
  for (const id of entries) aliases.set(id, entries);
}

const lessonIds = new Set(Object.values(words).flat() as string[]);

export function lessonWordGroup(id: string, linked: readonly string[]) {
  const known = aliases.get(id);
  if (known) return known;
  const lesson = linked.find(candidate => lessonIds.has(candidate));
  return [...new Set([lesson ?? id, id, ...linked])];
}

export function wordAliases(id: string) {
  return aliases.get(id) ?? [id];
}

type WordHistory = Pick<Snapshot, 'savedWords'> & Partial<Pick<Snapshot, 'wordReviews' | 'wordAttempts'>>;

export function preferredWord(group: readonly string[], profile: WordHistory) {
  return group.find(id => profile.wordReviews?.[id + ':recognition'] || profile.wordReviews?.[id + ':recall']
    || profile.wordAttempts?.[id]?.length)
    ?? group.find(id => profile.savedWords.includes(id)) ?? group[0];
}

// Completion records participation, including explanations and assisted answers.
// It grants no credit for correctness. Repeating an exercise cannot move the date.
export function lessonCompletions(snapshot: Snapshot, onlyChapter?: string, chapters: Iterable<Chapter> = []) {
  const attempts = new Map<string, StudyEvidence[]>();
  for (const event of snapshot.study) {
    if (onlyChapter !== undefined && event.chapterId !== onlyChapter) continue;
    if (event.chapterVersion !== DEEP_VERSION || event.action !== 'attempt'
      || event.mode !== 'practice' || event.studyIntent === 'review' || event.intent === 'training'
      || !event.exerciseId) continue;
    const time = Date.parse(event.at);
    if (!Number.isFinite(time)) continue;
    const history = attempts.get(event.chapterId) ?? [];
    history.push(event);
    attempts.set(event.chapterId, history);
  }

  const projected = new Map([...chapters].map(chapter => [chapter.id, chapter]));
  const completed = new Map<string, number>();
  for (const [chapterId, history] of attempts) {
    const required = ids(members, chapterId);
    if (!required.length) continue;
    const chapter = projected.get(chapterId) ?? {
      id: chapterId,
      exercises: required.map(id => ({id, mode: 'practice' as const, practiceRevision: revisions.get(id)})),
    };
    history.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    // Completion is monotone. Find the first completed prefix, even if a later
    // import adds a lower revision or an already completed lesson is repeated.
    let low = 0;
    let high = history.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (chapterPracticeProgress(chapter, history.slice(0, mid + 1), DEEP_VERSION).practiceComplete) high = mid;
      else low = mid + 1;
    }
    if (history[low]) completed.set(chapterId, Date.parse(history[low].at));
  }
  return completed;
}

/** Listening opened without a lesson: the last finished one, or the first lesson of the route. */
export function listeningLesson(completed: ReadonlyMap<string, number>, route: readonly string[]): string | undefined {
  const [latest] = [...completed].sort(([, a], [, b]) => b - a);
  return latest?.[0] ?? route[0];
}

export function completedLesson(snapshot: Snapshot, chapterId: string): boolean {
  return lessonCompletions(snapshot, chapterId).has(chapterId);
}

export function learnedWordIds(snapshot: Snapshot, chapters?: Iterable<Chapter>): string[] {
  return [...new Set([...lessonCompletions(snapshot, undefined, chapters).keys()].flatMap(lessonWordIds)
    .map(id => preferredWord(wordAliases(id), snapshot)))];
}
