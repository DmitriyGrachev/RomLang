import * as contentClient from './content-client.ts';
import { ContentLoadError, type ContentIndex } from './content-client.ts';
import type { DeepChapter } from './deep-types.ts';
import type { EndingCard, EndingGroup } from './ending-cards.ts';
import { requestedExamProfileVersion } from './exam-engine.ts';
import type { ExamPaper, ExamProfile } from './exam-types.ts';
import { validateEvent, type Catalog } from './record-engine.ts';
import type { ExerciseItem, LearningEvent, Level, Mission, Snapshot, WordRecallItem } from './types.ts';
import { writingCriteriaSchema, type WritingCriteriaSchema } from './writing.ts';

type ContentClient = ReturnType<typeof contentClient.createContentClient>;
type Fragment = [group: 'dict', id: Level] | [group: 'endings', id: EndingGroup] |
  [group: 'deep' | 'lesson' | 'academy' | 'life' | 'exam', id: string];
type OwnerGroup = keyof ContentIndex['fragmentOwners'];
const references = [
  'chapterId', 'exerciseId', 'objectiveId', 'familyId', 'targetId', 'key', 'lessonId', 'taskId',
  'missionId', 'wordId', 'cardId', 'sessionId', 'paperId', 'paperVersion', 'itemId', 'blockId', 'part',
] as const;
const studyReferences = [...references, 'mode', 'skill', 'prompt'] as const;

function lookup<T>(owners: Record<string, T>, id: unknown): T | undefined {
  return typeof id === 'string' && Object.hasOwn(owners, id) ? owners[id] : undefined;
}

export class FragmentNotLoaded extends Error {
  readonly id: string;

  constructor(id: string) {
    super(`Content fragment not loaded: ${id}. Await preloadForEvents before replay or validation.`);
    this.name = 'FragmentNotLoaded';
    this.id = id;
  }
}

export class ContentVersionBehind extends Error {
  readonly id: string;

  constructor(id: string, cause?: unknown) {
    super(`Content ID unavailable in the current version: ${id}`, { cause });
    this.name = 'ContentVersionBehind';
    this.id = id;
  }
}

export class ContentVersionChanged extends Error {
  constructor() {
    super('Content updated. Recreate the LazyCatalog and replay the history before processing pending events.');
    this.name = 'ContentVersionChanged';
  }
}

class FragmentMap<T> extends Map<string, T> {
  private readonly requiresLoad: (id: string) => boolean;

  constructor(requiresLoad: (id: string) => boolean) {
    super();
    this.requiresLoad = requiresLoad;
  }

  override has(id: string): boolean {
    if (super.has(id)) return true;
    if (this.requiresLoad(id)) throw new FragmentNotLoaded(id);
    return false;
  }

  override get(id: string): T | undefined {
    return this.has(id) ? super.get(id) : undefined;
  }
}

export class LazyCatalog implements Catalog {
  readonly studyChapters = new FragmentMap<DeepChapter>(id =>
    !this.index || (this.chapterIds.has(id) && !this.loaded.has(`deep/${id}`)));
  readonly exercises = this.ownedMap<ExerciseItem>('exerciseBundles');
  readonly lessonIds = new Set<string>();
  readonly wordIds = new Set<string>();
  readonly missions = this.ownedMap<Mission>('missions');
  readonly lessonExercises = new Map<string, string[]>();
  readonly productionCriteria = new Map<string, number>();
  readonly wordRecall = this.ownedMap<WordRecallItem>('words');
  readonly writingTasks = this.ownedMap<WritingCriteriaSchema>('writing');
  readonly checkpointIds = new Set<string>();
  readonly endingCards = this.ownedMap<EndingCard>('endings');
  readonly examPapers = new FragmentMap<ExamPaper>(id => {
    const paperId = id.split('@')[0];
    return !this.index || (this.examIds.has(paperId) && !this.loaded.has(`exam/${paperId}`));
  });
  readonly examProfiles = new Map<string, ExamProfile>();
  examProfile?: ExamProfile;
  readonly transferPrompt = (id: string) => this.transferPrompts.get(id);

  private readonly client: ContentClient;
  private readonly transferPrompts = new Map<string, string>();
  private readonly hydrated = new Map<string, Promise<void>>();
  private readonly loaded = new Set<string>();
  private readonly removeFragment = new Map<string, () => void>();
  private index?: ContentIndex;
  private replayed = false;
  private readonly chapterIds = new Set<string>();
  private readonly examIds = new Set<string>();

  constructor(client: ContentClient = contentClient) {
    this.client = client;
  }

  private ownedMap<T>(group: OwnerGroup) {
    return new FragmentMap<T>(id => {
      if (!this.index) return true;
      const fragment = this.fragmentOwner(group, id);
      return !!fragment && !this.loaded.has(fragment.join('/'));
    });
  }

  private fragmentOwner(group: OwnerGroup, id: unknown): Fragment | undefined {
    const owners = this.index!.fragmentOwners;
    switch (group) {
      case 'exerciseBundles':
      case 'writing':
        return lookup(owners[group], id);
      case 'words': {
        const level = lookup(owners.words, id);
        if (level) return ['dict', level];
        break;
      }
      case 'endings': {
        const ending = lookup(owners.endings, id);
        if (ending) return ['endings', ending];
        break;
      }
      case 'missions': {
        const lesson = lookup(owners.missions, id);
        if (lesson) return ['lesson', lesson];
        break;
      }
    }
  }

  readonly assertPreloaded = (events: readonly LearningEvent[]): void => {
    this.assertCurrentVersion();
    if (!this.index) throw new FragmentNotLoaded('index');
    for (const event of events) {
      const fragment = this.dependencyForEvent(event);
      if (fragment && !this.loaded.has(fragment.join('/'))) {
        throw new FragmentNotLoaded(fragment.join('/'));
      }
    }
  };

  readonly contentError = (id: string, message: string): Error =>
    new ContentVersionBehind(id, new Error(message));

  readonly assertReplayable = (event: LearningEvent, state: Snapshot): void => {
    let checked: LearningEvent;
    try {
      checked = validateEvent(event, this, state, true);
    } catch (error) {
      if (error instanceof ContentVersionBehind || error instanceof ContentVersionChanged || error instanceof FragmentNotLoaded) {
        throw error;
      }
      throw new ContentVersionBehind(event.id, error);
    }
    const stored = event.payload;
    const current = checked.payload;
    const fields = event.type === 'study' ? studyReferences : references;
    for (const field of fields) {
      if (stored[field] !== current[field]) {
        throw new ContentVersionBehind(String(stored.objectiveId ?? stored[field] ?? event.id));
      }
    }
    if (event.type === 'study') {
      if ((stored.practiceRevision ?? 1) !== (current.practiceRevision ?? 1) ||
          (stored.scenario ?? 'main') !== (current.scenario ?? 'main')) {
        throw new ContentVersionBehind(String(stored.objectiveId ?? stored.exerciseId ?? event.id));
      }
    }
    if (event.type === 'exam' && stored.action === 'start') {
      const paper = stored.paper as ExamPaper | undefined;
      const profile = stored.profile as ExamProfile | undefined;
      if (paper?.id !== current.paperId || paper?.version !== current.paperVersion ||
          profile?.version !== current.profileVersion || requestedExamProfileVersion(stored) !== current.profileVersion) {
        throw new ContentVersionBehind(String(stored.paperId));
      }
    }
    this.replayed = true;
  };

  // Bulk preloading fetches dependencies. The accumulator checks each event against its replay position.
  async preloadForEvents(events: readonly LearningEvent[]): Promise<void> {
    await this.withContentRetry(events, () => this.assertPreloaded(events));
  }

  // Use the async entry points when the caller can retry against refreshed content.
  async validatePending(event: LearningEvent, state: Snapshot): Promise<LearningEvent> {
    return this.withContentRetry([event], () => validateEvent(event, this, state), true);
  }

  async appendStored(event: LearningEvent, accumulator: { append(event: LearningEvent): void }): Promise<void> {
    await this.withContentRetry([event], () => accumulator.append(event), true);
  }

  private async withContentRetry<T>(
    events: readonly LearningEvent[], operation: () => T, reloadFragment = false,
  ): Promise<T> {
    if (!this.index) {
      const index = await this.client.loadIndex();
      if (!this.index) this.installIndex(index);
    }
    this.assertCurrentVersion();
    const version = this.index!.contentHash;
    const run = async (reload: boolean) => {
      await this.loadForEvents(events, reload);
      this.assertCurrentVersion();
      return operation();
    };
    const contentFailure = (error: unknown) => error instanceof ContentVersionBehind ||
      error instanceof FragmentNotLoaded || (error instanceof ContentLoadError && error.kind === 'missing');

    try {
      return await run(false);
    } catch (error) {
      if (!contentFailure(error)) throw error;
    }
    const refreshed = await this.client.revalidateIndex(version);
    if (refreshed.contentHash !== this.client.currentContentHash()) throw new ContentVersionChanged();
    if (refreshed.contentHash !== this.index!.contentHash) {
      if (this.loaded.size || this.hydrated.size || this.replayed) throw new ContentVersionChanged();
      this.installIndex(refreshed);
    }
    try {
      return await run(reloadFragment && refreshed.contentHash === version);
    } catch (error) {
      if (error instanceof FragmentNotLoaded) throw new ContentVersionBehind(error.id, error);
      if (error instanceof ContentLoadError && error.kind === 'missing') throw new ContentVersionBehind(error.path, error);
      throw error;
    }
  }

  private async loadForEvents(events: readonly LearningEvent[], reload: boolean): Promise<void> {
    const required = new Map<string, Fragment>();
    for (const event of events) {
      const fragment = this.dependencyForEvent(event);
      if (fragment) required.set(fragment.join('/'), fragment);
    }
    await Promise.all([...required].map(([key, fragment]) => {
      const existing = this.hydrated.get(key);
      if (existing) return existing;
      if (!reload && this.loaded.has(key)) return;
      const pending = this.hydrate(this.index!, fragment, reload).then(() => {
        this.loaded.add(key);
      }).finally(() => {
        this.hydrated.delete(key);
      });
      this.hydrated.set(key, pending);
      return pending;
    }));
  }

  private assertCurrentVersion(): void {
    if (this.index && this.index.contentHash !== this.client.currentContentHash()) {
      throw new ContentVersionChanged();
    }
  }

  private installIndex(index: ContentIndex) {
    this.lessonIds.clear();
    this.chapterIds.clear();
    this.examIds.clear();
    this.wordIds.clear();
    this.checkpointIds.clear();
    this.lessonExercises.clear();
    this.productionCriteria.clear();
    for (const { id } of [...index.lessons, ...index.academy]) this.lessonIds.add(id);
    for (const { id } of index.deep) this.chapterIds.add(id);
    for (const { id } of index.exams) this.examIds.add(id);
    for (const id of index.wordIds) this.wordIds.add(id);
    for (const id of index.checkpointIds) this.checkpointIds.add(id);
    for (const [id, ids] of Object.entries(index.lessonExercises)) this.lessonExercises.set(id, ids);
    for (const [id, count] of Object.entries(index.productionCriteria)) this.productionCriteria.set(id, count);
    this.examProfile = index.examProfile;
    this.index = index;
  }

  private dependencyForEvent(event: LearningEvent): Fragment | undefined {
    const p = event?.payload;
    if (!p) return;
    switch (event.type) {
      case 'study':
        if (typeof p.chapterId === 'string' && this.chapterIds.has(p.chapterId)) return ['deep', p.chapterId];
        break;
      case 'attempt':
      case 'report':
        return this.fragmentOwner('exerciseBundles', p.exerciseId);
      case 'assist':
      case 'draft':
        return this.fragmentOwner('exerciseBundles', p.key);
      case 'writing':
        return this.fragmentOwner('writing', p.taskId);
      case 'mission':
      case 'realLife':
        return this.fragmentOwner('missions', p.missionId);
      case 'wordReview':
        if (p.mode === 'recall') return this.fragmentOwner('words', p.wordId);
        break;
      case 'endingReview':
        return this.fragmentOwner('endings', p.cardId);
      case 'exam':
        if (p.action === 'start' && typeof p.paperId === 'string' && this.examIds.has(p.paperId)) {
          return ['exam', p.paperId];
        }
        break;
    }
  }

  private async hydrate(index: ContentIndex, [group, id]: Fragment, reload: boolean) {
    const key = `${group}/${id}`;
    const inserts: (() => void)[] = [];
    const removals: (() => void)[] = [];
    const set = <T>(map: Map<string, T>, id: string, item: T) => {
      inserts.push(() => map.set(id, item));
      removals.push(() => { if (map.get(id) === item) map.delete(id); });
    };
    const indexItems = <T extends { id: string }>(map: Map<string, T>, items: T[]) => {
      for (const item of items) set(map, item.id, item);
    };
    const load = <G extends Fragment[0]>(group: G) => this.client.loadFragment(index, group, id, reload);
    switch (group) {
      case 'deep': {
        const { chapter, coverage } = await load(group);
        for (const [objectiveId, link] of Object.entries(coverage)) {
          if (link.transferPrompt) set(this.transferPrompts, objectiveId, link.transferPrompt);
        }
        set(this.studyChapters, chapter.id, chapter);
        break;
      }
      case 'lesson': {
        const bundle = await load(group);
        indexItems(this.exercises, bundle.lesson.exercises);
        if (bundle.checkpoint) {
          indexItems(this.missions, bundle.missions.map(({ mission }) => mission));
        } else if (bundle.practice) {
          indexItems(this.exercises, bundle.practice.exercises);
        }
        break;
      }
      case 'academy': {
        const { unit, workshops } = await load(group);
        indexItems(this.exercises, unit.exercises);
        indexItems(this.exercises, unit.checkpoint);
        for (const reading of unit.readings) indexItems(this.exercises, reading.questions);
        for (const task of [unit.writing, ...workshops]) {
          set(this.writingTasks, task.id, writingCriteriaSchema(task));
        }
        break;
      }
      case 'life':
        indexItems(this.exercises, (await load(group)).exercises);
        break;
      case 'dict':
        for (const item of (await load(group)).recall) set(this.wordRecall, item.wordId, item);
        break;
      case 'endings':
        indexItems(this.endingCards, await load(group));
        break;
      case 'exam': {
        const bundle = await load(group);
        if (bundle.legacy) {
          indexItems(this.exercises, bundle.legacy.grammar);
          for (const reading of bundle.legacy.reading) indexItems(this.exercises, reading.questions);
          for (const task of bundle.legacy.writing) set(this.writingTasks, task.id, writingCriteriaSchema(task));
        } else {
          for (const paper of bundle.editions) set(this.examPapers, `${paper.id}@${paper.version}`, paper);
          for (const [version, profile] of Object.entries(bundle.profiles)) set(this.examProfiles, version, profile);
        }
        break;
      }
    }
    this.assertCurrentVersion();
    this.removeFragment.get(key)?.();
    for (const insert of inserts) insert();
    this.removeFragment.set(key, () => {
      for (const remove of removals) remove();
    });
  }
}
