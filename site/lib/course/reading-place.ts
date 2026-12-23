import type {TextbookLayer} from './textbook.ts';

export type ReadingPlace = {chapterId:string; section:string; layer:TextbookLayer; label:string; offset:number; at:number};
type ReadingStore = Pick<Storage,'getItem'|'setItem'>;
const prefix = 'romana-reader-v1:';
const sectionPattern = /^textbook-[a-z]+(?:-[a-z0-9]+)*$/;
const chapterPattern = /^G\.(?:A0|A1|A2|B1|B2)\.\d{2}$/;

export function readingPlace(storage:ReadingStore|null,scope:string|null,chapterId?:string):ReadingPlace|null {
 try {
  const raw = storage?.getItem(prefix+(scope??'guest')+':'+(chapterId??'current'));
  if (!raw) return null;
  const place = JSON.parse(raw);
  if (!place || !chapterPattern.test(place.chapterId) || (chapterId && chapterId!==place.chapterId)
   || !sectionPattern.test(place.section) || !['full','core','depth'].includes(place.layer)
   || typeof place.label!=='string' || !Number.isFinite(place.at) || !Number.isFinite(place.offset)) return null;
  return place;
 } catch {return null;}
}

export function chapterReadingPlace(storage:ReadingStore|null,scope:string|null,chapterId:string,studying:boolean) {
 const active=studying&&readingPlace(storage,scope);
 return active&&active.chapterId===chapterId?active:readingPlace(storage,scope,chapterId);
}

export function rememberReading(storage:ReadingStore|null,scope:string|null,place:ReadingPlace,studying:boolean) {
 try {
  const key = prefix+(scope??'guest')+':';
  const value = JSON.stringify(place);
  storage?.setItem(key+place.chapterId,value);
  if (studying) storage?.setItem(key+'current',value);
 } catch { /* Reading works even when the browser disallows storage. */ }
}

export function readingStorage():ReadingStore|null {
 try {return typeof window==='undefined'?null:window.sessionStorage} catch {return null}
}

const skipKey = (scope: string | null) => 'romlang-today-skipped:' + (scope ?? 'guest');

export function planSkips(scope: string | null, local: ReadingStore | null, session = readingStorage()) {
  const skipped = new Set<string>();
  for (const storage of [local, session]) {
    try {
      for (const id of storage?.getItem(skipKey(scope))?.split(',') ?? []) {
        if (chapterPattern.test(id) || /^T\.[A-Z0-9_]+$/.test(id)
          || /^WS\.\d{4}-\d{2}-\d{2}$/.test(id)) skipped.add(id);
      }
    } catch { /* The other store may still work. */ }
  }
  return skipped;
}

export function skipPlanStep(scope: string | null, id: string, local: ReadingStore | null, session = readingStorage()) {
  const skipped = planSkips(scope, local, session);
  // A word set is put off for one day only, so earlier days are no longer needed.
  if (id.startsWith('WS.')) for (const old of skipped) if (old.startsWith('WS.')) skipped.delete(old);
  skipped.add(id);
  for (const storage of [local, session]) {
    if (!storage) continue;
    try {
      storage.setItem(skipKey(scope), [...skipped].join(','));
      break;
    } catch { /* Fall back to the current tab. */ }
  }
  return skipped;
}
