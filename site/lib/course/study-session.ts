import {deepChapters} from './deep.ts';
import * as core from './study-session-core.ts';
import type {StudySessionRoute, StudySessionState} from './study-session-core.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';
import type {ChapterEditions} from './editions.ts';

// Only public exercise texts are cached. Drafts are read again from the active account.
export const sessionArchive = new Map<string, ChapterEditions>();

export function prepareSessionArchive(scope: string | null, route?: string) {
  if (!scope || typeof window === 'undefined') return;
  let storage: Storage;
  try { storage = window.sessionStorage; } catch { return; }
  const ids = core.sessionArchiveIds(storage, scope, deepChapters, route?.split('~')[0])
    .filter(id => !sessionArchive.has(id));
  if (!ids.length) return;
  return Promise.all(ids.map(async id => {
    const {loadChapter} = await import('./content-client.ts');
    const {editions} = await loadChapter(id);
    if (!editions) throw new Error('Нет архива заданий для ' + id);
    sessionArchive.set(id, editions);
  }));
}

export {
  advanceStudySession, needsStudyRepair, readStoredStudySessionCandidate,
  studySessionPreparation, studySessionReport, studySessionStep, studySessionStorageKey,
} from './study-session-core.ts';
export type {
  StudySessionAttempt, StudySessionItem, StudySessionRoute, StudySessionSize, StudySessionState, StudySessionStep,
} from './study-session-core.ts';

type Options = {chapters?: readonly DeepChapter[]; now?: number; id?: string};

export function parseStudySessionRoute(id: string | undefined, history: readonly StudyEvidence[], chapters: readonly DeepChapter[] = deepChapters) {
  return core.parseStudySessionRoute(id, history, chapters);
}

export function selectStudyMistakes(history: readonly StudyEvidence[], chapters: readonly DeepChapter[] = deepChapters) {
  return core.selectStudyMistakes(history, chapters);
}

export function selectStudySessionItems(route: StudySessionRoute, history: readonly StudyEvidence[], chapters: readonly DeepChapter[] = deepChapters) {
  return core.selectStudySessionItems(route, history, chapters);
}

export function startStudySession(route: StudySessionRoute, history: readonly StudyEvidence[], accountScope: string | null, options: Options = {}) {
  return core.startStudySession(route, history, accountScope, {...options, chapters: options.chapters ?? deepChapters});
}

export function recordStudySessionAttempt(round: StudySessionState, evidence: StudyEvidence, chapters: readonly DeepChapter[] = deepChapters) {
  return core.recordStudySessionAttempt(round, evidence, chapters);
}

export function reconcileStudySession(round: StudySessionState, history: readonly StudyEvidence[], chapters: readonly DeepChapter[] = deepChapters) {
  return core.reconcileStudySession(round, history, chapters);
}

export function restoreStudySession(raw: unknown, accountScope: string | null, history: readonly StudyEvidence[], options: Options = {}) {
  return core.restoreStudySession(raw, accountScope, history, {...options, chapters: options.chapters ?? deepChapters});
}

export function readStoredStudySession(storage: Pick<Storage, 'getItem'>, accountScope: string | null, history: readonly StudyEvidence[], options: Options = {}) {
  return core.readStoredStudySession(storage, accountScope, history, {...options, chapters: options.chapters ?? deepChapters, archive: sessionArchive});
}
