import {NextResponse} from 'next/server';
import {AccountScopeError} from '../../../lib/course/account-scope';
import {InvalidEventError, InvalidRequestError} from '../../../lib/course/learning-errors';
import {LearningBusyError, type LearningStore} from '../../../lib/course/learning-store';
import {BodyLimitError, readBoundedBody} from '../../../lib/course/request-body';
import {createD1LearningStore} from '../../../db/learning-store';
import {learningAccountScope} from '../../../lib/course/account-scope';

export const noCache = {'Cache-Control': 'private, no-store'};

export function signInRequired() {
  return NextResponse.json({error: 'Войдите через ChatGPT, чтобы сохранять прогресс.'}, {status: 401, headers: noCache});
}

export async function assertLearningReadAccountScope(request: Request, userId: string, accountScope?: string) {
  const expected = request.headers.get('X-Learning-Account-Scope');
  if (expected !== null && expected !== (accountScope ?? await learningAccountScope(userId))) {
    throw new AccountScopeError();
  }
}

export function createD1Store(): LearningStore {
  return createD1LearningStore();
}

export async function readLearningBody(request: Request) {
  const raw = new TextDecoder().decode(await readBoundedBody(request, 6_000_000));
  try {
    return JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new InvalidRequestError('Некорректный JSON запроса');
  }
}

export function learningErrorResponse(error: unknown, unavailable: string) {
  const headers = noCache;
  if (error instanceof InvalidEventError) {
    return NextResponse.json({error: error.message, code: 'invalid_event', eventId: error.eventId}, {status: 400, headers});
  }
  if (error instanceof InvalidRequestError) {
    return NextResponse.json({error: error.message, code: 'invalid_request'}, {status: 400, headers});
  }
  if (error instanceof BodyLimitError) {
    return NextResponse.json({error: error.message}, {status: 413, headers});
  }
  if (error instanceof AccountScopeError || error instanceof LearningBusyError) {
    return NextResponse.json({error: error.message, code: error.code}, {status: 409, headers});
  }
  return NextResponse.json({error: unavailable, code: 'unavailable'}, {status: 503, headers});
}
