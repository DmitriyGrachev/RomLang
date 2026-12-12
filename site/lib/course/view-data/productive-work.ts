import type { StudyEvidence } from '../deep-types.ts';

/** Submission and assessment are independent. Neither establishes mastery. */
export function productiveWork(events: readonly StudyEvidence[]) {
  const targets = new Set<string>();
  let writing = false;
  let speaking = false;
  let transfer = false;
  for (const event of events) {
    if (event.action === 'writing' || event.action === 'speaking') {
      targets.add(event.id);
      writing ||= event.action === 'writing';
      speaking ||= event.action === 'speaking';
      transfer ||= event.scenario === 'transfer';
    } else if (event.action === 'review' && event.objectiveId && event.scenario === 'transfer') {
      transfer = true;
    }
  }
  const sources = new Set(events.flatMap(event =>
    event.action === 'feedback' && event.targetId && targets.has(event.targetId) && event.evaluation
      ? [event.evaluation.source] : []));
  return {
    done: writing || speaking || transfer,
    writing, speaking, transfer,
    self: sources.has('self'),
    teacher: sources.has('teacher-reported'),
  };
}

export function productiveLabels(work: ReturnType<typeof productiveWork>) {
  const tasks = [work.writing && 'письмо', work.speaking && 'говорение', work.transfer && 'перенос'].filter(Boolean);
  const sources = [work.self && 'самопроверка', work.teacher && 'оценка преподавателя со слов ученика'].filter(Boolean);
  return {
    work: work.done ? 'Продуктивная работа выполнена · ' + tasks.join(', ') : 'Продуктивная работа · нет данных',
    assessment: 'Оценка работы · ' + (sources.join(', ') || 'нет данных'),
  };
}
