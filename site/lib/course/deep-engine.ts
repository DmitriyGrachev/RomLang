import {coverageLink} from './coverage-material.ts';
import {listeningHistory} from './listening-history.ts';
import {validateStudyPayload as validateStudy} from './study-validation.ts';
import type {DeepChapter,StudyEvidence} from './deep-types.ts';

export {DEEP_VERSION,gradeDeepAnswer,normalizeDeep,studyAnswerFeedback,studyIssueCategories} from './deep-grading.ts';

export function validateStudyPayload(
  payload: Record<string, unknown>,
  chapters: Map<string, DeepChapter>,
  history: StudyEvidence[],
  at: string,
): Record<string, unknown> {
  return validateStudy(payload, chapters, history, at, id => coverageLink(id).transferPrompt);
}

export function listeningReceiptSummary(history: readonly StudyEvidence[], id: string) {
  for (const {event, assisted} of listeningHistory(history)) {
    if (event.id === id && event.score !== undefined && event.total !== undefined) {
      return {score: event.score, total: event.total, assisted};
    }
  }
  return null;
}

export {familiarCheckAt,nextStudyReview,objectiveProgress,objectiveReviewSchedules,retentionAccess,retentionReadyAt,retentionSeries,studyReviewMode} from './deep-progress.ts';
