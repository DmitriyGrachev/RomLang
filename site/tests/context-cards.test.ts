import test from 'node:test';
import assert from 'node:assert/strict';
import {cardIdentity,contextCardDraft,findMatchingCard,lookupSentence,validateCardDraft} from '../lib/course/context-cards.ts';
import type {CustomCard} from '../lib/course/types.ts';

const words=[{id:'A1.word',word:'țară',ru:'страна',examples:[{ro:'O țară mare.',ru:'Большая страна.'}]}];
const own:Record<string,CustomCard>={
 'custom.one':{id:'custom.one',ro:'citești',ru:'ты читаешь',example:'Tu citești.',deleted:false},
 'custom.deleted':{id:'custom.deleted',ro:'tren',ru:'поезд',example:'',deleted:true},
};

test('duplicate identity normalizes case, spacing and Unicode without merging different accents or senses',()=>{
 assert.equal(cardIdentity({ro:'  CITES\u0326TI ',ru:' ТЫ  ЧИТАЕШЬ '}),cardIdentity({ro:'citești',ru:'ты читаешь'}));
 assert.equal(findMatchingCard({ro:'CITEŞTI',ru:'ты читаешь'},words,own)?.id,'custom.one');
 assert.equal(findMatchingCard({ro:'ȚARĂ',ru:'страна'},words,own)?.id,'A1.word');
 assert.equal(findMatchingCard({ro:'tren',ru:'поезд'},words,own),undefined);
 assert.equal(findMatchingCard({ro:'țară',ru:'государство'},words,own),undefined);
 assert.notEqual(cardIdentity({ro:'fata',ru:'девушка'}),cardIdentity({ro:'fată',ru:'девушка'}));
 assert.equal(findMatchingCard({ro:'citești',ru:'ты читаешь'},words,own,'custom.one'),undefined);
});

test('a contextual card retains the clicked inflection and authored meaning rather than replacing it with a lemma',()=>{
 const card=contextCardDraft({word:'citești',ru:'ты читаешь',lemma:'a citi',note:'2-е лицо'},'CITEŞTI','Tu CITEŞTI o carte.');
 assert.deepEqual(card,{ro:'citești',ru:'ты читаешь',example:'Tu CITEŞTI o carte.'});
 const lemma=contextCardDraft({word:'orașe',ru:'город',lemma:'oraș',meaningKind:'lemma',note:'Значение основы'},'orașe','Două orașe.');
 assert.equal(lemma.ro,'orașe');
 assert.match(lemma.ru,/город/);
 assert.match(lemma.ru,/значение основы/);
 assert.equal(lemma.example,'Două orașe.');
});

test('authored phrase context wins and fallback extracts the sentence that contains the chosen token',()=>{
 const text='Ana este aici. Tu citești o carte! Noi plecăm.';
 assert.equal(lookupSentence(text,text.indexOf('citești'),'citești'.length),'Tu citești o carte!');
 assert.equal(lookupSentence(text,text.indexOf('Noi'),3),'Noi plecăm.');
 assert.equal(lookupSentence('Noi suntem aici.\nTu citești.',20,7),'Tu citești.');
 const card=contextCardDraft({word:'citești',ru:'ты читаешь',note:'',context:{ro:'Tu citești o carte!',ru:'Ты читаешь книгу!'}},'citești','Other surrounding text.');
 assert.equal(card.example,'Tu citești o carte!');
});

test('a standalone selected word is not presented as a sentence example',()=>{
 const entry={word:'citești',ru:'ты читаешь',note:''};
 for(const fallback of ['citești','CITEȘTI','«citești»','citești.'])assert.equal(contextCardDraft(entry,'citești',fallback).example,'',fallback);
 assert.equal(contextCardDraft({...entry,context:{ro:'Citești?',ru:'Читаешь?'}},'citești','citești').example,'Citești?');
});

test('card field validation mirrors the existing persistence bounds without truncation',()=>{
 assert.deepEqual(validateCardDraft({ro:'r'.repeat(200),ru:'u'.repeat(400),example:'e'.repeat(1000)}),[]);
 assert.equal(validateCardDraft({ro:'r'.repeat(201),ru:'u'.repeat(401),example:'e'.repeat(1001)}).length,3);
 assert.equal(validateCardDraft({ro:' ',ru:'',example:''}).length,2);
});
