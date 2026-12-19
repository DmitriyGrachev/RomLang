import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {contextCardDraft} from '../lib/course/context-cards.ts';
import {deepExerciseMap} from '../lib/course/deep.ts';
import * as glossary from '../lib/course/romanian-glossary.ts';

const {lookupRomanianWord, romanianTextSegments} = glossary;

test('beginner pronouns and verb forms explain the form that was actually clicked', () => {
  assert.match(lookupRomanianWord('Noi', 'G.A0.01')?.ru ?? '', /^мы(?:;|$)/);
  assert.equal(lookupRomanianWord('citești', 'G.A0.01')?.ru, 'ты читаешь');
  assert.equal(lookupRomanianWord('citești', 'G.A0.01')?.lemma, 'a citi');
  assert.match(lookupRomanianWord('citești', 'G.A0.01')?.note ?? '', /2-е лицо.*единственного/);
  assert.equal(lookupRomanianWord('suntem', 'G.A0.01')?.ru, 'мы есть / мы являемся / мы находимся');
});

test('capitalization, decomposed accents, old cedillas and missing accents find a known form', () => {
  for (const input of ['CITEȘTI', 'citeşti', 'cites\u0326ti', 'citesti']) {
    assert.equal(lookupRomanianWord(input)?.word, 'citești', input);
  }
  assert.equal(lookupRomanianWord('țară')?.ru, 'страна');
  assert.equal(lookupRomanianWord('Romînia'), undefined, 'a wrong existing accent must not be silently repaired');
});

test('punctuation and Russian instructions survive word lookup without being rewritten', () => {
  const text = 'В «Noi citești?» найдите слово; затем Ana — aici.\nНеизвестно: qwerty.';
  const segments = romanianTextSegments(text, {chapterId: 'G.A0.01'});
  assert.equal(segments.map(segment => segment.text).join(''), text);
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['Noi', 'citești', 'Ana', 'aici']);
  assert.equal(segments.find(segment => segment.text === 'qwerty')?.entry, undefined);
});

test('only real words are translated, never syllables, unknown words, or a phrase copied to each token', () => {
  assert.equal(lookupRomanianWord('Anaeste'), undefined);
  assert.equal(lookupRomanianWord('bu-nă'), undefined);
  assert.equal(lookupRomanianWord('here'), undefined);
  assert.equal(lookupRomanianWord('несиллабический'), undefined);
  assert.equal(lookupRomanianWord('Bună ziua'), undefined);
  assert.equal(lookupRomanianWord('Bună')?.ru, 'добрая; привет!');
  assert.equal(lookupRomanianWord('ziua')?.ru, 'день; днём');
});

test('masked targets have no lookup metadata even if capitalization or missing accents differs', () => {
  const segments = romanianTextSegments('Noi citești aici.', {maskedWords: ['noi CITEȘTI']});
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['aici']);
  assert.equal(romanianTextSegments('citesti', {maskedWords: ['citești']})[0].entry, undefined);
  assert.equal(romanianTextSegments('Noi citești.', {interactive: false}).some(segment => segment.entry), false);
});

test('all words in the G.A0.01 model sentences have a specific entry', () => {
  const sentences = [
    'Ana este aici. Ana este aici? Eu sunt Ana. Nu sunt Ana.',
    'Tu ești aici. Ana are o carte. Bună ziua! Sunt aici.',
    'Noi suntem aici. Tu citești. Dan citește. Irina citește o carte.',
    'Paul este acolo. Maria este acasă. Am o carte. Mulțumesc! Da.',
  ];
  for (const sentence of sentences) {
    const words = sentence.match(/[\p{L}\p{M}]+/gu) ?? [];
    for (const word of words) assert.ok(lookupRomanianWord(word, 'G.A0.01'), `${word} in ${sentence}`);
  }
});

test('the known English contrast is not annotated as Romanian', () => {
  const text = 'Сравните I am here и Am o carte.';
  const segments = romanianTextSegments(text, {chapterId: 'G.A0.01'});
  assert.equal(segments.map(segment => segment.text).join(''), text);
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['Am', 'o', 'carte']);
});

test('longer unknown tokens and syllable fragments stay intact', () => {
  const text = 'bu-nă, Ro-mâ-ni-a; Anaeste aici. \"citești\"\t— citeşte!';
  const segments = romanianTextSegments(text);
  assert.equal(segments.map(segment => segment.text).join(''), text);
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['aici', 'citești', 'citeşte']);
});

test('CEFR levels and dotted chapter identifiers stay whole and never expose a partial word', () => {
  const labels = ['A0', 'A1', 'A2', 'B1', 'B2', 'G.A0.01', 'G.A1.10'];
  const text = `Подробнее разберём в A1. Уровни: ${labels.join('/')}. Noi suntem aici.`;
  const segments = romanianTextSegments(text, {chapterId: 'G.A0.01'});
  assert.equal(segments.map(segment => segment.text).join(''), text);
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['Noi', 'suntem', 'aici']);
  for (const label of labels) assert.ok(segments.some(segment => segment.text === label && !segment.entry), label);
});

test('alphanumeric labels stay plain while adjacent Romanian words retain their lookup', () => {
  const labels = ['a1', '1a', 'Noi2', '2noi', 'a2b', 'citi_1', 'A1_noi', 'noi_carte', '_noi', 'a-1', '1-a', 'v1.2.3', 'citești2', 'a.1'];
  for (const label of labels) {
    assert.deepEqual(romanianTextSegments(label), [{text: label}], label);
    assert.equal(lookupRomanianWord(label), undefined, label);
  }
  const text = `${labels.join(', ')}; Noi.Aici — a.`;
  const segments = romanianTextSegments(text);
  assert.equal(segments.map(segment => segment.text).join(''), text);
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['Noi', 'Aici', 'a']);
});

test('masking an identifier does not mask the Romanian words inside its spelling', () => {
  const segments = romanianTextSegments('a; Noi citești.', {maskedWords: ['A1', 'G.A0.01', 'Noi2', '1citești']});
  assert.deepEqual(segments.filter(segment => segment.entry).map(segment => segment.text), ['a', 'Noi', 'citești']);
});

test('word-help links lead to the chapter that teaches the relevant form', async () => {
  const {default: chapters} = await import('../content/deep/A1.json', {with: {type: 'json'}});
  const groups = [
    {words: ['citi', 'citesc', 'citești', 'citește', 'citim', 'citiți'], chapterId: 'G.A1.10'},
    {words: ['eu', 'tu', 'noi', 'voi', 'el', 'ea', 'ei', 'ele'], chapterId: 'G.A1.03'},
    {words: ['sunt', 'ești', 'este', 'e', 'suntem', 'sunteți'], chapterId: 'G.A1.01'},
  ];
  for (const group of groups) {
    const chapter = chapters.find(candidate => candidate.id === group.chapterId);
    assert.ok(chapter, group.chapterId);
    for (const word of group.words) {
      const entry = lookupRomanianWord(word, 'G.A0.01');
      assert.ok(entry, word);
      assert.equal(entry.chapterId, chapter.id, word);
      assert.equal(entry.chapterTitle, chapter.title, word);
    }
  }
  assert.equal(lookupRomanianWord('citi')?.ru, 'читать');
  assert.equal(lookupRomanianWord('citi')?.lemma, 'a citi');
});

test('actual B1 examples expose auxiliary and object-pronoun uses instead of only A0 meanings', async () => {
  const {default: chapters} = await import('../content/deep/B1.json', {with: {type: 'json'}});
  const cases = [
    {chapterId: 'G.B1.01', text: 'Ieri am citit două ore, apoi am ieșit.', word: 'am', meaning: /вспомогательн/, role: /прошедш/, example: /am citit/},
    {chapterId: 'G.B1.01', text: 'Lucram când a sosit curierul.', word: 'a', meaning: /прошедш/, role: /вспомогательн/, example: /a citit/},
    {chapterId: 'G.B1.06', text: 'Cartea o citesc mâine.', word: 'o', meaning: /её/, role: /краткое местоимение/, example: /Cartea o citesc mâine/},
  ];
  for (const sample of cases) {
    const chapter = chapters.find(candidate => candidate.id === sample.chapterId);
    assert.ok(chapter?.examples.some(example => example.ro === sample.text), sample.text);
    const segments = romanianTextSegments(sample.text, {chapterId: sample.chapterId});
    assert.equal(segments.map(segment => segment.text).join(''), sample.text);
    const entry = segments.find(segment => segment.text === sample.word)?.entry;
    assert.ok(entry, sample.word);
    assert.match(entry.ru, sample.meaning, sample.text);
    assert.match(entry.note, sample.role, sample.text);
    assert.match(entry.note, sample.example, sample.text);
  }
});

test('multiple-use entries keep beginner meanings and examples accessible', () => {
  const cases = [
    {word: 'am', meaning: /^у меня есть/, example: /Am o carte/, explanation: /У меня есть книга/},
    {word: 'ai', meaning: /^у тебя есть/, example: /Ai o carte/, explanation: /У тебя есть книга/},
    {word: 'au', meaning: /^у них есть/, example: /au o carte/, explanation: /У них есть книга/},
    {word: 'a', meaning: /инфинитив/, example: /a citi/, explanation: /читать/},
    {word: 'o', meaning: /одна/, example: /o carte/, explanation: /неопределённый артикль/},
    {word: 'noi', meaning: /^мы/, example: /Noi suntem aici/, explanation: /Мы здесь/},
  ];
  for (const sample of cases) {
    const entry = lookupRomanianWord(sample.word, 'G.A0.01');
    assert.ok(entry, sample.word);
    assert.match(entry.ru, sample.meaning, sample.word);
    assert.match(entry.note, sample.example, sample.word);
    assert.match(entry.note, sample.explanation, sample.word);
  }
});

test('actual course contexts distinguish future, conditional, possessive and adjective homographs', async () => {
  const [{default: a1}, {default: a2}, {default: b1}, {default: b2}] = await Promise.all([
    import('../content/deep/A1.json', {with: {type: 'json'}}),
    import('../content/deep/A2.json', {with: {type: 'json'}}),
    import('../content/deep/B1.json', {with: {type: 'json'}}),
    import('../content/deep/B2.json', {with: {type: 'json'}}),
  ]);
  const chapters = [...a1, ...a2, ...b1, ...b2];
  const cases = [
    {chapterId: 'G.A1.20', text: 'Eu voi merge mâine.', word: 'voi', role: /будущ/},
    {chapterId: 'G.A1.20', text: 'Eu o să merg mâine.', word: 'o', role: /будущ/},
    {chapterId: 'G.A2.06', text: 'Pantofii sunt ai mei.', word: 'ai', role: /притяжательн/},
    {chapterId: 'G.A2.06', text: 'Geanta este a mea.', word: 'a', role: /притяжательн/},
    {chapterId: 'G.B1.09', text: 'Tu ai merge cu noi.', word: 'ai', role: /условн/},
    {chapterId: 'G.B2.02', text: 'Noi am fi acceptat oferta.', word: 'am', role: /условн/},
    {chapterId: 'G.A1.09', text: 'Cartea ei este nouă.', word: 'ei', role: /её книга/},
    {chapterId: 'G.A1.08', text: 'Cărțile acestea sunt noi.', word: 'noi', role: /прилагательн/},
  ];
  for (const sample of cases) {
    const chapter = chapters.find(candidate => candidate.id === sample.chapterId);
    assert.ok(chapter?.examples.some(example => example.ro === sample.text), sample.text);
    const entry = romanianTextSegments(sample.text, {chapterId: sample.chapterId}).find(segment => segment.text === sample.word)?.entry;
    assert.ok(entry, sample.word);
    assert.match(entry.note, sample.role, sample.text);
  }
  assert.match(lookupRomanianWord('noi')?.ru ?? '', /новые/);
  assert.match(lookupRomanianWord('ei')?.ru ?? '', /её/);
  for (const word of ['am', 'ai', 'are', 'avem', 'aveți', 'au']) {
    assert.match(lookupRomanianWord(word)?.note ?? '', /будущ/, `${word} să is also a future construction`);
  }
  for (const word of ['am', 'ai', 'au']) {
    assert.match(lookupRomanianWord(word)?.note ?? '', /прошедш/, `${word} can be an auxiliary in perfect compus`);
  }
});

test('every curated entry has a specific meaning and grammatical or lexical explanation', async () => {
  const {romanianGlossary, normalizeRomanianWord} = await import('../lib/course/romanian-glossary.ts');
  const unique = new Set<string>();
  for (const entry of romanianGlossary) {
    const key = normalizeRomanianWord(entry.word);
    assert.ok(!unique.has(key), `duplicate form ${key}`);
    unique.add(key);
    assert.ok(entry.ru.length > 0, entry.word);
    assert.ok(entry.note.length > 12, entry.word);
    assert.ok(entry.source, entry.word);
    assert.equal(lookupRomanianWord(entry.word), entry);
  }
});

test('the first chapter and G.A0.01 cover examples, listening and correct forms', async () => {
  const {default: chapters} = await import('../content/deep/A0.json', {with: {type: 'json'}});
  const first = chapters[0];
  assert.equal(first.id, 'G.A0.09');
  const original = chapters.find(chapter => chapter.id === 'G.A0.01');
  assert.ok(original);
  for (const chapter of [first, original]) {
    const text = [
      ...chapter.examples.map(example => example.ro),
      chapter.listening.script,
      chapter.listening.transferScript,
      ...chapter.pitfalls.map(example => example.right),
      ...chapter.exercises.flatMap(exercise => exercise.answers),
    ].join('\n');
    for (const word of text.match(/[A-Za-zĂÂÎȘȚăâîșț]+/gu) ?? []) {
      assert.ok(lookupRomanianWord(word, chapter.id), `missing ${chapter.id} word: ${word}`);
    }
  }
});

test('G.A0.09 prompts, choices and audio have word help, separate from phrase translations', async () => {
  const {default: chapters} = await import('../content/deep/A0.json', {with: {type: 'json'}});
  const first = chapters[0];
  for (const exercise of first.exercises) {
    for (const text of [exercise.prompt, exercise.audio ?? '', ...(exercise.choices ?? [])]) {
      for (const segment of romanianTextSegments(text, {chapterId: first.id})) {
        if (/\p{Script=Latin}/u.test(segment.text)) assert.ok(segment.entry, `${exercise.id}: ${segment.text}`);
      }
    }
  }
  const farewell = romanianTextSegments('La revedere!', {chapterId: first.id})
    .find(segment => segment.text === 'revedere')?.entry;
  assert.equal(farewell?.ru, 'повторная встреча');
  assert.match(farewell.context?.ru ?? '', /до свидания/i);
  const thanks = lookupRomanianWord('Mersi');
  assert.equal(thanks?.ru, 'спасибо!');
  assert.match(thanks.note, /разговорн/i);
  for (const entry of [farewell, thanks]) {
    assert.equal(entry.chapterId, first.id);
    assert.equal(entry.chapterTitle, first.title);
  }
});

test('A0 word help keeps inflections and hyphenated requests intact and links them to their lemmas', () => {
  for (const [text, word, lemma, ru] of [
    ['PUNGI', 'pungi', 'pungă', 'пакеты'],
    ['etajul', 'etajul', 'etaj', 'этаж'],
    ['Scuzati-ma', 'scuzați-mă', 'a scuza', 'извините меня'],
    ['Scrieţi-mi', 'scrieți-mi', 'a scrie', 'напишите мне'],
    ['N-avem', 'n-avem', 'a avea', 'у нас нет'],
  ]) {
    const segments = romanianTextSegments(text);
    assert.equal(segments.length, 1, text);
    assert.equal(segments[0].entry?.word, word);
    assert.equal(segments[0].entry?.lemma, lemma);
    assert.equal(segments[0].entry?.ru, ru);
    const base = lemma.replace(/^a /, '');
    assert.equal(lookupRomanianWord(base)?.word, base);
  }
  assert.equal(lookupRomanianWord('teatrul')?.lemma, 'teatru');
  assert.equal(lookupRomanianWord('teatru')?.ru, 'театр');
  assert.equal(romanianTextSegments('Scuzati-ma', {maskedWords: ['scuzați-mă']})[0].entry, undefined);
});

test('A0 word help and saved cards keep the selected form, including final a and ă', () => {
  for (const [sentence, word, lemma, meaning] of [
    ['Vă pot ajuta?', 'ajuta', 'a ajuta', /помочь/],
    ['Mă puteți ajuta?', 'ajuta', 'a ajuta', /помочь/],
    ['Casiera repetă.', 'casiera', 'casieră', /кассир/],
    ['Cât costă punga?', 'punga', 'pungă', /пакет/],
    ['La scara B.', 'scara', 'scară', /подъезд/],
    ['Cât costă apa?', 'apa', 'apă', /вода/],
    ['La casa de marcat.', 'casa', 'casă', /касса/],
    ['Plata la casă.', 'plata', 'plată', /оплата/],
    ['Înțeleg engleza.', 'engleza', 'engleză', /английский/],
    ['Înțeleg rusa.', 'rusa', 'rusă', /русский/],
  ] as const) {
    const segment = romanianTextSegments(sentence).find(s => s.text.toLowerCase() === word);
    assert.ok(segment?.entry, sentence);
    const {entry, text} = segment;
    assert.equal(entry.lemma, lemma, sentence);
    assert.match(entry.ru, meaning, sentence);
    assert.match(entry.note, word === 'ajuta' ? /инфинитив/i : /определённым артиклем/, sentence);
    assert.deepEqual(contextCardDraft(entry, text, sentence), {ro: word, ru: entry.ru, example: sentence});
    const accented = word.slice(0, -1) + 'ă';
    assert.equal(lookupRomanianWord(accented.toUpperCase().normalize('NFD'))?.word, accented);
  }
  assert.match(lookupRomanianWord('ajută')!.ru, /помогает/);
  assert.match(lookupRomanianWord('scrie')!.ru, /пишет.*написать/);
  assert.match(lookupRomanianWord('casă')!.ru, /дом/);
  assert.match(lookupRomanianWord('merge')!.ru, /идёт.*едет/);
  assert.match(lookupRomanianWord('plată')!.ru, /оплата/);
  assert.match(lookupRomanianWord('băut')!.ru, /пил/);
});

test('A0 lesson help displays the relevant senses in the word list even with phrase matches and answer masking', async () => {
  register('./fixtures/jsx-loader.mjs', import.meta.url);
  const {lessonLanguageHelp, LessonLanguageHelp} = await import('../app/screens/lesson-help.tsx');
  for (const [id, word, meaning] of [
    ['G.A0.10.practice.10', 'casiera', /кассир/],
    ['G.A0.11.practice.07', 'casă', /касса/],
    ['G.A0.12.practice.05', 'casă', /касса/],
    ['G.A0.12.practice.08', 'plată', /без газа/],
    ['G.A0.15.practice.01', 'ajuta', /помочь/],
    ['G.A0.15.control.02', 'ajuta', /помочь/],
    ['G.A0.16.practice.04', 'plată', /без газа/],
    ['G.A0.16.practice.05', 'băut', /попить/],
    ['G.A0.16.practice.10', 'plata', /оплата/],
    ['G.A0.16.practice.10', 'casă', /касса/],
    ['G.A0.18.practice.04', 'ajuta', /помочь/],
    ['G.A0.19.practice.04', 'merge', /работает/],
    ['G.A0.19.control.01', 'merge', /работает/],
    ['G.A0.20.practice.05', 'ajuta', /помочь/],
  ] as const) {
    const exercise = deepExerciseMap.get(id);
    assert.ok(exercise, id);
    const chapterId = id.split('.').slice(0, 3).join('.');
    const help = lessonLanguageHelp(exercise, chapterId, glossary);
    assert.ok(help, id);
    const index = help.words.findIndex(item => item.surface.toLowerCase() === word);
    assert.equal(help.words[index]?.entry.word, word, id);
    const html = renderToStaticMarkup(createElement(LessonLanguageHelp, {help, exercise}));
    const list = html.split('aria-label="Значения слов">')[1];
    const definition = [...list.matchAll(/<dd>([\s\S]*?)<\/dd>/g)][index][1];
    assert.match(definition.split('<')[0], meaning, id);
    if (word === 'casă') assert.match(definition, /la casă.*на кассе/i);
    if (word === 'băut') assert.match(definition, /de băut.*попить/i);
    if (word === 'plată') assert.ok(help.phrases.some(item => item.ro === 'apă plată' && /негазированная/.test(item.ru)));
  }
});
