import type {LearningEvent, Snapshot} from './types.ts';
import {examRemaining} from './exam-engine.ts';
import {MAX_CLOCK_SKEW} from './event-clock.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {StudyValidationChapter} from './study-validation.ts';

export {MAX_CLOCK_SKEW};
export const CLOCK_RETRY = 'Часы устройств расходятся. Попробуй ещё раз через минуту.';

/** Only the submitting device orders new contacts after what it already knows.
 * Never shift timestamps of imported, queued or remotely delivered events. */
export function studyContactTime(
  chapter: Pick<StudyValidationChapter, 'id' | 'exercises'>, objectiveId: string,
  history: readonly StudyEvidence[], now: number,
) {
  const families = new Set(chapter.exercises.filter(item => item.objectiveId === objectiveId).map(item => item.familyId));
  const targets = new Set(chapter.exercises.filter(item => families.has(item.familyId)).map(item => item.id));
  for (const e of history) {
    if (e.chapterId === chapter.id && e.exerciseId && (e.objectiveId === objectiveId || families.has(e.familyId!))) {
      targets.add(e.exerciseId);
    }
  }
  let at = now;
  for (const e of history) {
    if (e.chapterId !== chapter.id) continue;
    if (e.action === 'help' ? targets.has(e.targetId!) :
      e.action === 'attempt' && (e.objectiveId === objectiveId || targets.has(e.exerciseId!))) {
      at = Math.max(at, Date.parse(e.at) + 1);
    }
  }
  return at <= now + MAX_CLOCK_SKEW ? at : undefined;
}

function listeningContactTime(history: readonly StudyEvidence[], target: string, now: number) {
  let at = now;
  for (const e of history) {
    if (e.action === 'help' ? e.targetId === target :
      e.action === 'listening' && target === e.chapterId + '.listen.' + (e.scenario ?? 'main')) {
      at = Math.max(at, Date.parse(e.at) + 1);
    }
  }
  return at;
}

function latestPaperContact(exams: Snapshot['exams'], paperId: string, submitting?: string) {
  let latest = -Infinity;
  for (const s of Object.values(exams)) {
    if (s.paper.id !== paperId) continue;
    if (s.id === submitting) {
      for (const edit of Object.values(s.answerAt ?? {})) latest = Math.max(latest, Date.parse(edit));
    }
    latest = Math.max(latest, Date.parse(s.submittedAt ?? s.startedAt));
    const reveal = s.lastRevealAt ?? s.firstRevealAt;
    if (reveal) latest = Math.max(latest, Date.parse(reveal));
    for (const result of Object.values(s.results)) {
      if (result.submittedAt) latest = Math.max(latest, Date.parse(result.submittedAt));
    }
    for (const review of s.reviews) latest = Math.max(latest, Date.parse(review.at));
  }
  return latest;
}

export function orderNewContact(
  event: LearningEvent, chapters: Map<string, StudyValidationChapter> | undefined, snapshot: Snapshot, clock: number,
) {
  const now = Date.parse(event.at);
  if (!Number.isFinite(now) || !event.payload) return event;
  const limit = Math.min(now, clock) + MAX_CLOCK_SKEW;
  const {action, chapterId, exerciseId, targetId, scenario = 'main', sessionId, paperId} = event.payload;
  let at: number | undefined = now;
  if (event.type === 'study') {
    const chapter = chapters?.get(String(chapterId));
    if (action === 'listening' || (action === 'help' && String(targetId).startsWith(chapterId + '.listen.'))) {
      const target = action === 'help' ? String(targetId) : chapterId + '.listen.' + scenario;
      at = listeningContactTime(snapshot.study, target, now);
    } else if (action === 'attempt' || action === 'help') {
      const item = chapter?.exercises.find(e => e.id === (action === 'help' ? targetId : exerciseId));
      if (chapter && item) at = studyContactTime(chapter, item.objectiveId, snapshot.study, now);
    } else return event;
  } else if (event.type === 'exam') {
    if (Object.hasOwn(event.payload, 'deviceAt')) throw new Error('Некорректное время устройства');
    const session = snapshot.exams[String(sessionId)];
    const paper = action === 'start' ? paperId : session?.paper.id;
    if (typeof paper !== 'string') return event;
    if (['start','help','reveal','submit-part','review'].includes(String(action))) {
      at = Math.max(now, latestPaperContact(snapshot.exams, paper, action === 'submit-part' ? session.id : undefined) + 1);
    } else {
      // The previous submission can sort later than the start of this timer.
      const previous = session.profile.parts[session.partIndex - 1]?.id;
      const opened = previous ? session.results[previous]?.submittedAt : session.startedAt;
      at = Math.max(now, Date.parse(opened ?? session.partStartedAt));
      if (action === 'answer') {
        const edit = session.answerAt?.[String(event.payload.itemId)];
        if (edit) at = Math.max(at, Date.parse(edit) + 1);
      }
    }
    if (action === 'submit-part' && at > limit && examRemaining(session, now) === 0) {
      // Preserve an explicitly supplied value for strict ingress validation.
      return {...event, at: new Date(at).toISOString(), payload: {timerClamp: true, ...event.payload}};
    }
    const timed = action === 'start' ? event.payload.mode === 'timed' : session.mode === 'timed';
    if (timed && at > now && at <= limit && (action === 'start' || action === 'answer' || action === 'submit-part')) {
      // An edit on a slower device may coincide with the known section start.
      const deviceTime = action === 'answer' ? Math.max(now, Date.parse(session.partStartedAt)) : now;
      if (action === 'submit-part' && now < Date.parse(session.partStartedAt)) throw new Error(CLOCK_RETRY);
      if (at > deviceTime) event = {...event, payload: {...event.payload, deviceAt: new Date(deviceTime).toISOString()}};
    }
  } else return event;
  if (at === undefined || at > limit) throw new Error(CLOCK_RETRY);
  return at > now ? {...event, at: new Date(at).toISOString()} : event;
}

// An expired timer can cross the clock limit only by following a known paper contact.
export function followsExpiredTimer(event: LearningEvent, exams: Snapshot['exams'], limit: number) {
  if (event.type !== 'exam' || event.payload?.action !== 'submit-part' || event.payload.timerClamp !== true) return false;
  const session = exams[String(event.payload.sessionId)];
  return !!session && examRemaining(session, limit) === 0 &&
    Date.parse(event.at) <= latestPaperContact(exams, session.paper.id, session.id) + 1;
}

export function newLearningEvent(
  type: LearningEvent['type'],
  payload: LearningEvent['payload'],
  at = new Date().toISOString(),
): LearningEvent {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return {id, type, payload, at};
}
