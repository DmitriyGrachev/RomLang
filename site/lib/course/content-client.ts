import type { AcademyUnit } from './academy-types.ts';
import type { academyCounts, academySources, academyWritingTasks } from './academy.ts';
import type { CoverageLink } from './coverage-material.ts';
import type { curriculumCounts } from './curriculum.ts';
import type { deepSources } from './deep.ts';
import type { DeepChapter, StudyLevel } from './deep-types.ts';
import type { EndingCard, EndingGroup } from './ending-cards.ts';
import type { ExamPaper, ExamProfile } from './exam-types.ts';
import type { Presentation } from './lesson-steps.ts';
import type { RomanianGlossaryEntry } from './romanian-glossary.ts';
import type { LessonTeaching, MissionTeaching } from './support.ts';
import type { TextbookIndexEntry } from './textbook.ts';
import type { TheoryVisual } from './theory-visual-types.ts';
import type {
  ExamB2, Lesson, Level, LifeUnit, Mission, Module, PracticeTopic, TheorySupplement,
  WordEntry, WordRecallItem,
} from './types.ts';

type Summary<L = Level> = { id: string; title: string; level: L };
type DeepSummary = Summary<StudyLevel>;
type ChapterBundle = {
  mission?: import('./life-missions.ts').Mission;
  editions?: import('./editions.ts').ChapterEditions;
  chapter: DeepChapter;
  presentation?: Record<string, Presentation>;
  sources: typeof deepSources;
  visuals: TheoryVisual[];
  coverage: Record<string, CoverageLink>;
};
type LessonBundle = { lesson: Lesson; moduleId: string } & (
  | { checkpoint: true; missions: { mission: Mission; teaching: MissionTeaching }[] }
  | { checkpoint?: never; teaching: LessonTeaching; theory?: TheorySupplement; practice?: PracticeTopic }
);
type AcademyBundle = {
  unit: AcademyUnit;
  workshops: (typeof academyWritingTasks)[number][];
  sources: typeof academySources;
};
type ExamBundle = { editions: ExamPaper[]; profiles: Record<string, ExamProfile>; legacy?: never };
type LegacyExamBundle = { legacy: ExamB2 };
type DictionaryBundle = { words: WordEntry[]; recall: WordRecallItem[] };
type SearchBundles = {
  language: typeof import('../../content/course-language-index.json');
  glossary: readonly RomanianGlossaryEntry[];
  textbook: {
    sources: typeof deepSources;
    chapters: (DeepSummary & Pick<DeepChapter, 'strand' | 'summary'> & Pick<TextbookIndexEntry, 'fields'>)[];
  };
  situations: {
    life: (Summary & Pick<LifeUnit, 'domain' | 'goal'> & { chapterIds: string[]; normalized: string })[];
    academy: (Summary & Pick<AcademyUnit, 'goals'>)[];
  };
};

type Bundle = {
  dialogues: import('./dialogues.ts').Dialogue[];
  'extra-practice': Record<string, unknown[]>;
  topics: import('./topics.ts').Topic['cards'];
  sets: Record<string, import('./word-sets.ts').WordSetCard> | Record<string, string>;
  deep: ChapterBundle;
  lesson: LessonBundle;
  academy: AcademyBundle;
  life: LifeUnit;
  exam: ExamBundle | LegacyExamBundle;
  dict: DictionaryBundle;
  phrases: {words: {id: string; ro: string; ru: string}[]; recall: WordRecallItem[]};
  endings: EndingCard[];
  search: SearchBundles[keyof SearchBundles];
};
type Owner<G extends keyof Bundle> = [group: G, id: string];
type IdMap<T> = Record<string, T>;

type PathChapterProjection = Pick<DeepChapter, 'id' | 'level' | 'strand' | 'legacyLessonIds' | 'academyIds'> & {
  order: number;
  sectionId: string;
};
type PathProjection = {
  chapters: PathChapterProjection[];
  academy: { id: string; writingId: string }[];
  life: (Pick<LifeUnit, 'id' | 'level' | 'anchorLessonId'> & { sectionId: string })[];
  sections: {
    id: string;
    level: StudyLevel;
    title: string;
    order: number;
    checkpointId?: string;
    chapterIds: string[];
    situationIds: string[];
  }[];
};
/** What the path needs to describe a chapter's listening, speaking and writing tasks without loading the chapter. */
export type ChapterSkills = {
  listening?: { questions: number };
  speaking?: true;
  writing?: { targetWords: [number, number] };
};
export type TodayProjection = Omit<PathProjection, 'chapters'> & {
  phraseMissions?: Record<string, import('./life-missions.ts').Mission>;
  chapterVersion: string;
  chapters: (PathChapterProjection & Pick<DeepChapter, 'summary'> & {
    examples: Pick<DeepChapter['examples'][number], 'ro' | 'ru'>[];
    objectives: Pick<DeepChapter['objectives'][number], 'id' | 'label'>[];
    exercises: Pick<DeepChapter['exercises'][number], 'id' | 'objectiveId' | 'familyId' | 'mode' | 'practiceRevision' | 'sinceSchedulePolicy'>[];
    phraseIds?: string[];
    lifeId?: string;
    academyId?: string;
  })[];
  wordIds: string[];
};
export type RouteProjection = PathProjection & {
  counts: Record<Level | 'all', ReturnType<typeof curriculumCounts>>;
  academyCounts: typeof academyCounts;
  modules: { id: string; lessonIds: string[]; checkpointId: string; mission?: Pick<Mission, 'id' | 'title'> }[];
};

export type ContentIndex = {
  contentHash: string;
  bundlePaths: IdMap<string>;
  courseVersion: string;
  studyLevels: StudyLevel[];
  deep: (DeepSummary & { order: number; prerequisites: string[]; objectiveIds: string[]; skills?: ChapterSkills })[];
  modules: (Summary<Module['level']> & Pick<Module, 'lexical_coverage'> & { goal: string; order: number })[];
  lessons: (Summary<Module['level']> & {
    goal: string; moduleId: string; order: number; prerequisites?: string[]; moduleOrder: number;
  })[];
  academy: Summary[];
  life: Summary[];
  exams: { id: string; title: string }[];
  exerciseOwner: IdMap<string>;
  fragmentOwners: {
    exerciseBundles: IdMap<Owner<'lesson' | 'academy' | 'life' | 'exam'>>;
    words: IdMap<Level | 'A0'>;
    endings: IdMap<EndingGroup>;
    missions: IdMap<string>;
    writing: IdMap<Owner<'academy' | 'exam'>>;
  };
  examProfile: ExamProfile;
  lessonExercises: IdMap<string[]>;
  productionCriteria: IdMap<number>;
  checkpointIds: string[];
  wordIds: string[];
};

export class ContentLoadError extends Error {
  readonly kind: 'missing' | 'integrity' | 'network';
  readonly path: string;

  constructor(kind: ContentLoadError['kind'], path: string, cause?: unknown) {
    super(`Content ${kind}: ${path}`, { cause });
    this.name = 'ContentLoadError';
    this.kind = kind;
    this.path = path;
  }
}

type ContentFetch = (path: string, init?: RequestInit) => Promise<Response>;

export function createContentClient(fetchContent: ContentFetch = (path, init) => fetch(path, init)) {
  const cache = new Map<string, Promise<unknown>>();
  const updates = new EventTarget();
  const indexPath = '/content/index.json';
  let lastContentHash: string | undefined;
  let refreshingIndex: Promise<ContentIndex> | undefined;

  function onContentUpdated(listener: (index: ContentIndex) => void): () => void {
    const handler = (event: Event) => listener((event as CustomEvent<ContentIndex>).detail);
    updates.addEventListener('contentupdated', handler);
    return () => updates.removeEventListener('contentupdated', handler);
  }

  function read<T>(path: string, init?: RequestInit, onLoad?: (value: T) => void, digest?: string): Promise<T> {
    const key = digest === undefined ? path : 'verified:' + path;
    const cached = cache.get(key);
    if (cached) return cached as Promise<T>;

    const pending = (async () => {
      const response = await fetchContent(path, init);
      if (response.status === 404) throw new ContentLoadError('missing', path);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      let value: T;
      if (digest === undefined) {
        value = await response.json() as T;
      } else {
        const bytes = await response.arrayBuffer();
        const hash = await crypto.subtle.digest('SHA-256', bytes);
        const actual = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
        if (actual !== digest) throw new ContentLoadError('integrity', path);
        value = JSON.parse(new TextDecoder().decode(bytes)) as T;
      }
      onLoad?.(value);
      return value;
    })().catch(error => {
      if (cache.get(key) === pending) cache.delete(key);
      if (error instanceof ContentLoadError) throw error;
      throw new ContentLoadError('network', path, error);
    });
    cache.set(key, pending);
    return pending;
  }

  function readIndex(cacheMode: RequestCache) {
    return read<ContentIndex>(indexPath, { cache: cacheMode }, index => {
      const previousHash = lastContentHash;
      lastContentHash = index.contentHash;
      if (previousHash !== undefined && previousHash !== index.contentHash) {
        updates.dispatchEvent(new CustomEvent('contentupdated', { detail: index }));
      }
    });
  }

  const loadIndex = () => readIndex('no-cache');

  async function revalidateIndex(previousHash?: string): Promise<ContentIndex> {
    if (refreshingIndex) return refreshingIndex;
    if (previousHash !== undefined) {
      const pending = loadIndex();
      const current = await pending;
      if (current.contentHash !== previousHash) return current;
      if (cache.get(indexPath) !== pending) return loadIndex();
      cache.delete(indexPath);
    }
    refreshingIndex = readIndex('no-store');
    try {
      return await refreshingIndex;
    } finally {
      refreshingIndex = undefined;
    }
  }

  function readIndexed<T>(key: string, index: ContentIndex, verify = false, reload = false): Promise<T> {
    const path = index.bundlePaths[key];
    if (!path) throw new ContentLoadError('missing', key);
    const url = `/content/${encodeURI(path)}`;
    if (reload) cache.delete('verified:' + url);
    return read<T>(url, reload ? { cache: 'no-store' } : undefined, undefined, verify ? path.split('/')[0] : undefined);
  }

  async function loadIndexed<T>(key: string): Promise<T> {
    const index = await loadIndex();
    try {
      return await readIndexed<T>(key, index);
    } catch (error) {
      if (!(error instanceof ContentLoadError) || error.kind !== 'missing') throw error;
      // After a deploy the cached index can point at removed files: refresh it once, signal, retry.
      const refreshed = await revalidateIndex(index.contentHash);
      if (refreshed.contentHash === index.contentHash) throw error;
      return readIndexed<T>(key, refreshed);
    }
  }

  async function load<K extends keyof Bundle>(group: K, id: string, index?: ContentIndex, reload = false): Promise<Bundle[K]> {
    if (!/^[\p{L}\d._-]+$/u.test(id) || id === '.' || id === '..') {
      throw new ContentLoadError('missing', `${group}/${id}`);
    }
    const key = `${group}/${id}.json`;
    return index ? readIndexed<Bundle[K]>(key, index, true, reload) : loadIndexed<Bundle[K]>(key);
  }

  function loadExam(id: 'legacy-b2'): Promise<LegacyExamBundle>;
  function loadExam(id: string): Promise<Bundle['exam']>;
  function loadExam(id: string) {
    return load('exam', id);
  }

  return {
    loadIndex,
    revalidateIndex,
    onContentUpdated,
    currentContentHash: () => lastContentHash,
    loadFragment: <K extends keyof Bundle>(index: ContentIndex, group: K, id: string, reload = false) =>
      load(group, id, index, reload),
    loadToday: () => loadIndexed<TodayProjection>('today.json'),
    loadRoute: () => loadIndexed<RouteProjection>('route.json'),
    loadChapter: (id: string) => load('deep', id),
    loadLesson: (id: string) => load('lesson', id),
    loadAcademy: (id: string) => load('academy', id),
    loadLife: (id: string) => load('life', id),
    loadExam,
    loadDialogueCatalog: () => load('dialogues', 'all'),
    loadExtraPractice: () => load('extra-practice', 'all'),
    loadTopicCards: (id: string) => load('topics', id),
    loadWordSet: (id: string) => load('sets', id) as Promise<Record<string, import('./word-sets.ts').WordSetCard>>,
    loadWordPictures: () => load('sets', 'pictures') as Promise<Record<string, string>>,
    loadPhrases: () => load('phrases', 'A0'),
    loadDictionary: (level: Level) => load('dict', level),
    loadEndings: (group: EndingGroup) => load('endings', group),
    loadSearch: <K extends keyof SearchBundles>(shard: K) => load('search', shard) as Promise<SearchBundles[K]>,
  };
}

export const {
  loadIndex, revalidateIndex, onContentUpdated, currentContentHash, loadFragment, loadToday, loadRoute, loadChapter, loadLesson, loadAcademy, loadLife, loadExam,
  loadDialogueCatalog, loadExtraPractice, loadTopicCards, loadWordSet, loadWordPictures, loadDictionary, loadPhrases, loadEndings, loadSearch,
} = createContentClient();
