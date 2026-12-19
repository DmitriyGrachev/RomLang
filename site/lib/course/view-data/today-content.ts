import * as contentClient from '../content-client.ts';
import { isOptionalChapter } from '../learner-path.ts';
import { courseContinuation } from '../next-action.ts';
import { readingPlace } from '../reading-place.ts';
import { resumableStudySession } from '../study-navigation.ts';
import { readStoredStudySessionCandidate, restoreStudySession, studySessionStorageKey, type StudySessionState } from '../study-session-core.ts';
import type { Snapshot } from '../types.ts';
import { loadProjectedReviewQueue } from './review.ts';

type Client = Pick<typeof contentClient, 'loadIndex' | 'loadToday' | 'loadChapter' | 'onContentUpdated' | 'currentContentHash'>;
type Chapter = Awaited<ReturnType<Client['loadChapter']>>['chapter'];
type SessionMemory = {
  read(): StudySessionState | null;
  // ActiveStudySession.remember assigns directly to its nullable slot.
  remember(value: StudySessionState | null): void;
};
type Request = {
  snapshot: Snapshot;
  accountScope: string | null;
  sessionMemory: SessionMemory | null;
  storage: (Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>) | null;
};

// A stored round that the current content rejects must not come back through another screen
// (CourseApp and LearningSession re-read the same key). Compare first, so a round saved while
// Today was loading is kept.
function discardRejectedStoredSession(storage: NonNullable<Request['storage']>, accountScope: string | null, raw: string) {
  const key = studySessionStorageKey(accountScope);
  try {
    if (key && storage.removeItem && storage.getItem(key) === raw) storage.removeItem(key);
  } catch {
    // Storage may be blocked; Today still ignores the rejected round.
  }
}

function matchesSessionContent(session: StudySessionState, chapters: readonly Chapter[]) {
  const byId = new Map(chapters.map(chapter => [chapter.id, chapter]));
  const exercises = session.items.map(({ chapterId, exerciseId }) =>
    byId.get(chapterId)?.exercises.find(exercise => exercise.id === exerciseId));
  if (exercises.some(exercise => !exercise)) return false;

  // Match the persisted study session contentKey for guest and pending in-memory rounds.
  const text = JSON.stringify(session.items.map(({ chapterId }, i) => [chapterId, exercises[i]]));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return session.contentKey === (hash >>> 0).toString(16);
}

type Projection = Awaited<ReturnType<Client['loadToday']>>;

export function requiredProjection(projection: Projection): Projection {
  const chapters = projection.chapters.filter(chapter => !isOptionalChapter(chapter.id));
  const sections = projection.sections.map(section => ({
    ...section, chapterIds: section.chapterIds.filter(id => !isOptionalChapter(id)),
  })).filter(section => section.chapterIds.length);
  return { ...projection, chapters, sections };
}

export async function loadTodayContent(
  { snapshot, accountScope, sessionMemory, storage }: Request,
  client: Client = contentClient,
  isCurrent = () => true,
) {
  const { study: history, preferences } = snapshot;
  const index = await client.loadIndex();
  const projection = requiredProjection(await client.loadToday());
  const sameRevision = () => isCurrent() && client.currentContentHash() === index.contentHash;
  if (!sameRevision()) return;

  let session = resumableStudySession(sessionMemory?.read() ?? null, accountScope);
  // Keep the entire optional or mixed round intact for manual resumption on the Path.
  if (session?.items.some(item => isOptionalChapter(item.chapterId))) session = null;
  const chapterBundles = new Map<string, Awaited<ReturnType<Client['loadChapter']>>>();
  const known = new Set(projection.chapters.map(chapter => chapter.id));
  async function loadSessionChapters(ids: readonly string[]) {
    return Promise.all(ids.map(async id => {
      const bundle = await client.loadChapter(id);
      chapterBundles.set(id, bundle);
      return bundle.chapter;
    }));
  }

  if (session) {
    const ids = [...new Set(session.items.map(item => item.chapterId))];
    const chapters = ids.every(id => known.has(id)) ? await loadSessionChapters(ids) : [];
    if (!sameRevision()) return;
    if (!matchesSessionContent(session, chapters)) {
      if (sessionMemory?.read() === session) sessionMemory.remember(null);
      session = null;
    }
  }
  if (!session && storage) {
    const candidate = readStoredStudySessionCandidate(storage, accountScope);
    if (candidate && candidate.chapterIds.every(id => known.has(id))) {
      const chapters = await loadSessionChapters(candidate.chapterIds);
      if (!sameRevision()) return;
      const archive = new Map([...chapterBundles].flatMap(([id, bundle]) => bundle.editions ? [[id, bundle.editions] as const] : []));
      const restored = restoreStudySession(candidate.raw, accountScope, history, { chapters, archive });
      if (!restored) discardRejectedStoredSession(storage, accountScope, candidate.raw);
      session = resumableStudySession(restored, accountScope);
    }
  }

  const bookmark = readingPlace(storage, accountScope);
  const continuation = courseContinuation({ study: history, accountScope, session, bookmark, preferences }, projection);
  const chapter = continuation?.chapter;
  const readChapter = async (id: string) => chapterBundles.get(id) ?? client.loadChapter(id);
  async function loadExample() {
    if (chapter && !chapter.examples?.[0]) return (await readChapter(chapter.id)).chapter.examples[0];
    return chapter?.examples?.[0];
  }
  const [example, review] = await Promise.all([
    loadExample(),
    loadProjectedReviewQueue({ projection, index, snapshot, now: Date.now(), accountScope }, readChapter)
      .then(({ data }) => data, () => null),
  ]);
  if (!sameRevision()) return;

  return {
    index, projection, continuation, example, review,
    savedSession: !!session,
    bookmarked: !!chapter && bookmark?.chapterId === chapter.id,
  };
}

export type TodayContent = NonNullable<Awaited<ReturnType<typeof loadTodayContent>>>;
/** The current chapter first, then the one before it in course order. */
export function vocabularySourceIds(projection: Pick<TodayContent['projection'], 'chapters'>, chapterId: string) {
  const chapters = projection.chapters.filter(item => !isOptionalChapter(item.id)).toSorted((a, b) => a.order - b.order);
  const position = chapters.findIndex(chapter => chapter.id === chapterId);
  if (position < 0) return [];
  return [chapterId, ...(position > 0 ? [chapters[position - 1].id] : [])];
}

/**
 * Vocabulary for the "words of the day" chips: the first chapter in `ids` that has any.
 * Reading it creates no journal event. Failures yield an empty list, never an error.
 */
export async function loadVocabulary(ids: readonly string[], client: Pick<Client, 'loadChapter'> = contentClient) {
  for (const id of ids) {
    try {
      const { chapter } = await client.loadChapter(id);
      if (chapter.vocabulary?.length) return chapter.vocabulary;
    } catch {
      // The chips are decoration; Today works without them.
    }
  }
  return [];
}

export type TodayLoadResult = { content: TodayContent; retryReview?: () => void } | { error: unknown };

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
      content => {
        if (!isCurrent() || !content) return;
        if (content.review) {
          publish({ content });
          return;
        }

        const { projection, index } = content;
        const { snapshot, accountScope } = request;
        let retrying = false;
        const retryReview = async () => {
          if (!isCurrent() || retrying) return;
          retrying = true;
          try {
            const { data: review } = await loadProjectedReviewQueue(
              { projection, index, snapshot, now: Date.now(), accountScope }, client.loadChapter,
            );
            if (isCurrent() && index.contentHash === client.currentContentHash()) {
              publish({ content: { ...content, review } });
            }
          } catch {
            // Keep the retry action available while the queue is unavailable.
          } finally {
            retrying = false;
          }
        };
        publish({ content, retryReview });
      },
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
