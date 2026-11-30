import {deepChapters} from './deep.ts';
import * as core from './study-session-core.ts';
import type {StudySessionRoute, StudySessionState} from './study-session-core.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';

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
  return core.readStoredStudySession(storage, accountScope, history, {...options, chapters: options.chapters ?? deepChapters});
}
