import {cardIdentity,CUSTOM_CARD_LIMIT,validateCardDraft} from './context-cards.ts';
import type {CardCatalogEntry,CardDraft} from './context-cards.ts';
import type {CustomCard} from './types.ts';

export const MAX_CARD_IMPORT_ROWS=200;
export const MAX_CARD_IMPORT_CHARS=400_000;
export const MAX_CARD_IMPORT_BYTES=1_000_000;
export type CardDelimiter=','|'\t'|';';
export type CardImportRow={line:number;draft:CardDraft;status:'ready'|'duplicate'|'error';message:string;duplicateId?:string};
export type CardImportPreview={delimiter:CardDelimiter;rows:CardImportRow[];ready:CardImportRow[];errors:string[];availableSlots:number};
type ParsedRow={line:number;cells:string[];errors:string[]};

function detectDelimiter(text:string):CardDelimiter{
 const counts:Record<CardDelimiter,number>={',':0,'\t':0,';':0};let quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(ch==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted;}
  else if(!quoted){if(ch==='\n'||ch==='\r')break;if(ch===','||ch==='\t'||ch===';')counts[ch]++;}
 }
 return (Object.keys(counts) as CardDelimiter[]).sort((a,b)=>counts[b]-counts[a])[0];
}

/** Small bounded RFC-4180-style reader; quoted line breaks belong to their field. */
function readRows(raw:string,delimiter:CardDelimiter):{rows:ParsedRow[];overflow:boolean}{
 const text=raw.replace(/\r\n?/gu,'\n');const rows:ParsedRow[]=[];
 let field='',cells:string[]=[],errors:string[]=[],quoted=false,closed=false,line=1,rowLine=1,overflow=false;
 const issue=(message:string)=>{if(!errors.includes(message))errors.push(message)};
 const endField=()=>{cells.push(field);field='';closed=false};
 const endRow=()=>{
  endField();
  if(cells.some(cell=>cell.trim())||errors.length)rows.push({line:rowLine,cells,errors});
  cells=[];errors=[];
  if(rows.length>MAX_CARD_IMPORT_ROWS+1)overflow=true;
 };
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}
   else{field+=ch;if(ch==='\n')line++;}
   continue;
  }
  if(ch===delimiter){endField();continue;}
  if(ch==='\n'){endRow();line++;rowLine=line;if(overflow)break;continue;}
  if(closed){if(/\s/u.test(ch))continue;issue('После закрывающей кавычки нужен разделитель или конец строки.');field+=ch;continue;}
  if(ch==='"'){
   if(!field.trim()){field='';quoted=true;}
   else{issue('Кавычки внутри поля нужно удвоить и заключить всё поле в кавычки.');field+=ch;}
  }else field+=ch;
 }
 if(!overflow&&(field||cells.length||errors.length||quoted||closed)){
  if(quoted)issue('Не закрыты кавычки в поле.');
  endRow();
 }
 return {rows,overflow};
}

export function previewCardImport(raw:string,words:readonly CardCatalogEntry[],customCards:Record<string,CustomCard>,chosenDelimiter?:CardDelimiter):CardImportPreview{
 const active=Object.values(customCards).filter(card=>!card.deleted);
 const availableSlots=Math.max(0,CUSTOM_CARD_LIMIT-active.length);
 if(raw.length>MAX_CARD_IMPORT_CHARS)return {delimiter:chosenDelimiter??',',rows:[],ready:[],errors:[`В одном импорте не более ${MAX_CARD_IMPORT_CHARS.toLocaleString('ru-RU')} знаков. Разделите файл.`],availableSlots};
 const text=raw.replace(/^\ufeff/u,'');
 const delimiter=chosenDelimiter??detectDelimiter(text.trimStart());
 const preview:CardImportPreview={delimiter,rows:[],ready:[],errors:[],availableSlots};
 if(!text.trim()){preview.errors.push('Вставьте таблицу или выберите CSV/TSV-файл.');return preview;}
 const parsed=readRows(text,delimiter);
 if(parsed.overflow){preview.errors.push(`В одном импорте не более ${MAX_CARD_IMPORT_ROWS} строк с карточками. Разделите таблицу; ничего не добавлено.`);return preview;}
 const [header,...data]=parsed.rows;
 if(!header){preview.errors.push('Не найдена строка заголовков ro, ru, example.');return preview;}
 if(header.errors.length){preview.errors.push(...header.errors);return preview;}
 const headers=header.cells.map(cell=>cell.normalize('NFC').trim().toLocaleLowerCase('en').replace(/^examplero$/u,'example'));
 if(!headers.includes('ro')||!headers.includes('ru'))preview.errors.push('Первая строка должна содержать заголовки ro и ru; example — необязательный.');
 if(new Set(headers).size!==headers.length)preview.errors.push('В строке заголовков повторяются названия колонок.');
 if(headers.some(key=>!['ro','ru','example'].includes(key)))preview.errors.push('Поддерживаются только колонки ro, ru и example (или exampleRo). Остальные данные не будут импортированы; исправьте заголовки.');
 if(preview.errors.length)return preview;
 if(!data.length){preview.errors.push('После заголовков нет карточек.');return preview;}
 const existing=new Map<string,{id:string;custom:boolean}>();
 for(const word of words)existing.set(cardIdentity({ro:word.word,ru:word.ru}),{id:word.id,custom:false});
 for(const card of active)existing.set(cardIdentity(card),{id:card.id,custom:true});
 const seen=new Map<string,number>();let admitted=0;
 for(const row of data){
  const value=(key:string)=>(row.cells[headers.indexOf(key)]??'').normalize('NFC').trim();
  const draft:CardDraft={ro:value('ro'),ru:value('ru'),example:value('example')};
  const errors=[...row.errors,...validateCardDraft(draft)];
  if(row.cells.length>headers.length)errors.push('В строке больше колонок, чем в заголовках. Проверьте разделители и кавычки.');
  const result:CardImportRow={line:row.line,draft,status:'ready',message:'Новая карточка'};
  if(errors.length){result.status='error';result.message=errors.join(' ');}
  else{
   const key=cardIdentity(draft),match=existing.get(key),earlier=seen.get(key);
   if(match){result.status='duplicate';result.duplicateId=match.id;result.message=`Уже есть ${match.custom?'в своих карточках':'в курсе'}. Пример и история не изменятся.`;}
   else if(earlier!==undefined){result.status='duplicate';result.message=`Совпадает со строкой ${earlier}. Добавится один раз.`;}
   else if(admitted>=availableSlots){result.status='error';result.message=`Достигнут предел ${CUSTOM_CARD_LIMIT} активных своих карточек. Освободите место и повторите импорт.`;}
   else{seen.set(key,row.line);admitted++;}
  }
  preview.rows.push(result);
 }
 preview.ready=preview.rows.filter(row=>row.status==='ready');
 return preview;
}

/** Spreadsheet text escaping changes only the exported file, never the saved card. */
export function exportCustomCardsCsv(customCards:Record<string,CustomCard>):string{
 const quote=(value:string)=>{
  const safe=/^\s*[=+\-@]/u.test(value)?"'"+value:value;
  return `"${safe.replaceAll('"','""')}"`;
 };
 return '\ufeffro,ru,example\r\n'+Object.values(customCards).filter(card=>!card.deleted).map(card=>[card.ro,card.ru,card.example].map(quote).join(',')).join('\r\n')+'\r\n';
}
