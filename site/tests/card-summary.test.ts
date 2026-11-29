import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeCardsRound} from '../lib/course/cards.ts';
import type {CardRoundOutcome} from '../lib/course/cards.ts';

const result=(cardId:string,correct:boolean,patch:Partial<CardRoundOutcome>={}):CardRoundOutcome=>({cardId,correct,mode:'recall',source:'checked',assisted:false,spelling:false,at:'2026-11-05T12:00:00Z',...patch});

test('round results distinguish first attempts, assisted repair, self-rating and unanswered cards',()=>{
 const outcomes=[result('a',false),result('b',true),result('a',true,{assisted:true}),result('c',true,{source:'self',mode:'recognition'}),result('d',true,{assisted:true}),result('unrelated',true)];
 const report=summarizeCardsRound(['a','b','c','d','e','a'],outcomes);
 assert.equal(report.uniqueAttempted,4);
 assert.equal(report.totalAttempts,5);
 assert.equal(report.retryAttempts,1);
 assert.equal(report.unanswered,1);
 assert.equal(report.firstChecked.total,3);
 assert.equal(report.firstChecked.correctWithoutHelp,1);
 assert.equal(report.firstChecked.correct,2);
 assert.equal(report.firstSelf.total,1);
 assert.equal(report.firstSelf.correct,1);
 assert.equal(report.assistedAttempts,2);
 assert.equal(report.repairedCards,1);
 assert.equal(report.results.find(row=>row.cardId==='a')?.attempts,2);
});

test('a repeated miss stays a miss and no response receives completion credit',()=>{
 const report=summarizeCardsRound(['a','b'],[result('a',false),result('a',false,{assisted:true})]);
 assert.equal(report.repairedCards,0);
 assert.equal(report.stillDifficult,1);
 assert.equal(report.firstChecked.correctWithoutHelp,0);
 assert.equal(report.unanswered,1);
 assert.equal(summarizeCardsRound([],[]).totalAttempts,0);
});
