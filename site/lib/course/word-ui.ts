import {stillHelps} from './review-schedules.ts';

export type WordPoolSource='due'|'level'|'saved';
type SeenAttempt={mode:'recognition'|'recall';correct:boolean;assisted:boolean;at:string};

/** Due lists shrink after successful reviews; a fixed page offset would skip their next entries. */
export function selectWordWindow<T extends {id:string}>(pool:T[],source:WordPoolSource,offset=0,limit=6):T[]{
 return pool.slice(source==='due'?0:offset,(source==='due'?0:offset)+limit);
}

export function preparationIds(ids:string[],history:Record<string,SeenAttempt[]>,explicitRestart=false):string[]{
 return explicitRestart?ids:ids.filter(id=>!(history[id]?.length));
}

/** The review heading already says «Напиши по-румынски», so the general instruction is left out. */
export function recallQuestion(prompt: string) {
 return prompt.replace(/ · Введите форму карточки[^·]*$/u, '');
}

/** Re-entry after a miss or a helped answer is still prompted by recent exposure. */
export function recentWordHelp(history:SeenAttempt[],mode:SeenAttempt['mode'],now:number):boolean{
 return history.some(a=>a.mode===mode&&(!a.correct||a.assisted)&&stillHelps(Date.parse(a.at),now));
}

export function hasRecentWordExposure(wordId:string,mode:SeenAttempt['mode'],exposed:Record<string,number>|undefined,now:number):boolean{
 return stillHelps(exposed?.[`${wordId}:${mode}`],now);
}

export function wordIsAssisted(wordId:string,mode:SeenAttempt['mode'],exposed:Map<string,number>,missedIds:string[],history:SeenAttempt[],now:number,persisted:Record<string,number>={}):boolean{
 return stillHelps(exposed.get(`${wordId}:${mode}`),now)||hasRecentWordExposure(wordId,mode,persisted,now)||missedIds.includes(wordId)||recentWordHelp(history,mode,now);
}
