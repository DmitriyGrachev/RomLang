import type {DeepChapter, DeepExercise} from './deep-types.ts';

// Подсказка и причина для заданий, которые курс даёт после повторных ошибок.
// Для прежних выпусков не передаётся: в истории остаются их собственные тексты.
export type RecoveryHelp = Readonly<Record<string, {hint: string; why?: string} | undefined>>;

// Некоторые названия целей содержат проверяемые формы.
const recoveryHints: Record<string, string> = {
  'G.B2.03.o2.recovery': 'Определите, сообщили ли факт или попросили выполнить действие.',
  'G.B2.03.o3.recovery': 'Подумайте, как передать чужие слова о прошлом, если газета не подтверждает их от своего имени.',
  'G.B2.09.o2.recovery': 'Установите род и число получателя и проверьте, есть ли сразу после пропуска существительное.',
};

const phraseRecoveryReasons: Record<string, string> = {
  'G.A0.09.o1': 'В семь утра уместно Bună dimineața! Имя Mircea отдели запятой, ведь это обращение.',
  'G.A0.09.o2': 'На благодарность Mersi отвечают Cu plăcere! Для вежливой просьбы говорят Vă rog.',
  'G.A0.10.o1': 'Другу скажи Scuză-mă — «извини». Scuzați-mă означает «извините».',
  'G.A0.10.o2': 'Ce înseamnă значит «что означает». Сразу после этих слов повтори ieșirea.',
  'G.A0.11.o1': 'Одно mulțumesc выражает благодарность. Начни с Nu, чтобы ясно отказаться от пакета.',
  'G.A0.11.o2': 'În numerar означает оплату наличными, а cu cardul — картой. Vă rog смягчает просьбу.',
  'G.A0.12.o1': 'Речь о конкретном молоке, поэтому к lapte добавляем артикль -le. Получается laptele.',
  'G.A0.12.o2': 'При цене в один лей говорим un leu. Сравни с двумя леями — doi lei.',
  'G.A0.13.o1': 'Вопрос о квартире, поэтому șapte ставим после apartamentul. Etajul обозначает этаж.',
  'G.A0.13.o2': 'Deschid значит «я открываю». Чтобы добавить «вам», поставь vă перед глаголом.',
  'G.A0.14.o1': 'Numele? — вопрос об имени. Mă numesc Sorin значит «меня зовут Сорин».',
  'G.A0.14.o2': 'Номер ставим после etajul — etajul unu. А primul («первый») ставим перед etaj — primul etaj.',
  'G.A0.15.o1': 'В сочетании stația de tramvai слово de связывает остановку с видом транспорта.',
  'G.A0.15.o2': 'Aici означает «здесь». Чтобы указать место остановки точнее, скажи la metrou.',
  'G.A0.16.o1': 'Cu lapte значит «с молоком». Замени cu на fără, чтобы попросить кофе без молока.',
  'G.A0.16.o2': 'После cu назови способ оплаты. По образцу cu cardul скажи cu telefonul.',
  'G.A0.17.o1': 'E ora zece сообщает, который сейчас час. La zece означает «в десять».',
  'G.A0.17.o2': 'Azi указывает день встречи. Время назови с la — la patru («в четыре»).',
  'G.A0.18.o1': 'Piciorul обозначает одну ногу, поэтому говорим mă doare. Обе ноги болят — mă dor picioarele.',
  'G.A0.18.o2': 'Farmacia женского рода, поэтому в вопросе Farmacia e deschisă acum? выбираем форму deschisă.',
  'G.A0.19.o1': 'Здесь merge значит «работает». Для отрицания поставь nu перед merge.',
  'G.A0.19.o2': 'Trebuie să выражает необходимость. Sun значит «я звоню», а mâine переносит звонок на завтра.',
  'G.A0.20.o1': 'В nu vă aud слово vă означает «вас» и стоит между nu и aud.',
  'G.A0.20.o2': 'V-am trimis значит «я вам отправил». Получение подтверждаешь словами am primit — «я получил».',
};

export function addRecoveryChecks(chapter: DeepChapter, reserveByChapter: Record<string, string[]>, recoveryHelp: RecoveryHelp = {}):DeepChapter{
 const phrase = chapter.profile === 'phrase';
 const reserve=chapter.objectives.map((objective):DeepExercise=>{
  const number=Number(objective.id.split('.o').at(-1));
  const template=reserveByChapter[chapter.id]?.[number-1];
  const match=template?.match(/\[([^\]]+)\]/u);
  if(!match)throw new Error('Нет задания для повторной проверки '+objective.id);
  const answers=match[1].split('|');
  const id=objective.id+'.recovery';
  const task = phrase
    ? {kind:'transform',template:'T5',acceptMissingMarks:true} as const
    : {kind:'gap'} as const;
  const reason = phrase ? phraseRecoveryReasons[objective.id] : recoveryHelp[objective.id]?.why;
  return {id,objectiveId:objective.id,familyId:id,mode:'retention',...task,recovery:true,
   prompt:template.replace(match[0],'___'),answers,hint:recoveryHints[id] ?? recoveryHelp[objective.id]?.hint ?? objective.label,
   explanation:reason ?? template.replace(match[0],answers[0]),
   punctuationSensitive:!phrase && answers.every(answer=>answer.endsWith('?'))};
 });
 const items = [...chapter.exercises, ...reserve];
 const firstPolicy = chapter.sinceSchedulePolicy;
 const exercises = firstPolicy === undefined ? items : items.map(item => ({
   ...item, sinceSchedulePolicy: Math.max(firstPolicy, item.sinceSchedulePolicy ?? 1),
 }));
 return {...chapter,exercises};
}
