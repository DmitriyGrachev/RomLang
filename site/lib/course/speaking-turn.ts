import type {DeepChapter} from './deep-types.ts';

// A minimal input check for the dialogue, never a language score.
function hasPhrase(text: string) {
  const words = text.toLowerCase().match(/\p{Script=Latin}+/gu);
  return new Set(words).size >= 3;
}

export function speakingTurn(
  task: DeepChapter['speaking'],
  opening: string,
  revealed: boolean,
  response = '',
  secondRevealed = false,
  clarification = '',
) {
  if (!task.reply) return {phase: 'single'} as const;
  const ready = hasPhrase(opening);
  if (!ready || !revealed) {
    return {phase: 'opening', ready, button: task.reply.button} as const;
  }
  if (!task.secondReply) return {phase: 'response', reply: task.reply, ready: hasPhrase(clarification)} as const;
  const answered = hasPhrase(response);
  if (!answered || !secondRevealed) {
    return {phase: 'debate', reply: task.reply, ready: answered, button: task.secondReply.button} as const;
  }
  return {
    phase: 'final', reply: task.reply, secondReply: task.secondReply,
    ready: hasPhrase(clarification),
  } as const;
}
