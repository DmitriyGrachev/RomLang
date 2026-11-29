import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog} from '../lib/course/data.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {buildEndingRound,gradeEndingAnswer} from '../lib/course/ending-practice.ts';
import {createAccumulator,reduceEvents,validateEvent} from '../lib/course/records.ts';
import {dailyStudyActivity} from '../lib/course/daily-study.ts';
import type {LearningEvent} from '../lib/course/types.ts';

test('ending rounds mix families and prioritize due cards without mixing in future reviews',()=>{
 const now=Date.parse('2026-10-27T09:00:00Z');
 const [first,second,third]=endingCards.filter(card=>card.group==='a');
 const review=(days:number)=>({due:new Date(now+days*86400000).toISOString(),streak:1,lastAt:new Date(now-86400000).toISOString(),attempts:1});
 const reviews={[first.id]:review(1),[second.id]:review(-1),[third.id]:review(-2)};
 assert.deepEqual(buildEndingRound('a','due',reviews,now).map(card=>card.id),[third.id,second.id]);
 const mixed=buildEndingRound('all','all',reviews,now);
 assert.equal(mixed.length,10);
 assert.equal(new Set(mixed.map(card=>card.id)).size,10);
 assert.ok(!mixed.some(card=>card.id===first.id));
 assert.deepEqual(mixed.slice(0,2).map(card=>card.id),[third.id,second.id]);
 assert.equal(new Set(buildEndingRound('all','all',{},now).map(card=>card.group)).size,6);
});

test('ending feedback requires the Romanian form and distinguishes a missing mark',()=>{
 const card={answers:['cântă']};
 for(const answer of ['CÂNTĂ','  cântă  ','cântă.'])assert.equal(gradeEndingAnswer(answer,card).correct,true);
 assert.deepEqual(gradeEndingAnswer('cânta',card),{correct:false,spelling:true,canonical:'cântă'});
 for(const answer of ['cântăm','cînță','c.ântă',''])assert.equal(gradeEndingAnswer(answer,card).correct,false);
});

test('reviews survive event replay, keep grammar separate, and a repair is assisted',()=>{
 const card=endingCards[0],at='2026-10-27T09:00:00Z',acc=createAccumulator(catalog);
 const review=(id:string,answer:string,assisted=false):LearningEvent=>({id,type:'endingReview',at,payload:{cardId:card.id,answer,assisted,result:{correct:true}}});
 const send=(event:LearningEvent)=>{const checked=validateEvent(event,catalog,acc.snapshot);acc.append(checked);return checked};
 assert.throws(()=>send(review('wrong-id','',false)));
 assert.throws(()=>send({...review('unknown','x'),payload:{cardId:'missing',answer:'x'}}));
 const miss=send(review('miss','greșit'));assert.equal((miss.payload.result as {correct:boolean}).correct,false);
 const retry=send(review('repair',card.answers[0]));assert.equal(retry.payload.assisted,true);
 acc.append(retry);
 assert.equal(acc.snapshot.endingReviews[card.id].attempts,2);
 assert.equal(acc.snapshot.endingReviews[card.id].streak,0);
 assert.deepEqual(acc.snapshot.wordReviews,{});
 assert.equal(dailyStudyActivity(acc.snapshot,new Date(at)).today.total,1);
 const copied=reduceEvents([miss,retry],catalog);
 assert.deepEqual(copied.endingReviews,acc.snapshot.endingReviews);
 const revealOnly=createAccumulator(catalog);
 revealOnly.append(validateEvent(review('reveal','',true),catalog,revealOnly.snapshot));
 assert.equal(dailyStudyActivity(revealOnly.snapshot,new Date(at)).today.total,0);
});
