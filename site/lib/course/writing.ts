import type {Snapshot,WritingScenario} from './types.ts';
import type {AcademyUnit,WorkshopTask} from './academy-types.ts';

export function writingChecks(text:string,target:[number,number]){
 const words=text.match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu)??[];
 const lower=text.toLocaleLowerCase('ro');
 const connectors=['deoarece','pentru că','totuși','în schimb','prin urmare','de exemplu','în primul rând','pe de altă parte','de aceea','deși','în concluzie','așadar'].filter(x=>lower.includes(x));
 const frequency=new Map<string,number>();
 words.forEach(w=>{const k=w.toLocaleLowerCase('ro');if(k.length>4)frequency.set(k,(frequency.get(k)??0)+1)});
 return {words:words.length,inRange:words.length>=target[0]&&words.length<=target[1],paragraphs:text.trim()?text.trim().split(/\n\s*\n/).length:0,connectors,repeated:[...frequency].filter(([,n])=>n>=4).sort((a,b)=>b[1]-a[1]).slice(0,5)};
}

export function hasWritingDraft(record?:{text:string;drafts?:Partial<Record<WritingScenario,{text:string}>>}):boolean{
 return !!record?.text.trim()||Object.values(record?.drafts??{}).some(draft=>!!draft?.text.trim());
}

export function requiredUnitWritingId(unit: Pick<AcademyUnit, 'writing'>): string {
 return unit.writing.id;
}

export function unitEvidence(unit:AcademyUnit,s:Snapshot){
 const practice=[...unit.readings.flatMap(r=>r.questions),...unit.exercises];
 const checkpoints=unit.checkpoint;
 const attempted=practice.filter(e=>s.attempts[e.id]?.length).length;
 const checkTried=checkpoints.filter(e=>s.attempts[e.id]?.length).length;
 const firstIndependent=checkpoints.filter(e=>{const a=s.attempts[e.id]?.[0];return a?.correct&&!a.assisted&&!a.spelling}).length;
 const writing=s.writing?.[requiredUnitWritingId(unit)];
 const written=hasWritingDraft(writing);
 const revised=(writing?.revisions.length??0)>1;
 const completed=attempted===practice.length&&checkTried===checkpoints.length&&written;
 // Evidence is per unseen item. A later retry never erases the initial result.
 const practiceTimes=practice.flatMap(e=>(s.attempts[e.id]??[]).map(a=>Date.parse(a.at)));
 const delayed=checkpoints.filter(e=>{const a=s.attempts[e.id]?.[0];if(!a?.correct||a.assisted||a.spelling)return false;const at=Date.parse(a.at);const before=practiceTimes.filter(t=>t<=at);const last=before.length?Math.max(...before):0;return last>0&&at-last>=86400000}).length;
 return {attempted,total:practice.length,checkTried,checkTotal:checkpoints.length,firstIndependent,written,revised,completed,delayed};
}

// Transfer self-review follows its own prompt; source-specific facts belong only to the original rubric.
export const transferWritingRubric=[
 {criterion:'Новая задача',description:'Проверь, что текст отвечает новой ситуации: адресат, цель и все запрошенные пункты взяты из её условия.'},
 {criterion:'Содержание и связность',description:'Сверь факты и позиции с источниками новой ситуации, если они даны. Раздели идеи на абзацы и обозначь связи между ними.'},
 {criterion:'Редактура',description:'Проверь подходящий регистр, формы слов и написание. Устрани пропуски и повторы, которые мешают смыслу.'},
];
export type WritingCriteriaSchema = {main:number;transfer:number;scaled:boolean};
export function writingCriteriaSchema(task:WorkshopTask):WritingCriteriaSchema {
 return {
  main:task.rubric.length * (task.ratingBands ? 3 : 1),
  transfer:(task.transferRubric ?? transferWritingRubric).length,
  scaled:!!task.ratingBands
 };
}
export function writingWorkspace(task:WorkshopTask, scenario:WritingScenario) {
 if (scenario === 'main') return {
  prompt:task.prompt, translation:task.promptRu, plan:task.plan, rubric:task.rubric,
  revisionFocus:task.revisionFocus ?? [], sources:task.sources ?? [], benchmarks:task.benchmarks ?? [],
  ratingBands:task.ratingBands
 };
 const rubric = task.transferRubric ?? transferWritingRubric;
 return {
  prompt:task.transferPrompt, translation:task.transferPromptRu, rubric, sources:task.transferSources ?? [],
  benchmarks:task.transferBenchmarks ?? [], ratingBands:undefined,
  plan:task.transferRubric ? rubric.map(item => item.description) : ['Выдели адресата и цель нового сообщения.','Запиши нужные сведения из нового условия.','Перечитай текст от лица адресата.'],
  revisionFocus:task.transferRubric ? [] : ['Сверь даты, роли и действие с новым условием.']
 };
}

// A score of zero is an explicit mark. An empty group means the criterion has not been rated.
export function rubricRating(marks:number[], criterion:number):number | undefined {
 const encoded = marks.find(mark => Math.floor(mark / 3) === criterion);
 return encoded === undefined ? undefined : encoded % 3;
}
export function withRubricRating(marks:number[], criterion:number, score:number):number[] {
 return [...marks.filter(mark => Math.floor(mark / 3) !== criterion), criterion * 3 + score];
}
export function unansweredCheckpointSupport(ids:string[],s:Snapshot,tab:string):string[]{
 if(!['theory','words','practice','writing'].includes(tab))return [];
 return ids.filter(id=>s.checkpointExposures?.[id]&&!s.attempts[id]?.length&&!s.assistance[id]);
}

const editorialNoteSeparator = '\n\n[Notă editorială]\n';
export function workshopTextParts(taskId:string, scenario:WritingScenario, value:string){
 const separateNote = taskId === 'ACA.B2.20.write' && scenario === 'transfer';
 const where = separateNote ? value.indexOf(editorialNoteSeparator) : -1;
 return {
  separateNote, body:where < 0 ? value : value.slice(0,where),
  note:where < 0 ? '' : value.slice(where + editorialNoteSeparator.length)
 };
}
export function withEditorialNote(body:string,note:string){
 return note ? body + editorialNoteSeparator + note : body;
}
