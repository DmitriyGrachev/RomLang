import { contextualSegments } from './glossary-context.ts';

/**
 * Curated meanings and explicit alternative uses for spellings with several roles.
 * Lookup does not infer a grammatical role from the chapter or a sentence answer.
 */
export type RomanianGlossaryEntry = {
  word: string;
  ru: string;
  note: string;
  lemma?: string;
  /** Lesson that teaches this word/form, used as the optional navigation target. */
  chapterId?: string;
  chapterTitle?: string;
  source?: string;
  context?: {ro:string;ru:string};
  meaningKind?:'lemma';
};
export type RomanianTextSegment = {text: string; entry?: RomanianGlossaryEntry};
export type RomanianTextOptions = {
  chapterId?: string;
  maskedWords?: readonly string[];
  interactive?: boolean;
};

// Consume digit/underscore identifiers before words, including dotted chapter IDs.
// Without a digit or underscore, a dot is still punctuation between ordinary words.
const wordPattern = /(?=[\p{L}\p{M}\p{N}_.'’-]*[\p{N}_])[\p{L}\p{N}_][\p{L}\p{M}\p{N}_]*(?:[.'’-][\p{L}\p{M}\p{N}_]+)*|\p{L}[\p{L}\p{M}]*(?:[-’'][\p{L}\p{M}]+)*/gu;
const romanianAccentPattern = /[ăâîșț]/u;
const latinWordPattern = /^[\p{Script=Latin}\p{M}]+(?:[-’'][\p{Script=Latin}\p{M}]+)*$/u;

/** Modern Romanian uses comma-below ș/ț; older content often contains cedillas. */
export function normalizeRomanianWord(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').trim();
}
function foldAccents(word: string): string {
  return normalizeRomanianWord(word).normalize('NFD').replace(/\p{M}/gu, '');
}
type IndexedEntry={word:string;ru:string;note:string;scope?:string;source:string;lemma?:string;meaningKind?:string};
export type RomanianPhraseMatch={start:number;end:number;ro:string;ru:string};

export function createGlossaryMatcher(
  romanianGlossary: readonly RomanianGlossaryEntry[],
  index: {words: readonly IndexedEntry[]; phrases: readonly IndexedEntry[]},
  resolveContext = contextualSegments,
) {
  const exactEntries = new Map(romanianGlossary.map(entry => [normalizeRomanianWord(entry.word), entry]));
  const scopedEntries=new Map<string,RomanianGlossaryEntry>();
  const courseEntries=new Map<string,RomanianGlossaryEntry>();
  for(const item of index.words){
    const key=normalizeRomanianWord(item.word);
    const entry:RomanianGlossaryEntry={word:item.word,ru:item.ru,note:item.note||'Значение из учебного словаря курса. У слова могут быть другие значения в другом контексте.',source:item.source,...(item.lemma?{lemma:item.lemma}:{}),...(item.meaningKind==='lemma'?{meaningKind:'lemma'}:{})};
    if(item.scope)scopedEntries.set(`${item.scope}|${key}`,entry);
    const existing=courseEntries.get(key);
    if(!existing||(existing.meaningKind==='lemma'&&entry.meaningKind!=='lemma'))courseEntries.set(key,entry);
    else if(existing.meaningKind!=='lemma'&&entry.meaningKind==='lemma')continue;
    else if(existing.ru!==entry.ru&&!existing.ru.split(' / ').includes(entry.ru))courseEntries.set(key,{...existing,ru:existing.ru+' / '+entry.ru});
  }
  const accentlessEntries = new Map<string, RomanianGlossaryEntry | null>();
  for (const entry of new Map([...courseEntries,...exactEntries]).values()) {
    const key = foldAccents(entry.word);
    // Never guess between two different dictionary forms with the same folded spelling.
    accentlessEntries.set(key, accentlessEntries.has(key) ? null : entry);
  }

  /**
   * Exact forms win. Missing diacritics can find an unambiguous known form, while an
   * incorrectly placed existing accent (Romînia) is left unknown. The argument
   * chapterId is rendering context; an entry's chapterId is its teaching destination.
   * Neither restricts this curated pack to the chapter where a word first appears.
   */
  function lookupRomanianWord(word: string, chapterId?: string): RomanianGlossaryEntry | undefined {
    const key = normalizeRomanianWord(word);
    if (!latinWordPattern.test(key)) return undefined;
    const exact = exactEntries.get(key) ?? (chapterId?scopedEntries.get(`${chapterId}|${key}`):undefined) ?? courseEntries.get(key);
    if (exact) return exact;
    if (key.length===1 || romanianAccentPattern.test(key)) return undefined;
    return accentlessEntries.get(key) ?? undefined;
  }

  type PhraseNode={next:Map<string,PhraseNode>;entries?:IndexedEntry[]};
  const phraseRoot:PhraseNode={next:new Map()};
  const bodyKey=(text:string)=>normalizeRomanianWord(text).replace(/^[\s«»“”"'!?.,:;]+|[\s«»“”"'!?.,:;]+$/gu,'').replace(/\s+/gu,' ');
  for(const entry of index.phrases){
    const tokens=Array.from(entry.word.matchAll(wordPattern),m=>normalizeRomanianWord(m[0]));
    if(tokens.length<2)continue;
    let node=phraseRoot;
    for(const token of tokens){let next=node.next.get(token);if(!next){next={next:new Map()};node.next.set(token,next);}node=next;}
    (node.entries??=[]).push(entry);
  }

  /** Match only an authored translation of text actually visible to the learner. */
  function findRomanianPhraseMatches(text:string,chapterId?:string):RomanianPhraseMatch[]{
    const tokens=Array.from(text.matchAll(wordPattern));
    const matches:RomanianPhraseMatch[]=[];
    for(let i=0;i<tokens.length;i++){
      let node:PhraseNode|undefined=phraseRoot;
      let best:RomanianPhraseMatch|undefined;
      let last=i;
      for(let j=i;j<tokens.length;j++){
        node=node.next.get(normalizeRomanianWord(tokens[j][0]));
        if(!node)break;
        if(!node.entries)continue;
        const start=tokens[i].index,end=tokens[j].index+tokens[j][0].length;
        const surface=text.slice(start,end);
        const question=/^\s*\?/u.test(text.slice(end));
        const candidates=node.entries.filter(entry=>bodyKey(entry.word)===bodyKey(surface)&&entry.word.trim().endsWith('?')===question);
        const entry=candidates.find(candidate=>candidate.scope===chapterId)??candidates[0];
        if(entry){best={start,end,ro:entry.word,ru:entry.ru};last=j;}
      }
      if(best){matches.push(best);i=last;}
    }
    return matches;
  }

  function visibleLanguageSupport(texts:readonly string[],chapterId?:string){
    const words=new Map<string,{surface:string;entry:RomanianGlossaryEntry}>();
    const phrases=new Map<string,{ro:string;ru:string}>();
    for(const text of texts){
      for(const segment of romanianTextSegments(text,{chapterId}))if(segment.entry&&!words.has(normalizeRomanianWord(segment.text)))words.set(normalizeRomanianWord(segment.text),{surface:segment.text,entry:segment.entry});
      for(const phrase of findRomanianPhraseMatches(text,chapterId))phrases.set(normalizeRomanianWord(phrase.ro),{ro:phrase.ro,ru:phrase.ru});
    }
    return {words:[...words.values()],phrases:[...phrases.values()]};
  }

  /** Explicit language contrasts and conjugation labels are not Romanian words. */
  function nonRomanianRanges(text: string): Array<[number, number]> {
    return [
      ...Array.from(text.matchAll(/\bI\s+am\s+here\b/gu), match => [match.index, match.index + match[0].length] as [number, number]),
      ...Array.from(text.matchAll(/\b(?:I|II|III|IV)\s+(?=на\s+-)/gu), match => [match.index, match.index + match[0].length] as [number, number]),
    ];
  }

  /** Preserve every character, including punctuation, spaces, syllable marks and Russian. */
  function romanianTextSegments(text: string, options: RomanianTextOptions = {}): RomanianTextSegment[] {
    if (options.interactive === false || !text) return [{text}];
    const masked = new Set((options.maskedWords ?? []).flatMap(phrase =>
      Array.from(phrase.matchAll(wordPattern), match => foldAccents(match[0])),
    ));
    const excluded = nonRomanianRanges(text);
    const contexts=findRomanianPhraseMatches(text,options.chapterId);
    const segments: RomanianTextSegment[] = [];
    let cursor = 0;
    for (const match of text.matchAll(wordPattern)) {
      const start = match.index;
      if (start > cursor) segments.push({text: text.slice(cursor, start)});
      const surface = match[0];
      const isExcluded = excluded.some(([from, to]) => start >= from && start < to);
      const morpheme=/[-‐‑]/u.test(text[start-1]??'')||/[-‐‑]/u.test(text[start+surface.length]??'');
      const entry = isExcluded || morpheme || masked.has(foldAccents(surface))
        ? undefined : lookupRomanianWord(surface, options.chapterId);
      const context=contexts.find(phrase=>start>=phrase.start&&start<phrase.end);
      segments.push(entry ? {text: surface, entry:context?{...entry,context:{ro:context.ro,ru:context.ru}}:entry} : {text: surface});
      cursor = start + surface.length;
    }
    if (cursor < text.length) segments.push({text: text.slice(cursor)});
    return segments.length ? resolveContext(segments, normalizeRomanianWord) : [{text}];
  }

  return {lookupRomanianWord, findRomanianPhraseMatches, visibleLanguageSupport, romanianTextSegments};
}
