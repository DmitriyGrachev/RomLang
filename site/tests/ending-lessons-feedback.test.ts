import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapterMap} from '../lib/course/deep.ts';
import {answerSentence,otherAnswerVariants} from '../lib/course/exercise-feedback.ts';

test('transfer feedback reconstructs both blanks even for an unpunctuated accepted pair',()=>{
 const item=deepChapterMap.get('G.A1.10')!.exercises.find(ex=>ex.answers.includes('cânt, cânți'))!;
 assert.equal(answerSentence(item,'cânt cânți'),'La repetiție, eu cânt prima parte. Apoi tu cânți cu mine.');
 assert.deepEqual(otherAnswerVariants(item,'cânt / cânți'),[]);
 const single={kind:'gap' as const,prompt:'Дополните текст.',context:'În hol este o canapea. ___ este verde.'};
 assert.equal(answerSentence(single,'canapeaua'),'În hol este o canapea. Canapeaua este verde.');
});
