import * as contentClient from './content-client.ts';
import { ContentLoadError, type ContentIndex } from './content-client.ts';
import type { DeepChapter } from './deep-types.ts';
import type { EndingCard, EndingGroup } from './ending-cards.ts';
import { requestedExamProfileVersion } from './exam-engine.ts';
import type { ExamPaper, ExamProfile } from './exam-types.ts';
import type { Catalog } from './records.ts';
import { hasStudyHelpTarget } from './study-validation.ts';
import type { ExerciseItem, LearningEvent, Level, Mission, WordRecallItem } from './types.ts';
import { writingCriteriaSchema, type WritingCriteriaSchema } from './writing.ts';

type ContentClient = ReturnType<typeof contentClient.createContentClient>;
type Fragment = [group: 'dict', id: Level] | [group: 'endings', id: EndingGroup] |
  [group: 'deep' | 'lesson' | 'academy' | 'life' | 'exam', id: string];
type Dependency = Fragment | string | undefined;

function lookup<T>(owners: Record<string, T>, id: unknown): T | undefined {
  return typeof id === 'string' && Object.hasOwn(owners, id) ? owners[id] : undefined;
}

function indexItems<T extends { id: string }>(map: Map<string, T>, items: Iterable<T>) {
  for (const item of items) map.set(item.id, item);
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

  constructor(id: string) {
    super(`Content ID unavailable in the current version: ${id}`);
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
    if (this.hasLoaded(id)) return true;
    if (this.requiresLoad(id)) throw new FragmentNotLoaded(id);
    return false;
  }

  override get(id: string): T | undefined {
    return this.has(id) ? super.get(id) : undefined;
  }

  hasLoaded(id: string): boolean {
    return super.has(id);
  }
}

export class LazyCatalog implements Catalog {
  readonly studyChapters = new FragmentMap<DeepChapter>(id => !this.index || this.chapterIds.has(id));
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
  private index?: ContentIndex;
  private readonly chapterIds = new Set<string>();
  private readonly examIds = new Set<string>();

  constructor(client: ContentClient = contentClient) {
    this.client = client;
  }

  private ownedMap<T>(group: keyof ContentIndex['fragmentOwners']) {
    return new FragmentMap<T>(id => !this.index || Object.hasOwn(this.index.fragmentOwners[group], id));
  }

  readonly assertPreloaded = (events: readonly LearningEvent[]): void => {
    this.assertCurrentVersion();
    for (const event of events) {
      if (!this.index) throw new FragmentNotLoaded('index');
      const fragment = this.dependencyForEvent(event);
      if (typeof fragment === 'string') throw new ContentVersionBehind(fragment);
      if (fragment && !this.loaded.has(fragment.join('/'))) {
        throw new FragmentNotLoaded(fragment.join('/'));
      }
    }
  };

  // Await before synchronous validation or replay. Fetch failures propagate so a
  // pending retry does not mistake unavailable content for an unknown event ID.
  async preloadForEvents(events: readonly LearningEvent[]): Promise<void> {
    if (!this.index) {
      const index = await this.client.loadIndex();
      if (!this.index) this.installIndex(index);
    }
    this.assertCurrentVersion();
    const version = this.index!.contentHash;
    const missing = await this.loadForEvents(events);
    if (missing !== undefined) {
      const refreshed = await this.client.revalidateIndex(version);
      if (refreshed.contentHash !== this.client.currentContentHash()) throw new ContentVersionChanged();
      if (refreshed.contentHash === version) throw new ContentVersionBehind(missing);
      if (refreshed.contentHash !== this.index!.contentHash) {
        if (this.hydrated.size) throw new ContentVersionChanged();
        this.installIndex(refreshed);
      }
      const stillMissing = await this.loadForEvents(events);
      if (stillMissing !== undefined) throw new ContentVersionBehind(stillMissing);
    }
    this.assertPreloaded(events);
  }

  private async loadForEvents(events: readonly LearningEvent[]): Promise<string | undefined> {
    const required = new Map<string, Fragment>();
    for (const event of events) {
      const fragment = this.dependencyForEvent(event);
      if (typeof fragment === 'string') return fragment;
      if (fragment) required.set(fragment.join('/'), fragment);
    }
    try {
      await Promise.all([...required].map(([key, fragment]) => {
        const existing = this.hydrated.get(key);
        if (existing) return existing;
        const pending = this.hydrate(this.index!, fragment).then(() => {
          this.loaded.add(key);
        }).catch(error => {
          this.hydrated.delete(key);
          throw error;
        });
        this.hydrated.set(key, pending);
        return pending;
      }));
    } catch (error) {
      if (error instanceof ContentLoadError && error.kind === 'missing') return error.path;
      throw error;
    }
    for (const event of events) {
      const fragment = this.dependencyForEvent(event);
      if (typeof fragment === 'string') return fragment;
    }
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

  private requireItem(fragment: Fragment | undefined, id: string, items: FragmentMap<unknown>): Dependency {
    if (!fragment || (this.loaded.has(fragment.join('/')) && !items.hasLoaded(id))) return id;
    return fragment;
  }

  // A string denotes an unresolved ID. Undefined means the index or event is sufficient.
  private dependencyForEvent(event: LearningEvent): Dependency {
    const p = event?.payload;
    if (!p) return;
    const { fragmentOwners: owners } = this.index!;
    switch (event.type) {
      case 'study': {
        if (typeof p.chapterId !== 'string') break;
        const owner: Fragment | undefined = this.chapterIds.has(p.chapterId) ? ['deep', p.chapterId] : undefined;
        const chapter = this.requireItem(owner, p.chapterId, this.studyChapters);
        if (typeof chapter === 'string' || !this.studyChapters.hasLoaded(p.chapterId)) return chapter;
        const loadedChapter = this.studyChapters.get(p.chapterId)!;
        const { exercises, objectives } = loadedChapter;
        if (p.action === 'attempt' && typeof p.exerciseId === 'string' && !exercises.some(item => item.id === p.exerciseId)) {
          return p.exerciseId;
        }
        if (p.action === 'help' && typeof p.targetId === 'string' && !hasStudyHelpTarget(loadedChapter, p.targetId)) {
          return p.targetId;
        }
        if (p.action === 'review') {
          if (p.objectiveId !== undefined) {
            if (typeof p.objectiveId === 'string' && !objectives.some(objective => objective.id === p.objectiveId)) {
              return p.objectiveId;
            }
          } else if (typeof p.targetId === 'string' && !exercises.some(item => item.id === p.targetId)) {
            return p.targetId;
          }
        }
        return chapter;
      }
      case 'attempt':
      case 'report':
        if (typeof p.exerciseId === 'string') {
          return this.requireItem(lookup(owners.exerciseBundles, p.exerciseId), p.exerciseId, this.exercises);
        }
        break;
      case 'assist':
      case 'draft': {
        if (typeof p.key !== 'string') break;
        const owner = lookup(owners.exerciseBundles, p.key);
        if (owner) return this.requireItem(owner, p.key, this.exercises);
        if (event.type === 'assist' && this.lessonIds.has(p.key)) return;
        return p.key;
      }
      case 'writing':
        if (typeof p.taskId === 'string') return this.requireItem(lookup(owners.writing, p.taskId), p.taskId, this.writingTasks);
        break;
      case 'mission':
      case 'realLife': {
        if (typeof p.missionId !== 'string') break;
        const checkpoint = lookup(owners.missions, p.missionId);
        return this.requireItem(checkpoint ? ['lesson', checkpoint] : undefined, p.missionId, this.missions);
      }
      case 'wordReview': {
        if (p.mode === 'recall' && typeof p.wordId === 'string' && !p.wordId.startsWith('custom.')) {
          const level = lookup(owners.words, p.wordId);
          return this.requireItem(level ? ['dict', level] : undefined, p.wordId, this.wordRecall);
        }
        // Recognition uses the index, and custom cards come from the snapshot.
      }
      case 'word':
      case 'wordExposure':
      case 'note':
        if (typeof p.wordId === 'string' && !p.wordId.startsWith('custom.') && !this.wordIds.has(p.wordId)) return p.wordId;
        break;
      case 'cursor':
      case 'finish':
      case 'production':
        if (typeof p.lessonId === 'string' && !this.lessonIds.has(p.lessonId)) return p.lessonId;
        break;
      case 'checkpointExposure':
        if (typeof p.exerciseId === 'string' && !this.checkpointIds.has(p.exerciseId)) return p.exerciseId;
        break;
      case 'endingReview': {
        if (typeof p.cardId !== 'string') break;
        const group = lookup(owners.endings, p.cardId);
        return this.requireItem(group ? ['endings', group] : undefined, p.cardId, this.endingCards);
      }
      case 'exam':
        if (p.action === 'start' && typeof p.paperId === 'string') {
          if (!this.examIds.has(p.paperId)) return p.paperId;
          const fragment: Fragment = ['exam', p.paperId];
          if (typeof p.paperVersion === 'string') {
            const id = `${p.paperId}@${p.paperVersion}`;
            const edition = this.requireItem(fragment, id, this.examPapers);
            if (typeof edition === 'string' || !this.examPapers.hasLoaded(id)) return edition;
            const paper = this.examPapers.get(id)!;
            const version = paper.profileVersion ?? requestedExamProfileVersion(p);
            if (version !== undefined && version !== this.examProfile?.version && !this.examProfiles.has(version)) {
              return version;
            }
          }
          return fragment;
        }
        break;
    }
  }

  private async hydrate(index: ContentIndex, [group, id]: Fragment) {
    switch (group) {
      case 'deep': {
        const { chapter, coverage } = await this.client.loadFragment(index, group, id);
        for (const [objectiveId, link] of Object.entries(coverage)) {
          if (link.transferPrompt) this.transferPrompts.set(objectiveId, link.transferPrompt);
        }
        this.studyChapters.set(chapter.id, chapter);
        break;
      }
      case 'lesson': {
        const bundle = await this.client.loadFragment(index, group, id);
        indexItems(this.exercises, bundle.lesson.exercises);
        if (bundle.checkpoint) {
          indexItems(this.missions, bundle.missions.map(({ mission }) => mission));
        } else if (bundle.practice) {
          indexItems(this.exercises, bundle.practice.exercises);
        }
        break;
      }
      case 'academy': {
        const { unit, workshops } = await this.client.loadFragment(index, group, id);
        indexItems(this.exercises, unit.exercises);
        indexItems(this.exercises, unit.checkpoint);
        for (const reading of unit.readings) indexItems(this.exercises, reading.questions);
        for (const task of [unit.writing, ...workshops]) {
          this.writingTasks.set(task.id, writingCriteriaSchema(task));
        }
        break;
      }
      case 'life':
        indexItems(this.exercises, (await this.client.loadFragment(index, group, id)).exercises);
        break;
      case 'dict':
        for (const item of (await this.client.loadFragment(index, group, id)).recall) this.wordRecall.set(item.wordId, item);
        break;
      case 'endings':
        indexItems(this.endingCards, await this.client.loadFragment(index, group, id));
        break;
      case 'exam': {
        const bundle = await this.client.loadFragment(index, group, id);
        if (bundle.legacy) {
          indexItems(this.exercises, bundle.legacy.grammar);
          for (const reading of bundle.legacy.reading) indexItems(this.exercises, reading.questions);
          for (const task of bundle.legacy.writing) this.writingTasks.set(task.id, writingCriteriaSchema(task));
        } else {
          for (const paper of bundle.editions) this.examPapers.set(`${paper.id}@${paper.version}`, paper);
          for (const [version, profile] of Object.entries(bundle.profiles)) this.examProfiles.set(version, profile);
        }
        break;
      }
    }
  }
}
