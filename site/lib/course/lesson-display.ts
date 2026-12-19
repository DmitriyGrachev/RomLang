import {normalizeForAnswerKey} from './deep-grading.ts';
import {nextStudyReview, retentionAccess} from './deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {omitsRomanianMarks} from './engine.ts';
import {chapterCheckTarget} from './next-action.ts';

export function lessonDestination(chapter: DeepChapter, history: readonly StudyEvidence[], now: number, nextId?: string) {
  const target = chapterCheckTarget(chapter.id, history, now, chapter);
  const mode = target.id.endsWith('~retention') ? 'retention' : 'control';
  if (chapter.exercises.some(item => item.mode === mode && retentionAccess(chapter, item, history, now).available)) {
    return {...target, label: 'Проверить себя'};
  }
  const due = nextStudyReview(chapter.id, history, chapter, now);
  const date = due && Date.parse(due) > now ? new Date(due).toLocaleString('ru-RU', {
    timeZone: 'Europe/Bucharest', dateStyle: 'long', timeStyle: 'short',
  }) : undefined;
  return nextId ? {page: 'learn', id: nextId, label: 'Следующий урок', date} : {date};
}

const sentenceBreaks = new Intl.Segmenter('ru', {granularity: 'sentence'});

export function lessonReason(item: DeepExercise, answer: string, canonical: string, status: StudyEvidence['status']) {
  if (status === 'pending') return 'Сравни своё объяснение с разбором по смыслу.';
  const entered = normalizeForAnswerKey(answer, item);
  const expected = normalizeForAnswerKey(canonical, item);
  if (entered !== expected && omitsRomanianMarks(entered, expected)) {
    return 'В ответе пропущена диакритика. Запомни написание с румынскими буквами.';
  }
  if (item.id === 'G.A0.03.practice.01') return 'В слове da после d слышно открытое a.';
  if (item.explanation.trim().split(/\s+/u).length <= 20) return item.explanation;
  const sentences = sentenceBreaks.segment(item.explanation);
  return sentences.containing(0)?.segment.trim() ?? item.explanation;
}
