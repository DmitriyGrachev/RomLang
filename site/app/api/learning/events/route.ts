import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {eventsByIds, EVENT_IDS_LIMIT} from '../../../../lib/course/learning-io';
import {createD1Store, learningReadAccountMismatch, noCache, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return signInRequired();
  const mismatch = await learningReadAccountMismatch(request, user.userId);
  if (mismatch) return mismatch;
  const ids = new URL(request.url).searchParams.get('ids')?.split(',') ?? [];
  if (!ids.length || ids.length > EVENT_IDS_LIMIT || ids.some(id => !/^[a-zA-Z0-9_.:-]{1,100}$/.test(id))) {
    return NextResponse.json({error: 'Некорректный список ID событий'}, {status: 400, headers: noCache});
  }
  try {
    const events = await eventsByIds(createD1Store(), user.userId, ids);
    return NextResponse.json({events}, {headers: noCache});
  } catch {
    return NextResponse.json({error: 'Не удалось загрузить события. Попробуйте ещё раз.'}, {status: 503, headers: noCache});
  }
}
