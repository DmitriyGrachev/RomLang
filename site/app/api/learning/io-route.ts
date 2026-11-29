import {NextResponse} from 'next/server';
import type {LearningStore} from '../../../lib/course/learning-store';
import {createD1LearningStore} from '../../../db/learning-store';
import {learningAccountScope} from '../../../lib/course/account-scope';

export const noCache = {'Cache-Control': 'private, no-store'};

export function signInRequired() {
  return NextResponse.json({error: 'Войдите через ChatGPT, чтобы сохранять прогресс.'}, {status: 401, headers: noCache});
}

export async function learningReadAccountMismatch(request: Request, userId: string) {
  const expected = request.headers.get('X-Learning-Account-Scope');
  if (expected !== null && expected !== await learningAccountScope(userId)) {
    return NextResponse.json({code: 'ACCOUNT_CHANGED', error: 'Аккаунт изменился.'}, {
      status: 409, headers: noCache,
    });
  }
}

export function createD1Store(): LearningStore {
  return createD1LearningStore();
}
