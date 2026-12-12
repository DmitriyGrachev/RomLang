import {fold} from './engine.ts';
import {lexiconLookupKey, type LexLevel, type LexTheme} from './lexicon.ts';
import {wordReviewKey} from './word-memory.ts';
import type {CustomCard,LearningEvent,Level,Snapshot,WordEntry,WordReviewMode} from './types.ts';

export type StudyCard={id:string;ro:string;ru:string;forms:string;example:string;exampleRu:string;level:LexLevel|null;topic:string;theme?:LexTheme;lexiconId?:string;formStress?:string;custom:boolean};
export type CardFilters={deck:'all'|'due'|'saved'|'custom'|'new';level:LexLevel|'all';topic:string;query:string;mode:WordReviewMode};
export const newCardsRoute = 'new~recognition';
export function cardsRoute({ deck, mode }: Pick<CardFilters, 'deck' | 'mode'>): string {
 if (deck === 'new') return newCardsRoute;
 if (mode === 'recall') return `${deck}~recall`;
 return deck === 'all' ? '' : deck;
}

export function initialCardFilters(id?:string):CardFilters{
 const [deck,mode]=(id??'').split('~');
 if (id === newCardsRoute) return { deck: 'new', mode: 'recognition', level: 'all', topic: 'all', query: '' };
 return {deck:deck==='due'||deck==='saved'||deck==='custom'?deck:'all',mode:mode==='recall'?'recall':'recognition',level:'all',topic:'all',query:''};
}
type DictionaryCard=Pick<WordEntry,'id'|'word'|'ru'|'forms'|'examples'|'moduleId'|'level'|'theme'|'lexiconId'> & Partial<Pick<WordEntry,'stress'|'lexLemma'>>;
export function countSavedDictionaryWords(savedWords: readonly string[], dictionary: Pick<ReadonlyMap<string, unknown>, 'has'>): number {
  return savedWords.filter(id => dictionary.has(id)).length;
}

export function collectCards(words:DictionaryCard[],customCards:Record<string,CustomCard>,contexts:Snapshot['wordContexts']={}):StudyCard[]{
 return [
  ...words.map(word=>({id:word.id,ro:word.word,ru:word.ru,forms:word.forms,example:contexts[word.id]?.ro??word.examples[0]?.ro??'',exampleRu:contexts[word.id]?.ru??word.examples[0]?.ru??'',level:word.level??word.moduleId.split('.')[0] as Level,topic:word.moduleId,...(word.theme?{theme:word.theme}:{}),...(word.lexiconId?{lexiconId:word.lexiconId}:{}),
   ...(word.stress && word.lexLemma && lexiconLookupKey(word.word)!==lexiconLookupKey(word.lexLemma) ? {formStress:word.stress} : {}),custom:false})),
  ...Object.values(customCards).filter(card=>!card.deleted).map(card=>({id:card.id,ro:card.ro,ru:card.ru,forms:'',example:contexts[card.id]?.ro??card.example,exampleRu:contexts[card.id]?.ru??'',level:null,topic:'personal',custom:true})),
 ];
}
export function filterCards(cards:StudyCard[],snapshot:Snapshot,filters:CardFilters,now:number):StudyCard[]{
 const saved=new Set(snapshot.savedWords);const query=fold(filters.query);
 const newWords = filters.deck === 'new';
 const seenGroups = new Set<string>();
 if (newWords) {
  for (const card of cards) {
   if (snapshot.wordAttempts[card.id]?.length ||
       snapshot.wordReviews[wordReviewKey(card.id, 'recognition')] ||
       snapshot.wordReviews[wordReviewKey(card.id, 'recall')]) seenGroups.add(card.lexiconId ?? card.id);
  }
 }
 const selected=cards.filter(card=>{
  if(filters.deck==='saved'&&!saved.has(card.id)||filters.deck==='custom'&&!card.custom)return false;
  const topic = newWords ? card.theme : card.topic;
  if(filters.level!=='all'&&card.level!==filters.level||filters.topic!=='all'&&topic!==filters.topic)return false;
  if(filters.deck==='due'){const review=snapshot.wordReviews[wordReviewKey(card.id,filters.mode)];if(!review||Date.parse(review.due)>now)return false;}
  if (query && !fold([card.ro,card.ru,card.forms,card.example,card.exampleRu].join(' ')).includes(query)) return false;
  if (newWords) {
   const group = card.lexiconId ?? card.id;
   if (!card.theme || seenGroups.has(group)) return false;
   seenGroups.add(group);
  }
  return true;
 });
 return filters.deck==='due'?selected.sort((a,b)=>Date.parse(snapshot.wordReviews[wordReviewKey(a.id,filters.mode)].due)-Date.parse(snapshot.wordReviews[wordReviewKey(b.id,filters.mode)].due)):selected;
}
/** Keep a shrinking deck on its last populated page, including an empty deck. */
export function clampCardOffset(count:number,offset:number,pageSize:number):number{
 const lastPage=Math.max(0,Math.ceil(count/pageSize)-1)*pageSize;
 return Math.min(Math.max(0,offset),lastPage);
}
export type CardsRound={ids:string[];pending:string[];attempts:number;missedIds:string[];deferred:string[]};
export function startCardsRound(ids:string[]):CardsRound{const unique=[...new Set(ids)];return {ids:unique,pending:unique,attempts:0,missedIds:[],deferred:[]}}
/** Each miss returns once; a second miss remains due for a later round. */
export function rateCard(round:CardsRound,correct:boolean):CardsRound{
 if(!round.pending.length)return round;
 const [id,...rest]=round.pending;const alreadyMissed=round.missedIds.includes(id);
 return {...round,attempts:round.attempts+1,pending:!correct&&!alreadyMissed?[...rest,id]:rest,missedIds:!correct&&!alreadyMissed?[...round.missedIds,id]:round.missedIds,deferred:!correct&&alreadyMissed?[...round.deferred,id]:round.deferred};
}
export function stopCardsRound(round:CardsRound):CardsRound{return {...round,pending:[],deferred:[...new Set([...round.deferred,...round.pending])]}}

export type CardRoundOutcome={cardId:string;mode:WordReviewMode;source:'self'|'checked';correct:boolean;assisted:boolean;spelling:boolean;at:string};
export function cardOutcomeFromEvent(event:LearningEvent):CardRoundOutcome|null{
 const p=event.payload,result=p.result as {correct?:unknown;spelling?:unknown}|undefined;
 if(event.type!=='wordReview'||typeof p.wordId!=='string'||(p.mode!=='recall'&&p.mode!=='recognition')||!result||typeof result.correct!=='boolean')return null;
 if(p.source!==(p.mode==='recall'?'checked':'self'))return null;
 return {cardId:p.wordId,mode:p.mode,source:p.mode==='recall'?'checked':'self',correct:result.correct,assisted:p.assisted===true,spelling:result.spelling===true,at:event.at};
}
/** First answers and repair attempts answer different questions; never merge their scores. */
export function summarizeCardsRound(ids:readonly string[],outcomes:readonly CardRoundOutcome[]){
 const selected=new Set(ids);
 const attempts=outcomes.filter(outcome=>selected.has(outcome.cardId));
 const byCard=new Map<string,CardRoundOutcome[]>();
 for(const attempt of attempts)byCard.set(attempt.cardId,[...(byCard.get(attempt.cardId)??[]),attempt]);
 const results=[...byCard].map(([cardId,answers])=>({cardId,attempts:answers.length,first:answers[0],latest:answers.at(-1)!}));
 const first=results.map(result=>result.first);
 const count=(source:'self'|'checked')=>{
  const group=first.filter(attempt=>attempt.source===source);
  return {total:group.length,correct:group.filter(attempt=>attempt.correct).length,correctWithoutHelp:group.filter(attempt=>attempt.correct&&!attempt.assisted).length};
 };
 return {
  uniqueAttempted:results.length,totalAttempts:attempts.length,retryAttempts:attempts.length-results.length,
  unanswered:selected.size-results.length,firstChecked:count('checked'),firstSelf:count('self'),
  assistedAttempts:attempts.filter(attempt=>attempt.assisted).length,
  repairedCards:results.filter(result=>!result.first.correct&&result.latest.correct).length,
  stillDifficult:results.filter(result=>!result.latest.correct).length,results,
 };
}

/** Only a cursor and validated event IDs are stored, never cached grading or help flags. */
export type CardsCheckpoint={version:1;accountScope:string;route:string;startedAt:number;filters:CardFilters;cards:Array<{id:string;content:string}>;eventIds:string[];stopped:boolean};
export function cardsCheckpointPrefix(accountScope: string) {
 return `romana:cards:v1:${encodeURIComponent(accountScope)}:`;
}
export function cardsCheckpointKey(accountScope:string,route=''){return cardsCheckpointPrefix(accountScope)+encodeURIComponent(route||'default')}
export function createCardsCheckpoint(accountScope:string,route:string,filters:CardFilters,cards:StudyCard[],now:number):CardsCheckpoint{
 return {version:1,accountScope,route,startedAt:now,filters:{...filters},cards:cards.map(card=>({id:card.id,content:JSON.stringify([card.ro,card.ru])})),eventIds:[],stopped:false};
}
function readCardsCheckpoint(raw:string,accountScope:string,route:string,now:number){
 if(raw.length>60_000)return null;
 let saved:CardsCheckpoint;
 try{saved=JSON.parse(raw) as CardsCheckpoint;}catch{return null;}
 if(!saved||saved.version!==1||saved.accountScope!==accountScope||saved.route!==route||!Number.isFinite(saved.startedAt)||saved.startedAt>now+60_000||now-saved.startedAt>7*86400_000||typeof saved.stopped!=='boolean')return null;
 const f=saved.filters;
 if(!f||!['all','due','saved','custom','new'].includes(f.deck)||!['all','A0','A1','A2','B1','B2'].includes(f.level)||!['recognition','recall'].includes(f.mode)||typeof f.topic!=='string'||typeof f.query!=='string'||f.query.length>2000)return null;
 if(!Array.isArray(saved.cards)||saved.cards.length<1||saved.cards.length>12||!Array.isArray(saved.eventIds)||saved.eventIds.length>saved.cards.length*2||new Set(saved.eventIds).size!==saved.eventIds.length)return null;
 return saved;
}

function checkpointMatchesRoute({filters}: CardsCheckpoint, route: string) {
 const requested = initialCardFilters(route);
 return filters.deck === requested.deck && filters.mode === requested.mode;
}

/** Older versions saved whatever deck was selected under the bare Cards URL. */
export function migrateDefaultCardsCheckpoint(
 storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, accountScope: string, now: number,
) {
 const defaultKey = cardsCheckpointKey(accountScope);
 const raw = storage.getItem(defaultKey);
 const saved = raw && readCardsCheckpoint(raw, accountScope, '', now);
 if (!saved || checkpointMatchesRoute(saved, '')) return;
 const route = cardsRoute(saved.filters);
 const targetKey = cardsCheckpointKey(accountScope, route);
 if (!checkpointMatchesRoute(saved, route) || storage.getItem(targetKey) !== null) return;
 storage.setItem(targetKey, JSON.stringify({ ...saved, route }));
 storage.removeItem(defaultKey);
}

export function restoreCardsCheckpoint(raw:string,accountScope:string,route:string,available:StudyCard[],events:readonly LearningEvent[],now:number){
 const saved = readCardsCheckpoint(raw, accountScope, route, now);
 if (!saved || !checkpointMatchesRoute(saved, route)) return null;
 const f = saved.filters;
 const current=new Map(available.map(card=>[card.id,card]));const chosen:StudyCard[]=[];
 for(const item of saved.cards){
  if(!item||typeof item.id!=='string'||typeof item.content!=='string')return null;
  const card=current.get(item.id);
  if(!card||JSON.stringify([card.ro,card.ru])!==item.content||chosen.some(chosen=>chosen.id===card.id))return null;
  chosen.push(card);
 }
 const history=new Map(events.map(event=>[event.id,event]));const outcomes:CardRoundOutcome[]=[];
 let round=startCardsRound(chosen.map(card=>card.id));
 for(const eventId of saved.eventIds){
  if(typeof eventId!=='string')return null;
  const event=history.get(eventId);
  if(!event||!Number.isFinite(Date.parse(event.at))||Date.parse(event.at)<saved.startedAt)return null;
  const outcome=cardOutcomeFromEvent(event);
  if(!outcome||outcome.mode!==f.mode||outcome.cardId!==round.pending[0])return null;
  outcomes.push(outcome);round=rateCard(round,outcome.correct);
 }
 if(saved.stopped)round=stopCardsRound(round);
 return {checkpoint:saved,round,cards:chosen,outcomes};
}
