import {previousExercise, priorPracticeExercise, type ChapterEditions} from './editions.ts';
import {spacePracticeAnswers} from './exercise-order.ts';
import {DEEP_VERSION, normalizeDeep, studyAnswerFeedback} from './deep-grading.ts';
import {isOptionalChapter, isRetiredExercise} from './learner-path.ts';
import {studyContinuation} from './daily-study.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';

export type StudySessionSize = 5 | 10 | 15;
export type StudySessionRoute = {id: string; source: string; size: StudySessionSize};
export type StudySessionItem = {chapterId: string; exerciseId: string};
type Pass = 'first' | 'repair';
type RetiredInput = StudySessionItem & {
  draft: string;
  hintOpen: boolean;
  helped: boolean;
  pass: Pass;
};
export type StudySessionAttempt = StudySessionItem & {
  eventId: string;
  at: string;
  pass: Pass;
  answer: string;
  status: 'correct' | 'spelling' | 'incorrect' | 'pending';
  canonical: string;
  assisted: boolean;
};
export type StudySessionState = {
  format: 'romana-short-session';
  version: 1;
  chapterVersion: string;
  accountScope: string | null;
  id: string;
  route: StudySessionRoute;
  createdAt: string;
  updatedAt: string;
  contentKey: string;
  items: StudySessionItem[];
  /** Exact prior evidence is excluded when recovering an interrupted send. */
  baselineEventIds: string[];
  attempts: StudySessionAttempt[];
  /** Feedback is acknowledged separately from the accepted answer. */
  acknowledged: number;
  draft: string;
  helpedExerciseIds: string[];
  retiredInputs?: RetiredInput[];
  hintOpen: boolean;
  phase: Pass | 'complete';
};
export type StudySessionStep = {
  item: StudySessionItem;
  pass: Pass;
  position: number;
  total: number;
  feedback?: StudySessionAttempt;
};
type Options = {chapters: readonly DeepChapter[]; now?: number; id?: string; archive?: ReadonlyMap<string, ChapterEditions>};
type StorageReader = Pick<Storage, 'getItem'>;
const MAX_IDLE_MS = 7 * 86_400_000;
const validId = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(value);
export function needsStudyRepair(answer: Pick<StudyEvidence, 'status'>): boolean {
  return answer.status === 'incorrect' || answer.status === 'spelling';
}
const chapterIndex = (chapters: readonly DeepChapter[]) => new Map(chapters.map(chapter => [chapter.id, chapter]));
const orderTime = (a: {at: string; id: string}, b: {at: string; id: string}) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id);

function practiceEvidence(evidence: StudyEvidence, index: Map<string, DeepChapter>, includeChecks=false) {
  return evidence.action === 'attempt' && evidence.chapterVersion === DEEP_VERSION && (includeChecks || evidence.mode === 'practice')
    && index.get(evidence.chapterId)?.exercises.some(item => item.id === evidence.exerciseId && item.mode === evidence.mode);
}

function latestPractice(history: readonly StudyEvidence[], chapters: readonly DeepChapter[], includeChecks=false) {
  const index = chapterIndex(chapters);
  const latest = new Map<string, StudyEvidence>();
  for (const evidence of history) {
    if (!practiceEvidence(evidence, index, includeChecks) || !evidence.exerciseId) continue;
    const prior = latest.get(evidence.exerciseId);
    if (!prior || orderTime(prior, evidence) < 0) latest.set(evidence.exerciseId, evidence);
  }
  return latest;
}

export function parseStudySessionRoute(id: string | undefined, history: readonly StudyEvidence[], chapters: readonly DeepChapter[]): StudySessionRoute | null {
  const parts = id?.split('~');
  if (parts && parts.length > 2) return null;
  const index = chapterIndex(chapters);
  let source = parts?.[0];
  if (!source) {
    source = studyContinuation(chapters, history)?.chapter.id;
  }
  if (!source || (source !== 'mistakes' && !index.has(source))) return null;
  const size: StudySessionSize = parts?.[1] === '5' ? 5 : parts?.[1] === '15' ? 15 : 10;
  return {source, size, id: `${source}~${size}`};
}

/** A known practice attempt itself establishes that the chapter has been visited. */
export function selectStudyMistakes(history: readonly StudyEvidence[], chapters: readonly DeepChapter[]): StudySessionItem[] {
  return [...latestPractice(history, chapters, true).values()].filter(item => !isRetiredExercise(item.exerciseId!) && needsStudyRepair(item)).sort((a, b) => orderTime(b, a))
    .map(evidence => ({chapterId: evidence.chapterId, exerciseId: evidence.exerciseId!}));
}

export function selectStudySessionItems(route: StudySessionRoute, history: readonly StudyEvidence[], chapters: readonly DeepChapter[]): StudySessionItem[] {
  const index = chapterIndex(chapters);
  const bank = route.source === 'mistakes'
    ? selectStudyMistakes(history, chapters)
    : (index.get(route.source)?.exercises ?? []).filter(item => item.mode === 'practice' && !isRetiredExercise(item.id)).map(item => ({chapterId: route.source, exerciseId: item.id}));
  const latest = latestPractice(history, chapters);
  const priority = (item: StudySessionItem) => {
    const last = latest.get(item.exerciseId);
    return !last ? 0 : needsStudyRepair(last) ? 1 : last.status === 'pending' ? 2 : 3;
  };
  const pool = route.source === 'mistakes' ? bank : [...bank].sort((a, b) => priority(a) - priority(b)
    || (Date.parse(latest.get(a.exerciseId)?.at ?? '') || 0) - (Date.parse(latest.get(b.exerciseId)?.at ?? '') || 0));
  const kindOrder: Record<DeepExercise['kind'], number> = {choice: 0, gap: 1, transform: 2, edit: 2, explain: 3};
  const selected = pool.slice(0, route.size).sort((a, b) => {
    const first = index.get(a.chapterId)!.exercises.find(item => item.id === a.exerciseId)!;
    const second = index.get(b.chapterId)!.exercises.find(item => item.id === b.exerciseId)!;
    return kindOrder[first.kind] - kindOrder[second.kind];
  });
  if (index.get(route.source)?.level !== 'B2') return selected;
  return spacePracticeAnswers(selected, entry => index.get(entry.chapterId)!.exercises.find(item => item.id === entry.exerciseId)!.answers);
}

/** A little authored context before practice, without displaying the current answer key. */
export function studySessionPreparation(chapter: DeepChapter, current: DeepExercise, visibleTexts: readonly string[] = []) {
  const normalize = (text: string) => text.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').replace(/\s+/g, ' ').trim();
  const answers = [...new Set(current.answers.flatMap(answer => [normalize(answer), normalizeDeep(answer)]).filter(Boolean))];
  const safe = (text: string) => !answers.some(answer => normalize(text).includes(answer));
  const example = (chapter.examples ?? []).find(example => safe([example.ro, example.ru, example.why].join(' ')));
  const visible = normalize([...visibleTexts, example?.ro ?? ''].join(' '));
  const mentioned = (word: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${normalize(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'u').test(visible);
  const vocabulary = (chapter.vocabulary ?? []).filter(word => safe(word.ro + ' ' + word.ru))
    .sort((a, b) => Number(mentioned(b.ro)) - Number(mentioned(a.ro))).slice(0, 4)
    .map(word => ({ro: word.ro, ru: word.ru}));
  return {vocabulary, example};
}

/** Detect changed authored exercises even when a content edit preserves DEEP_VERSION. */
function contentKey(items: readonly StudySessionItem[], chapters: readonly DeepChapter[], archive?: Options['archive'], rules?: 8 | 9 | 10 | 12 | 13) {
  const index = chapterIndex(chapters);
  const text = JSON.stringify(items.map(({chapterId, exerciseId}) => {
    const exercise = index.get(chapterId)?.exercises.find(item => item.id === exerciseId);
    return [chapterId, archive && exercise && rules ? priorPracticeExercise(exercise, archive.get(chapterId), rules) : exercise];
  }));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16);
}

function queueFor(round: StudySessionState) {
  const missed = new Set(round.attempts.filter(attempt => attempt.pass === 'first' && needsStudyRepair(attempt)).map(attempt => attempt.exerciseId));
  const repairs = round.attempts.filter(attempt => attempt.pass === 'repair');
  const answeredRepairs = new Set(repairs.map(attempt => attempt.exerciseId));
  return [
    ...round.items.map(item => ({item, pass: 'first' as const})),
    ...repairs.map(({chapterId, exerciseId}) => ({item: {chapterId, exerciseId}, pass: 'repair' as const})),
    ...round.items.filter(item => missed.has(item.exerciseId) && !answeredRepairs.has(item.exerciseId))
      .map(item => ({item, pass: 'repair' as const})),
  ];
}

function withPhase(round: StudySessionState): StudySessionState {
  const step = queueFor(round)[round.acknowledged];
  return {...round, phase: step?.pass ?? 'complete'};
}

export function startStudySession(route: StudySessionRoute, history: readonly StudyEvidence[], accountScope: string | null, options: Options): StudySessionState | null {
  const chapters = options.chapters;
  const items = selectStudySessionItems(route, history, chapters);
  if (!items.length) return null;
  const at = new Date(options.now ?? Date.now()).toISOString();
  const selected = new Map(items.map(item => [item.exerciseId, item.chapterId]));
  return {
    format: 'romana-short-session', version: 1, chapterVersion: DEEP_VERSION, accountScope,
    id: options.id ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
    route: {...route}, createdAt: at, updatedAt: at,
    contentKey: contentKey(items, chapters), items,
    baselineEventIds: [...new Set(history.filter(evidence => evidence.action === 'attempt' && evidence.exerciseId
      && selected.get(evidence.exerciseId) === evidence.chapterId).map(evidence => evidence.id))],
    attempts: [], acknowledged: 0, draft: '', helpedExerciseIds: [], hintOpen: false, phase: 'first',
  };
}

export function studySessionStep(round: StudySessionState): StudySessionStep | null {
  const queue = queueFor(round);
  const current = queue[round.acknowledged];
  if (!current) return null;
  const feedback = round.attempts.find(attempt => attempt.pass === current.pass
    && attempt.exerciseId === current.item.exerciseId && attempt.chapterId === current.item.chapterId);
  return {...current,
    position: current.pass === 'first' ? round.acknowledged + 1 : round.acknowledged - round.items.length + 1,
    total: current.pass === 'first' ? round.items.length : queue.length - round.items.length,
    ...(feedback ? {feedback} : {}),
  };
}

function checkedAttempt(evidence: StudyEvidence, item: StudySessionItem, pass: Pass, chapters: readonly DeepChapter[]): StudySessionAttempt {
  const exercise = chapterIndex(chapters).get(item.chapterId)?.exercises.find(value => value.id === item.exerciseId);
  if (!exercise || !validId(evidence.id) || evidence.action !== 'attempt' || evidence.chapterVersion !== DEEP_VERSION || evidence.mode !== exercise.mode
    || evidence.chapterId !== item.chapterId || evidence.exerciseId !== item.exerciseId || typeof evidence.answer !== 'string'
    || !evidence.answer.trim() || evidence.answer.length > 4000 || !Number.isFinite(Date.parse(evidence.at))) {
    throw new Error('Эта учебная запись не относится к текущему заданию.');
  }
  const result = studyAnswerFeedback(evidence.answer, exercise, evidence);
  return {...item, eventId: evidence.id, at: evidence.at, pass, answer: evidence.answer, ...result, assisted: evidence.assisted === true || pass === 'repair'};
}

/** The caller passes the event returned by learning.send, never a locally asserted score. */
export function recordStudySessionAttempt(round: StudySessionState, evidence: StudyEvidence, chapters: readonly DeepChapter[]): StudySessionState {
  if (round.attempts.some(attempt => attempt.eventId === evidence.id)) return round;
  const step = studySessionStep(round);
  if (!step || step.feedback) return round;
  if (round.baselineEventIds.includes(evidence.id) || Date.parse(evidence.at) < Date.parse(round.createdAt)) throw new Error('Эта попытка уже была до начала подхода.');
  const result = checkedAttempt(evidence, step.item, step.pass, chapters);
  return withPhase({...round, attempts: [...round.attempts, result], draft: result.answer,
    updatedAt: new Date(Math.max(Date.parse(round.updatedAt), Date.parse(evidence.at))).toISOString()});
}

export function advanceStudySession(round: StudySessionState, now = Date.now()): StudySessionState {
  if (!studySessionStep(round)?.feedback) return round;
  return withPhase({...round, acknowledged: round.acknowledged + 1, draft: '', hintOpen: false,
    updatedAt: new Date(Math.max(Date.parse(round.updatedAt), now)).toISOString()});
}

export function studySessionReport(round: StudySessionState) {
  const first = round.attempts.filter(attempt => attempt.pass === 'first');
  const repairs = round.attempts.filter(attempt => attempt.pass === 'repair');
  return {
    total: round.items.length, answered: first.length, attempts: round.attempts.length,
    independent: first.filter(attempt => attempt.status === 'correct' && !attempt.assisted).length,
    assisted: first.filter(attempt => attempt.status === 'correct' && attempt.assisted).length,
    assistedFirst: first.filter(attempt => attempt.assisted).length,
    repaired: repairs.filter(attempt => attempt.status === 'correct').length,
    deferred: repairs.filter(needsStudyRepair).length,
    pending: first.filter(attempt => attempt.status === 'pending').length,
    repairRemaining: queueFor(round).length - round.items.length - repairs.length,
  };
}

export function reconcileStudySession(round: StudySessionState, history: readonly StudyEvidence[], chapters: readonly DeepChapter[]): StudySessionState {
  const byId = new Map(history.map(evidence => [evidence.id, evidence]));
  let changed = false;
  const attempts = round.attempts.map(attempt => {
    const evidence = byId.get(attempt.eventId);
    if (!evidence) return attempt; // Pending events remain owned by the sync recovery mechanism.
    const checked = checkedAttempt(evidence, attempt, attempt.pass, chapters);
    if (JSON.stringify(checked) === JSON.stringify(attempt)) return attempt;
    changed = true;
    return checked;
  });
  let next = changed ? withPhase({...round, attempts}) : round;
  const step = studySessionStep(next);
  const previous = studySessionStep(round);
  if (changed && (step?.item.exerciseId !== previous?.item.exerciseId || step?.pass !== previous?.pass)) {
    next = {...next, draft: '', hintOpen: false};
  }
  if (!step || step.feedback || !next.draft.trim()) return next;
  const excluded = new Set([...next.baselineEventIds, ...next.attempts.map(attempt => attempt.eventId)]);
  const earliest = Math.max(Date.parse(next.createdAt), Date.parse(next.attempts.at(-1)?.at ?? next.createdAt));
  // Only the exact current draft can recover a send interrupted before local persistence.
  // Do not consume unrelated answers from another tab or silently skip their explanations.
  const chapter = chapterIndex(chapters).get(step.item.chapterId);
  const candidate = history.filter(evidence => !excluded.has(evidence.id) && evidence.action === 'attempt'
    && evidence.chapterVersion === DEEP_VERSION && evidence.chapterId === step.item.chapterId
    && evidence.exerciseId === step.item.exerciseId && chapter && !previousExercise(chapter, step.item.exerciseId, evidence.rules)
    && evidence.answer === next.draft && Date.parse(evidence.at) >= earliest)
    .sort(orderTime)[0];
  if (candidate) next = recordStudySessionAttempt(next, candidate, chapters);
  return next;
}

export function studySessionStorageKey(accountScope: string | null): string | null {
  return accountScope && /^[a-f0-9]{64}$/.test(accountScope) ? `romana-study-session-v1:${accountScope}` : null;
}

function parseStoredSession(raw: unknown, accountScope: string | null, now: number) {
  if (!studySessionStorageKey(accountScope) || (typeof raw === 'string' && raw.length > 1_000_000)) return null;
  const saved = (typeof raw === 'string' ? JSON.parse(raw) : raw) as StudySessionState | null;
  if (!saved || Array.isArray(saved) || saved.format !== 'romana-short-session' || saved.version !== 1 || saved.chapterVersion !== DEEP_VERSION
    || saved.accountScope !== accountScope || !validId(saved.id)) return null;
  const created = Date.parse(saved.createdAt), updated = Date.parse(saved.updatedAt);
  if (!Number.isFinite(created) || !Number.isFinite(updated) || created > updated || updated > now + 60_000 || now - updated > MAX_IDLE_MS) return null;
  const route = saved.route;
  if (!route || ![5, 10, 15].includes(route.size) || route.id !== `${route.source}~${route.size}`) return null;
  if (!Array.isArray(saved.items) || saved.items.length > route.size) return null;
  if (!saved.items.length && !(route.source === 'mistakes' && saved.retiredInputs?.length)) return null;
  const selected = new Set<string>();
  for (const item of saved.items) {
    if (!item || !validId(item.chapterId) || !validId(item.exerciseId) || selected.has(item.exerciseId)
      || (route.source !== 'mistakes' && item.chapterId !== route.source)) return null;
    selected.add(item.exerciseId);
  }
  if (saved.retiredInputs !== undefined) {
    // A shorter follow-up round can still carry the previous round's archive.
    if (!Array.isArray(saved.retiredInputs) || saved.retiredInputs.length > 15) return null;
    for (const input of saved.retiredInputs) {
      if (!input || !validId(input.chapterId) || !validId(input.exerciseId) || selected.has(input.exerciseId)
        || !isRetiredExercise(input.exerciseId) || (route.source !== 'mistakes' && input.chapterId !== route.source)
        || typeof input.draft !== 'string' || input.draft.length > 4000 || typeof input.hintOpen !== 'boolean'
        || typeof input.helped !== 'boolean' || !['first', 'repair'].includes(input.pass)) return null;
      selected.add(input.exerciseId);
    }
  }
  return saved;
}

function storedRound(storage: StorageReader, accountScope: string | null, now = Date.now()) {
  try {
    const key = studySessionStorageKey(accountScope);
    if (!key) return null;
    const raw = storage.getItem(key);
    if (!raw) return null;
    const saved = parseStoredSession(raw, accountScope, now);
    return saved ? {raw, saved} : null;
  } catch {
    return null;
  }
}

/** Identify the bundles to load. Use restoreStudySession before resuming the draft. */
export function readStoredStudySessionCandidate(storage: StorageReader, accountScope: string | null, now = Date.now()) {
  const candidate = storedRound(storage, accountScope, now);
  if (!candidate) return null;
  const {raw, saved} = candidate;
  const items = [...saved.items, ...(saved.retiredInputs ?? [])];
  return {raw, chapterIds: [...new Set(items.map(item => item.chapterId))]};
}

/** Only fetch archives for old A1 rounds. Parked mistake rounds can span chapters. */
export function sessionArchiveIds(storage: StorageReader, accountScope: string | null, chapters: readonly DeepChapter[], source?: string) {
  const key = studySessionStorageKey(accountScope);
  if (!key) return [];
  const ids = new Set<string>();
  const index = chapterIndex(chapters);
  for (const name of source === 'mistakes' ? [key, key + ':mistakes'] : [key]) {
    try {
      const saved = parseStoredSession(storage.getItem(name), accountScope, Date.now());
      if (!saved || saved.contentKey === contentKey(saved.items, chapters)) continue;
      for (const {chapterId, exerciseId} of saved.items) {
        const entry = index.get(chapterId)?.editionIndex?.[exerciseId];
        if (entry && (('before9' in entry && entry.before9) || ('before10' in entry && entry.before10)
          || ('before11' in entry && entry.before11) || ('before13' in entry && entry.before13)
          || ('before14' in entry && entry.before14))) ids.add(chapterId);
      }
    } catch { /* Ignore malformed storage, as in storedRound. */ }
  }
  return [...ids];
}

/** Cached cursors are untrusted; grades and receipts are rebuilt from accepted history. */
export function restoreStudySession(raw: unknown, accountScope: string | null, history: readonly StudyEvidence[], options: Options): StudySessionState | null {
  try {
    const saved = parseStoredSession(raw, accountScope, options.now ?? Date.now());
    if (!saved) return null;
    const chapters = options.chapters;
    const route = saved.route;
    if (!parseStudySessionRoute(route.id, history, chapters)) return null;
    const created = Date.parse(saved.createdAt), updated = Date.parse(saved.updatedAt);
    const index = chapterIndex(chapters);
    const selected = new Map<string, string>();
    for (const item of [...saved.items, ...(saved.retiredInputs ?? [])]) {
      if (!index.get(item.chapterId)?.exercises.some(exercise => exercise.id === item.exerciseId && (route.source==='mistakes'||exercise.mode === 'practice'))) return null;
    }
    for (const item of saved.items) selected.set(item.exerciseId, item.chapterId);
    const currentKey = contentKey(saved.items, chapters);
    if (saved.contentKey !== currentKey) {
      // Match the entire saved round against one edition, including mixed A1/A2 rounds.
      const archive = options.archive;
      if (!archive || !([13, 12, 10, 9, 8] as const).some(rules =>
        saved.contentKey === contentKey(saved.items, chapters, archive, rules))) return null;
    }
    const byId = new Map(history.map(evidence => [evidence.id, evidence]));
    if (!Array.isArray(saved.baselineEventIds) || saved.baselineEventIds.length > 100_000
      || new Set(saved.baselineEventIds).size !== saved.baselineEventIds.length
      || saved.baselineEventIds.some(id => {
        const evidence = byId.get(id);
        return !validId(id) || !evidence || evidence.action !== 'attempt' || !evidence.exerciseId
          || selected.get(evidence.exerciseId) !== evidence.chapterId || Date.parse(evidence.at) > created + 60_000;
      })) return null;
    if (route.source === 'mistakes') {
      const baseline = saved.baselineEventIds.map(id => byId.get(id)!);
      const originallyMissed = new Set([...latestPractice(baseline, chapters, true).values()]
        .filter(needsStudyRepair).map(item => item.exerciseId));
      if (saved.items.some(item => !originallyMissed.has(item.exerciseId))) return null;
    }
    if (!Array.isArray(saved.attempts) || saved.attempts.length > saved.items.length * 2 || !Number.isInteger(saved.acknowledged)
      || saved.acknowledged < 0 || saved.acknowledged > saved.attempts.length || saved.attempts.length - saved.acknowledged > 1
      || typeof saved.draft !== 'string' || saved.draft.length > 4000 || typeof saved.hintOpen !== 'boolean'
      || !Array.isArray(saved.helpedExerciseIds) || new Set(saved.helpedExerciseIds).size !== saved.helpedExerciseIds.length
      || saved.helpedExerciseIds.some(id => !selected.has(id))) return null;
    let round: StudySessionState = {
      format: 'romana-short-session', version: 1, chapterVersion: DEEP_VERSION, accountScope,
      id: saved.id, route: {...route}, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
      contentKey: currentKey, items: saved.items.map(item => ({...item})), baselineEventIds: [...saved.baselineEventIds],
      attempts: [], acknowledged: 0, draft: '', helpedExerciseIds: [...saved.helpedExerciseIds], hintOpen: false, phase: 'first',
      ...(saved.retiredInputs && {retiredInputs: saved.retiredInputs}),
    };
    if (!round.items.length) round.phase = 'complete';
    const used = new Set<string>();
    const repaired = new Set<string>();
    for (let i = 0; i < saved.attempts.length; i++) {
      const cached = saved.attempts[i];
      const id = cached?.eventId;
      const evidence = byId.get(id);
      if (!validId(id) || used.has(id) || !evidence) return null;
      const owner = index.get(evidence.chapterId);
      if (owner && evidence.exerciseId && previousExercise(owner, evidence.exerciseId, evidence.rules)) return null;
      used.add(id);
      const pass = i < round.items.length ? 'first' : 'repair';
      if (cached.pass !== pass || cached.exerciseId !== evidence.exerciseId || cached.chapterId !== evidence.chapterId) return null;
      if (pass === 'first') {
        const before = round.attempts.length;
        round = recordStudySessionAttempt(round, evidence, chapters);
        if (round.attempts.length !== before + 1) return null;
      } else {
        const item = round.items.find(item => item.exerciseId === cached.exerciseId);
        if (!item || repaired.has(item.exerciseId) || saved.baselineEventIds.includes(id)
          || Date.parse(evidence.at) < created) return null;
        repaired.add(item.exerciseId);
        // A confirmed first-pass grade can remove the miss after the repair was sent.
        const receipt = checkedAttempt(evidence, item, pass, chapters);
        round = withPhase({...round, attempts: [...round.attempts, receipt]});
      }
      if (i < saved.acknowledged) round = advanceStudySession(round, updated);
    }
    const cachedStep = queueFor(saved)[saved.acknowledged];
    const restoredStep = studySessionStep(round);
    const sameStep = cachedStep?.pass === restoredStep?.pass && cachedStep?.item.exerciseId === restoredStep?.item.exerciseId;
    round = {...round, updatedAt: saved.updatedAt, draft: restoredStep?.feedback?.answer ?? (sameStep ? saved.draft : ''), hintOpen: sameStep && saved.hintOpen};
    if (round.hintOpen) {
      const current = studySessionStep(round);
      if (current && !round.helpedExerciseIds.includes(current.item.exerciseId)) round.helpedExerciseIds.push(current.item.exerciseId);
    }
    // Validate the entire saved round first. Removing closed items earlier would
    // shift attempts, repairs and a possibly assisted draft onto another question.
    if (round.items.some(item => isRetiredExercise(item.exerciseId))) {
      const active = (item: StudySessionItem) => !isRetiredExercise(item.exerciseId);
      const items = round.items.filter(active);
      // The persisted cursor owns the text, even when a corrected grade has
      // changed the repair queue during replay.
      const retiredInputs = [...(round.retiredInputs ?? [])];
      for (const {chapterId, exerciseId} of round.items.filter(item => !active(item))) {
        const current = cachedStep?.item.exerciseId === exerciseId;
        const hintOpen = current && saved.hintOpen;
        retiredInputs.push({chapterId, exerciseId, draft: current ? saved.draft : '', hintOpen,
          helped: hintOpen || saved.helpedExerciseIds.includes(exerciseId), pass: current ? cachedStep.pass : 'first'});
      }
      if (!items.length && route.source !== 'mistakes') {
        const fresh = startStudySession(route, history, accountScope, {...options, id: round.id});
        return fresh && {...fresh, retiredInputs};
      }
      round = withPhase({...round, items, retiredInputs, contentKey: contentKey(items, chapters),
        attempts: round.attempts.filter(active),
        acknowledged: round.attempts.slice(0, round.acknowledged).filter(active).length,
        baselineEventIds: round.baselineEventIds.filter(id => !isRetiredExercise(byId.get(id)!.exerciseId!)),
        helpedExerciseIds: round.helpedExerciseIds.filter(id => !isRetiredExercise(id)),
        ...(restoredStep && !active(restoredStep.item) && {draft: '', hintOpen: false}),
      });
    }
    return reconcileStudySession(round, history, chapters);
  } catch {
    return null;
  }
}

export function readStoredStudySession(storage: StorageReader, accountScope: string | null, history: readonly StudyEvidence[], options: Options): StudySessionState | null {
  const now = options.now ?? Date.now();
  const candidate = readStoredStudySessionCandidate(storage, accountScope, now);
  return candidate ? restoreStudySession(candidate.raw, accountScope, history, {...options, now}) : null;
}

function hasMistakeArchive(round: StudySessionState) {
  // До первого восстановления снятые задания ещё находятся в самой очереди.
  return round.route.source === 'mistakes'
    && (!!round.retiredInputs?.length || round.items.some(item => isRetiredExercise(item.exerciseId)));
}

/** Перед заменой активного подхода сохраняем факультатив или разбор со снятыми заданиями. */
export function saveStoredStudySession(storage: Pick<Storage, 'getItem' | 'setItem'>, round: StudySessionState, now = Date.now()) {
  const key = studySessionStorageKey(round.accountScope);
  if (!key) return;
  const prior = storedRound(storage, round.accountScope, now);
  if (prior && prior.saved.route.source !== round.route.source
    && (isOptionalChapter(prior.saved.route.source) || hasMistakeArchive(prior.saved))) {
    storage.setItem(key + ':' + prior.saved.route.source, prior.raw);
  }
  storage.setItem(key, JSON.stringify(round));
}

/** Только при явном входе в тему или «Мои ошибки». «Сегодня» читает активный подход. */
export function readOptionalStudySession(storage: StorageReader, accountScope: string | null, source: string,
  history: readonly StudyEvidence[], options: Options) {
  const key = studySessionStorageKey(accountScope);
  if (!key || !(isOptionalChapter(source) || source === 'mistakes')) return null;
  try {
    const active = storedRound(storage, accountScope, options.now);
    const raw = active?.saved.route.source === source ? active.raw : storage.getItem(key + ':' + source);
    const round = restoreStudySession(raw, accountScope, history, options);
    return round?.route.source === source ? round : null;
  } catch {
    return null;
  }
}

/** A chapter link may resume a parked round. An untargeted entry follows the required path. */
export function openStudySession(id: string | undefined, history: readonly StudyEvidence[], accountScope: string | null,
  memory: StudySessionState | null, storage: StorageReader | null, options: Options) {
  const requested = parseStudySessionRoute(id, history, options.chapters);
  const optional = requested && isOptionalChapter(requested.source);
  let saved = memory?.accountScope === accountScope && memory.chapterVersion === DEEP_VERSION ? memory : null;
  if (saved?.items.some(item => isRetiredExercise(item.exerciseId))) {
    saved = restoreStudySession(saved, accountScope, history, options);
  }
  if (storage && (optional || requested?.source === 'mistakes') && saved?.route.source !== requested.source) {
    saved = readOptionalStudySession(storage, accountScope, requested.source, history, options);
  } else if (storage && !saved) {
    saved = readStoredStudySession(storage, accountScope, history, options);
  }
  if (!id && saved && (isOptionalChapter(saved.route.source) || hasMistakeArchive(saved)
    || saved.items.some(item => isOptionalChapter(item.chapterId)))) {
    saved = null;
  }
  if (saved && (!id || saved.route.id === requested?.id
    || ((optional || hasMistakeArchive(saved)) && saved.route.source === requested?.source))) {
    return {route: saved.route, round: saved, resumed: true};
  }
  return {route: requested, round: requested && startStudySession(requested, history, accountScope, options), resumed: false};
}
