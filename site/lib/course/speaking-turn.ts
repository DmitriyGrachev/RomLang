import type {DeepChapter} from './deep-types.ts';

export function speakingTurn(
  task: DeepChapter['speaking'],
  opening: string,
  revealed: boolean,
) {
  if (!task.reply) return {phase: 'single'} as const;
  const ready = /\p{L}/u.test(opening);
  if (!ready || !revealed) {
    return {phase: 'opening', ready, button: task.reply.button} as const;
  }
  return {phase: 'response', reply: task.reply} as const;
}
