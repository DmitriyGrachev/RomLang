import fs from 'node:fs';
import path from 'node:path';
import {lexiconEntries} from '../lib/course/lexicon-data.ts';
import {cardHoldsForm, cardWord, lexiconSense} from '../lib/course/lexicon.ts';

// Index only authored bilingual pairs. Never translate by guessing, split a
// sentence translation into word meanings, or read exercise answer keys.
const content = path.resolve('content');
const target = path.join(content, 'course-language-index.json');
const words = new Map();
const phrases = new Map();
const linked = new Map();
for (const entry of lexiconEntries) {
  for (const id of [entry.id, ...entry.alsoIds ?? []]) linked.set(id, lexiconSense(entry, id));
}
const normalize = value => value.normalize('NFC').toLocaleLowerCase('ro').replaceAll('ş','ș').replaceAll('ţ','ț').trim();
const single = /^[\p{Script=Latin}\p{M}]+(?:[-’'][\p{Script=Latin}\p{M}]+)*$/u;
const scopeId = value => typeof value === 'string' && /^(?:G\.)?(?:A0|A1|A2|B1|B2)\.\d{2}$/.test(value) || typeof value === 'string' && /^ACA\.(?:A1|A2|B1|B2)\.\d{2}$/.test(value);

function add(ro, ru, note, scope, source, lemma, meaningKind) {
  if (!ro?.trim() || !ru?.trim() || /[\p{Script=Cyrillic}]/u.test(ro)) return;
  const word = ro.trim();
  // Teaching notation such as BU-nă and Ro-mâ-ni-a is not a lexical spelling.
  if(source==='content/deep/A0.json'&&word.includes('-')&&(/[A-ZĂÂÎȘȚ]{2,}/u.test(word)||/^[A-ZĂÂÎȘȚ][a-zăâîșț]*(?:-[a-zăâîșț]+){2,}$/u.test(word)))return;
  const collection = single.test(word) ? words : phrases;
  if (collection === phrases && !/\p{Script=Latin}/u.test(word)) return;
  const key = `${normalize(word)}|${scope ?? ''}`;
  const existing = collection.get(key);
  if (existing) {
    if(meaningKind==='lemma'&&existing.meaningKind!=='lemma')return;
    if(meaningKind!=='lemma'&&existing.meaningKind==='lemma'){
      collection.set(key,{word,meanings:[ru.trim()],notes:note?[note]:[],scope,source,...(lemma?{lemma}:{})});return;
    }
    if (!existing.meanings.includes(ru.trim())) existing.meanings.push(ru.trim());
    if (note && !existing.notes.includes(note)) existing.notes.push(note);
    return;
  }
  collection.set(key,{word,meanings:[ru.trim()],notes:note?[note]:[],scope,source,...(lemma?{lemma}:{}),...(meaningKind?{meaningKind}:{})});
}

function walk(value, scope, source) {
  if (Array.isArray(value)) {for (const child of value) walk(child,scope,source);return;}
  if (!value || typeof value !== 'object') return;
  const local = [value.chapterId,value.lessonId,value.id].find(scopeId) ?? scope;
  if (typeof value.ro === 'string' && typeof value.ru === 'string') {
    add(value.ro,value.ru,value.note ?? '',local,source);
  }
  if (typeof value.word === 'string' && typeof value.ru === 'string') {
    const note = [value.pos,value.forms].filter(item=>typeof item==='string').join('. ');
    const entry = linked.get(value.id);
    // A card can teach an inflected word. Its own translation belongs to that
    // form alone, even if the forms field also lists the infinitive or base.
    const inflected = entry && cardHoldsForm(value.word, entry);
    const base = inflected ? cardWord(entry) : value.word;
    add(value.word,value.ru,note,local,source,inflected ? base : undefined);
    // A dictionary's explicit infinitive is safe; no personal forms are inferred.
    const bare = /^a ([\p{Script=Latin}\p{M}]+)$/u.exec(value.word);
    if (bare) add(bare[1],value.ru,`Инфинитив ${value.word}. ${note}`,local,source,value.word);
    // Forms are copied from an existing authored dictionary record. Their
    // Russian value is explicitly the lemma meaning, not a fabricated translation
    // of person, tense, number or case. Chapter-specific glosses take precedence.
    if(typeof value.forms==='string'&&typeof value.pos==='string'&&/(существительн|прилагательн|глагол)/u.test(value.pos)){
      for(const part of value.forms.split(/[;,/]|→/u)){
        const form=part.trim();let token;
        if(/существительн/u.test(value.pos))token=/^(?:(?:un|o|doi|două|niște|unui|unei|unor)\s+)?([\p{Script=Latin}\p{M}-]+)$/u.exec(form)?.[1];
        else if(/прилагательн/u.test(value.pos)&&single.test(form))token=form;
        else if(/глагол/u.test(value.pos)&&!value.word.startsWith('a se ')&&!value.word.startsWith('a-și ')){
          token=/^(?:(?:eu|tu|el|ea|noi|voi|ei|ele|am|ai|a|ați|au|voi|vei|va|vom|veți|vor|să)\s+)?([\p{Script=Latin}\p{M}]+)$/u.exec(form)?.[1];
        }
        if(!token || token.length < 2 || /^(?:prezent|imperfect|perfect|compus|infinitiv|participiu|gerunziu|supin|singular|plural|conjunctiv|imperativ)$/u.test(token) || normalize(token) === normalize(value.word)) continue;
        if (inflected && normalize(token) === normalize(entry.lemma)) {
          add(token, entry.ru, [base, entry.note].filter(Boolean).join('. '), local, source, base);
        } else {
          add(token, inflected ? entry.ru : value.ru, `Это форма словарного слова «${base}». Здесь дано значение основы; лицо, число, время или падеж определяются по предложению. В словаре: ${value.forms}.`, local, source, base, 'lemma');
        }
      }
    }
  }
  for (const [key,child] of Object.entries(value)) {
    if (['answers','choices','tokens','wrong','right','brief'].includes(key)) continue;
    walk(child,local,source);
  }
}

function visit(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    // Practice phrases and dialogue turns are complete tasks, not dictionary
    // definitions. Keep them with their own translations and attribution.
    if (dir === content && ['dialogues', 'topics.json', 'word-sets.json', 'extra-practice.json', 'workbook', 'workbook-words'].includes(name)) continue;
    const file=path.join(dir,name);
    if (fs.statSync(file).isDirectory()) {if(name!=='visuals' && name!=='exams')visit(file);continue;}
    if (!name.endsWith('.json') || file===target || name==='romanian-glossary.json') continue;
    // Index sources use forward slashes on every OS so `--check` matches on Windows too.
    walk(JSON.parse(fs.readFileSync(file,'utf8')),undefined,path.relative(process.cwd(),file).split(path.sep).join('/'));
  }
}
visit(content);
// Prefer existing translations for common words. Fill missing forms from the
// additional dictionary batches without borrowing a sentence translation.
for (const batch of ['A1-05', 'A1-06', 'A2-07', 'A2-08', 'B1-09', 'B1-10']) {
  const source = 'content/lexicon/' + batch + '.json';
  for (const entry of JSON.parse(fs.readFileSync(source, 'utf8'))) {
    const forms = [entry.lemma, entry.noun?.plural, entry.noun?.definite,
      entry.adj?.f, entry.adj?.mpl, entry.adj?.fpl, entry.verb?.eu, entry.verb?.el, entry.verb?.participle];
    for (const form of forms) {
      if (!form || !single.test(form) || words.has(normalize(form) + '|')) continue;
      add(form, entry.ru, entry.note, undefined, source, cardWord(entry), form === entry.lemma ? undefined : 'lemma');
    }
  }
}
const flatten = map => [...map.values()].map(({word,meanings,notes,scope,source,lemma,meaningKind})=>({word,ru:meanings.join(' / '),note:notes.slice(0,3).join(' '),...(scope?{scope}:{}),source,...(lemma?{lemma}:{}),...(meaningKind?{meaningKind}:{})}));
const output={words:flatten(words),phrases:flatten(phrases)};
const serialized=JSON.stringify(output,null,2)+'\n';
if (process.argv.includes('--check')) {
  if (!fs.existsSync(target) || fs.readFileSync(target,'utf8')!==serialized) {console.error('Language index is stale: run node scripts/build-language-index.mjs');process.exitCode=1;}
  else console.log(`Language index current: ${output.words.length} scoped word entries, ${output.phrases.length} phrase entries.`);
} else {
  const temporary=target+'.tmp';
  fs.writeFileSync(temporary,serialized);
  fs.renameSync(temporary,target);
  console.log(`Language index: ${output.words.length} scoped word entries, ${output.phrases.length} phrase entries.`);
}
