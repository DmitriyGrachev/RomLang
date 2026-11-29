import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {exportPage, EXPORT_PAGE_LIMIT} from '../../../../lib/course/learning-io';
import type {OrderKey} from '../../../../lib/course/learning-state';
import {createD1Store, learningReadAccountMismatch, noCache, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return signInRequired();
  const mismatch = await learningReadAccountMismatch(request, user.userId);
  if (mismatch) return mismatch;
  const params = new URL(request.url).searchParams;
  const cursor = params.get('after');
  const limit = Number(params.get('limit') ?? EXPORT_PAGE_LIMIT);
  let after: OrderKey | undefined;
  if (cursor !== null) {
    const parts = cursor.split('|');
    const [at, createdAt, id] = parts;
    if (parts.length !== 3 || !at || !createdAt || !id) {
      return NextResponse.json({error: 'Некорректный курсор экспорта'}, {status: 400, headers: noCache});
    }
    after = {at, createdAt, id};
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > EXPORT_PAGE_LIMIT) {
    return NextResponse.json({error: 'Некорректный размер страницы экспорта'}, {status: 400, headers: noCache});
  }
  try {
    const page = await exportPage(createD1Store(), user.userId, {after, limit});
    return NextResponse.json(page, {headers: noCache});
  } catch {
    return NextResponse.json({error: 'Не удалось выгрузить прогресс. Попробуйте ещё раз.'}, {status: 503, headers: noCache});
  }
}
