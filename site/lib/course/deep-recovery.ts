import type {DeepChapter, DeepExercise} from './deep-types.ts';

// Некоторые названия целей содержат проверяемые формы.
const recoveryHints: Record<string, string> = {
  'G.B2.03.o2.recovery': 'Определите, сообщили ли факт или попросили выполнить действие.',
  'G.B2.03.o3.recovery': 'Подумайте, как передать чужие слова о прошлом, если газета не подтверждает их от своего имени.',
  'G.B2.09.o2.recovery': 'Установите род и число получателя и проверьте, есть ли сразу после пропуска существительное.',
};

export function addRecoveryChecks(chapter: DeepChapter, reserveByChapter: Record<string, string[]>):DeepChapter{
 const reserve=chapter.objectives.map((objective):DeepExercise=>{
  const number=Number(objective.id.split('.o').at(-1));
  const template=reserveByChapter[chapter.id]?.[number-1];
  const match=template?.match(/\[([^\]]+)\]/u);
  if(!match)throw new Error('Нет задания для повторной проверки '+objective.id);
  const answers=match[1].split('|');
  const id=objective.id+'.recovery';
  const task = chapter.profile === 'phrase'
    ? {kind:'transform',template:'T5',acceptMissingMarks:true} as const
    : {kind:'gap'} as const;
  return {id,objectiveId:objective.id,familyId:id,mode:'retention',...task,recovery:true,
   prompt:template.replace(match[0],'___'),answers,hint:recoveryHints[id] ?? objective.label,
   explanation:template.replace(match[0],answers[0]),punctuationSensitive:answers.every(answer=>answer.endsWith('?'))};
 });
 const items = [...chapter.exercises, ...reserve];
 const firstPolicy = chapter.sinceSchedulePolicy;
 const exercises = firstPolicy === undefined ? items : items.map(item => ({
   ...item, sinceSchedulePolicy: Math.max(firstPolicy, item.sinceSchedulePolicy ?? 1),
 }));
 return {...chapter,exercises};
}
