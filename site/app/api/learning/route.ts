import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../chatgpt-auth';
import {serverCatalog} from '../../../lib/course/server-catalog';
import {courseVersion} from '../../../lib/course/version';
import {createAccumulator} from '../../../lib/course/record-engine';
import {InvalidRequestError} from '../../../lib/course/learning-errors';
import {learningAccountScope,assertLearningPostAccountScope,learningStateETag} from '../../../lib/course/account-scope';
import {getStateV2,postEventsV2} from '../../../lib/course/learning-sync-v2';
import {foldLearningJournal, type LearningStore} from '../../../lib/course/learning-store';
import {assertLearningReadAccountScope, createD1Store, learningErrorResponse, noCache, readLearningBody, signInRequired} from './io-route';
export const dynamic='force-dynamic';
async function readSnapshot(store: LearningStore, userId: string) {
  const {state} = await foldLearningJournal(store, userId, () => createAccumulator(serverCatalog()),
    (accumulator, {event}) => accumulator.append(event),
  );
  return state.snapshot;
}
export async function GET(request: Request) {
  try {
    const user = await getChatGPTUser();
    if (!user) return signInRequired();
    const accountScope = await learningAccountScope(user.userId);
    if (new URL(request.url).searchParams.get('v') === '2') {
      await assertLearningReadAccountScope(request, user.userId, accountScope);
      const store = createD1Store();
      const tags = request.headers.get('if-none-match')?.split(',').map(tag => tag.trim());
      if (tags?.length) {
        const etag = learningStateETag(await store.count(user.userId), courseVersion, accountScope);
        if (tags.some(tag => tag === '*' || tag === etag || tag === `W/${etag}`)) {
          return new Response(null, {status: 304, headers: {...noCache, ETag: etag}});
        }
      }
      const {revision, envelope} = await getStateV2(store, user.userId, serverCatalog());
      const headers = {...noCache, ETag: learningStateETag(revision, courseVersion, accountScope)};
      return NextResponse.json({courseVersion, accountScope, revision, envelope}, {headers});
    }
    return NextResponse.json({courseVersion, accountScope, snapshot: await readSnapshot(createD1Store(), user.userId)}, {headers: noCache});
  } catch (error) {
    return learningErrorResponse(error, 'Не удалось загрузить прогресс. Попробуйте ещё раз.');
  }
}
export async function POST(request:Request){
 try{
 const user=await getChatGPTUser();if(!user)return signInRequired();
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:'Неверный источник запроса'},{status:403});
 const body=await readLearningBody(request);if(!Array.isArray(body?.events)||body.events.length<1||body.events.length>100)throw new InvalidRequestError('Ожидается список событий');
 const isV2 = new URL(request.url).searchParams.get('v') === '2';
 if (isV2 && (!Number.isSafeInteger(body.baseRevision) || body.baseRevision < 0)) {
   throw new InvalidRequestError('Некорректная ревизия прогресса');
 }
 const accountScope=await learningAccountScope(user.userId);
 // Legacy clients may keep their older event protocol; all new clients and new event families bind writes to their verified account.
 assertLearningPostAccountScope(isV2, body.expectedAccountScope, accountScope, body.events);
 // In both versions, a validation error on a new event rejects the entire batch with HTTP 400.
 if (isV2) {
   const result = await postEventsV2(createD1Store(), user.userId, serverCatalog(), body, new Date().toISOString());
   return NextResponse.json({courseVersion, accountScope, ...result}, {headers: noCache});
 }
 const store = createD1Store();
 await postEventsV2(store, user.userId, serverCatalog(), {baseRevision: 0, events: body.events}, new Date().toISOString());
 return NextResponse.json({courseVersion,accountScope,snapshot:await readSnapshot(store, user.userId)},{headers:noCache});
 }catch(error){return learningErrorResponse(error,'Не удалось сохранить прогресс. Попробуйте ещё раз.')}
}
