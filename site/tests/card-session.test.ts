import test from 'node:test';
import assert from 'node:assert/strict';
import {cardsCheckpointKey,createCardsCheckpoint,initialCardFilters,migrateDefaultCardsCheckpoint,restoreCardsCheckpoint} from '../lib/course/cards.ts';
import type {StudyCard} from '../lib/course/cards.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const now=Date.parse('2026-11-05T12:00:00Z');
const cards:StudyCard[]=['a','b'].map(id=>({id,ro:id,ru:'перевод '+id,forms:'',example:'',exampleRu:'',level:null,topic:'personal',custom:true}));
const event=(id:string,wordId:string,correct:boolean,assisted=false):LearningEvent=>({id,type:'wordReview',at:new Date(now+1).toISOString(),payload:{wordId,mode:'recall',source:'checked',assisted,result:{correct,spelling:false,canonical:wordId}}});

test('dashboard routes select the requested deck and independent direction',()=>{
 assert.equal(initialCardFilters('due~recall').deck,'due');
 assert.equal(initialCardFilters('due~recall').mode,'recall');
 assert.equal(initialCardFilters('saved~recall').deck,'saved');
 assert.equal(initialCardFilters('bad~other').mode,'recognition');
 assert.notEqual(cardsCheckpointKey('a','due~recall'),cardsCheckpointKey('b','due~recall'));
});

test('a cursor restores its finite queue and report only from validated history',()=>{
 const checkpoint=createCardsCheckpoint('account','due~recall',initialCardFilters('due~recall'),cards,now);
 checkpoint.eventIds=['one','two'];
 const events=[event('one','a',false),event('two','b',true),event('unrelated','a',true)];
 const restored=restoreCardsCheckpoint(JSON.stringify(checkpoint),'account','due~recall',cards,events,now+100);
 assert.ok(restored);
 assert.deepEqual(restored.round.pending,['a']);
 assert.equal(restored.round.attempts,2);
 assert.equal(restored.outcomes.length,2);
 assert.equal(restored.outcomes[0].assisted,false);
 checkpoint.stopped=true;
 const stopped=restoreCardsCheckpoint(JSON.stringify(checkpoint),'account','due~recall',cards,events,now+100);
 assert.deepEqual(stopped?.round.deferred,['a']);
});

test('account changes, deleted or edited cards, missing history and forged order cannot resume a round',()=>{
 const checkpoint=createCardsCheckpoint('account','saved~recall',initialCardFilters('saved~recall'),cards,now);
 checkpoint.eventIds=['one'];const raw=JSON.stringify(checkpoint);const events=[event('one','a',false)];
 assert.equal(restoreCardsCheckpoint(raw,'different','saved~recall',cards,events,now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','due~recall',cards,events,now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','saved~recall',cards.slice(1),events,now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','saved~recall',cards.map(card=>({...card,ru:'changed'})),events,now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','saved~recall',cards,[],now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','saved~recall',cards,[event('one','b',true)],now),null);
 assert.equal(restoreCardsCheckpoint(raw,'account','saved~recall',cards,events,now+8*86400_000),null);
});

test('every route requires its own deck and direction, including the bare Cards route',()=>{
 const altered=createCardsCheckpoint('account','due~recall',initialCardFilters('all~recognition'),cards,now);
 assert.equal(restoreCardsCheckpoint(JSON.stringify(altered),'account','due~recall',cards,[],now),null);
 const legacy=createCardsCheckpoint('account','',initialCardFilters('custom~recall'),cards,now);
 assert.equal(restoreCardsCheckpoint(JSON.stringify(legacy),'account','',cards,[],now),null);
 const defaults=createCardsCheckpoint('account','',initialCardFilters(),cards,now);
 assert.deepEqual(restoreCardsCheckpoint(JSON.stringify(defaults),'account','',cards,[],now)?.round.pending,['a','b']);
});

test('a legacy default checkpoint moves to its matching route without overwriting an existing round',()=>{
 const legacy=createCardsCheckpoint('account','',initialCardFilters('custom~recall'),cards,now);
 legacy.eventIds=['one'];
 const defaultKey=cardsCheckpointKey('account');
 const targetKey=cardsCheckpointKey('account','custom~recall');
 const map=new Map([[defaultKey,JSON.stringify(legacy)]]);
 const storage={
  getItem:(key:string)=>map.get(key)??null,
  setItem:(key:string,value:string)=>map.set(key,value),
  removeItem:(key:string)=>map.delete(key),
 };
 const existing=createCardsCheckpoint('account','custom~recall',initialCardFilters('custom~recall'),cards.slice(1),now);
 storage.setItem(targetKey,JSON.stringify(existing));
 migrateDefaultCardsCheckpoint(storage,'account',now);
 assert.equal(storage.getItem(targetKey),JSON.stringify(existing));
 assert.equal(storage.getItem(defaultKey),JSON.stringify(legacy));
 storage.removeItem(targetKey);
 migrateDefaultCardsCheckpoint(storage,'account',now);
 assert.equal(storage.getItem(defaultKey),null);
 const moved=storage.getItem(targetKey);
 assert(moved);
 const resumed=restoreCardsCheckpoint(moved,'account','custom~recall',cards,[event('one','a',true)],now+100);
 assert.deepEqual(resumed?.round.pending,['b']);
 assert.deepEqual(resumed?.checkpoint.eventIds,['one']);
});
