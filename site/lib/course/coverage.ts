import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {DEEP_VERSION, objectiveProgress} from './deep-engine.ts';

import {coverageLink} from './coverage-material.ts';

const normalize = (value:string) => value.normalize('NFC').toLocaleLowerCase('ro').replace(/\s+/g,' ').trim();
function teachingText(task:DeepExercise) {
  return [task.context??'',task.prompt,task.explanation,...task.answers,
    ...task.answers.slice(0,1).map(answer=>task.prompt.replace(/_{2,}/,answer))
  ].join(' ');
}

export function buildCoverage(chapter:DeepChapter, history:StudyEvidence[]) {
  const currentHistory=history.filter(e=>e.chapterId===chapter.id&&e.chapterVersion===DEEP_VERSION);
  // Evidence contains the effective chronological novelty, even after late sync.
  const progress=new Map(objectiveProgress(chapter,history).map(goal=>[goal.id,goal]));
  const attempts=currentHistory.filter(e=>e.action==='attempt');
  const submissions=currentHistory.filter(e=>e.action==='review'&&e.skill==='writing');
  const familiar=new Set(chapter.exercises.filter(t=>t.mode==='practice').map(t=>t.familyId));
  const seenBeforeDelay=new Set(chapter.exercises.filter(t=>t.mode!=='retention').map(t=>t.familyId));
  return chapter.objectives.map(objective=>{
    const tasks=chapter.exercises.filter(t=>t.objectiveId===objective.id);
    const practice=tasks.filter(t=>t.mode==='practice');
    const controls=tasks.filter(t=>t.mode==='control'&&t.kind!=='explain'&&!familiar.has(t.familyId));
    const delayed=tasks.filter(t=>t.mode==='retention'&&t.kind!=='explain'&&!seenBeforeDelay.has(t.familyId));
    const link=coverageLink(objective.id);
    const instruction=practice.find(t=>t.kind!=='explain'&&t.explanation.trim());
    const practiceText=normalize(practice.map(teachingText).join('\n'));
    const exampleIndex=chapter.examples.findIndex(ex=>link.example?ex.ro===link.example:practiceText.includes(normalize(ex.ro)));
    const example=chapter.examples[exampleIndex];
    const relatedExample=(ro:string)=>example?.ro===ro||practiceText.includes(normalize(ro));
    const contrast=chapter.contrasts.find(c=>example&&(c.left.ro===example.ro||c.right.ro===example.ro))
      ??chapter.contrasts.find(c=>relatedExample(c.left.ro)&&relatedExample(c.right.ro));
    const pitfall=chapter.pitfalls.find(p=>p.right===example?.ro)
      ??chapter.pitfalls.find(p=>relatedExample(p.right)&&practiceText.includes(normalize(p.wrong)));
    const correction=practice.find(task=>task.kind==='edit');
    const section=link.section&&chapter.sections.find(s=>s.key===link.section);
    const table=chapter.forms.find(t=>t.title===objective.label);
    const rule=section?{label:section.title,anchor:section.key}:table?{label:table.title,anchor:'forms'}:undefined;
    const source=link.source??chapter.ruleReferences?.find(ref=>ref.title===link.sourceTitle);
    // A word is preparatory vocabulary here only if it occurs in this goal's material.
    // Do not inherit an unrelated chapter inventory, or include complete sentences as terms.
    const visibleText=[example?.ro??'',...practice.map(teachingText)];
    // The pronunciation chapter prints ca-FEA and Ro-mâ-NI-a as pedagogical notation.
    if(chapter.id==='G.A0.07'){
      visibleText.push(...visibleText.map(value=>value.replace(/(?<=\p{L})-(?=\p{L})/gu,'')));
    }
    const phrases=visibleText.map(value=>' '+(normalize(value).match(/[\p{L}]+(?:[-’'][\p{L}]+)*/gu)??[]).join(' ')+' ');
    const suppliedWords=link.vocabulary?.map(word=>chapter.vocabulary?.find(w=>w.ro===word)).filter(w=>!!w);
    const vocabulary=suppliedWords??(chapter.vocabulary??[]).filter(w=>{
      const word=normalize(w.ro);
      return /^[\p{L}]+(?:[ -][\p{L}]+){0,3}$/u.test(word)&&phrases.some(phrase=>phrase.includes(' '+word+' '));
    }).sort((a,b)=>Number(phrases[0].includes(' '+normalize(b.ro)+' '))-Number(phrases[0].includes(' '+normalize(a.ro)+' ')));
    const gaps:string[]=[];
    const unlinked:string[]=[];
    if(!practice.length)gaps.push('тренировка');
    if(new Set(controls.map(t=>t.familyId)).size<2)gaps.push('контроль');
    if(!delayed.length)gaps.push('новый пример для повторения');
    if(!rule)(chapter.sections.length||chapter.forms.length?unlinked:gaps).push('раздел правила');
    if(!example)(chapter.examples.length?unlinked:gaps).push('разобранный пример');
    if(!source)(chapter.sourceIds.length||chapter.ruleReferences?.length?unlinked:gaps).push('точное место во внешнем источнике');
    if(!link.genre)(chapter.writing.prompt?unlinked:gaps).push('жанр текста');
    if(!vocabulary.length)(chapter.vocabulary?.length?unlinked:gaps).push('лексика');
    const transfer=link.transferPrompt??(link.transfer?chapter.writing.transferPrompt:undefined);
    if(!transfer)(chapter.writing.transferPrompt?unlinked:gaps).push('письменное применение');
    const submission=submissions.findLast(e=>e.objectiveId===objective.id);
    const editorial=gaps.length?'missing':unlinked.length?'unlinked':'available';
    const goal=progress.get(objective.id)!;
    const ownAttempts=attempts.filter(e=>e.objectiveId===objective.id);
    const lastCheck=goal.evidence.filter(e=>e.mode==='retention').at(-1);
    const retainedFresh=goal.retained&&lastCheck?.status==='correct'&&lastCheck.novel===true;
    const evidenceState=retainedFresh?'fresh':goal.retained?'spaced':goal.independent?'independent':
      goal.evidence.at(-1)&&goal.evidence.at(-1)?.status!=='correct'?'needs-review':goal.assisted?'assisted':ownAttempts.some(e=>e.mode==='practice')?'practiced':'unconfirmed';
    return {objective,practice,controls,delayed,independent:goal.independent,retained:goal.retained,
      evidenceState,evidence:goal.evidence,editorial,gaps,unlinked,example,exampleIndex,rule,instruction,
      contrast,pitfall,correction,genre:link.genre,source,vocabulary,transfer,ownTransfer:!!link.transferPrompt,submission,prerequisites:chapter.prerequisites};
  });
}
