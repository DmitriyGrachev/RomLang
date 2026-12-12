import type {DeepChapter, DeepExercise} from './deep-types.ts';

export function addRecoveryChecks(chapter: DeepChapter, reserveByChapter: Record<string, string[]>):DeepChapter{
 const reserve=chapter.objectives.map((objective):DeepExercise=>{
  const number=Number(objective.id.split('.o').at(-1));
  const template=reserveByChapter[chapter.id]?.[number-1];
  const match=template?.match(/\[([^\]]+)\]/u);
  if(!match)throw new Error('Нет задания для повторной проверки '+objective.id);
  const answers=match[1].split('|');
  const id=objective.id+'.recovery';
  return {id,objectiveId:objective.id,familyId:id,mode:'retention',kind:'gap',recovery:true,
   prompt:template.replace(match[0],'___'),answers,hint:objective.label,
   explanation:template.replace(match[0],answers[0]),punctuationSensitive:answers.every(answer=>answer.endsWith('?'))};
 });
 return {...chapter,exercises:[...chapter.exercises,...reserve]};
}
