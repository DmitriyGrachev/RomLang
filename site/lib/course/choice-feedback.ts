export type ChoiceGrade = 'correct' | 'spelling' | 'incorrect' | 'pending';
export type ChoiceState = 'idle' | 'selected' | 'correct' | 'incorrect' | 'spelling';

/** A choice is only graded after submission; selection by itself is neutral. */
export function choiceFeedback(selected: boolean, grade?: ChoiceGrade): {
  state: ChoiceState;
  label?: string;
} {
  if (grade === undefined || grade === 'pending') return {state: selected ? 'selected' : 'idle'};
  if (grade === 'correct') return {state: 'correct', label: selected ? 'Ваш ответ — верно' : 'Правильный ответ'};
  if (!selected) return {state: 'idle'};
  if (grade === 'spelling') return {state: 'spelling', label: 'Ваш ответ — проверьте написание'};
  return {state: 'incorrect', label: 'Ваш ответ — неверно'};
}
