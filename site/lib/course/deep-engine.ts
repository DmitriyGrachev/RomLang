import {coverageLink} from './coverage-material.ts';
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
  const receipt = history.find(entry => entry.id === id && entry.action === 'listening');
  if (receipt?.score === undefined || receipt.total === undefined) return null;
  return {score: receipt.score, total: receipt.total, assisted: receipt.assisted};
}

export {familiarCheckAt,nextStudyReview,objectiveProgress,objectiveReviewSchedules,retentionAccess,retentionReadyAt,retentionSeries,studyReviewMode} from './deep-progress.ts';
