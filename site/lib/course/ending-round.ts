import {rateCard, startCardsRound, type CardRoundOutcome} from './cards.ts';
import type {EndingGroup} from './ending-cards.ts';
import {endingCardMap, endingRoundSize, isEndingGroup} from './ending-practice.ts';
import type {Grade, LearningEvent} from './types.ts';

export type EndingCheckpoint = {
  group: EndingGroup | 'all';
  scope: 'all' | 'due';
  started: number;
  ids: string[];
  events: string[];
};

export function endingCheckpointPrefix(accountScope: string) {
  return `romana:endings:v1:${accountScope}:`;
}

export function endingRoundOutcome(cardId: string, grade: Grade, assisted: boolean, at: string): CardRoundOutcome {
  return {cardId, correct: grade.correct, spelling: grade.spelling, assisted, at, mode: 'recall', source: 'checked'};
}

// Rebuild the queue from the actual account history. The tab stores only card and event IDs.
export function restoreEndingCheckpoint(raw: string | null, history: LearningEvent[], now: number) {
  if (!raw || raw.length > 12_000) return null;
  try {
    const saved: EndingCheckpoint = JSON.parse(raw);
    if (!saved || (saved.group !== 'all' && !isEndingGroup(saved.group)) || !['all', 'due'].includes(saved.scope) || !Number.isFinite(saved.started)
      || now - saved.started > 7 * 86_400_000 || saved.started > now + 60000
      || !Array.isArray(saved.ids) || !saved.ids.length || saved.ids.length > endingRoundSize || new Set(saved.ids).size !== saved.ids.length
      || !Array.isArray(saved.events) || saved.events.length > saved.ids.length * 2 || new Set(saved.events).size !== saved.events.length) return null;
    if (saved.ids.some(id => !endingCardMap.has(id) || (saved.group !== 'all' && endingCardMap.get(id)?.group !== saved.group))) return null;
    let round = startCardsRound(saved.ids);
    const outcomes: CardRoundOutcome[] = [];
    const byId = new Map(history.map(event => [event.id, event]));
    for (const id of saved.events) {
      const event = byId.get(id);
      if (!event || event.type !== 'endingReview' || !Number.isFinite(Date.parse(event.at)) || Date.parse(event.at) < saved.started) return null;
      const cardId = round.pending[0];
      const result = event.payload.result as Grade | undefined;
      if (!cardId || event.payload.cardId !== cardId || typeof result?.correct !== 'boolean') return null;
      outcomes.push(endingRoundOutcome(cardId, result, event.payload.assisted === true, event.at));
      round = rateCard(round, result.correct);
    }
    return {saved, round, outcomes};
  } catch { return null; }
}
