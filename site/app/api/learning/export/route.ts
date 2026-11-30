import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../../chatgpt-auth';
import {InvalidRequestError} from '../../../../lib/course/learning-errors';
import {exportPage, EXPORT_PAGE_LIMIT} from '../../../../lib/course/learning-io';
import type {OrderKey} from '../../../../lib/course/learning-state';
import {assertLearningReadAccountScope, createD1Store, learningErrorResponse, noCache, signInRequired} from '../io-route';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await getChatGPTUser();
    if (!user) return signInRequired();
    await assertLearningReadAccountScope(request, user.userId);
    const params = new URL(request.url).searchParams;
    const cursor = params.get('after');
    const limit = Number(params.get('limit') ?? EXPORT_PAGE_LIMIT);
    let after: OrderKey | undefined;
    if (cursor !== null) {
      const parts = cursor.split('|');
      const [at, createdAt, id] = parts;
      if (parts.length !== 3 || !at || !createdAt || !id) {
        throw new InvalidRequestError('Некорректный курсор экспорта');
      }
      after = {at, createdAt, id};
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > EXPORT_PAGE_LIMIT) {
      throw new InvalidRequestError('Некорректный размер страницы экспорта');
    }
    const page = await exportPage(createD1Store(), user.userId, {after, limit});
    return NextResponse.json(page, {headers: noCache});
  } catch (error) {
    return learningErrorResponse(error, 'Не удалось выгрузить прогресс. Попробуйте ещё раз.');
  }
}
