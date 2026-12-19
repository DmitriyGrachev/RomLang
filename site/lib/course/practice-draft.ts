import type {DeepChapter,DeepExercise,StudyEvidence} from './deep-types.ts';
import {previousExercise} from './editions.ts';
import {GRADING_RULES} from './grading-rules.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {isRetiredExercise} from './learner-path.ts';
import {controlSeries, retentionAccess, retentionSeries} from './deep-progress.ts';
import {orderedOptions} from './exercise-order.ts';
import {lessonAnswerSelection} from './lesson-session.ts';

type Mode=DeepExercise['mode'];
export const PRACTICE_ANSWER_LIMIT = 4000;

/** Both practice routes store text. Keep the clicked positions while editing
 * identical tiles, then recover a distinct set of positions on resume. */
export function practiceTiles(item: DeepExercise, answer: string, selected?: number[], repair = false) {
  if (item.template !== 'T3' || !item.tokens?.length) return;
  const id = repair ? item.id + ':repair' : item.id;
  const tokens = orderedOptions(item.tokens, id);
  const phrase = (indices: number[]) => indices.map(index => tokens[index]).join(' ');
  const selectedIndices = selected && selected.every(index => tokens[index] !== undefined)
    && new Set(selected).size === selected.length && phrase(selected) === answer
    ? selected
    : lessonAnswerSelection({kind: 'practice', id, exercise: item, repair}, answer);
  return {tokens, selectedIndices, phrase};
}

type Input = {answer:string;help:boolean;wordHelp:boolean;retrying?:boolean};
type SavedInput = Input & {mode:Mode;id:string;archived?:boolean};

export function assistedInput(input: Input) {
 return input.help || input.wordHelp || !!input.retrying;
}

export function archiveAssistedInput(inputs: SavedInput[] = [], mode: Mode, id: string, input: Input) {
 return [...inputs.filter(entry => !entry.archived || entry.mode !== mode || entry.id !== id),
   {...input, mode, id, archived: true}];
}

export function insertPracticeLetter(answer: string, letter: string, start: number, end: number) {
 const next = answer.slice(0, start) + letter + answer.slice(end);
 return next.length <= PRACTICE_ANSWER_LIMIT ? next : answer;
}
export type PracticeDraft=Input & {rules?:number;droppedDraft?:boolean;version:string;mode:Mode;ids:string[];index:number;receipt:string;choiceRun?:number;inputs?:SavedInput[];previousReceipt?:string;runReceipts?:string[];automatic?:boolean};
const guestDrafts=new Map<string,string>();

function practiceKey(scope: string | null, route: string) {
  return 'romana-deep-practice:' + DEEP_VERSION + ':' + (scope ?? 'guest') + ':' + route;
}

// A submitted answer can change the automatically selected mode before the next page load.
export function unfinishedCheckMode(scope: string | null, chapter: DeepChapter) {
  for (const mode of ['retention', 'control', 'practice'] as const) {
    try {
      const key = practiceKey(scope, chapter.id + '~' + mode);
      const raw = scope ? window.sessionStorage.getItem(key) : guestDrafts.get(key);
      if (!raw || raw.length > (1 + 4 * chapter.exercises.length) * 26000) continue;
      const saved = JSON.parse(raw) as PracticeDraft;
      if (saved.version === DEEP_VERSION && saved.automatic === true && Array.isArray(saved.ids)
        && saved.index >= 0 && saved.index < saved.ids.length && (saved.receipt || saved.runReceipts?.length)) {
        return mode;
      }
    } catch { /* Missing or unreadable storage leaves selection to the normal schedule. */ }
  }
}

/** Ask only on restoration, never when the learner requests a hint in the open form. */
export function needsDraftChoice(draft: PracticeDraft) {
 const id = draft.ids[draft.index];
 return !!id && (assistedInput(draft) || (!draft.answer && !!draft.inputs?.some(input =>
   input.archived && input.mode === draft.mode && input.id === id)));
}

export function preparePracticeAttempt(
 chapter: DeepChapter, item: DeepExercise, history: StudyEvidence[], now: number,
 shown: 'training' | 'evidence', answer: string, assisted: boolean,
) {
 const actual = retentionAccess(chapter, item, history, now, assisted).role;
 if (shown === 'training' && actual === 'evidence') return;
 return {chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer, assisted,
   ...(shown === 'training' || actual === 'training' ? {intent: 'training'} : {})};
}

export function practiceItems(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number){
 const items=mode==='retention'?retentionSeries(chapter,history,now):mode==='control'?controlSeries(chapter,history,now):chapter.exercises.filter(e=>e.mode===mode&&!isRetiredExercise(e.id));
 const selected=objectiveId?items.filter(e=>e.objectiveId===objectiveId):items;
 if (mode !== 'retention' || selected.length) return selected;
 const practice = chapter.exercises.filter(e=>e.mode==='practice'&&!isRetiredExercise(e.id)&&(!objectiveId||e.objectiveId===objectiveId));
 const seen = new Set(history.filter(e=>e.action==='attempt'&&e.chapterVersion===DEEP_VERSION).map(e=>e.exerciseId));
 const familiar = practice.filter(item=>seen.has(item.id));
 return familiar.length ? familiar : practice;
}

export function practiceSelection(chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number){
 const items = practiceItems(chapter, mode, history, objectiveId, now);
 const training = mode === 'retention' && items[0]?.mode === 'practice';
 return {mode: training ? 'practice' as const : mode, ids: items.map(e=>e.id)};
}

/** Keep input with its original question when another series takes priority. */
export function changePracticeItem(saved: PracticeDraft, next: Pick<PracticeDraft,'mode'|'ids'|'index'>): PracticeDraft {
 const {mode, ids, index, answer, help, wordHelp, retrying, receipt} = saved;
 const id = ids[index];
 const inputs = (saved.inputs ?? []).filter(input => input.archived || input.mode !== mode || input.id !== id);
 if (id && !receipt && (answer || assistedInput(saved))) {
   inputs.push({mode, id, answer, help, wordHelp, retrying, ...(isRetiredExercise(id) && {archived: true})});
 }
 const match = inputs.find(input => !input.archived && input.mode === next.mode && input.id === next.ids[next.index]);
 const rest = inputs.filter(input => input !== match);
 const previousReceipt = receipt || saved.previousReceipt;
 return {
   ...(saved.runReceipts && index < ids.length && {runReceipts: saved.runReceipts}),
   ...(saved.droppedDraft && {droppedDraft: true}),
   version: DEEP_VERSION, mode: next.mode, ids: next.ids, index: next.index, receipt: '', answer: match?.answer ?? '',
   help: !!match?.help, wordHelp: !!match?.wordHelp, ...(match?.retrying && {retrying:true}),
   ...(rest.length && {inputs: rest}), ...(previousReceipt && {previousReceipt}),
 };
}

function validInput(input: Input) {
 return !!input && typeof input.answer === 'string' && input.answer.length <= PRACTICE_ANSWER_LIMIT &&
   typeof input.help === 'boolean' && typeof input.wordHelp === 'boolean' &&
   (input.retrying === undefined || typeof input.retrying === 'boolean');
}

export function readPracticeDraft(scope:string|null,route:string,chapter:DeepChapter,mode:Mode,history:StudyEvidence[],objectiveId?:string,now?:number):PracticeDraft{
 const key = practiceKey(scope, route);
 const fresh:PracticeDraft={version:DEEP_VERSION,...practiceSelection(chapter,mode,history,objectiveId,now),index:0,answer:'',help:false,wordHelp:false,receipt:''};
 try{
  const raw=scope?window.sessionStorage.getItem(key):guestDrafts.get(key);
  // A control can have a separate input in the delayed series. JSON may
  // escape a character as six bytes, even though the input limit is 4000.
  if(!raw||raw.length>(1+4*chapter.exercises.length)*26000)return fresh;
  let saved=JSON.parse(raw) as PracticeDraft;
  if(saved.version!==DEEP_VERSION||!['practice','control','retention'].includes(saved.mode)||!Array.isArray(saved.ids)||
   !saved.ids.length||saved.ids.length>chapter.exercises.length||new Set(saved.ids).size!==saved.ids.length||
   !Number.isInteger(saved.index)||saved.index<0||saved.index>saved.ids.length||typeof saved.receipt!=='string')return fresh;
  if (Array.isArray(saved.runReceipts)) {
    const receipts = new Set(saved.runReceipts);
    saved.runReceipts = history.filter(e => receipts.has(e.id) && e.action === 'attempt'
      && e.chapterId === chapter.id && (!objectiveId || e.objectiveId === objectiveId)
      && e.status && e.status !== 'submitted').map(e => e.id);
  } else delete saved.runReceipts;
  if (!validInput(saved)) {
    saved.answer = '';
    saved.help = saved.help === true;
    saved.wordHelp = saved.wordHelp === true;
    saved.retrying = saved.retrying === true;
    saved.receipt = '';
  }
  if (Array.isArray(saved.inputs)) {
    saved.inputs = saved.inputs.filter(input => validInput(input) &&
      (input.archived === undefined || (input.archived === true && (assistedInput(input) || isRetiredExercise(input.id)))) &&
      chapter.exercises.some(item => item.id === input.id && (!objectiveId || item.objectiveId === objectiveId) &&
        (item.mode === input.mode || (input.mode === 'retention' && item.mode === 'control'))))
      .slice(0, chapter.exercises.length * 4)
      .map(input => isRetiredExercise(input.id) ? {...input, archived: true} : input);
  } else delete saved.inputs;
  if(!saved.ids.every(id=>chapter.exercises.some(e=>e.id===id&&(!objectiveId||e.objectiveId===objectiveId)&&(e.mode===saved.mode||(saved.mode==='retention'&&e.mode==='control')))))return fresh;
  // Withdrawn inputs are archive-only. They never enter a revised question.
  const obsolete = (id: string) => !isRetiredExercise(id) && previousExercise(chapter, id, saved.rules);
  if (saved.inputs?.some(input => obsolete(input.id))) {
    saved.inputs = saved.inputs.filter(input => !obsolete(input.id));
    saved.droppedDraft = true;
  }
  const stored = saved.receipt && history.find(e => e.id === saved.receipt && e.action === 'attempt');
  const currentId = saved.ids[saved.index];
  if (currentId && (obsolete(currentId) || (stored && previousExercise(chapter, currentId, stored.rules)))) {
    if (saved.receipt) saved.previousReceipt = saved.receipt;
    else if (saved.answer || assistedInput(saved)) saved.droppedDraft = true;
    saved.answer = saved.receipt = '';
    saved.help = saved.wordHelp = false;
    delete saved.retrying;
  }
  delete saved.rules;
  // Append before mapping the cursor. A withdrawn last item can have a successor
  // in the new edition, even if none of the original items survived.
  if (saved.mode === 'practice' && saved.mode === fresh.mode && currentId) {
    const inDraft = new Set(saved.ids);
    for (const item of practiceItems(chapter, 'practice', history, objectiveId)) {
      if ((item.practiceRevision ?? 1) > 1 && !inDraft.has(item.id)) saved.ids.push(item.id);
    }
  }
  if (saved.ids.some(id => isRetiredExercise(id))) {
    const ids = saved.ids.filter(id => !isRetiredExercise(id));
    const index = saved.ids.slice(0, saved.index).filter(id => !isRetiredExercise(id)).length;
    if (currentId && isRetiredExercise(currentId)) {
      if (saved.mode !== fresh.mode || index >= ids.length) return changePracticeItem(saved, fresh);
      saved = changePracticeItem(saved, {mode: saved.mode, ids, index});
    } else {
      saved.ids = ids;
      saved.index = index;
    }
  }
  const first = chapter.exercises.find(item => item.id === fresh.ids[0]);
  const active = chapter.exercises.find(item => item.id === saved.ids[saved.index]);
  // An unconfirmed submission may still resolve. If it is returned to the
  // editor, never silently reuse the saved text as an independent answer.
  if (active && active.mode !== 'practice' && saved.receipt &&
    (!stored || stored.chapterId !== chapter.id || stored.exerciseId !== active.id ||
      stored.answer !== saved.answer || !stored.status || stored.status === 'submitted')) {
    saved.retrying = true;
  }
  if (active && saved.runReceipts && saved.receipt && (saved.mode === mode ||
    (mode === 'retention' && saved.mode === 'practice'))) return saved;
  if (!active || saved.mode !== fresh.mode) return changePracticeItem(saved, fresh);
  if (first && fresh.mode !== 'practice') {
    if (saved.receipt || !fresh.ids.includes(active.id)) return changePracticeItem(saved, fresh);
    if (mode === 'control' && first.id !== active.id) {
      const time = now ?? Date.now();
      const preferred = retentionAccess(chapter, first, history, time);
      const current = retentionAccess(chapter, active, history, time);
      if (preferred.available && (!current.available || (!preferred.familiarAt && current.familiarAt))) {
        return changePracticeItem(saved, fresh);
      }
    }
  }
  if (saved.mode === 'control') {
    const additions = fresh.ids.filter(id => !saved.ids.includes(id));
    if (additions.length) return {...saved, ids: [...saved.ids, ...additions]};
  }
  return saved;
 }catch{return fresh;}
}

export function savePracticeDraft(scope:string|null,route:string,draft:PracticeDraft){
 const key = practiceKey(scope, route);
 try{
  if(draft.index>=draft.ids.length&&!draft.inputs?.length){if(scope)window.sessionStorage.removeItem(key);else guestDrafts.delete(key);return;}
  const value=JSON.stringify({...draft, rules: GRADING_RULES, droppedDraft: undefined});
  if(scope)window.sessionStorage.setItem(key,value);else guestDrafts.set(key,value);
 }catch{/* Allow practice when browser storage is unavailable. */}
}
