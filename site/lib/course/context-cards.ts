import type {RomanianGlossaryEntry} from './romanian-glossary.ts';
import type {CustomCard,WordEntry} from './types.ts';

export type CardDraft={ro:string;ru:string;example:string};
export type CardCatalogEntry=Pick<WordEntry,'id'|'word'|'ru'|'examples'>;
export type MatchingCard={id:string;ro:string;ru:string;example:string;custom:boolean};
export const CUSTOM_CARD_LIMIT=1000;

/** Preserve meaningful accents; only spelling conventions, case and spacing are folded. */
function identityText(text:string){return text.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').replace(/\s+/gu,' ').trim()}
export function cardIdentity(card:Pick<CardDraft,'ro'|'ru'>){return JSON.stringify([identityText(card.ro),identityText(card.ru)])}

export function findMatchingCard(draft:Pick<CardDraft,'ro'|'ru'>,words:readonly CardCatalogEntry[],customCards:Record<string,CustomCard>,excludeId?:string):MatchingCard|undefined{
 const identity=cardIdentity(draft);
 const own=Object.values(customCards).find(card=>!card.deleted&&card.id!==excludeId&&cardIdentity(card)===identity);
 if(own)return {...own,custom:true};
 const word=words.find(word=>word.id!==excludeId&&cardIdentity({ro:word.word,ru:word.ru})===identity);
 return word?{id:word.id,ro:word.word,ru:word.ru,example:word.examples[0]?.ro??'',custom:false}:undefined;
}

/** The original sentence stays intact, including the selected surface spelling. */
export function lookupSentence(text:string,start:number,length:number):string{
 const from=Math.max(0,Math.min(start,text.length));
 let left=from,right=Math.min(text.length,from+Math.max(0,length));
 while(left>0&&!/[.!?\n\r]/u.test(text[left-1]))left--;
 while(right<text.length&&!/[.!?\n\r]/u.test(text[right]))right++;
 if(right<text.length&&/[.!?]/u.test(text[right]))right++;
 return text.slice(left,right).trim();
}

/** Do not turn an inferred lemma meaning into an invented translation of an inflection. */
export function contextCardDraft(entry:RomanianGlossaryEntry,surface:string,sentence=''):CardDraft{
 const fallback=sentence.normalize('NFC').trim();
 const bare=identityText(fallback.replace(/^\p{P}+|\p{P}+$/gu,'').trim());
 const containsForm=fallback.match(/[\p{L}\p{M}]+(?:[-’'][\p{L}\p{M}]+)*/gu)?.some(w=>identityText(w)===identityText(surface));
 const wholeSentence=containsForm && bare!==identityText(surface) && !/[\p{Script=Cyrillic}]/u.test(fallback) && !/_{2,}/.test(fallback);
 const example=wholeSentence?fallback:(entry.context?.ro??'');
 return {
  // The lookup's canonical spelling is the selected form, never entry.lemma.
  ro:(entry.word||surface).normalize('NFC').trim(),
  ru:(entry.meaningKind==='lemma'?`${entry.ru} (значение основы; вспомните форму из текста)`:entry.ru).normalize('NFC').trim(),
  example:example.normalize('NFC').trim(),
 };
}

/** Keep these limits aligned with the existing customCard event validator. */
export function validateCardDraft(draft:CardDraft):string[]{
 const errors:string[]=[];
 if(!draft.ro.trim())errors.push('Нужно слово или форма на румынском (ro).');
 else if(draft.ro.length>200)errors.push('Румынское поле (ro) длиннее 200 знаков.');
 if(!draft.ru.trim())errors.push('Нужен перевод на русский (ru).');
 else if(draft.ru.length>400)errors.push('Русское поле (ru) длиннее 400 знаков.');
 if(draft.example.length>1000)errors.push('Пример (example) длиннее 1000 знаков.');
 return errors;
}

export function newCustomCardId(){return `custom.${Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('')}`}
