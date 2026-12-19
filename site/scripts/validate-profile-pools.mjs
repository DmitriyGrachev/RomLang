import {checkAdditionalExercise, checkPhraseGoal, checkTemplate} from './validate-phrase-profile.mjs';

// Только эти четыре цели чтения проверяют распознавание без ввода ответа.
const recognitionOnlyA0 = new Set(['G.A0.01.o2', 'G.A0.02.o3', 'G.A0.08.o1', 'G.A0.08.o2']);
const families = items => new Set(items.map(e => e.familyId));

function checkGoals(chapter, items, withReserves, ensure) {
  // Retired tasks can still have contacts in a returning learner's history.
  const practice = families(chapter.exercises.filter(e => e.mode === 'practice'));
  const familiar = families(chapter.exercises.filter(e => e.mode !== 'retention'));
  for (const {id, skill} of chapter.objectives) {
    const own = items.filter(e => e.objectiveId === id && e.kind !== 'explain');
    const controls = own.filter(e => e.mode === 'control' && !practice.has(e.familyId));
    const delayed = own.filter(e => e.mode === 'retention' && !familiar.has(e.familyId));
    const regular = families(delayed.filter(e => !e.recovery));
    const recognition = chapter.level === 'A0' && skill === 'reading' && recognitionOnlyA0.has(id);
    ensure(own.some(e => e.mode === 'practice'), id + ': no graded preparation');
    ensure(families(controls).size >= 2, id + ': fewer than two independent control families');
    ensure(recognition || controls.some(e => e.kind !== 'choice' && !e.tokens), id + ': no generated control response');
    ensure(regular.size > 0, id + ': no fresh scheduled retention context');
    if (chapter.profile === 'phrase') {
      checkPhraseGoal(id, controls, delayed, ensure);
      ensure(own.filter(e => e.mode === 'retention').length === delayed.length,
        id + ': retention repeats a practice or control family');
    }
    if (withReserves) {
      ensure(delayed.some(e => e.recovery && !regular.has(e.familyId)), id + ': no independent recovery');
    }
  }
}

function checkLegacyMinimums(chapter, items, ensure) {
  const limits = chapter.level === 'B2'
    ? {practice: 20, control: 8, retention: 4}
    : {practice: 12, control: 6, retention: 3};
  for (const [mode, min] of Object.entries(limits)) {
    const count = items.filter(e => e.mode === mode && !e.recovery).length;
    ensure(count >= min, chapter.id + ': ' + mode + ' ' + count + '/' + min);
  }
  ensure(items.filter(e => e.kind === 'choice').length * 3 <= items.length,
    chapter.id + ': too much recognition-only practice');
}

export function checkAuthoredPool(chapter, ensure) {
  const {exercises} = chapter;
  checkGoals(chapter, exercises, false, ensure);
  if (chapter.profile === 'phrase') return;
  checkLegacyMinimums(chapter, exercises, ensure);
  const original = exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5);
  for (const e of original) {
    ensure([e.template, e.tokens, e.audio, e.choicesInRomanian, e.acceptMissingMarks].every(v => v === undefined),
      e.id + ': new exercise fields require policy 5');
  }
  if (original.length === exercises.length) return;
  checkLegacyMinimums(chapter, original, ensure);
  checkGoals({...chapter, exercises: original}, original, false, ensure);
  const revision = Math.max(1, ...original.filter(e => e.mode === 'practice').map(e => e.practiceRevision ?? 1));
  for (const e of exercises.slice(original.length)) {
    ensure(e.sinceSchedulePolicy === 5, e.id + ': append policy 5 additions after the original series');
    checkAdditionalExercise(e, ensure);
    if (e.mode === 'practice') ensure(e.practiceRevision === revision + 1, e.id + ': incorrect practiceRevision');
  }
}

// Pass the same catalog as the scheduler, after addRecoveryChecks, including retired IDs.
export function checkActivePools(chapters, retired, ensure) {
  if (!Array.isArray(retired)) {
    ensure(false, 'retired.json: expected an array of exercise IDs');
    return;
  }
  const removed = new Set(retired);
  ensure(removed.size === retired.length, 'retired.json: duplicate ID');
  const seen = new Set();
  for (const chapter of chapters) {
    const owners = new Map();
    for (const e of chapter.exercises) {
      ensure(!seen.has(e.id), e.id + ': duplicate exercise including recovery');
      seen.add(e.id);
      ensure(!owners.has(e.familyId) || owners.get(e.familyId) === e.objectiveId,
        e.id + ': family shared between objectives');
      owners.set(e.familyId, e.objectiveId);
      if (removed.has(e.id)) ensure((e.sinceSchedulePolicy ?? 1) < 5, e.id + ': cannot retire a new exercise');
      if (chapter.profile === 'phrase') checkTemplate(e, ensure);
      else if (e.sinceSchedulePolicy === 5) checkAdditionalExercise(e, ensure);
      if (e.recovery) {
        const valid = Array.isArray(e.answers) && e.answers.length &&
          e.answers.every(a => typeof a === 'string' && a.trim());
        ensure(e.mode === 'retention' && valid, e.id + ': invalid recovery');
        if (chapter.profile === 'phrase') ensure(e.template === 'T5', e.id + ': expected T5 recovery');
      }
    }
    checkGoals(chapter, chapter.exercises.filter(e => !removed.has(e.id)), true, ensure);
  }
  for (const id of removed) ensure(typeof id === 'string' && seen.has(id), 'retired.json: unknown ID ' + id);
}
