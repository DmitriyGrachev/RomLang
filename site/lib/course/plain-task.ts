import type {DeepExercise} from './deep-types.ts';

/**
 * Short wording for the task screens.
 *
 * Much of A2–B2 was authored with long repeated instructions in a formal tone. The
 * authored text stays as it is in content/deep, because receipts, editions and lesson
 * checkpoints refer to it. Only the text on the screen changes here: the meaning in
 * quotes, the Romanian line and every condition of a particular task are kept.
 */
export type TaskText = Pick<DeepExercise, 'prompt'>
  & Partial<Pick<DeepExercise, 'id' | 'context' | 'hint' | 'explanation'>>;

const quoted = '«(?:[^«»]|«[^«»]*»)*»';
const pattern = (source: string) => new RegExp(source, 'gu');

const fillGap = 'Впишите пропущенное.';
const fillPhrase = 'Заполните пропуск и напишите фразу целиком.';
const fixPhrase = 'Исправьте СЛОВА в кавычках и напишите фразу целиком.';

// The meaning goes first: it is what the learner has to say.
const withMeaning: [RegExp, string][] = [
  [pattern('(?:Первый шаг: распознайте нужную форму|Отложенное извлечение: восстановите форму без таблицы)\\. '
    + `Вставьте только пропущенную группу\\. Значение: (${quoted})\\.?([^\\n]*)`), fillGap],
  [pattern('(?:Постройте полное сообщение|Новый адресат и предмет: восстановите самостоятельное сообщение)\\. '
    + 'Восстановите полную румынскую фразу по рамке и точному русскому значению\\. '
    + `Сохраните все данные слова и знаки: (${quoted})\\.?([^\\n]*)`), fillPhrase],
  [pattern('(?:Проверьте соответствие формы и смысла|Новая ситуация: исправьте запись сообщения без подсказки из разобранного примера)\\. '
    + 'Редактор изменил выделенную группу, и она больше не передаёт заданный смысл: '
    + `(${quoted})\\.? Исправьте только эту группу; остальные слова сохраните\\. Запишите всё предложение\\.([^\\n]*)`),
  fixPhrase],
];

// «…» Впишите только пропущенную часть. Глагол a citi. The request itself goes last, once.
const gapThenCondition = pattern(`^(${quoted}) Впишите только пропущенную часть\\. ([А-ЯЁ][^\\n]*)(?=\\n)`);

const replacements: [RegExp, string][] = [
  [pattern(`Новая задача: составьте собственную пару коротких румынских фраз для умения (${quoted})\\. `
    + 'В первой фразе используйте изученную модель, во второй измените роль участника, лицо, число или логическую связь так, '
    + 'чтобы выбор формы стал другим\\. Объясните по-русски, что именно изменилось и почему\\. Не повторяйте готовые примеры\\.'),
  'Потренируйте умение $1. Придумайте две короткие фразы по-румынски. Не копируйте примеры. '
    + 'В первой используйте правило урока. Во второй измените роль участника, лицо, число или связь между событиями так, '
    + 'чтобы понадобилась другая форма. Объясните по-русски, что изменилось и почему.'],
  [pattern('Приведите собственный пример и объяснение\\.'), 'Приведите свой пример и объясните.'],
  [pattern('Исправьте (?:только )?выделенн(?:ый фрагмент|ое|ую часть)(?: и запишите (?:всю фразу|фразу целиком|всё предложение)'
    + '|\\. Напишите всю фразу со знаками препинания)\\.'), fixPhrase],
  [pattern('Запишите всю фразу, изменив только выделенную часть\\.'), 'Напишите фразу целиком, остальное не меняйте.'],
  [pattern('Запишите (?:фразу целиком|всю фразу)(?:, заполнив пропуск)?\\.'
    + '(?: Сохраните (?:все данные слова и знаки|знаки препинания)\\.)?(?=[^]*__)'), fillPhrase],
  [pattern('(?:Впишите|Вставьте) только пропущенн(?:ый фрагмент|ую часть|ую группу)(?=[.:])'), 'Впишите только пропущенное'],
  [pattern('Приведите выделенный фрагмент к указанному смыслу и конструкции(?:, сохранив остальную фразу)?\\.([^:\\n]*?) Ответ — только замена'),
    'Исправьте СЛОВА в кавычках по смыслу.$1 Напишите только замену'],
  [pattern('(?:Впишите|Запишите) только замену выделенн(?:ого фрагмента|ой части|ой группы)\\.'), 'Напишите только замену.'],
  [pattern(`Восстановите фрагмент для указанного смысла вместо формы (${quoted})(?=:)`), 'Впишите верную форму вместо $1'],
  [pattern('Объясните выбор форм и различие контекстов(?=[.:])'), 'Объясните, почему в каждой фразе выбраны именно эти слова и формы'],
];

// These sentences describe how a task was written, not what the learner should do.
const contexts: [RegExp, string][] = [
  [pattern('Сохраняйте заданные слова, смысл и участников; меняется только пропущенный или испорченный грамматический фрагмент\\. '
    + 'При необходимости референт назван перед вопросом\\.'), ''],
  [pattern('Ограниченная лексическая опора: (a [^;.]+)\\.'), 'Нужен глагол $1.'],
  [pattern('Ограниченная лексическая опора: ([^;.]+)\\.'), 'Нужно слово $1.'],
  [pattern('Ограниченная лексическая опора: ([^;.]+); ([^.]+)\\.'), 'Нужно слово $1 ($2).'],
  [pattern('Синонимы здесь не требуются; упражняется указанная конструкция\\.'), ''],
  [pattern('Каждый предмет-вещь уже выделен в разговоре: используйте определённую форму\\. '
    + 'Для личного имени сохраните модель определённого человеческого объекта\\.'),
  'О вещи уже говорили, поэтому нужна форма с артиклем.'],
];

// Verbs of the instructions, checked one by one. An unknown verb simply stays formal.
const requests = new Set(`
  бери благодари введи верни вернись включи возрази возьми вообрази воспроизведи восстанови впиши вспомни вставь
  встрой выбери выбирай выдай выдели вынеси выписывай выпиши вырази выскажи вычеркни вычисли вычти выясни говори дай
  двигайся дели добавляй добавь допиши дополни забудь заверши задай закажи закончи закрой замени заметь запиши
  заполни запомни запрети запроси зарезервируй защити иди избегай измени изобрази исключи используй исправь ищи
  классифицируй копируй меняй назначь назови называй найди наметь напиши направь начни обнови обозначь обоснуй
  образуй обрами обрати обратись объедини объяви объясни ограничь округли опирайся опиши опознай определи опусти
  ориентируйся оспорь оставь остановись отбери отбрось отведи отвергни ответь отдай отдели отделяй откликнись отклони
  открой отличи отложи отметь отнеси отрази отредактируй отрицай отсчитай отсчитывай оттолкнись оформи охарактеризуй
  оцени переведи передай переделай перейди перемести перенеси перенесись переноси перепиши переработай перескажи
  пересмотри переспроси переставь перестрой перефразируй переходи перечисли перечитай пиши поблагодари поверни
  повтори повторяй повысь подай подбери подбирай подведи подготовь подели поделись подкрепи поднимись подпиши
  подставь подтверди подумай подхвати подчеркни пожелай позови покажи положи получи поменяй помести пообещай поправь
  попробуй попроси поручи послушай посмотри посоветуй поставь построй посчитай потеряй потренируй поясни преврати
  предложи предположи представь предупреди предусмотри преобразуй приведи привяжи пригласи придумай признай примени
  прими приравняй прислушайся присоедини проведи проверь проверяй продолжи произнеси пройди пронумеруй пропусти проси
  проследи просмотри проспрягай противопоставь протяни прочитай прочти разбей разбери разберись разведи разверни
  разграничь раздели различай различи размести раскрой распознай расположи распредели расскажи рассмотри расставь
  расшифруй реши сведи сверни сверь сверяй свяжи сдвинь сделай скажи складывай скопируй следи слей сложи смени
  смешивай смотри смягчи сними собери соблюдай согласись согласуй соедини сократи сообщи соотнеси сопоставь
  сосредоточься составь сосчитай сохрани сохраняй сошлись спроси спрягай сравни ставь строй сформируй сформулируй
  считай убедись убери удали удели удержи узнай укажи указывай употреби установи утверждай уточни учитывай учти читай
`.trim().split(/\s+/u));
const request = /(?<![а-яё])[а-яё]+(?:йте|ите|ьте)(?:сь)?(?![а-яё])/giu;

// The learner is addressed as «вы» here, or the situation needs a polite form.
const formal = /(?<![а-яё])(?:вы|вас|вам|вами|ваш[а-яё]*|хотите|боитесь|ставите|если\s+[а-яё]+ите|будете|можете|пишете|напишете|выберете|ждёте|идёте|[а-яё]+[аяеую]ете(?:сь)?)(?![а-яё])/iu;
const formalTexts = new Set([
  'G.A2.29.control.02 prompt', 'G.B2.11.retention.02 prompt', 'G.B2.25.retention.04 prompt',
  // «что неудачно выразились», «с которым согласны»: «ты» would need a gender.
  'G.B1.14.practice.o3.4 explanation', 'G.B1.21.practice.o3.4 hint', 'G.B1.25.control.o3.1 prompt',
  'G.B1.25.control.o3.2 prompt', 'G.B1.27.practice.o2.4 hint', 'G.B2.22.control.03 prompt',
]);

const quotes = new RegExp(`(${quoted})`, 'u');
const outsideQuotes = (text: string, change: (part: string) => string) =>
  text.split(quotes).map((part, i) => i % 2 ? part : change(part)).join('');

/** «Впишите» → «Впиши», the tone of the rest of the application. */
function informal(text: string) {
  const [task, ...translation] = text.split(/(?=\s+Перевод\s*:)/u);
  return outsideQuotes(task, part => part.replace(request, word => {
    const short = word.replace(/тесь$/u, word.endsWith('итесь') ? 'сь' : 'ся').replace(/те$/u, '');
    return requests.has(short.toLowerCase()) ? short : word;
  })) + translation.join('');
}

// Romanians count floors from the one above the entrance. The number on the lift button cannot be misread.
const floor = /(?<![а-яё])(перв|втор|трет|четвёрт|пят)[а-яё]+ (этаж[а-яё]*)/gu;
const floorNumbers = ['перв', 'втор', 'трет', 'четвёрт', 'пят'];
const floorByButton = (text: string) =>
  text.replace(floor, (_, ordinal: string, noun: string) => `${noun} ${floorNumbers.indexOf(ordinal) + 1}`);

/** Preserve the original value for grading and drafts, including older multiple-choice replies. */
export function plainChoice(id: string, value: string) {
  return id.startsWith('G.A0.') ? floorByButton(value) : value;
}

const isFormal = (text: string) => formal.test(text.split(quotes).filter((_, i) => i % 2 === 0).join(' '));

function plainPrompt(source: string) {
  let text = source;
  for (const [rule, action] of withMeaning) {
    text = text.replace(rule, (_, meaning: string, rest: string) => [meaning, rest.trim(), action].filter(Boolean).join(' '));
  }
  text = text.replace(gapThenCondition, (_, meaning: string, condition: string) =>
    [meaning, condition, /^(?:Впишите|Добавьте|Вставьте)\s/u.test(condition) ? '' : fillGap].filter(Boolean).join(' '));
  for (const [rule, replacement] of replacements) text = text.replace(rule, replacement);
  // «Как ответить «Пожалуйста»? ___»: the answer field is right below the question.
  text = text.replace(/([а-яё»]\?)\s+_{2,}\s*$/iu, '$1');
  // The fragment to correct is the last quotation without Russian letters.
  const quotations = text.match(pattern(quoted)) ?? [];
  const romanian = quotations.filter(part => !/[а-яё]/iu.test(part));
  const single = romanian.length > 0 && !/\s/u.test(romanian.at(-1)!);
  const mixed = romanian.length < quotations.length;
  return text.replace('СЛОВА', single ? (mixed ? 'румынское слово' : 'слово') : (mixed ? 'румынские слова' : 'слова')).trim();
}

function plainContext(source: string, id?: string) {
  if (id === 'G.A2.01.practice.o2.2' && source.startsWith('Каждый предмет-вещь')) {
    return 'Ты ищешь человека. Имя отвечает на вопрос «кого?».';
  }
  let text = source;
  for (const [rule, replacement] of contexts) text = text.replace(rule, replacement);
  return text.replace(/ {2,}/gu, ' ').trim();
}

const keepWords = pattern('(?:\\s*С|,? (?:и )?с)охрани (?:(?:все |данные )?слов[оа]|порядок (?:данных )?слов)(?:, их порядок)?'
  + '(?: из задания)?(?: и (?:точку|знаки?)(?: в конце| вопроса| в примере| из примера)?)?\\.');

/** A request above word tiles. The phrase and the tiles already show which words and marks to keep. */
export function plainAsk(ask: string) {
  return ask.replace(keepWords, reminder => /^\s*С/u.test(reminder) ? '' : '.').trim();
}

/** A copy for the screen only. Never grade, save or compare it with a receipt. */
export function plainTask<T extends TaskText>(item: T): T {
  // Elsewhere «второй этаж» asks for the ordinal itself: al doilea etaj.
  const floors = item.id?.startsWith('G.A0.') ? floorByButton : (text: string) => text;
  const prompt = plainPrompt(floors(item.prompt));
  const context = item.context && plainContext(item.context, item.id);
  const tone = (field: string, text: string, group = text) =>
    formalTexts.has(item.id + ' ' + field) || isFormal(group) ? text : informal(text);
  const question = prompt + '\n' + (context ?? '');
  return {
    ...item,
    prompt: tone('prompt', prompt, question),
    ...(item.context !== undefined && {context: context ? tone('prompt', context, question) : undefined}),
    ...(item.hint !== undefined && {hint: tone('hint', floors(item.hint))}),
    ...(item.explanation !== undefined && {explanation: tone('explanation', floors(item.explanation))}),
  };
}
