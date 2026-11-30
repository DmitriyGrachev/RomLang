import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {assertLearningAccountScope, learningAccountScope} from '../../../../lib/course/account-scope';
import {serverCatalog} from '../../../../lib/course/server-catalog';
import {InvalidRequestError} from '../../../../lib/course/learning-errors';
import {importEvents, IMPORT_EVENTS_LIMIT} from '../../../../lib/course/learning-io';
import {createD1Store, learningErrorResponse, noCache, readLearningBody, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await getChatGPTUser();
    if (!user) return signInRequired();
    const origin = request.headers.get('origin');
    if (origin && origin !== new URL(request.url).origin) {
      return NextResponse.json({error: 'Неверный источник запроса'}, {status: 403, headers: noCache});
    }

    const body = await readLearningBody(request);
    if (!Array.isArray(body?.events) || body.events.length > IMPORT_EVENTS_LIMIT) {
      throw new InvalidRequestError('Ожидается список из не более 5000 событий');
    }
    const accountScope = await learningAccountScope(user.userId);
    assertLearningAccountScope(body.expectedAccountScope, accountScope);
    const result = await importEvents(createD1Store(), user.userId, serverCatalog(), body.events, new Date().toISOString());
    return NextResponse.json(result, {headers: noCache});
  } catch (error) {
    return learningErrorResponse(error, 'Не удалось сохранить прогресс. Попробуйте ещё раз.');
  }
}
