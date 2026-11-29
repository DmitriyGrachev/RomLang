import type {LearningEvent} from './types.ts';
import {REPLAY_SEMANTICS_VERSION} from './version.ts';

export class AccountScopeError extends Error{
 readonly status=409;
 readonly code='ACCOUNT_CHANGED';
 constructor(){super('Аккаунт изменился. Перезагрузи страницу перед продолжением.');this.name='AccountScopeError'}
}
export async function learningAccountScope(userId:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('romana-learning-account-v1:'+userId));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export function assertLearningAccountScope(expected:unknown,actual:string){if(expected!==actual)throw new AccountScopeError()}

export function learningStateETag(revision: number, courseVersion: string, accountScope: string) {
  return `"r${revision}-${courseVersion}-${accountScope}-replay${REPLAY_SEMANTICS_VERSION}"`;
}

export function assertLearningPostAccountScope(
  isV2: boolean, expected: unknown, actual: string, events: LearningEvent[],
) {
  if (isV2 || expected !== undefined ||
      events.some(event => event?.type === 'study' || event?.type === 'exam' || event?.type === 'endingReview')) {
    assertLearningAccountScope(expected, actual);
  }
}
