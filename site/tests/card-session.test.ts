import test from 'node:test';
import assert from 'node:assert/strict';
import {cardsCheckpointKey,createCardsCheckpoint,initialCardFilters,restoreCardsCheckpoint} from '../lib/course/cards.ts';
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

test('an explicit due CTA never restores a different deck or direction while the default collection stays flexible',()=>{
 const altered=createCardsCheckpoint('account','due~recall',initialCardFilters('all~recognition'),cards,now);
 assert.equal(restoreCardsCheckpoint(JSON.stringify(altered),'account','due~recall',cards,[],now),null);
 const flexible=createCardsCheckpoint('account','',initialCardFilters('custom~recall'),cards,now);
 assert.equal(restoreCardsCheckpoint(JSON.stringify(flexible),'account','',cards,[],now)?.checkpoint.filters.mode,'recall');
 assert.equal(restoreCardsCheckpoint(JSON.stringify(flexible),'account','',cards,[],now)?.checkpoint.filters.deck,'custom');
});
