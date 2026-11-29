import * as contentClient from './content-client.ts';
import type { ContentIndex } from './content-client.ts';
import type { DeepChapter } from './deep-types.ts';
import type { EndingCard, EndingGroup } from './ending-cards.ts';
import type { ExamPaper, ExamProfile } from './exam-types.ts';
import type { Catalog } from './records.ts';
import type { ExerciseItem, LearningEvent, Level, Mission, WordRecallItem } from './types.ts';
import { writingCriteriaSchema, type WritingCriteriaSchema } from './writing.ts';

type ContentClient = ReturnType<typeof contentClient.createContentClient>;
type Fragment = [group: 'dict', id: Level] | [group: 'endings', id: EndingGroup] |
  [group: 'deep' | 'lesson' | 'academy' | 'life' | 'exam', id: string];

function lookup<T>(owners: Record<string, T>, id: unknown): T | undefined {
  return typeof id === 'string' && Object.hasOwn(owners, id) ? owners[id] : undefined;
}

function indexItems<T extends { id: string }>(map: Map<string, T>, items: Iterable<T>) {
  for (const item of items) map.set(item.id, item);
}

export class LazyCatalog implements Catalog {
  readonly studyChapters = new Map<string, DeepChapter>();
  readonly exercises = new Map<string, ExerciseItem>();
  readonly lessonIds = new Set<string>();
  readonly wordIds = new Set<string>();
  readonly missions = new Map<string, Mission>();
  readonly lessonExercises = new Map<string, string[]>();
  readonly productionCriteria = new Map<string, number>();
  readonly wordRecall = new Map<string, WordRecallItem>();
  readonly writingTasks = new Map<string, WritingCriteriaSchema>();
  readonly checkpointIds = new Set<string>();
  readonly endingCards = new Map<string, EndingCard>();
  readonly examPapers = new Map<string, ExamPaper>();
  readonly examProfiles = new Map<string, ExamProfile>();
  examProfile?: ExamProfile;

  private readonly client: ContentClient;
  private readonly hydrated = new Map<string, Promise<void>>();
  private index?: ContentIndex;
  private readonly chapterIds = new Set<string>();
  private readonly examIds = new Set<string>();

  constructor(client: ContentClient = contentClient) {
    this.client = client;
  }

  // Await before synchronous validation or replay. Fetch failures propagate so a
  // pending retry does not mistake unavailable content for an unknown event ID.
  async preloadForEvents(events: readonly LearningEvent[]): Promise<void> {
    const index = this.index ?? await this.client.loadIndex();
    if (!this.index) this.installIndex(index);

    const required = new Map<string, Fragment>();
    for (const event of events) {
      const fragment = this.fragmentForEvent(event, index.fragmentOwners);
      if (fragment) required.set(fragment.join('/'), fragment);
    }
    await Promise.all([...required].map(([key, fragment]) => {
      const existing = this.hydrated.get(key);
      if (existing) return existing;
      const pending = this.hydrate(fragment).catch(error => {
        this.hydrated.delete(key);
        throw error;
      });
      this.hydrated.set(key, pending);
      return pending;
    }));
  }

  private installIndex(index: ContentIndex) {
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

  private fragmentForEvent(event: LearningEvent, owners: ContentIndex['fragmentOwners']): Fragment | undefined {
    const p = event?.payload;
    if (!p) return;
    switch (event.type) {
      case 'study':
        if (typeof p.chapterId === 'string' && this.chapterIds.has(p.chapterId)) return ['deep', p.chapterId];
        break;
      case 'attempt':
      case 'report':
        return lookup(owners.exerciseBundles, p.exerciseId);
      case 'assist':
      case 'draft':
        return lookup(owners.exerciseBundles, p.key);
      case 'writing':
        return lookup(owners.writing, p.taskId);
      case 'mission':
      case 'realLife': {
        const checkpoint = lookup(owners.missions, p.missionId);
        if (checkpoint) return ['lesson', checkpoint];
        break;
      }
      case 'wordReview': {
        // Custom cards are reconstructed from customCard events or the base snapshot.
        const level = p.mode === 'recall' && lookup(owners.words, p.wordId);
        if (level) return ['dict', level];
        break;
      }
      case 'endingReview': {
        const group = lookup(owners.endings, p.cardId);
        if (group) return ['endings', group];
        break;
      }
      case 'exam':
        if (p.action === 'start' && typeof p.paperId === 'string' && this.examIds.has(p.paperId)) {
          return ['exam', p.paperId];
        }
        break;
    }
  }

  private async hydrate([group, id]: Fragment) {
    switch (group) {
      case 'deep': {
        const { chapter } = await this.client.loadChapter(id);
        this.studyChapters.set(chapter.id, chapter);
        break;
      }
      case 'lesson': {
        const bundle = await this.client.loadLesson(id);
        indexItems(this.exercises, bundle.lesson.exercises);
        if (bundle.checkpoint) {
          indexItems(this.missions, bundle.missions.map(({ mission }) => mission));
        } else if (bundle.practice) {
          indexItems(this.exercises, bundle.practice.exercises);
        }
        break;
      }
      case 'academy': {
        const { unit, workshops } = await this.client.loadAcademy(id);
        indexItems(this.exercises, unit.exercises);
        indexItems(this.exercises, unit.checkpoint);
        for (const reading of unit.readings) indexItems(this.exercises, reading.questions);
        for (const task of [unit.writing, ...workshops]) {
          this.writingTasks.set(task.id, writingCriteriaSchema(task));
        }
        break;
      }
      case 'life':
        indexItems(this.exercises, (await this.client.loadLife(id)).exercises);
        break;
      case 'dict':
        for (const item of (await this.client.loadDictionary(id)).recall) this.wordRecall.set(item.wordId, item);
        break;
      case 'endings':
        indexItems(this.endingCards, await this.client.loadEndings(id));
        break;
      case 'exam': {
        const bundle = await this.client.loadExam(id);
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
