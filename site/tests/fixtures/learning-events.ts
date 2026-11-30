import assert from 'node:assert/strict';
import {catalog} from '../../lib/course/data.ts';
import {coverageLink} from '../../lib/course/coverage-material.ts';
import type {LearningEvent} from '../../lib/course/types.ts';

type AddEvent = (type: LearningEvent['type'], payload: LearningEvent['payload']) => string;

export function supplementalEvents(add: AddEvent) {
  const wordId = catalog.wordIds.values().next().value!;
  const chapter = catalog.studyChapters.values().next().value!;
  const lessonId = catalog.lessonExercises.keys().next().value!;
  const exerciseId = catalog.lessonExercises.get(lessonId)![0];
  add('assist', {key: lessonId});
  for (const exerciseId of catalog.lessonExercises.get(lessonId)!) {
    add('attempt', {exerciseId, answer: catalog.exercises.get(exerciseId)!.answers[0]});
  }
  add('cursor', {lessonId, index: 1});
  add('production', {lessonId, text: 'Am mers la piață.', criteria: [0]});
  add('finish', {lessonId});
  add('report', {exerciseId, text: 'Sample'});
  add('word', {wordId, saved: true});
  add('note', {wordId, text: 'Sample'});
  add('wordExposure', {wordId, mode: 'recall'});
  add('wordReview', {wordId, mode: 'recall', answer: catalog.wordRecall.get(wordId)!.answers[0]});
  add('checkpointExposure', {exerciseId: catalog.checkpointIds.values().next().value!});
  for (const [missionId, mission] of catalog.missions) {
    for (const [variant, {nodes}] of mission.variants.entries()) {
      const choices = [];
      let node: (typeof nodes)[number] | undefined = nodes[0];
      while (node) {
        assert(choices.length < 20, `Cyclic first-choice path for ${missionId}`);
        choices.push(0);
        const next: string = node.options[0].next;
        node = next === 'done' ? undefined : nodes.find(candidate => candidate.id === next);
      }
      add('mission', {missionId, variant, choices});
    }
    add('realLife', {missionId, text: 'Am mers la piață.'});
  }
  for (const paper of catalog.examPapers.values()) {
    add('exam', {
      action: 'start', sessionId: `check-${paper.id}-${paper.version}`,
      paperId: paper.id, paperVersion: paper.version, mode: 'learning',
    });
  }
  for (const {id: chapterId, objectives} of catalog.studyChapters.values()) {
    for (const {id: objectiveId} of objectives) {
      if (coverageLink(objectiveId).transferPrompt) {
        add('study', {chapterId, objectiveId, action: 'review', answer: 'Am mers la piață.'});
      }
    }
  }
  for (const scenario of ['main', 'transfer']) {
    const questions = scenario === 'main' ? chapter.listening.questions : chapter.listening.transferQuestions;
    add('study', {
      chapterId: chapter.id, action: 'listening', scenario, answers: questions.map(item => item.answers[0]),
    });
    for (const action of ['writing', 'speaking'] as const) {
      const targetId = add('study', {chapterId: chapter.id, action, scenario, answer: 'Am mers la piață.'});
      const task = chapter[action];
      const rubric = action === 'writing' && scenario === 'transfer'
        ? chapter.writing.transferRubric ?? task.rubric : task.rubric;
      const scores = Object.fromEntries(rubric.map(({key}) => [key, 2]));
      add('study', {
        chapterId: chapter.id, action: 'feedback', targetId, evaluation: {source: 'self', scores, comment: ''},
      });
    }
  }
}
