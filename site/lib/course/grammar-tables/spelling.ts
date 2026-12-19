import { doom, punctuation } from './sources.ts';
import type { GrammarArticle } from './types.ts';

export const spelling: GrammarArticle[] = [
  {
    id: 'spelling-diacritics',
    source: doom('semne_grafice', '§ 1.1 · Literele'),
    title: 'Пять букв с диакритикой',
    chapterId: 'G.A0.02',
    summary: 'Сохраняйте знаки и у прописных букв. Для одного и того же звука выбирайте â или î по месту в слове.',
    keywords: ['алфавит', 'диакритика', 'запятая снизу', 'â или î', 'diacritice'],
    tables: [
      {
        caption: 'Какой знак поставить',
        columns: ['Буквы', 'Ориентир', 'Пример'],
        rows: [
          ['Ă ă', 'Дуга над a', 'măr — яблоко'],
          ['Â â', 'Крышка над a обычно внутри слова', 'pâine — хлеб'],
          ['Î î', 'Крышка над i в начале и конце простого слова', 'în — в, a coborî — спускаться'],
          ['Ș ș', 'Запятая под s', 'șapte — семь'],
          ['Ț ț', 'Запятая под t', 'țară — страна'],
        ],
        note: 'После приставки начальная î может оказаться внутри слова. Сравните începe «начинает» и reîncepe «начинает снова».',
      },
    ],
    example: { ro: 'Ștefan învață în România.', ru: 'Штефан учится в Румынии.' },
  },
  {
    id: 'spelling-protective-h',
    source: doom('reguli_scriere_pronuntare', '§§ 2.2.6, 2.2.9 · ce/che, ci/chi, ge/ghe, gi/ghi'),
    title: 'Когда нужна h после c и g',
    chapterId: 'G.A0.05',
    summary: 'Перед e и i буква h сохраняет у c и g звуки, близкие к русским «к» и «г». Сама h в этих сочетаниях не звучит.',
    keywords: ['защитная h', 'чтение', 'согласные', 'ce ci', 'che chi', 'ge gi', 'ghe ghi'],
    tables: [
      {
        caption: 'Как меняется первый звук',
        columns: ['Перед какой буквой', 'Без h', 'С буквой h'],
        rows: [
          ['c перед e', 'cer — небо («ч»)', 'cheie — ключ («к»)'],
          ['c перед i', 'cină — ужин («ч»)', 'chitară — гитара («к»)'],
          ['g перед e', 'gel — гель («дж»)', 'ghete — ботинки («г»)'],
          ['g перед i', 'girafă — жираф («дж»)', 'ghid — гид («г»)'],
        ],
      },
    ],
    example: { ro: 'Ghidul are cinci chei.', ru: 'У гида пять ключей.' },
  },
  {
    id: 'spelling-final-i',
    source: doom('reguli_scriere_pronuntare', '§ 2.2.10 · -i, -ii, -iii'),
    title: 'Одна, две или три i в конце существительного',
    chapterId: 'G.A0.06',
    summary: 'Сначала вспомните множественное число. В этих словах определённый артикль добавляет к нему ещё одну i.',
    keywords: ['конечное i', 'окончание', 'множественное число', 'артикль', 'copii', 'copiii', 'fiii'],
    tables: [
      {
        caption: 'От одного предмета или человека к знакомой группе',
        columns: ['Один', 'Два', 'С артиклем'],
        rows: [
          ['un pom — дерево', 'doi pomi', 'pomii'],
          ['un elev — ученик', 'doi elevi', 'elevii'],
          ['un lup — волк', 'doi lupi', 'lupii'],
          ['un copil — ребёнок', 'doi copii', 'copiii'],
          ['un fiu — сын', 'doi fii', 'fiii'],
        ],
        note: 'В copii первая i уже есть в основе copi-, вторая показывает множественное число. В copiii третья i служит артиклем. На слух сосчитать буквы трудно.',
      },
    ],
    example: { ro: 'Văd doi copii. Copiii aleargă.', ru: 'Вижу двоих детей. Эти дети бегут.' },
  },
  {
    id: 'spelling-fi-fii',
    source: doom('reguli_scriere_pronuntare', '§ 2.2.10 · fi, fii'),
    title: 'Как выбрать fi или fii у глагола «быть»',
    chapterId: 'G.B1.30',
    summary: 'При обращении на «ты» пишите Fii! в утвердительной команде и Nu fi! в запрете. После să проверьте, о каком времени идёт речь.',
    keywords: ['a fi', 'fii', 'nu fi', 'să fii', 'să fi', 'императив', 'conjunctiv perfect'],
    tables: [
      {
        caption: 'Число букв i в разных формах a fi',
        columns: ['Задача', 'Форма', 'Смысл'],
        rows: [
          ['Назвать действие', 'a fi', 'быть'],
          ['Попросить', 'Fii atent!', 'Будь внимателен!'],
          ['Запретить', 'Nu fi neatent!', 'Не будь невнимательным!'],
          ['Выразить желание', 'Vreau să fii aici.', 'Хочу, чтобы ты был здесь.'],
          ['Предположить о прошлом', 'E posibil să fi uitat.', 'Возможно, он забыл.'],
        ],
        note: 'В прошедшей форме să fi + причастие слово fi одинаково для всех лиц, в том числе для tu.',
      },
    ],
    example: { ro: 'Fii sincer, dar nu fi dur!', ru: 'Будь честен, но не будь резок!' },
  },
  {
    id: 'spelling-homophones',
    source: doom('semne_grafice', '§ 1.2.4 · Cratima'),
    title: 'Дефис в словах, которые звучат одинаково',
    chapterId: 'G.B1.30',
    summary: 'Найдите действие в прошедшем времени. В правом столбце дефис соединяет краткое местоимение со вспомогательным глаголом.',
    keywords: ['омофоны', 'дефис', 'cratimă', 'sa s-a', 'sau s-au', 'la l-a', 'ia i-a'],
    tables: [
      {
        caption: 'Как смысл подсказывает написание',
        columns: ['Что различить', 'Одно слово', 'С дефисом'],
        rows: [
          ['Чья или что сделала?', 'sora sa — его или её сестра', 's-a întors — вернулась'],
          ['Выбор или действие группы?', 'azi sau mâine — сегодня или завтра', 's-au întors — вернулись'],
          ['Куда или кого?', 'la gară — на вокзал', 'l-a văzut — увидела его'],
          ['Берёт или кому-то дали?', 'ia cheia — берёт ключ', 'i-a dat cheia — дала ему или ей ключ'],
        ],
      },
    ],
    example: { ro: 'Mama sa s-a dus la gară.', ru: 'Его мама отправилась на вокзал.' },
  },
  {
    id: 'spelling-past-pronouns',
    source: doom('semne_grafice', '§ 1.2.4 · Cratima'),
    title: 'Дефис и пробел в прошедшем времени',
    chapterId: 'G.B2.06',
    summary: 'В perfect compus найдите вспомогательный глагол. Местоимение o со значением «её» присоедините к концу причастия.',
    keywords: ['клитики', 'двойные местоимения', 'perfect compus', 'mi l-a', 'mi-a dat-o', 'дефис'],
    tables: [
      {
        caption: 'Что мне передали',
        columns: ['Предмет', 'Без «мне»', 'С получателем «мне»'],
        rows: [
          ['biletul — билет', 'l-a dat', 'mi l-a dat'],
          ['cartea — книга', 'a dat-o', 'mi-a dat-o'],
          ['actele — документы', 'le-a dat', 'mi le-a dat'],
        ],
        note: 'В mi l-a и mi le-a после mi остаётся пробел. В mi-a dat-o два дефиса, по одному в каждой части.',
      },
    ],
    example: { ro: 'Cartea? Ana mi-a dat-o ieri.', ru: 'Книга? Ана дала её мне вчера.' },
  },
  {
    id: 'spelling-commands',
    source: doom('semne_grafice', '§ 1.2.4 · Cratima'),
    title: 'Как писать местоимения в просьбе и запрете',
    chapterId: 'G.B2.07',
    summary: 'В утвердительной команде присоедините местоимения к глаголу дефисами. В запрете перенесите их перед глаголом и проверьте, как пишется сама пара.',
    keywords: ['императив', 'imperativ', 'клитики', 'запрет', 'дефис', 'mi-l', 'mi le'],
    tables: [
      {
        caption: 'От «покажи мне» к «не показывай мне»',
        columns: ['Что передают', 'Просьба', 'Запрет'],
        rows: [
          ['permisul — удостоверение', 'Arată-mi-l!', 'Nu mi-l arăta!'],
          ['copia — копия', 'Arată-mi-o!', 'Nu mi-o arăta!'],
          ['formularele — бланки', 'Arată-mi-le!', 'Nu mi le arăta!'],
        ],
        note: 'Перед глаголом в mi-l и mi-o остаётся дефис, а в mi le между местоимениями нужен пробел.',
      },
    ],
    example: { ro: 'Formularele? Arată-mi-le mâine!', ru: 'Бланки? Покажи мне их завтра!' },
  },
  {
    id: 'spelling-once',
    source: doom('scriere_compuse', '§§ 4.1.2, 4.3 · odată / o dată'),
    title: 'Слитно или раздельно писать o dată и odată',
    chapterId: 'G.A2.29',
    summary: 'Если считаете, сколько раз произошло событие, пишите o dată в два слова. В значении «когда-то» пишите odată слитно.',
    keywords: ['один раз', 'когда-то', 'частота', 'o dată', 'odată cu', 'слитное написание'],
    tables: [
      {
        caption: 'Число повторов и время события',
        columns: ['Смысл', 'Пример', 'Перевод'],
        rows: [
          ['Один раз', 'Am fost acolo o dată.', 'Я был там один раз.'],
          ['Два раза', 'Am fost acolo de două ori.', 'Я был там дважды.'],
          ['Когда-то', 'Odată locuiam aici.', 'Когда-то я жил здесь.'],
          ['Одновременно с чем-то', 'odată cu sosirea trenului', 'с прибытием поезда'],
        ],
      },
    ],
    example: { ro: 'Am citit scrisoarea doar o dată.', ru: 'Я прочитал письмо всего один раз.' },
  },
  {
    id: 'spelling-negatives',
    source: doom('scriere_compuse', '§§ 4.1.2, 4.1.7 · niciodată, niciun, nicio'),
    title: 'Слитные отрицательные слова и отдельное nu',
    chapterId: 'G.A2.16',
    summary: 'В значении «ни один» перед существительным пишите niciun или nicio слитно. В полном предложении сохраняйте отрицание nu при глаголе.',
    keywords: ['отрицание', 'ни один', 'никогда', 'niciun', 'nicio', 'niciodată', 'nu mai'],
    tables: [
      {
        caption: 'Как выразить отсутствие или прекращение действия',
        columns: ['Значение', 'Пример', 'Перевод'],
        rows: [
          ['Ни одного', 'Nu am niciun mesaj.', 'У меня нет ни одного сообщения.'],
          ['Ни одной', 'Nu am nicio întrebare.', 'У меня нет ни одного вопроса.'],
          ['Никогда', 'Nu merg niciodată acolo.', 'Я никогда туда не хожу.'],
          ['Больше не', 'Nu mai merg acolo.', 'Я больше туда не хожу.'],
        ],
        note: 'Выбирайте форму по румынскому слову. Întrebare женского рода, поэтому перед ним пишем nicio.',
      },
    ],
    example: { ro: 'Nu mai am nicio întrebare.', ru: 'У меня больше нет вопросов.' },
  },
  {
    id: 'spelling-capitals',
    source: doom('scriere_litera_mare_mica', '§§ 3.1–3.2 · прописные и строчные буквы'),
    title: 'Прописная и строчная буква в середине фразы',
    chapterId: 'G.B1.30',
    summary: 'Имена людей и названия городов сохраняют прописную после предлога. Дни недели, месяцы и языки внутри предложения обычно пишутся со строчной.',
    keywords: ['регистр', 'заглавная буква', 'большая буква', 'имена собственные', 'даты', 'языки', 'majusculă'],
    tables: [
      {
        caption: 'Как перенести название из афиши в сообщение',
        columns: ['Что называем', 'Как пишем', 'Перевод'],
        rows: [
          ['Человек', 'cu Ana', 'с Аной'],
          ['Город', 'orașul Arad', 'город Арад'],
          ['День недели', 'Plecăm vineri.', 'Уезжаем в пятницу.'],
          ['Месяц', 'în iunie', 'в июне'],
          ['Язык', 'în română', 'по-румынски'],
        ],
        note: 'В начале предложения первое слово получает прописную по позиции. Сравните Vineri plecăm и Plecăm vineri.',
      },
    ],
    example: { ro: 'În iunie merg cu Ana la Arad.', ru: 'В июне я еду с Аной в Арад.' },
  },
  {
    id: 'spelling-question-mark',
    source: punctuation('03._Semnul_%C3%AEntreb%C4%83rii', '§§ 193–195'),
    title: 'Точка или вопросительный знак при dacă',
    chapterId: 'G.B1.30',
    summary: 'Проверьте, ждёте ли вы ответа на всю реплику. Внутри сообщения косвенный вопрос сам по себе не требует вопросительного знака.',
    keywords: ['пунктуация', 'прямой вопрос', 'косвенный вопрос', 'dacă', 'ли', 'semnul întrebării'],
    tables: [
      {
        caption: 'Три способа сказать о приезде Аны',
        columns: ['Задача', 'Реплика', 'Перевод'],
        rows: [
          ['Спросить прямо', 'Vine Ana?', 'Ана придёт?'],
          ['Сообщить о сомнении', 'Nu știu dacă vine Ana.', 'Не знаю, придёт ли Ана.'],
          ['Спросить собеседника', 'Știi dacă vine Ana?', 'Ты знаешь, придёт ли Ана?'],
        ],
      },
    ],
    example: { ro: 'Nu știu dacă vine Ana. Tu știi?', ru: 'Я не знаю, придёт ли Ана. А ты знаешь?' },
  },
  {
    id: 'spelling-comma-address',
    source: punctuation('05._Virgula', '§ 228'),
    title: 'Запятые при обращении и вводном обороте',
    chapterId: 'G.B1.30',
    summary: 'Отделите имя собеседника или вводный оборот от основной мысли. Если вставка стоит в середине, отметьте обе её границы.',
    keywords: ['обращение', 'вводные слова', 'запятая', 'vocativ', 'de exemplu', 'în concluzie'],
    tables: [
      {
        caption: 'Где начинается и заканчивается вставка',
        columns: ['Роль', 'Пример', 'Перевод'],
        rows: [
          ['Обращение', 'Ana, vino aici!', 'Ана, иди сюда!'],
          ['Подлежащее', 'Ana vine aici.', 'Ана идёт сюда.'],
          ['Переход к примеру', 'De exemplu, putem lua un taxi.', 'Например, можно взять такси.'],
          ['Вставка', 'Putem, de exemplu, să luăm un taxi.', 'Можно, например, взять такси.'],
          ['Вывод', 'În concluzie, plecăm azi.', 'Итак, уезжаем сегодня.'],
        ],
      },
    ],
    example: { ro: 'Mulțumesc, Ana!', ru: 'Спасибо, Ана!' },
  },
  {
    id: 'spelling-comma-clauses',
    source: punctuation('05._Virgula', '§§ 233–236'),
    title: 'Запятые при союзах и перед care',
    chapterId: 'G.B1.30',
    summary: 'Проверьте, что связывает союз. Перед care решите, помогает ли уточнение выбрать нужных людей из группы или сообщает что-то обо всей группе.',
    keywords: ['пунктуация', 'запятые', 'punctuație', 'придаточное', 'условие', 'противопоставление', 'virgulă', 'care', 'dacă', 'că'],
    tables: [
      {
        caption: 'Когда ставить запятую между частями фразы',
        columns: ['Связь', 'Пример', 'Почему'],
        rows: [
          ['și — и', 'Citesc și scriu.', 'Одиночное și соединяет два действия.'],
          ['dar — но', 'Citesc, dar nu scriu.', 'Запятая перед противопоставлением.'],
          ['ci — а', 'Nu azi, ci mâine.', 'Запятая перед поправкой.'],
          ['dacă — если', 'Dacă vii, sună-mă.', 'Отделяем начальное условие от просьбы.'],
          ['dacă — ли', 'Nu știu dacă vii.', 'Вопрос о том, придёшь ли ты, входит в сообщение.'],
          ['că — что', 'Știu că vii.', 'Содержание тесно связано с глаголом «знаю».'],
        ],
      },
      {
        caption: 'Как две запятые меняют круг участников',
        columns: ['Кто входит', 'Фраза', 'Как понять'],
        rows: [
          ['Только часть группы', 'Elevii care au bilete intră.', 'Входят те ученики, у которых есть билеты.'],
          ['Вся знакомая группа', 'Elevii, care au bilete, intră.', 'Ученики входят. У всех них есть билеты.'],
        ],
      },
    ],
    example: { ro: 'Dacă ajungi devreme, spune-mi dacă e deschis.', ru: 'Если придёшь рано, скажи мне, открыто ли там.' },
  },
];
