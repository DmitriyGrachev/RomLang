import {NextResponse} from 'next/server';
import {getChatGPTUser} from '../../chatgpt-auth';
import {createD1LearningStore} from '../../../db/learning-store';
import {catalog,courseVersion} from '../../../lib/course/data';
import {createAccumulator} from '../../../lib/course/records';
import {readBoundedBody,BodyLimitError} from '../../../lib/course/request-body';
import {learningAccountScope,assertLearningPostAccountScope,learningStateETag,AccountScopeError} from '../../../lib/course/account-scope';
import {getStateV2,postEventsV2} from '../../../lib/course/learning-sync-v2';
import {foldLearningJournal, LearningBusyError, type LearningStore} from '../../../lib/course/learning-store';
export const dynamic='force-dynamic';
const noCache={'Cache-Control':'private, no-store'};
async function readSnapshot(store: LearningStore, userId: string) {
  const {state} = await foldLearningJournal(store, userId, () => createAccumulator(catalog),
    (accumulator, {event}) => accumulator.append(event),
  );
  return state.snapshot;
}
export async function GET(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return NextResponse.json({error: 'Войдите через ChatGPT, чтобы сохранять прогресс.'}, {status: 401, headers: noCache});
  try {
    const accountScope = await learningAccountScope(user.userId);
    if (new URL(request.url).searchParams.get('v') === '2') {
      const store = createD1LearningStore();
      const tags = request.headers.get('if-none-match')?.split(',').map(tag => tag.trim());
      if (tags?.length) {
        const etag = learningStateETag(await store.count(user.userId), courseVersion, accountScope);
        if (tags.some(tag => tag === '*' || tag === etag || tag === `W/${etag}`)) {
          return new Response(null, {status: 304, headers: {...noCache, ETag: etag}});
        }
      }
      const {revision, envelope} = await getStateV2(store, user.userId, catalog);
      const headers = {...noCache, ETag: learningStateETag(revision, courseVersion, accountScope)};
      return NextResponse.json({courseVersion, accountScope, revision, envelope}, {headers});
    }
    return NextResponse.json({courseVersion, accountScope, snapshot: await readSnapshot(createD1LearningStore(), user.userId)}, {headers: noCache});
  } catch {
    return NextResponse.json({error: 'Не удалось загрузить прогресс. Попробуйте ещё раз.'}, {status: 503, headers: noCache});
  }
}
export async function POST(request:Request){
 const user=await getChatGPTUser();if(!user)return NextResponse.json({error:'Войдите через ChatGPT, чтобы сохранять прогресс.'},{status:401,headers:noCache});
 const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return NextResponse.json({error:'Неверный источник запроса'},{status:403});
 try{
 const raw=new TextDecoder().decode(await readBoundedBody(request,6_000_000));
 const body=JSON.parse(raw);if(!Array.isArray(body.events)||body.events.length<1||body.events.length>100)throw new Error('Ожидается список событий');
 const accountScope=await learningAccountScope(user.userId);
 const isV2 = new URL(request.url).searchParams.get('v') === '2';
 // Legacy clients may keep their older event protocol; all new clients and new event families bind writes to their verified account.
 assertLearningPostAccountScope(isV2, body.expectedAccountScope, accountScope, body.events);
 // In both versions, a validation error on a new event rejects the entire batch with HTTP 400.
 if (isV2) {
   if (!Number.isSafeInteger(body.baseRevision) || body.baseRevision < 0) {
     throw new Error('Некорректная ревизия прогресса');
   }
   const result = await postEventsV2(createD1LearningStore(), user.userId, catalog, body, new Date().toISOString());
   return NextResponse.json({courseVersion, accountScope, ...result}, {headers: noCache});
 }
 const store = createD1LearningStore();
 await postEventsV2(store, user.userId, catalog, {baseRevision: 0, events: body.events}, new Date().toISOString());
 return NextResponse.json({courseVersion,accountScope,snapshot:await readSnapshot(store, user.userId)},{headers:noCache});
 }catch(e){const conflict=e instanceof AccountScopeError||e instanceof LearningBusyError;return NextResponse.json({error:e instanceof Error?e.message:'Не удалось сохранить прогресс',...(conflict?{code:e.code}:{})},{status:e instanceof BodyLimitError?413:conflict?409:400,headers:noCache})}
}
