import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {InvalidRequestError} from '../../../../lib/course/learning-errors';
import {eventsByIds, EVENT_IDS_LIMIT} from '../../../../lib/course/learning-io';
import {assertLearningReadAccountScope, createD1Store, learningErrorResponse, noCache, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await getChatGPTUser();
    if (!user) return signInRequired();
    await assertLearningReadAccountScope(request, user.userId);
    const ids = new URL(request.url).searchParams.get('ids')?.split(',') ?? [];
    if (!ids.length || ids.length > EVENT_IDS_LIMIT || ids.some(id => !/^[a-zA-Z0-9_.:-]{1,100}$/.test(id))) {
      throw new InvalidRequestError('Некорректный список ID событий');
    }
    const events = await eventsByIds(createD1Store(), user.userId, ids);
    return NextResponse.json({events}, {headers: noCache});
  } catch (error) {
    return learningErrorResponse(error, 'Не удалось загрузить события. Попробуйте ещё раз.');
  }
}
