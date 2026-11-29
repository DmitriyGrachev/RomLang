import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {assertLearningAccountScope, AccountScopeError, learningAccountScope} from '../../../../lib/course/account-scope';
import {catalog} from '../../../../lib/course/data';
import {importEvents, IMPORT_EVENTS_LIMIT} from '../../../../lib/course/learning-io';
import {LearningBusyError} from '../../../../lib/course/learning-store';
import {readBoundedBody, BodyLimitError} from '../../../../lib/course/request-body';
import type {LearningEvent} from '../../../../lib/course/types';
import {createD1Store, noCache, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return signInRequired();
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) {
    return NextResponse.json({error: 'Неверный источник запроса'}, {status: 403, headers: noCache});
  }

  try {
    const raw = new TextDecoder().decode(await readBoundedBody(request, 6_000_000));
    const body = JSON.parse(raw);
    if (!Array.isArray(body?.events) || body.events.length > IMPORT_EVENTS_LIMIT) {
      throw new Error('Ожидается список из не более 5000 событий');
    }
    const accountScope = await learningAccountScope(user.userId);
    if (body.expectedAccountScope !== undefined ||
        body.events.some((event: LearningEvent) => event?.type === 'study' || event?.type === 'exam' || event?.type === 'endingReview')) {
      assertLearningAccountScope(body.expectedAccountScope, accountScope);
    }
    const result = await importEvents(createD1Store(), user.userId, catalog, body.events, new Date().toISOString());
    return NextResponse.json(result, {headers: noCache});
  } catch (error) {
    const conflict = error instanceof AccountScopeError || error instanceof LearningBusyError;
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Не удалось сохранить прогресс',
      ...(conflict ? {code: error.code} : {}),
    }, {
      status: error instanceof BodyLimitError ? 413 : conflict ? 409 : 400,
      headers: noCache,
    });
  }
}
