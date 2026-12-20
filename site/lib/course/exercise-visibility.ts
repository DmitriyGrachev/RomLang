import type {DeepChapter, DeepExercise} from './deep-types.ts';
import {exercisePresentation} from './exercise-presentation.ts';
import {plainTask} from './plain-task.ts';

type Chapter = {id: string; objectives: readonly {id: string; label: string}[]};

const strandLabels: Record<string, string> = {
  argument: 'Аргументация', case: 'Падежи', clitics: 'Краткие местоимения', discourse: 'Связность текста',
  evidence: 'Достоверность и источники', genres: 'Жанры текста', grammar: 'Грамматика',
  integration: 'Комплексная практика', interaction: 'Взаимодействие', lexicon: 'Лексика',
  modality: 'Модальность', nonfinite: 'Неличные формы глагола', pragmatics: 'Смысл в ситуации',
  register: 'Регистр речи', style: 'Стиль', syntax: 'Построение предложений', synthesis: 'Обобщение',
  time: 'Времена', voice: 'Залог',
};

export const strandLabel = (strand: string) => strandLabels[strand] ?? strand;

export function chapterCode(chapter: Pick<Chapter, 'id'>) {
  return chapter.id.replace(/^G\./, '').replace('.', '‑');
}

export function objectiveMarker(chapter: Chapter, id: string, checked = false) {
  const index = chapter.objectives.findIndex(goal => goal.id === id);
  if (checked) return chapter.objectives[index]?.label;
  // Some checks ask for a digit. Keep even the objective number in words.
  return ['Первая цель', 'Вторая цель', 'Третья цель'][index] ?? 'Учебная цель';
}

export function checkTitle(chapter: Pick<Chapter, 'id'>) {
  return 'Проверка главы ' + chapterCode(chapter);
}

export function checkGoal(chapter: Chapter, id?: string) {
  return id ? objectiveMarker(chapter, id) : 'Проверь себя самостоятельно';
}

export const practiceModes = [
  ['practice', 'Тренировка'], ['control', 'Самостоятельная проверка'], ['retention', 'Перенос спустя время'],
] as const;

export function practiceTitle(chapter: DeepChapter, checked: boolean) {
  return 'Практика · ' + (checked ? chapter.title : chapterCode(chapter));
}

type Access = {role: string; familiarAt?: number; retained: boolean};

export function practiceStatus(access: Access) {
  if (access.role !== 'evidence') return 'Тренировка. Ответ не изменит зачёт и назначенный срок проверки.';
  return 'Проверка. ' + (access.familiarAt ? 'Знакомое задание после перерыва. ' : '') +
    (access.retained ? 'Ошибка снимет зачёт по этой цели.' : 'Самостоятельный ответ повлияет на результат по этой цели.');
}

// Default task copy, excluding navigation, position counters and input controls.
// Optional glossaries and rules require opening help. Only the session splits
// an already visible translation out of the prompt. LessonFlow is practice-only.
export function visibleExerciseText(chapter: DeepChapter, authored: DeepExercise,
  screen: 'practice' | 'session' | 'diagnostic' | 'review' | 'today',
  access: Access = {role: 'evidence', retained: false}) {
  const item = plainTask(authored);
  const marker = objectiveMarker(chapter, item.objectiveId);
  if (screen === 'review') return [checkTitle(chapter), marker];
  if (screen === 'today') return [chapter.level, checkTitle(chapter), checkGoal(chapter, item.objectiveId), checkGoal(chapter)];
  const choices = item.kind === 'choice' ? item.choices ?? [] : [];
  if (screen === 'session') {
    const p = exercisePresentation(item);
    return [chapter.level, chapterCode(chapter), 'Разбор ошибок', 'Практика с опорой', p.instruction, p.conditions,
      p.translation, p.context, ...(p.gap ? [p.gap.before, p.gap.after] : [p.task]), ...choices];
  }
  const task = [item.context ?? '', item.prompt, ...choices];
  if (screen === 'diagnostic') return ['Точка входа', 'С чего продолжить', chapterCode(chapter), ...task];
  return [chapter.level, strandLabel(chapter.strand), practiceTitle(chapter, false),
    ...practiceModes.map(([, label]) => label), marker, practiceStatus(access), ...task];
}
