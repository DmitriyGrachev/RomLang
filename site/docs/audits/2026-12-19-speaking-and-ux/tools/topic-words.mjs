// Сколько обычных бытовых слов ученик встречает в заданиях A0–A2 и в темах из content/topics.json.
// Запуск из site/: node --experimental-strip-types docs/audits/2026-12-19-speaking-and-ux/tools/topic-words.mjs
import {existsSync, readFileSync} from 'node:fs';
import {dictionary} from '../../../../lib/course/data.ts';

// Слово и начала его форм. Короткие формы записаны целиком, со знаком «=».
const topics = {
  'Семья': 'mamă:mam tată:tat frate:=frate,fratel,=frați,frații soră:=sora,=soră,surori bunic:=bunic,bunicul bunică:bunica,=bunică soț:=soț,soțul soție:soți copil:copil,copii fiu:=fiu,fiul fiică:fiic unchi:unchi mătușă:mătuș',
  'Дом и мебель': 'bucătărie:bucătări baie:=baie,=baia,=băi,băile dormitor:dormitor sufragerie:sufragerie,living pat:=pat,patul,paturi masă:=masă,=masa,=mese,mesele scaun:scaun dulap:dulap canapea:canape frigider:frigider aragaz:aragaz chiuvetă:chiuvet fereastră:fereastr,ferestr ușă:=ușă,=ușa,=uși,ușile covor:covor lampă:lamp',
  'Цвета': 'alb:=alb,=albă,=albi,=albe negru:=negru,neagr,=negre roșu:=roșu,=roșie albastru:albastr verde:=verde,=verzi galben:galben maro:=maro gri:=gri roz:=roz portocaliu:portocaliu',
  'Профессии': 'profesor:profeso medic:=medic,medicul,doctor inginer:ingine șofer:șofer vânzător:vânzăto chelner:chelner bucătar:=bucătar,bucătarul polițist:polițist contabil:contabil programator:programato',
  'Быт и уборка': 'spăla:spăl,spal găti:=găti,găte,gătit curăța:curăț cumpăra:cumpăr repara:repar dormi:dorm,=doarme trezi:=trezi,trezes,trezeș,trezit duș:=duș,dușul gunoi:gunoi rufe:=rufe,rufele',
  'Продукты': 'pâine:pâin lapte:lapte ouă:=ou,=ouă,ouăle brânză:brânz carne:carne,carnea pui:=pui,puiul pește:=pește,=pești,peștele roșii:=roșii,=roșie,roșiile cartofi:cartof ceapă:=ceapă,=ceapa,=cepe morcovi:morcov castraveți:castrave ardei:ardei usturoi:usturoi mere:=măr,=mere,merele banane:banan struguri:strugur orez:orez ulei:=ulei,uleiul zahăr:zahăr sare:=sare,=sarea',
  'Погода и времена года': 'soare:soare ploaie:ploai,=ploi,plou zăpadă:zăpad,=ninge,=ninsoare vânt:=vânt,vântul cald:=cald,=caldă frig:=frig,frigul nor:=nor,=nori,norii furtună:furtun vară:=vară,=vara iarnă:iarn toamnă:toamn primăvară:primăvar',
  'Город и транспорт': 'autobuz:autobuz metrou:metrou tramvai:tramvai tren:=tren,trenul,trenuri gară:=gară,=gara stație:=stație,=stația,=stații bilet:bilet piață:=piață,=piața,=piețe farmacie:farmaci spital:spital bancă:=bancă,=banca,=bănci poștă:=poștă,=poșta parc:=parc,parcul,parcuri',
  'Досуг': 'sport:sport fotbal:fotbal muzică:muzic film:film carte:=carte,=cartea,=cărți,cărțile înota:înot alerga:alerg dansa:dans sală:=sală,=sala,=săli juca:joc,joac,juca,jucă',
  'Тело': 'cap:=cap,capul ochi:=ochi,ochii nas:=nas,nasul gură:=gură,=gura ureche:urech gât:=gât,gâtul mână:=mână,=mâna,mâini picior:picior,picioa spate:=spate,spatele burtă:=burtă,=burta,stomac genunchi:genunchi dinte:=dinte,=dinți,dinții,măsea',
  'Одежда и обувь': 'cămașă:cămaș,cămăș tricou:tricou pantaloni:pantalon fustă:=fustă,=fusta,=fuste rochie:rochi geacă:geac,=geci palton:palton pantofi:pantof adidași:adida șosete:șoset căciulă:căciul mănuși:mănuș',
  'Животные': 'câine:câin pisică:pisic pasăre:pasăr,păsăr cal:=cal,=cai,calul vacă:=vacă,=vaca,=vaci',
  'Праздники': 'crăciun:crăciun paște:=paște,=paști,paștele,paștelui naștere:naștere cadou:cadou petrecere:petrecer nuntă:=nuntă,=nunta,=nunți',
};

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const tokens = text => text.normalize('NFC').toLocaleLowerCase('ro').match(/[a-zăâîșț]+/g) ?? [];
const exercises = ['A0', 'A1', 'A2'].flatMap(level => read(`content/deep/${level}.json`))
  .flatMap(chapter => chapter.exercises.filter(item => item.mode === 'practice'));
const seen = new Set(exercises.flatMap(item => [item.prompt, item.context ?? '', ...item.answers]).flatMap(tokens));

const cards = new Map(dictionary.map(card => [card.id, card.word]));
const topicWords = (existsSync('content/topics.json') ? read('content/topics.json') : []).flatMap(topic => topic.words);
const unknown = topicWords.filter(id => !cards.has(id));
if (unknown.length) console.log('Нет в словаре:', unknown.join(', '));
const inTopics = new Set(topicWords.flatMap(id => tokens(cards.get(id) ?? '')));

const matches = (set, forms) => forms.split(',').some(form => form.startsWith('=')
  ? set.has(form.slice(1)) : [...set].some(token => token.startsWith(form)));
const total = {words: 0, tasks: 0, either: 0};
for (const [title, line] of Object.entries(topics)) {
  const entries = line.split(/ (?=[^ ]+:)/).map(entry => entry.split(':'));
  const tasks = entries.filter(([, forms]) => matches(seen, forms));
  const either = entries.filter(([, forms]) => matches(seen, forms) || matches(inTopics, forms));
  const missing = entries.filter(entry => !either.includes(entry)).map(([word]) => word);
  total.words += entries.length;
  total.tasks += tasks.length;
  total.either += either.length;
  console.log(`${title}: в заданиях ${tasks.length} из ${entries.length}, вместе с темами ${either.length}. Нет: ${missing.join(', ') || '—'}`);
}
console.log(`Всего: в заданиях ${total.tasks} из ${total.words}, вместе с темами ${total.either}`);
