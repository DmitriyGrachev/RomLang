import type {StudyEvidence} from './deep-types.ts';
import {compareContacts} from './retention-schedule.ts';

/** Reconcile the help label after sync without changing the saved receipt. */
export function* listeningHistory(history: readonly StudyEvidence[]) {
  const transcripts = new Set<string>();
  const contacts = history.filter(e => e.action === 'listening' || e.action === 'help').sort(compareContacts);
  for (const event of contacts) {
    if (event.action === 'help') {
      if (event.targetId) transcripts.add(event.targetId + '|' + (event.scriptEdition ?? 1));
      continue;
    }
    const target = event.chapterId + '.listen.' + (event.scenario ?? 'main');
    const assisted = event.explicitHelp === undefined ? event.assisted
      : event.explicitHelp || transcripts.has(target + '|' + (event.scriptEdition ?? 1));
    yield {event, assisted};
  }
}
