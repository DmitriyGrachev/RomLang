import test from 'node:test';
import assert from 'node:assert/strict';
import {deepChapters,deepChapterMap} from '../lib/course/deep.ts';
import {buildTextbookIndex,normalizeTextbookSearch,searchTextbook,textbookContents,textbookSections} from '../lib/course/textbook.ts';

test('the full textbook preserves every authored section, including depth, for all chapters',()=>{
 for(const chapter of deepChapters){
  assert.deepEqual(textbookSections(chapter,'full'),chapter.sections,chapter.id);
  assert.equal(textbookContents(chapter,'full').some(part=>part.key==='depth'),chapter.sections.some(part=>part.key==='depth'),chapter.id);
  const keys=textbookContents(chapter,'full').map(part=>part.key);
  assert.equal(new Set(keys).size,keys.length,chapter.id+' duplicate contents anchor');
 }
});

test('quick-reference and depth filters never replace or mutate the full explanation',()=>{
 const chapter=deepChapterMap.get('G.A1.01')!;
 const full=JSON.stringify(chapter);
 assert.ok(textbookSections(chapter,'core').every(section=>['meaning','formation','usage'].includes(section.key)));
 assert.ok(textbookSections(chapter,'depth').every(section=>section.key==='depth'));
 assert.equal(JSON.stringify(chapter),full);
 assert.ok(textbookContents(chapter,'full').some(part=>part.key==='forms'));
 assert.ok(textbookContents(chapter,'full').some(part=>part.key==='mistakes'));
 const keys=textbookContents(chapter,'full').map(part=>part.key);
 assert.equal(keys.indexOf('forms'),keys.indexOf('formation')+1);
 assert.equal(keys.indexOf('examples'),keys.indexOf('usage')+1);
});

test('textbook search finds the body, Russian translations and inflected vocabulary, beyond headings',()=>{
 const source=structuredClone(deepChapterMap.get('G.A1.01')!);
 source.sections[0].body.push('Особый разбор синтаксической связи.');
 source.examples.push({ro:'Ana citește.',ru:'Анна читает необыкновенную историю.',why:'Пример для поиска.'});
 source.vocabulary=[{ro:'citești',ru:'ты читаешь',note:'второе лицо'}];
 const index=buildTextbookIndex([source]);
 assert.equal(searchTextbook(index,'синтаксической связи')[0]?.anchor,'textbook-meaning');
 assert.equal(searchTextbook(index,'необыкновенную')[0]?.anchor,'textbook-examples');
 assert.equal(searchTextbook(index,'citesti')[0]?.anchor,'textbook-vocabulary');
 assert.equal(searchTextbook(index,'синтаксической', 'B2').length,0);
 assert.equal(searchTextbook(index,'неттакогофрагмента').length,0);
});

test('search folding tolerates Romanian diacritics and punctuation without affecting source spelling',()=>{
 assert.equal(normalizeTextbookSearch('  CITEȘTI  în  ROMÂNIA '),'citesti in romania');
 const chapter=deepChapterMap.get('G.A1.01')!;
 const before=JSON.stringify(chapter);
 searchTextbook(buildTextbookIndex([chapter]),'sunt');
 assert.equal(JSON.stringify(chapter),before);
});

test('an empty query retains curriculum order and a named topic ranks above an incidental mention',()=>{
 const a=structuredClone(deepChapters[0]);
 const b=structuredClone(deepChapters[1]);
 a.title='Учебный маркер';
 b.sections[0].body.push('Здесь встречается учебный маркер.');
 const index=buildTextbookIndex([b,a]);
 assert.deepEqual(searchTextbook(index,'').map(result=>result.chapter.id),[b.id,a.id]);
 assert.equal(searchTextbook(index,'учебный маркер')[0].chapter.id,a.id);
});

test('remembered forms rank their explanation first while preserving full-text matches and section anchors',()=>{
 const index=buildTextbookIndex(deepChapters);
 for(const query of ['te-am',' TE‑AM ','Te-am sunat.','te am sunat','m-ai','M–ai sunat?','mi-ai scris']){
  const first=searchTextbook(index,query)[0];
  assert.equal(first?.chapter.id,'G.A2.09',query);
  assert.equal(first?.anchor,'textbook-formation',query);
  assert.ok(first.chapter.sections.some(section=>section.key==='formation'));
 }
 for(const query of ['citești?','CITESTI','citeşti','cites\u0326ti','tu citești'])assert.equal(searchTextbook(index,query)[0]?.chapter.id,'G.A1.10',query);
 for(const query of ['mi-e','mi e frig','Mi–e frig.'])assert.equal(searchTextbook(index,query)[0]?.chapter.id,'G.A1.23',query);
 for(const query of ['винительный','вспомогательный глагол','знак вопроса'])assert.ok(searchTextbook(index,query).length>0,query);
 assert.ok(searchTextbook(index,'te-am','A1').every(result=>result.chapter.level==='A1'));
 assert.equal(searchTextbook(index,'cuXte-am').length,0);
});
