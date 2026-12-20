import {normalizeForAnswerKey} from './deep-grading.ts';
import type {DeepExercise} from './deep-types.ts';

type GapFeedback = Pick<DeepExercise,'kind'|'prompt'|'context'> & Partial<Pick<DeepExercise,'answers'>>;
const separateParts=(value:string)=>value.replace(/[,;/]/gu,' ').trim().replace(/\s+/gu,' ');

export function otherAnswerVariants(item:DeepExercise,accepted:string):string[]{
 const paired=item.kind==='gap'&&(item.context?.match(/_{2,}/gu)?.length??0)>1;
 const key=paired?separateParts:(value:string)=>value;
 const seen=new Set([key(accepted)]);
 return item.answers.filter(value=>{
  const identity=key(value);
  if(seen.has(identity))return false;
  seen.add(identity);
  return true;
 });
}

/** Show the completed sentence when the authored prompt contains one unambiguous Romanian frame. */
export function answerSentence(item: GapFeedback, canonical: string) {
  if (item.kind !== 'gap' || !canonical) return canonical;
  const context=item.context?.trim();
  const gaps=context?.match(/_{2,}/gu)?.length??0;
  if(context&&gaps&&!/\p{Script=Cyrillic}/u.test(context)){
    const keyed=gaps===1?canonical:[canonical,...(item.answers??[])].find(value=>
      separateParts(value)===separateParts(canonical)&&value.split(/[,;/]/u).length===gaps);
    if(keyed){
      const parts=gaps===1?[keyed]:keyed.split(/[,;/]/u).map(part=>part.trim());
      let slot=0;
      return context.replace(/_{2,}/gu,(_,offset:number)=>{
        const part=parts[slot++];
        const atStart=/(?:^|[.?!]\s*)[«„“"]?$/u.test(context.slice(0,offset).trimEnd());
        return atStart?part.charAt(0).toLocaleUpperCase('ro')+part.slice(1):part;
      });
    }
  }
  const prompt = item.prompt.split(/\s+Перевод\s*:/u)[0];
  const frames = prompt.split(/[:\n]/u).map(part=>part.trim())
    .filter(part => /[A-Za-zĂÂÎȘȚăâîșț]/u.test(part) && !/\p{Script=Cyrillic}/u.test(part) && part.split(/_{2,}/u).length===2);
  if(frames.length!==1)return canonical;
  const frame=frames[0];
  const answer=frame.startsWith('_') ? canonical.charAt(0).toLocaleUpperCase('ro')+canonical.slice(1) : canonical;
  return frame.replace(/_{2,}/u,()=>answer);
}

/** Explain the specific mark when the sentence otherwise matches an accepted form. */
export function punctuationFeedback(item: Pick<DeepExercise,'punctuationSensitive'|'answers'|'caseSensitive'>, answer: string) {
  const stem=(text:string) => normalizeForAnswerKey(text, {...item,kind:'gap',punctuationSensitive:false});
  const words=stem(answer);
  if(!words)return;
  const bare = (text: string) => stem(text).replace(/,(?= )/g, '');
  if (item.answers.every(value => stem(value) !== words) && item.answers.some(value => bare(value) === bare(answer))) {
    const asked = item.answers.some(value => bare(value) === bare(answer) && value.trim().endsWith('?'));
    return item.punctuationSensitive && asked !== answer.trim().endsWith('?')
      ? 'Слова верные. Сравни с образцом запятые и знак в конце.'
      : 'Слова верные. Ошибка только в запятых, сравни с образцом.';
  }
  if(!item.punctuationSensitive) return;
  const matches=item.answers.filter(value=>stem(value)===words);
  if(new Set(matches.map(value=>value.trim().at(-1))).size!==1)return;
  const key=matches[0];
  const mark=key?.trim().at(-1);
  if(!key || !mark || !/[.?!]/u.test(mark) || answer.trim().endsWith(mark))return;
  if(mark==='?')return 'Форма слов подходит. Чтобы получился письменный вопрос, поставь в конце вопросительный знак.';
  if(mark==='!')return 'Форма слов подходит. В этой реплике нужно сохранить восклицательный знак.';
  return 'Форма слов подходит. Закончи повествовательную фразу точкой, как в условии.';
}
