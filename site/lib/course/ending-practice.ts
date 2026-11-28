import {endingCards,type EndingCard,type EndingGroup} from './ending-cards.ts';
import {grade,omitsRomanianMarks} from './engine.ts';
import type {Grade,WordReviewState} from './types.ts';

export const endingGroups:readonly EndingGroup[]=['a','ea','e','i','î','articles'];
export const isEndingGroup=(value:unknown):value is EndingGroup=>endingGroups.some(group=>group===value);
export const endingCardMap=new Map(endingCards.map(card=>[card.id,card]));
export const endingRoundSize=10;

export function gradeEndingAnswer(answer:string,card:Pick<EndingCard,'answers'>):Grade{
 const word=answer.trim().replace(/[.!?]+$/u,'').trim();
 const result=grade(word,{answers:card.answers,strictSpelling:true});
 if(result.correct)return result;
 const lower=word.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț');
 const near=card.answers.find(expected=>omitsRomanianMarks(lower,expected.toLocaleLowerCase('ro')));
 return near?{correct:false,spelling:true,canonical:near}:result;
}

function shuffle<T>(items:T[]):T[]{
 for(let i=items.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [items[i],items[j]]=[items[j],items[i]];
 }
 return items;
}

// Take one card from each set before returning to a different person of the same verb.
function interleave<T>(sets:T[][],limit:number):T[]{
 const result:T[]=[];
 for(let row=0;sets.some(set=>row<set.length);row++){
  for(const set of sets){
   if(set[row]!==undefined)result.push(set[row]);
   if(result.length===limit)return result;
  }
 }
 return result;
}

function varyVerbs(cards:EndingCard[]):EndingCard[]{
 const byLemma=new Map<string,EndingCard[]>();
 for(const card of shuffle(cards)){
  const key=card.lemma??card.id;
  const forms=byLemma.get(key);
  if(forms)forms.push(card);
  else byLemma.set(key,[card]);
 }
 return interleave([...byLemma.values()],endingRoundSize);
}

export function buildEndingRound(group:EndingGroup|'all',scope:'all'|'due',reviews:Record<string,WordReviewState>,now:number):EndingCard[]{
 const pool=endingCards.filter(card=>group==='all'||card.group===group);
 const dueTime=(card:EndingCard)=>Date.parse(reviews[card.id]?.due??'');
 const due=pool.filter(card=>dueTime(card)<=now).sort((a,b)=>dueTime(a)-dueTime(b));
 const round=due.slice(0,endingRoundSize);
 if(scope==='due'||round.length===endingRoundSize)return round;
 // Interleave the fresh families so even a first mixed round includes different inflection models.
 const groups=group==='all'?shuffle([...endingGroups]):[group];
 const fresh=groups.map(family=>varyVerbs(pool.filter(card=>card.group===family&&!reviews[card.id])));
 return [...round,...interleave(fresh,endingRoundSize-round.length)];
}
