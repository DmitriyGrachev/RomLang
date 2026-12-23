import data from './word-set-index.json' with {type: 'json'};
import {bucharestDay} from './daily-event.ts';
import {lessonCompletions, lessonWordIds, preferredWord, wordAliases} from './lesson-words.ts';
import type {Snapshot} from './types.ts';
import {wordReviewKey} from './word-memory.ts';
import {wordTurn} from './word-schedules.ts';
import {wordIsAssisted} from './word-ui.ts';

/** Sets of the most frequent words of everyday speech, in the order of study. */
export type WordSet = {id: string; title: string; words: string[]};
export type WordSetCard = {
  ro: string; ru: string; picture: string; grammar?: string;
  example: {ro: string; ru: string};
};

export const wordSets: readonly WordSet[] = data;
export const wordSetTotal = wordSets.reduce((sum, set) => sum + set.words.length, 0);

const stageSize = 10;

/** The list is shown in parts of ten sets, about a hundred words each. */
export function wordSetStages(sets: readonly WordSet[] = wordSets) {
  const stages: {from: number; to: number; sets: WordSet[]}[] = [];
  let from = 1;
  for (let i = 0; i < sets.length; i += stageSize) {
    const part = sets.slice(i, i + stageSize);
    const to = from + part.reduce((sum, set) => sum + set.words.length, 0) - 1;
    stages.push({from, to, sets: part});
    from = to + 1;
  }
  return stages;
}

type History = Pick<Snapshot, 'savedWords' | 'wordReviews' | 'wordAttempts'>;
const modes = ['recognition', 'recall'] as const;

/** The first answer to any card of this word, or undefined when the word has never been answered. */
function firstAnswer(snapshot: History, id: string): number | undefined {
  const times = wordAliases(id).flatMap(other => [
    ...(snapshot.wordAttempts[other] ?? []).map(attempt => Date.parse(attempt.at)),
    ...modes.flatMap(mode => snapshot.wordReviews[wordReviewKey(other, mode)]?.lastAt ?? []).map(at => Date.parse(at)),
  ]);
  return times.length ? Math.min(...times) : undefined;
}

/** A word from a finished lesson counts too: it already comes back in review. */
export function startedWords(snapshot: History, set: WordSet): string[] {
  return set.words.filter(id => firstAnswer(snapshot, id) !== undefined);
}

export function nextWordSet(snapshot: History, sets: readonly WordSet[] = wordSets): WordSet | undefined {
  return sets.find(set => startedWords(snapshot, set).length < set.words.length);
}

/**
 * Words answered for the first time today in a set or in a topic. Meeting a word is not a repetition yet.
 * Words of earlier lessons, saved words and the learner's own cards are first asked in review, and only review asks to write.
 */
export function wordsMetToday(
  snapshot: Snapshot, now: number, completed: ReadonlyMap<string, number> = lessonCompletions(snapshot),
): Set<string> {
  const today = bucharestDay(now);
  const reviewed = new Set([
    ...[...completed].flatMap(([id, at]) => bucharestDay(at) === today ? [] : lessonWordIds(id)),
    ...snapshot.savedWords,
  ].flatMap(wordAliases));
  return new Set(Object.keys(snapshot.wordAttempts).filter(id => {
    if (reviewed.has(id) || id.startsWith('phrase.') || snapshot.customCards[id]) return false;
    const attempts = wordAliases(id).flatMap(other => snapshot.wordAttempts[other] ?? []);
    return attempts.length > 0 && attempts.every(({at, mode}) => mode === 'recognition' && bucharestDay(at) === today);
  }));
}

/** The set whose last word was answered today: here, or in review when at least half of the words were new today. */
export function wordSetFinishedToday(
  snapshot: History, now: number, met: ReadonlySet<string> = new Set(), sets: readonly WordSet[] = wordSets,
): WordSet | undefined {
  const today = bucharestDay(now);
  return sets.find(set => {
    const first = set.words.map(id => firstAnswer(snapshot, id));
    return first.every(at => at !== undefined)
      && (first.filter(at => bucharestDay(at!) === today).length * 2 >= first.length
        || set.words.some(id => wordAliases(id).some(other => met.has(other))));
  });
}

/** Words for one round: those without an answer yet, or the whole set again. */
export function wordSetRound(snapshot: History, set: WordSet): string[] {
  const started = new Set(startedWords(snapshot, set));
  const fresh = set.words.filter(id => !started.has(id));
  return fresh.length ? fresh : [...set.words];
}

/** A word marked «Ещё учу» comes back after a few other cards, a known one leaves the round. */
export function answerCard(queue: readonly string[], known: boolean): string[] {
  const [current, ...rest] = queue;
  if (current === undefined || known) return rest;
  const place = Math.min(3, rest.length);
  return [...rest.slice(0, place), current, ...rest.slice(place)];
}

/**
 * The answer for the journal. Seeing the translation first is a hint, so such an answer brings the word back tomorrow.
 * A mistake or a hint within the last day helps too: «Ещё учу» shows the translation a few cards before the next try.
 * Going through a familiar set again must not reset the interval a word has already earned.
 */
export function wordSetAnswer(
  snapshot: History & Partial<Pick<Snapshot, 'wordExposures'>>, id: string, known: boolean, unaided: boolean, now: number,
) {
  const wordId = preferredWord([id, ...wordAliases(id)], snapshot);
  if (wordTurn(wordId, snapshot)?.mode === 'recall') {
    // The learner already writes this word, and recognizing it says nothing about writing.
    if (known) return undefined;
    if (snapshot.wordReviews[wordReviewKey(wordId, 'recall')]) {
      return {wordId, mode: 'recall', answer: '', assisted: true} as const;
    }
  }
  const helped = !unaided || wordAliases(id).some(other => wordIsAssisted(
    other, 'recognition', new Map(), [], snapshot.wordAttempts[other] ?? [], now, snapshot.wordExposures));
  const streak = Math.max(...modes.map(mode => snapshot.wordReviews[wordReviewKey(wordId, mode)]?.streak ?? 0));
  if (known && helped && streak > 0) return undefined;
  return {wordId, mode: 'recognition', recalled: known, assisted: !known || helped} as const;
}
