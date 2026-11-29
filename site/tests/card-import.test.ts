import test from 'node:test';
import assert from 'node:assert/strict';
import {MAX_CARD_IMPORT_ROWS,MAX_CARD_IMPORT_CHARS,previewCardImport,exportCustomCardsCsv} from '../lib/course/card-import.ts';
import type {CustomCard} from '../lib/course/types.ts';

test('CSV preview preserves quoted commas, escaped quotes, multiline examples and Romanian Unicode',()=>{
 const text='\ufeffro,ru,example\r\n"țară","страна, государство","O țară.\r\nEl spune: ""Bună!"""\r\n"citeșt\u0069","ты читаешь",\r\n';
 const preview=previewCardImport(text,[],{});
 assert.deepEqual(preview.errors,[]);
 assert.equal(preview.delimiter,',');
 assert.equal(preview.ready.length,2);
 assert.equal(preview.ready[0].draft.example,'O țară.\nEl spune: "Bună!"');
 assert.equal(preview.ready[0].draft.ru,'страна, государство');
 assert.equal(preview.ready[1].draft.ro,'citești');
 assert.equal(preview.ready[1].line,4);
});

test('tab-separated and semicolon-separated paste allow any header order and optional examples',()=>{
 const tab=previewCardImport('ru\tro\nты читаешь\tcites\u0326ti\nгород\toraș',[],{});
 assert.equal(tab.delimiter,'\t');
 assert.equal(tab.ready[0].draft.ro,'citești');
 assert.equal(tab.ready[0].draft.example,'');
 const semicolon=previewCardImport('ro;exampleRo;ru\ntren;Un tren.;поезд',[],{});
 assert.equal(semicolon.delimiter,';');
 assert.deepEqual(semicolon.ready[0].draft,{ro:'tren',ru:'поезд',example:'Un tren.'});
});

test('preview exposes invalid rows, unsupported columns and malformed quoting without silently overwriting',()=>{
 const bad=previewCardImport('ro,ru,example\n,пустое,\ntren,,\noraș,город,пример,лишнее\ncarte,книга,"broken"tail\nțară,страна,"не закрыто',[],{});
 assert.equal(bad.ready.length,0);
 assert.equal(bad.rows.filter(row=>row.status==='error').length,5);
 assert.ok(bad.rows.every(row=>row.message.length>0));
 for(const header of ['word,translation','ro,ru,note','ro,ro,ru']){
  const preview=previewCardImport(header+'\na,b,c',[],{});
  assert.ok(preview.errors.length,header);
  assert.equal(preview.ready.length,0,header);
 }
});

test('duplicates are detected against active custom cards, course cards and earlier valid rows',()=>{
 const custom:Record<string,CustomCard>={'custom.one':{id:'custom.one',ro:'citești',ru:'ты читаешь',example:'Old context',deleted:false},'custom.gone':{id:'custom.gone',ro:'tren',ru:'поезд',example:'',deleted:true}};
 const course=[{id:'A1.1',word:'țară',ru:'страна',examples:[]}];
 const text='ro,ru,example\nCITEŞTI,ты читаешь,New context\nțară,страна,\ntren,поезд,\n TREN , ПОЕЗД ,\nțară,государство,';
 const preview=previewCardImport(text,course,custom);
 assert.deepEqual(preview.rows.map(row=>row.status),['duplicate','duplicate','ready','duplicate','ready']);
 assert.equal(preview.rows[0].duplicateId,'custom.one');
 assert.equal(preview.rows[1].duplicateId,'A1.1');
 assert.deepEqual(preview.ready.map(row=>row.draft.ro),['tren','țară']);
 assert.equal(custom['custom.one'].example,'Old context');
});

test('imports obey per-field, batch, text and active-card bounds with visible errors',()=>{
 const full:Record<string,CustomCard>=Object.fromEntries(Array.from({length:999},(_,i)=>[`custom.${i}`,{id:`custom.${i}`,ro:'old'+i,ru:'старое'+i,example:'',deleted:false}]));
 const nearLimit=previewCardImport('ro,ru\none,один\ntwo,два',[],full);
 assert.equal(nearLimit.ready.length,1);
 assert.equal(nearLimit.rows[1].status,'error');
 assert.match(nearLimit.rows[1].message,/1000/);
 const invalid=previewCardImport(`ro,ru,example\n${'r'.repeat(201)},перевод,\nro,${'u'.repeat(401)},\nro,ru,${'e'.repeat(1001)}`,[],{});
 assert.equal(invalid.ready.length,0);
 assert.equal(invalid.rows.length,3);
 const tooMany=previewCardImport('ro,ru\n'+Array.from({length:MAX_CARD_IMPORT_ROWS+1},(_,i)=>`word${i},слово${i}`).join('\n'),[],{});
 assert.ok(tooMany.errors.length);
 assert.equal(tooMany.ready.length,0);
 assert.ok(previewCardImport('x'.repeat(MAX_CARD_IMPORT_CHARS+1),[],{}).errors.length);
});

test('CSV export includes only active custom cards and round-trips examples without modifying histories',()=>{
 const cards:Record<string,CustomCard>={one:{id:'custom.one',ro:'țară',ru:'страна, государство',example:'El spune: "Bună!"\nAici.',deleted:false},two:{id:'custom.two',ro:'tren',ru:'поезд',example:'',deleted:true}};
 const csv=exportCustomCardsCsv(cards);
 const preview=previewCardImport(csv,[],{});
 assert.equal(preview.ready.length,1);
 assert.deepEqual(preview.ready[0].draft,{ro:'țară',ru:'страна, государство',example:'El spune: "Bună!"\nAici.'});
 assert.equal(cards.two.deleted,true);
});

test('spreadsheet formula prefixes are exported as text without mutating stored card fields',()=>{
 for(const prefix of ['=','+','-','@','  =','\t@']){
  const card:CustomCard={id:'custom.formula',ro:prefix+'SUM(1,2)',ru:'пример',example:prefix+'1',deleted:false};
  const csv=exportCustomCardsCsv({[card.id]:card});
  const preview=previewCardImport(csv,[],{});
  assert.equal(preview.ready[0].draft.ro,"'"+card.ro);
  assert.equal(preview.ready[0].draft.example,"'"+card.example);
  assert.equal(card.ro,prefix+'SUM(1,2)');
 }
});
