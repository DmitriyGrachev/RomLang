import * as contentClient from '../content-client.ts';
import { courseContinuation } from '../next-action.ts';
import { readingPlace } from '../reading-place.ts';
import { resumableStudySession } from '../study-navigation.ts';
import { readStoredStudySessionCandidate, restoreStudySession, type StudySessionState } from '../study-session-core.ts';
import type { Snapshot } from '../types.ts';

type Client = Pick<typeof contentClient, 'loadIndex' | 'loadToday' | 'loadChapter' | 'onContentUpdated' | 'currentContentHash'>;
type Request = {
  history: Snapshot['study'];
  preferences: Pick<Snapshot['preferences'], 'dailyTarget'>;
  accountScope: string | null;
  memory: StudySessionState | null;
  storage: Pick<Storage, 'getItem' | 'setItem'> | null;
};

export async function loadTodayContent(
  { history, preferences, accountScope, memory, storage }: Request,
  client: Client = contentClient,
  isCurrent = () => true,
) {
  const index = await client.loadIndex();
  const projection = await client.loadToday();
  const sameRevision = () => isCurrent() && client.currentContentHash() === index.contentHash;
  if (!sameRevision()) return;

  let session = resumableStudySession(memory, accountScope);
  const chapterBundles = new Map<string, Awaited<ReturnType<Client['loadChapter']>>>();
  if (!session && storage) {
    const candidate = readStoredStudySessionCandidate(storage, accountScope);
    const known = new Set(projection.chapters.map(chapter => chapter.id));
    if (candidate && candidate.chapterIds.every(id => known.has(id))) {
      // The stored content key includes the complete exercise for every selected item.
      const chapters = await Promise.all(candidate.chapterIds.map(async id => {
        const bundle = await client.loadChapter(id);
        chapterBundles.set(id, bundle);
        return bundle.chapter;
      }));
      if (!sameRevision()) return;
      session = resumableStudySession(restoreStudySession(candidate.raw, accountScope, history, { chapters }), accountScope);
    }
  }

  const bookmark = readingPlace(storage, accountScope);
  const continuation = courseContinuation({ study: history, accountScope, session, bookmark, preferences }, projection);
  const chapter = continuation?.chapter;
  let example = chapter?.examples?.[0];
  if (chapter && !example) {
    const bundle = chapterBundles.get(chapter.id) ?? await client.loadChapter(chapter.id);
    example = bundle.chapter.examples[0];
  }
  if (!sameRevision()) return;

  return {
    index, projection, continuation, example,
    savedSession: !!session,
    bookmarked: !!chapter && bookmark?.chapterId === chapter.id,
  };
}

export type TodayContent = NonNullable<Awaited<ReturnType<typeof loadTodayContent>>>;
export type TodayLoadResult = { content: TodayContent } | { error: unknown };

export function subscribeTodayContent(
  request: Request,
  publish: (result: TodayLoadResult | undefined) => void,
  client: Client = contentClient,
) {
  let generation = 0;
  function refresh() {
    const token = ++generation;
    const isCurrent = () => token === generation;
    void loadTodayContent(request, client, isCurrent).then(
      content => { if (isCurrent() && content) publish({ content }); },
      error => { if (isCurrent()) publish({ error }); },
    );
  }
  const unsubscribe = client.onContentUpdated(() => {
    publish(undefined);
    refresh();
  });
  refresh();
  return () => {
    generation++;
    unsubscribe();
  };
}
