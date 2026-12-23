import { fastLessonIds, routeLessonIds } from '../speaking-route.ts';
import { hasDialogue } from '../dialogue-ids.ts';
import { dialogueCompleted } from '../dialogues.ts';
import { workbookChapters } from '../workbook-index.ts';
import { topicAfter, topicDone } from '../topics.ts';
import { chapterPracticeProgress } from '../practice-progress.ts';
import { DEEP_VERSION } from '../deep-grading.ts';
import { loadIndex, loadRoute, loadToday, type ContentIndex, type RouteProjection, type TodayProjection, type loadSearch } from '../content-client.ts';
import { chapterCheckTarget, chapterDisplayStatus, courseContinuation, replayEntry, type ChapterDisplayStatus, completedChapterCount } from '../next-action.ts';
import { isOptionalChapter, pathPrerequisites } from '../learner-path.ts';
import { chapterLearningState } from '../study-navigation.ts';
import type { StudyEvidence, StudyLevel } from '../deep-types.ts';
import { normalizeTextbookSearch } from '../textbook.ts';
import type { Snapshot } from '../types.ts';
import { productiveLabels, productiveWork } from './productive-work.ts';

type ChapterSummary = ContentIndex['deep'][number];
type SearchIndex = Awaited<ReturnType<typeof loadSearch<'textbook'>>>;
type SearchCatalog = Pick<ContentIndex, 'modules' | 'lessons' | 'academy' | 'life' | 'studyLevels'>;
type ChapterProjection = RouteProjection['chapters'][number] & Pick<TodayProjection['chapters'][number], 'objectives' | 'exercises'>;
export type PathChapter = ChapterSummary & ChapterProjection & {
  preview?: string;
  lesson?: ReturnType<typeof pathLesson>;
  optional: boolean;
  practiceComplete: boolean;
  status: ChapterDisplayStatus;
  statusLabel: string;
  productive: ReturnType<typeof productiveLabels>;
  credited: boolean;
  position: number;
  missing: ChapterSummary[];
  /** Skills practised at least once, from existing study events (self-report, not mastery). */
  skillsDone: Record<'listening' | 'speaking' | 'writing', boolean>;
};

export const pathStatusLabels: Record<ChapterDisplayStatus, string> = {
  unseen: 'Не начат',
  viewed: 'Теория открыта',
  studying: 'В процессе',
  credited: 'Проверка пройдена',
  'pending-delayed-check': 'Проверка через несколько дней',
};

export async function loadPath(client = { loadIndex, loadRoute, loadToday }) {
  for (;;) {
    const index = await client.loadIndex();
    const [route, today] = await Promise.all([client.loadRoute(), client.loadToday()]);
    // Either projection can refresh the index after a deploy.
    if (index === await client.loadIndex()) return { index, route, today };
  }
}

export function pathProgress(
  index: Pick<ContentIndex, 'deep' | 'studyLevels'>,
  route: Pick<RouteProjection, 'chapters'>,
  today: Pick<TodayProjection, 'chapters'>,
  history: readonly StudyEvidence[],
  now: Date | number = Date.now(),
) {
  const byId = new Map(index.deep.map(chapter => [chapter.id, chapter]));
  const byProgress = new Map(today.chapters.map(chapter => [chapter.id, chapter]));
  const ordered = route.chapters.map(chapter => {
    const { objectives, exercises, examples } = byProgress.get(chapter.id)!;
    return { ...byId.get(chapter.id)!, ...chapter, objectives, exercises, preview: examples?.[0]?.ro };
  }).sort((a, b) => a.order - b.order);
  const confirmed = new Set(ordered.filter(chapter => chapterLearningState(chapter, history).independent)
    .map(chapter => chapter.id));
  const current = history.filter(event => Date.parse(event.at) <= Number(now));

  const levels = index.studyLevels.map(id => {
    const chapters: PathChapter[] = ordered.filter(chapter => chapter.level === id).map((chapter, i) => {
      const missing = pathPrerequisites(chapter, ordered[0].id).flatMap(prerequisite => {
        const required = byId.get(prerequisite);
        return required && !confirmed.has(prerequisite) ? [required] : [];
      });
      const status = chapterDisplayStatus(chapter, history);
      const events = current.filter(event => event.chapterId === chapter.id);
      const state = chapterLearningState(chapter, events);
      return {
        ...chapter, position: i + 1, missing, optional: isOptionalChapter(chapter.id),
        status, practiceComplete: state.practiceComplete, credited: confirmed.has(chapter.id),
        statusLabel: state.retained ? 'Правило усвоено' : pathStatusLabels[status],
        productive: productiveLabels(productiveWork(events)),
        skillsDone: skillsDone(chapter.id, history),
      };
    });
    // Same rule as Today's «Закреплено»: every objective passed its delayed check.
    const required = chapters.filter(chapter => !chapter.optional);
    return { id, chapters, requiredTotal: required.length, completed: completedChapterCount(required, history, now) };
  });
  return { levels, next: courseContinuation({ study: history }, { chapters: ordered })?.chapter };
}

/** A saved listening check, writing version or speaking report for the chapter. Drafts and help requests do not count. */
function skillsDone(chapterId: string, history: readonly StudyEvidence[]): PathChapter['skillsDone'] {
  const done = { listening: false, speaking: false, writing: false };
  for (const entry of history) {
    if (entry.chapterId !== chapterId) continue;
    if (entry.action === 'listening') done.listening = true;
    else if (entry.action === 'speaking') done.speaking = true;
    else if (entry.action === 'writing') done.writing = true;
  }
  return done;
}

export type PathAction = { title: string; page: string; id?: string; replay?: 'lesson' | 'checkpoint'; check?: ChapterProjection };
export type PathRow = {
  key: string;
  title: string;
  label?: string;
  detail?: string;
  /** Set for skill rows: the task has been done at least once. */
  done?: boolean;
  actions: PathAction[];
};

function actionRow(key: string, title: string, page: string, id?: string, label?: string, detail?: string): PathRow {
  return { key, title, label, detail, actions: [{ title, page, id }] };
}

export function pathDestination(
  action: PathAction, index: Pick<ContentIndex, 'lessonExercises'>,
  snapshot: Pick<Snapshot, 'completed' | 'study'>, now: number,
) {
  if (action.check) return chapterCheckTarget(action.check.id, snapshot.study, now, action.check);
  if (action.replay && action.id && snapshot.completed[action.id]) {
    const entry = replayEntry(action.replay, action.id);
    return { page: entry.page, id: entry.id, events: entry.events(index.lessonExercises[action.id] ?? []) };
  }
  return { page: action.page, id: action.id };
}

const questionsLabel = (n: number) =>
  n + (n % 10 === 1 && n % 100 !== 11 ? ' вопрос' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? ' вопроса' : ' вопросов');

/** Rows for the three skills the chapter data actually has; a skill without data gets no row. */
export function skillRows(chapter: Pick<PathChapter, 'id' | 'skills'> & Partial<Pick<PathChapter, 'skillsDone'>>): PathRow[] {
  const skills = chapter.skills;
  if (!skills) return [];
  const rows: PathRow[] = [];
  const add = (key: 'listening' | 'speaking' | 'writing', title: string, page: string, detail: string) => {
    const done = chapter.skillsDone?.[key] ?? false;
    rows.push({ ...actionRow(key, title, page, chapter.id, done ? 'выполнено' : 'по желанию', detail), done });
  };
  if (skills.listening?.questions) add('listening', 'На слух', 'listening', questionsLabel(skills.listening.questions));
  if (skills.speaking) add('speaking', 'Речь', 'speaking', 'Самопроверка');
  if (skills.writing) {
    const [min, max] = skills.writing.targetWords;
    add('writing', 'Письмо', 'portfolio', 'Самопроверка · ' + min + '–' + max + ' слов');
  }
  return rows;
}

export function chapterRows(
  chapter: PathChapter,
  index: Pick<ContentIndex, 'lessons' | 'academy'>,
): PathRow[] {
  const rows = [actionRow('lesson', 'Урок', 'learn', chapter.id, chapter.optional ? 'по желанию' : undefined)];
  if (hasDialogue(chapter.id)) {
    rows.push(actionRow('talk', 'Разговор вслух', 'talk', chapter.id));
  }
  rows.push(actionRow('check', 'Проверить себя', 'check', chapter.id));
  if (hasExtraPractice(chapter.id)) {
    rows.push(actionRow('extra', 'Ещё практика по этой теме', 'extra', chapter.id));
  }
  const topic = topicAfter(chapter.id);
  if (topic) rows.push(actionRow('topic', topic.title, 'topic', topic.id));
  rows.push(...skillRows(chapter));
  const workbookId = workbookChapters.get(chapter.id);
  if (workbookId) rows.push(actionRow('workbook', 'Задания из тетради', 'workbook', workbookId));
  if (chapter.optional) rows.push(actionRow('session', 'Короткая практика', 'session', chapter.id, 'по желанию',
    'Здесь можно продолжить сохранённый подход по этой теме.'));
  const practice = chapter.legacyLessonIds.flatMap(id => index.lessons.filter(lesson => lesson.id === id));
  if (practice.length) {
    rows.push({
      key: 'practice',
      title: 'Другие упражнения',
      label: 'если трудно',
      detail: 'Если в главе три ошибки или больше, начни с первого урока ниже.',
      actions: practice.map(lesson => ({ title: lesson.title, page: 'lesson', id: lesson.id, replay: 'lesson' })),
    });
  }
  const reading = chapter.academyIds.flatMap(id => index.academy.filter(unit => unit.id === id));
  if (reading.length) {
    rows.push({
      key: 'reading',
      title: 'Чтение и письмо',
      label: chapter.level === 'B1' || chapter.level === 'B2' ? 'для раздела' : 'по желанию',
      actions: reading.map(unit => ({ title: unit.title, page: 'academy', id: unit.id })),
    });
  }
  return rows;
}

export function levelRows(level: StudyLevel): PathRow[] {
  const rows = [actionRow('level-check', 'Узнать свой уровень · ' + level, 'diagnostic', level, undefined,
    'Короткая проверка.')];
  if (level === 'B2') rows.push(actionRow('mock-exam', 'Пробный экзамен', 'exam-lab'));
  return rows;
}

export type PathSection = {
  id: string;
  level: StudyLevel;
  title: string;
  optional: boolean;
  entries: { chapter: PathChapter; rows: PathRow[] }[];
  end: PathRow[];
};

export function pathSections(
  level: StudyLevel,
  chapters: PathChapter[],
  index: Pick<ContentIndex, 'lessons' | 'academy' | 'life'>,
  route: Pick<RouteProjection, 'sections'>,
): PathSection[] {
  const lifeById = new Map(index.life.map(situation => [situation.id, situation]));
  return route.sections.filter(section => section.level === level).sort((a, b) => a.order - b.order)
    .map(section => {
      const entries = chapters.filter(chapter => chapter.sectionId === section.id)
        .map(chapter => ({ chapter, rows: chapterRows(chapter, index) }));
      const end = section.situationIds.flatMap(id => {
        const situation = lifeById.get(id);
        return situation ? [actionRow('life-' + id, 'Ситуация · ' + situation.title, 'life', id)] : [];
      });
      if (section.checkpointId) {
        const title = 'Проверка раздела';
        end.push({
          key: 'section-check', title, label: 'можно досрочно',
          actions: [{ title, page: 'lesson', id: section.checkpointId, replay: 'checkpoint' }],
        });
      }
      const optional = entries.length > 0 && entries.every(entry => entry.chapter.optional);
      return { id: section.id, level, title: section.title, optional, entries, end };
    });
}

export const pathTargetId = (id: string, row?: string) => 'path-' + id + (row ? '-' + row : '');

export type PathPosition = { sectionId?: string; chapterId: string | null; target: string; offset?: number };
export type PathReturn = PathPosition & { accountScope: string | null; level: StudyLevel; offset: number };

export function validatePathPosition(value: unknown, level: StudyLevel, sections: PathSection[]): PathPosition | undefined {
  if (!value || typeof value !== 'object') return;
  const { sectionId, chapterId = null, target, offset } = value as Partial<PathPosition>;
  if (typeof target !== 'string' ||
    (sectionId !== undefined && typeof sectionId !== 'string') ||
    (chapterId !== null && typeof chapterId !== 'string') ||
    (offset !== undefined && !Number.isFinite(offset))) return;

  const levelSections = sections.filter(section => section.level === level);
  const chapterSection = chapterId === null ? undefined : levelSections.find(section =>
    section.entries.some(({ chapter }) => chapter.id === chapterId));
  if (chapterId !== null && (!chapterSection || (sectionId !== undefined && chapterSection.id !== sectionId))) return;
  if (sectionId !== undefined && !levelSections.some(section => section.id === sectionId)) return;

  const matchesRow = (owner: string, rows: PathRow[]) => rows.some(row => target === pathTargetId(owner, row.key));
  const openSection = sectionId ?? chapterSection?.id;
  const targetExists = target === pathTargetId('level-' + level) || matchesRow(level, levelRows(level)) ||
    levelSections.some(section => target === pathTargetId('section-' + section.id) || section.id === openSection && (
      matchesRow(section.id, section.end) ||
      section.entries.some(({ chapter, rows }) => target === pathTargetId(chapter.id) ||
        chapter.id === chapterId && matchesRow(chapter.id, rows))));
  if (targetExists) return { sectionId: openSection, chapterId, target, offset };
}

function historyFields(state: unknown): Record<string, unknown> {
  return state && typeof state === 'object' ? state as Record<string, unknown> : {};
}

export function withPathReturn(state: unknown, position?: PathReturn): unknown {
  const fields = historyFields(state);
  if (position) return { ...fields, pathReturn: position };
  if (!Object.hasOwn(fields, 'pathReturn')) return state;
  const next = { ...fields };
  delete next.pathReturn;
  return next;
}

export function resolvePathVisit(
  state: unknown, accountScope: string | null, level: StudyLevel, levelId: string | undefined, sections: PathSection[],
): { position?: PathPosition; discard: boolean } {
  const fields = historyFields(state);
  if (!Object.hasOwn(fields, 'pathReturn')) return { discard: false };
  const stored = historyFields(fields.pathReturn);
  if (stored.accountScope !== accountScope || stored.level !== level || levelId !== level ||
    stored.chapterId === undefined || typeof stored.offset !== 'number' || !Number.isFinite(stored.offset)) {
    return { discard: true };
  }
  const position = validatePathPosition(stored, level, sections);
  return { position, discard: !position };
}

export function pathReturnTargets(position: PathPosition) {
  return [
    { id: position.target, top: position.offset },
    ...(position.chapterId ? [{ id: pathTargetId(position.chapterId), top: undefined }] : []),
  ];
}

export function pathScrollDelta(row: Pick<DOMRect, 'top' | 'height'>, visibleBottom: number, savedTop = row.top) {
  const maxTop = Math.max(0, visibleBottom - row.height);
  return row.top - Math.max(0, Math.min(savedTop, maxTop));
}

export type PathSearchResult = {
  level: StudyLevel;
  title: string;
  context?: string;
  sectionId?: string;
  chapterId?: string;
  actionId?: string;
  fallbackLevel?: StudyLevel;
  chapterTitle?: boolean;
  target: string;
};

export function resolvePathTarget(result: PathSearchResult, sections: PathSection[]): PathSearchResult {
  if (!result.actionId) return result;
  const matches = (row: PathRow) => row.actions.some(action => action.id === result.actionId);
  for (const section of sections) {
    for (const { chapter, rows } of section.entries) {
      const row = rows.find(matches);
      if (row) return { ...result, sectionId: section.id, chapterId: chapter.id, target: pathTargetId(chapter.id, row.key) };
    }
    const row = section.end.find(matches);
    if (row) return { ...result, sectionId: section.id, target: pathTargetId(section.id, row.key) };
  }
  return { ...result, target: pathTargetId('level-' + result.level) };
}

export function searchPath(
  query: string,
  search: SearchIndex,
  level: StudyLevel,
  sections: PathSection[],
  catalog?: SearchCatalog,
): PathSearchResult[] {
  const terms = normalizeTextbookSearch(query).split(' ').filter(Boolean);
  if (!terms.length) return [];
  const matches = (text: string) => {
    const normalized = normalizeTextbookSearch(text);
    return terms.every(term => normalized.includes(term));
  };

  const rows = (rowLevel: StudyLevel, items: PathRow[], context: string, ownerId: string, sectionId?: string, chapterId?: string) =>
    items.filter(row => matches([row.title, ...row.actions.flatMap(action => [action.title, action.id])].join(' ')))
      .map(row => ({ level: rowLevel, sectionId, chapterId, title: row.title, context, target: pathTargetId(ownerId, row.key) }));

  // `sections` covers every level, so section titles, their checks and level-end rows are found
  // from whichever level is open; the open level's hits come first.
  const levelsInOrder = [level, ...new Set(sections.map(section => section.level).filter(item => item !== level))];
  const local = levelsInOrder.flatMap(current => [
    ...sections.filter(section => section.level === current).flatMap(section => [
      ...(matches(section.title) ? [{
        level: current, title: section.title, sectionId: section.id, target: pathTargetId('section-' + section.id),
      }] : []),
      ...section.entries.flatMap(({ chapter, rows: items }) => rows(current, items, chapter.title, chapter.id, section.id, chapter.id)),
      ...rows(current, section.end, section.title, section.id, section.id),
    ]),
    ...rows(current, levelRows(current), current, current),
  ]);
  const chapters = search.chapters.map(chapter => {
    const caption = pathCaption(chapter).title;
    return {
      chapter,
      caption,
      titleMatch: matches(chapter.title + ' ' + chapter.id) || matches(caption),
    };
  }).filter(({ chapter, titleMatch }) =>
    titleMatch || terms.every(term => chapter.fields.some(field => field.normalized.includes(term))),
  ).sort((a, b) => Number(b.chapter.level === level) - Number(a.chapter.level === level));
  const chapterResults = (titleMatch: boolean) => chapters.filter(match => match.titleMatch === titleMatch)
    .map(({ chapter, caption }) => ({
      level: chapter.level, title: caption, chapterId: chapter.id, chapterTitle: true, target: pathTargetId(chapter.id),
    }));

  const visibleIds = new Set(sections.flatMap(section =>
    [...section.entries.flatMap(entry => entry.rows), ...section.end]
      .flatMap(row => row.actions.map(action => action.id)),
  ));
  const materials = catalog ? [...catalog.lessons, ...catalog.academy, ...catalog.life]
    .filter(item => !visibleIds.has(item.id) && !item.id.startsWith('CHECK.') && matches(item.title + ' ' + item.id))
    .flatMap(item => {
      const destination = catalog.studyLevels.find(candidate => candidate === item.level);
      if (!destination) return [];
      // A0 links to legacy lessons catalogued under A1.
      const fallbackLevel = destination === 'A1' && 'moduleId' in item ? 'A0' as const : undefined;
      return [{ level: destination, title: item.title, actionId: item.id, fallbackLevel, target: pathTargetId(item.id) }];
    }) : [];

  return [...chapterResults(true),
    ...local, ...materials, ...chapterResults(false)].slice(0, 18);
}

export type PathNodeState = "done" | "current" | "todo";

/** Visual state of a chapter node on the route; presentation only, never feeds mastery. */
export function pathNodeState(chapter: { id: string; credited: boolean }, nextId?: string): PathNodeState {
  if (chapter.credited) return "done";
  return chapter.id === nextId ? "current" : "todo";
}

export function hasExtraPractice(id: string) {
  return /^G\.A[12]\./.test(id) && fastLessonIds.includes(id);
}

export function pathLesson(
  chapter: Pick<PathChapter, 'id' | 'exercises'>, snapshot: Snapshot,
  completed: ReadonlyMap<string, number>, members: Readonly<Record<string, readonly string[]>>, now: number,
) {
  const history = snapshot.study.filter(event => event.chapterId === chapter.id &&
    event.studyIntent !== 'review' && event.intent !== 'training' && Date.parse(event.at) <= now);
  const topic = topicAfter(chapter.id);
  let total: number;
  let answered: number;
  let done: boolean;
  if (isOptionalChapter(chapter.id)) {
    const progress = chapterPracticeProgress(chapter, history, DEEP_VERSION);
    total = progress.practiceTotal;
    answered = progress.practiceAnswered;
    done = progress.practiceComplete;
  } else {
    const ids = new Set(members[chapter.id] ?? chapter.exercises.filter(x => x.mode === 'practice').map(x => x.id));
    total = ids.size;
    answered = new Set(history.filter(event => event.chapterVersion === DEEP_VERSION &&
      event.action === 'attempt' && event.mode === 'practice' && event.exerciseId && ids.has(event.exerciseId))
      .map(event => event.exerciseId)).size;
    done = (completed.get(chapter.id) ?? Infinity) <= now;
  }
  return {
    done, total, answered,
    minutes: Math.max(3, Math.ceil(total * .6)),
    check: chapter.exercises.filter(x => x.mode === 'control').length,
    talked: dialogueCompleted(snapshot, chapter.id),
    topicDone: !!topic && topicDone(snapshot, topic),
  };
}

export function pathGroups<T extends {id: string}>(items: readonly T[], route: 'fast' | 'full') {
  const byId = new Map(items.map(item => [item.id, item]));
  const ordered = routeLessonIds([...byId.keys()], route).map(id => byId.get(id)!);
  const later = (item: T) => route === 'fast' && /^G\.A[12]\./.test(item.id) && !fastLessonIds.includes(item.id);
  return {
    main: ordered.filter(item => !isOptionalChapter(item.id) && !later(item)),
    later: ordered.filter(later),
    sounds: items.filter(item => isOptionalChapter(item.id)),
  };
}

export function lessonLabel(ids: readonly string[], id: string) {
  const level = id.split('.')[1];
  const index = ids.filter(item => item.split('.')[1] === level).indexOf(id);
  return index < 0 ? 'Урок' : 'Урок ' + (index + 1);
}

export function taskCount(total: number) {
  const last = total % 10;
  const word = total % 100 >= 11 && total % 100 <= 14 ? 'заданий'
    : last === 1 ? 'задание' : last >= 2 && last <= 4 ? 'задания' : 'заданий';
  return total + ' ' + word;
}

// Indexed by the published chapter number, independent of the selected order.
const titles: Record<StudyLevel, string[]> = {
  A0: [
    'Составь первую фразу', 'Прочитай буквы ă, â, î, ș, ț', 'Различай семь гласных',
    'Произнеси слова чётко', 'Прочитай ce, ci, ge, gi и слова с h', 'Услышь i в конце слова',
    'Поставь ударение', 'Проверь себя на знакомых словах',
    'Поздоровайся и поблагодари', 'Попроси повторить', 'Ответь на кассе', 'Спроси цену и пойми сумму',
    'Ответь курьеру у домофона', 'Представься соседу', 'Уточни путь и место остановки', 'Закажи напиток',
    'Договорись о встрече', 'Объясни, что болит', 'Напиши администратору дома', 'Попроси прислать сообщение',
  ],
  A1: [
    'Скажи, кто ты и где ты', 'Назови свой возраст и скажи, что у тебя есть', 'Скажи «я», «мы» и «не я»',
    'Назови один предмет и несколько', 'Попроси что-нибудь в магазине', 'Уточни, о какой вещи речь',
    'Опиши предметы', 'Покажи этот или тот предмет', 'Скажи, чья это вещь',
    'Расскажи о своём дне', 'Скажи, куда идёшь и что берёшь', 'Представься и расскажи о своём утре',
    'Объясни, где лежит вещь', 'Покажи дорогу', 'Назови количество', 'Назови дату и время',
    'Спроси кто, где и когда', 'Скажи, что хочешь и можешь', 'Объясни, что хочешь сделать',
    'Расскажи о планах', 'Расскажи, что было вчера', 'Поделись тем, что нравится',
    'Расскажи о самочувствии', 'Напиши короткое сообщение', 'Начни знакомство', 'Обсуди покупки и досуг',
  ],
  A2: [
    'Уточни, кто кому что даёт', 'Замени название вещи коротким словом', 'Скажи, кому пишешь и что чувствуешь',
    'Назови человека, которого видишь', 'Уточни, чья вещь и кому она нужна', 'Скажи «мой» и «его»',
    'Расскажи, как собираешься утром', 'Расскажи, что вы делали вчера', 'Скажи, что уже сделал с вещью',
    'Вспомни, как было раньше', 'Объясни, что будешь делать', 'Назови того, кто будет действовать',
    'Попроси сделать или остановиться', 'Уточни просьбу и вежливо откажись', 'Спроси, сколько купить',
    'Скажи «никто» и «ещё не»', 'Объясни, куда направляешься', 'Скажи, какая нужна помощь',
    'Уточни, кого или что имеешь в виду', 'Свяжи две мысли', 'Расскажи обо всём по порядку',
    'Сравни и объясни выбор', 'Скажи, как давно здесь живёшь', 'Объясни, чему рад',
    'Сообщи о поломке', 'Измени планы поездки', 'Запишись к врачу', 'Подай заявку',
    'Назови номер, большую сумму или долю', 'Скажи «каждый» и «ни один»', 'Поздравь и ответь на приглашение',
    'Опиши маршрут поездки', 'Покажи удивление в разговоре', 'Уточни условия аренды', 'Позвони в службу поддержки',
  ],
  B1: [
    'Опиши, что происходило в тот момент', 'Расскажи о двух событиях сразу', 'Уточни, кому пишешь',
    'Выдели нужную вещь из нескольких', 'Добавь подробности о людях и местах', 'Назови того, кого имеешь в виду',
    'Объясни, кому и чью вещь отдаёшь', 'Не повторяй название вещи', 'Вежливо предложи вариант',
    'Представь, что было бы, если…', 'Расскажи, что сделано и кем', 'Объясни, как здесь принято',
    'Перечисли, что осталось сделать', 'Опиши два действия одного человека', 'Передай вопрос своими словами',
    'Перескажи чужие слова', 'Объясни причину решения', 'Сравни планы с результатом',
    'Покажи две стороны ситуации', 'Подкрепи мысль примером', 'Дай совет и вырази несогласие',
    'Напиши другу и коллеге', 'Подбери родственные слова', 'Сочетай слова естественно',
    'Поправь себя в разговоре', 'Передай мысль другими словами', 'Отдели факт от мнения',
    'Подведи итоги и задай вопрос', 'Скажи «тот же», «другой» и «любой»', 'Проверь письмо перед отправкой',
    'Обсуди сомнения и договорись', 'Поддержи собеседника', 'Проверь, что тебя поняли',
    'Договорись о работе в команде', 'Уточни, что известно о событии',
  ],
  B2: [
    'Расскажи, что случилось до этого', 'Представь другой исход событий', 'Передай неподтверждённые слова',
    'Разберись во времени событий в книге', 'Скажи коротко, кому что даёшь', 'Расскажи, кто кому что дал',
    'Попроси передать вещь', 'Уточни владельца и получателя', 'Объясни, кому принадлежит вещь',
    'Выбери нужное слово после действия', 'Уточни, кто выполняет действие', 'Свяжи причины и последствия',
    'Покажи, где вывод не работает', 'Передай вопрос и отрицание', 'Выскажи догадку осторожно',
    'Уточни, кто отвечает за решение', 'Сократи деловой текст', 'Покажи, о ком именно речь',
    'Обоснуй свою позицию', 'Ответь на сильное возражение', 'Расскажи об одном разным людям',
    'Распознай намёк и иронию', 'Договорись об условиях и сроках', 'Напиши запрос или жалобу',
    'Отредактируй эссе', 'Объедини два источника', 'Различай похожие слова',
    'Разбери незнакомое слово', 'Подбери естественное сочетание', 'Объясни цифры и причины',
    'Напиши отзыв', 'Представь свой проект', 'Скажи «каждому» и «никому»',
    'Сравни с помощью «как будто»', 'Разберись в условиях объявления', 'Сравни рассказы об истории',
    'Обсуди общественное решение', 'Улови скрытый смысл разговора', 'Проверь выводы по источникам',
    'Объясни своё впечатление от искусства',
  ],
};

const firstPhrases = [
  'Приветствие, спасибо и прощание', 'Как переспросить и попросить говорить медленнее',
  'Карта, пакет, чек и оплата', 'Сколько стоит, числа на слух', 'Этаж, квартира, «сейчас спущусь»',
  'Имя, откуда ты, где живёшь', 'Дорога и остановка автобуса', 'Заказ в кафе',
  'День, время и место', 'Боль и просьба о помощи', 'Вопросы об оплате и доме', 'Звонок и просьба написать',
];

export function pathCaption(chapter: Pick<PathChapter, 'id' | 'level' | 'title' | 'preview'>) {
  const number = Number(chapter.id.split('.').at(-1));
  return {
    title: titles[chapter.level]?.[number - 1] ?? chapter.title,
    hint: (chapter.level === 'A0' && firstPhrases[number - 9]) || chapter.preview || '',
  };
}
