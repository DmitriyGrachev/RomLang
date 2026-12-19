import { restoreBankRound, startBankRound } from '../../lib/course/life.ts';
import type { Snapshot } from '../../lib/course/types.ts';

// A repeat round may have fewer answers than the learner's full history.
export function lifeStart(bankId: string, ids: string[], snapshot: Snapshot, stored: string | null) {
  const round = restoreBankRound(stored, bankId, ids, snapshot)
    ?? startBankRound(bankId, ids, snapshot, true);
  const answered = ids.filter(id => (snapshot.attempts[id]?.length ?? 0) > round.baseline[id]).length;
  return {
    round,
    answered,
    label: round.finished ? 'Посмотреть итог' : answered ? 'Продолжить' : 'Начать задания',
  };
}
export function readStored(key:string){try{return sessionStorage.getItem(key)}catch{return null}}
export function saveStored(key:string,value:string){try{sessionStorage.setItem(key,value)}catch{/* History-based resume remains available when storage is blocked. */}}
