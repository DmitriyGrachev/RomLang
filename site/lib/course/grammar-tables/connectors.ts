import type { GrammarArticle } from './types.ts';

export const connectors: GrammarArticle[] = [
  {
    id: 'connectors-join',
    title: 'Как соединить две мысли',
    chapterId: 'G.A1.24',
    summary: 'Для добавления подойдёт și, для выбора — sau. Если вторая мысль меняет ожидание, поставьте dar.',
    keywords: ['сочинительные союзы', 'перечисление', 'выбор', 'conjuncții'],
    tables: [
      {
        caption: 'Связь между словами и частями сообщения',
        columns: ['Задача', 'Союз', 'Пример'],
        rows: [
          ['Добавить', 'și — и', 'Iau apă și pâine.'],
          ['Предложить выбор', 'sau — или', 'Ceai sau cafea?'],
          ['Перейти к другому лицу', 'iar — а', 'Eu citesc, iar Ana scrie.'],
          ['Показать контраст', 'dar — но', 'Vin, dar nu stau mult.'],
          ['Продолжить рассказ', 'apoi — потом', 'Plătesc, apoi plec.'],
        ],
      },
    ],
    example: { ro: 'Ana vine azi, iar eu vin mâine.', ru: 'Ана придёт сегодня, а я завтра.' },
  },
  {
    id: 'connectors-clause',
    title: 'Что, чтобы, ли или когда',
    chapterId: 'G.A2.20',
    summary: 'Восстановите смысл зависимой части. Сообщение передайте через că, желаемое действие — через să, вопрос с ответом «да» или «нет» — через dacă.',
    keywords: ['подчинительные союзы', 'косвенный вопрос', 'изъявительное наклонение', 'conjunctiv'],
    tables: [
      {
        caption: 'Один приезд в разных фразах',
        columns: ['Смысл', 'Как построить', 'Пример'],
        rows: [
          ['Сообщаю, что приедет', 'că + изъявительное', 'Știu că vine Dan.'],
          ['Хочу, чтобы приехал', 'să + глагол в conjunctiv', 'Vreau să vină Dan.'],
          ['Не знаю, приедет ли', 'dacă — ли', 'Nu știu dacă vine Dan.'],
          ['Уточняю время', 'când — когда', 'Știi când vine Dan?'],
          ['Ставлю условие', 'dacă — если', 'Dacă vine Dan, plecăm.'],
        ],
      },
    ],
    example: { ro: 'Mi-a spus că vine, dar nu știu când ajunge.', ru: 'Он сказал, что приедет, но я не знаю, когда он будет на месте.' },
  },
  {
    id: 'connectors-comparison',
    title: 'Сравнение по одному признаку',
    chapterId: 'G.A2.22',
    summary: 'После mai или mai puțin назовите признак и введите второй предмет через decât. Для равенства используйте la fel de … ca.',
    keywords: ['сравнительная степень', 'равенство', 'чем', 'такой же', 'comparativ'],
    tables: [
      {
        caption: 'Как сравнить два билета',
        columns: ['Значение', 'Конструкция', 'Пример'],
        rows: [
          ['Дороже', 'mai … decât', 'mai scump decât primul'],
          ['Менее дорогой', 'mai puțin … decât', 'mai puțin scump decât primul'],
          ['Такой же дешёвый', 'la fel de … ca', 'la fel de ieftin ca primul'],
        ],
      },
    ],
    example: { ro: 'Al doilea bilet e mai scump decât primul.', ru: 'Второй билет дороже первого.' },
  },
  {
    id: 'connectors-time',
    title: 'Порядок событий и границы во времени',
    chapterId: 'G.B1.02',
    summary: 'Для цепочки шагов подойдут mai întâi, apoi, la final. Если одно действие задаёт время другого, выберите союз и форму глагола.',
    keywords: ['время', 'после того как', 'пока', 'прежде чем', 'imperfect', 'perfect compus', 'conjunctiv'],
    tables: [
      {
        caption: 'Что происходило раньше, одновременно или до предела',
        columns: ['Отношение', 'Связка и форма', 'Пример'],
        rows: [
          ['После события', 'după ce + изъявительное', 'După ce am închis geamul, am plecat.'],
          ['Два процесса', 'în timp ce — пока, здесь два imperfect', 'În timp ce scriam, el citea.'],
          ['Событие на фоне', 'când + perfect compus для события', 'Când a intrat, citeam.'],
          ['До следующего шага', 'înainte să + conjunctiv', 'Am sunat înainte să plec.'],
          ['Ждали до события', 'până când / până ce + изъявительное', 'Am așteptat până ce a venit.'],
          ['Успели до события', 'până să + conjunctiv', 'Am terminat până să vină.'],
        ],
        note: 'În timp ce может также сопоставлять разные предпочтения. Тогда по-русски подходит «тогда как».',
      },
    ],
    example: { ro: 'După ce am ajuns, am sunat-o pe Ana.', ru: 'После того как я приехал, я позвонил Ане.' },
  },
  {
    id: 'connectors-condition',
    title: 'Реальное и воображаемое условие',
    chapterId: 'G.B1.10',
    summary: 'Если план в силе, после dacă часто достаточно настоящего времени даже для будущего. Для воображаемой ситуации можно поставить обе части в condițional prezent.',
    keywords: ['если', 'условное наклонение', 'indicativ', 'гипотеза'],
    tables: [
      {
        caption: 'Что произойдёт или могло бы произойти',
        columns: ['Ситуация', 'Условие', 'Результат'],
        rows: [
          ['План на завтра', 'Dacă am timp mâine,', 'te ajut.'],
          ['Просьба', 'Dacă ai timp,', 'sună-mă.'],
          ['Предположение', 'Dacă aș avea timp,', 'te-aș ajuta.'],
        ],
      },
    ],
    example: { ro: 'Dacă aș locui aici, aș merge pe jos.', ru: 'Если бы я жил здесь, я бы ходил пешком.' },
  },
  {
    id: 'connectors-cause',
    title: 'Причина и следствие',
    chapterId: 'G.B1.17',
    summary: 'Задайте вопрос «почему?». После pentru că идёт ответ на него. Если причина уже названа, așa că вводит следствие.',
    keywords: ['потому что', 'так как', 'поэтому', 'причинные союзы', 'cauză', 'результат'],
    tables: [
      {
        caption: 'Как связать дождь и решение остаться',
        columns: ['Связка', 'Роль', 'Пример'],
        rows: [
          ['pentru că', 'Обычное объяснение', 'Am rămas pentru că ploua.'],
          ['fiindcă', 'Причина в разговоре', 'Am rămas fiindcă ploua.'],
          ['deoarece', 'Объяснение в том числе на письме', 'Am rămas deoarece ploua.'],
          ['așa că', 'Так что, следствие', 'Ploua, așa că am rămas.'],
          ['de aceea', 'Поэтому, отсылка к причине', 'Ploua. De aceea, am rămas.'],
        ],
        note: 'После din cauza нужна именная группа в родительном падеже. Сравните din cauza ploii («из-за дождя») и pentru că ploua («потому что шёл дождь»).',
      },
    ],
    example: { ro: 'Autobuzul a întârziat, așa că am luat un taxi.', ru: 'Автобус опоздал, так что я взял такси.' },
  },
  {
    id: 'connectors-purpose',
    title: 'Цель или достигнутый результат',
    chapterId: 'G.B1.18',
    summary: 'Цель объясняет, зачем действовали. Из фразы с ca să ещё не ясно, удалось ли добиться желаемого.',
    keywords: ['чтобы', 'так что', 'настолько что', 'следствие', 'инфинитив', 'scop', 'consecință'],
    tables: [
      {
        caption: 'Намерение, исполнитель и эффект',
        columns: ['Что выражаем', 'Модель', 'Пример'],
        rows: [
          ['Моя цель', 'ca să + conjunctiv', 'Am sunat ca să întreb.'],
          ['Цель с другим исполнителем', 'ca + кто + să + глагол', 'Repet ca Ana să înțeleagă.'],
          ['Цель того же лица в письме', 'pentru a + инфинитив', 'Vă scriu pentru a confirma ora.'],
          ['Фактический результат', 'așa că + сообщение', 'Am repetat, așa că a înțeles.'],
          ['Степень и следствие', 'atât de … încât', 'A vorbit atât de rar, încât am înțeles tot.'],
        ],
      },
    ],
    example: { ro: 'Am vorbit mai tare ca să mă auzi, dar nu m-ai auzit.', ru: 'Я говорил громче, чтобы ты меня услышал, но ты меня не услышал.' },
  },
  {
    id: 'connectors-concession',
    title: 'Уступка и результат вопреки ожиданию',
    chapterId: 'G.B1.19',
    summary: 'Для признанного препятствия выберите deși или cu toate că. С chiar dacă можно допустить даже такое препятствие, которое пока только возможно.',
    keywords: ['хотя', 'даже если', 'несмотря на', 'как бы ни', 'concesie'],
    tables: [
      {
        caption: 'Насколько определённо препятствие',
        columns: ['Значение', 'Связка', 'Пример'],
        rows: [
          ['Хотя это факт', 'deși / cu toate că', 'Deși plouă, ieșim.'],
          ['Даже если случится', 'chiar dacă + будущее', 'Chiar dacă va ploua, vom ieși.'],
          ['Даже если бы', 'chiar dacă + условное', 'Chiar dacă ar ploua, am ieși.'],
          ['Как бы ни', 'oricât de … + условное', 'Oricât de frig ar fi, ieșim.'],
          ['В любом из двух случаев', 'fie că … fie că …', 'Fie că plouă, fie că ninge, ieșim.'],
        ],
        note: 'Chiar dacă может относиться и к факту. Смотрите на контекст и время глагола.',
      },
    ],
    example: { ro: 'Cu toate că era târziu, am continuat discuția.', ru: 'Хотя было поздно, мы продолжили разговор.' },
  },
  {
    id: 'connectors-past-condition',
    title: 'Если бы тогда и что было бы сейчас',
    chapterId: 'G.B2.02',
    summary: 'Для несбывшегося условия в прошлом возьмите condițional perfect. Время следствия выбирайте отдельно.',
    keywords: ['смешанное условие', 'нереальное прошлое', 'условное наклонение', 'dacă'],
    tables: [
      {
        caption: 'Одна упущенная возможность и два следствия',
        columns: ['Когда был бы результат', 'После dacă', 'Главная часть'],
        rows: [
          ['Тогда', 'aș fi plecat ieri', 'aș fi ajuns aseară'],
          ['Сейчас', 'aș fi plecat ieri', 'acum aș fi acolo'],
        ],
        note: 'В aș fi ajuns за fi следует причастие. В aș fi acolo слово fi само означает «быть», это condițional prezent.',
      },
    ],
    example: { ro: 'Dacă aș fi plecat ieri, acum aș fi acolo.', ru: 'Если бы я уехал вчера, сейчас я был бы там.' },
  },
  {
    id: 'connectors-basis',
    title: 'Основание решения и обязательное условие',
    chapterId: 'G.B2.12',
    summary: 'Уже известное обстоятельство может обосновывать решение. Если решение зависит от будущего события, укажите условие.',
    keywords: ['поскольку', 'раз', 'учитывая что', 'при условии', 'в случае', 'деловая речь'],
    tables: [
      {
        caption: 'Как объяснить решение в письме',
        columns: ['Оборот', 'Смысл', 'Пример'],
        rows: [
          ['întrucât', 'поскольку', 'Întrucât sala e mică, limităm accesul.'],
          ['dat fiind că', 'учитывая, что', 'Dat fiind că sala e liberă, intrăm.'],
          ['din moment ce', 'раз уж', 'Din moment ce ai bilet, poți intra.'],
          ['în cazul în care', 'в случае если', 'În cazul în care plouă, amânăm vizita.'],
          ['cu condiția să', 'при условии, что (глагол в conjunctiv)', 'Acceptăm cu condiția să primim o garanție.'],
        ],
        note: 'Вместо целой части с глаголом можно назвать событие существительным. În caz de ploaie значит «в случае дождя».',
      },
    ],
    example: { ro: 'Vă rezervăm sala cu condiția să confirmați data.', ru: 'Мы забронируем для вас зал при условии, что вы подтвердите дату.' },
  },
  {
    id: 'connectors-contrast',
    title: 'Контраст, исправление и добавление',
    chapterId: 'G.B2.13',
    summary: 'Чтобы исправить одну деталь, поставьте nu перед ней и ci перед заменой. Чтобы сохранить обе детали, используйте nu numai … ci și …',
    keywords: ['парные союзы', 'не только но и', 'не а', 'зато', 'тем не менее', 'противопоставление'],
    tables: [
      {
        caption: 'Что остаётся верным во второй части',
        columns: ['Связка', 'Задача', 'Пример'],
        rows: [
          ['nu … ci …', 'Заменить один вариант другим', 'Plecăm nu luni, ci marți.'],
          ['nu numai … ci și …', 'Включить оба варианта', 'Lucrăm nu numai luni, ci și marți.'],
          ['nu numai … dar și …', 'Также добавить второй элемент', 'Invităm nu numai elevii, dar și părinții.'],
          ['în schimb', 'Сопоставить свойства', 'E mic. În schimb, e luminos.'],
          ['totuși / cu toate acestea', 'Ограничить вывод', 'E ieftin. Totuși, nu știm cât va dura.'],
        ],
        note: 'Ставьте в обе части пары сопоставимые элементы, например два дня недели или две группы людей.',
      },
    ],
    example: { ro: 'Nu numai durata, ci și prețul contează.', ru: 'Важна не только продолжительность, но и цена.' },
  },
  {
    id: 'connectors-analogy',
    title: 'Как будто и чем… тем…',
    chapterId: 'G.B2.34',
    summary: 'Для воображаемого сравнения выберите время относительно наблюдаемого действия. Для двух связанных изменений используйте парный оборот cu cât … cu atât …',
    keywords: ['сравнительные союзы', 'словно', 'пропорция', 'условное наклонение', 'ca și când'],
    tables: [
      {
        caption: 'Ситуация в воображении или зависимость',
        columns: ['Смысл', 'Связка и форма', 'Пример'],
        rows: [
          ['Как будто знает сейчас', 'ca și cum + condițional prezent', 'Vorbește ca și cum ar ști totul.'],
          ['Как будто уже видел', 'de parcă + condițional perfect', 'Vorbește de parcă ar fi văzut totul.'],
          ['Чем больше читаю, тем лучше понимаю', 'cu cât … cu atât …', 'Cu cât citesc mai mult, cu atât înțeleg mai bine.'],
        ],
        note: 'Ca și cum, ca și când и de parcă допускают обе условные формы. Время подсказывает смысл сравнения.',
      },
    ],
    example: { ro: 'Mă privește ca și când m-ar cunoaște.', ru: 'Он смотрит на меня так, будто знает меня.' },
  },
  {
    id: 'connectors-balance',
    title: 'Две стороны аргумента',
    chapterId: 'G.B2.20',
    summary: 'Для двух сторон одного решения откройте первый довод словами pe de o parte, второй — pe de altă parte.',
    keywords: ['контраргумент', 'с одной стороны', 'с другой стороны', 'возражение', 'сопоставление'],
    tables: [
      {
        caption: 'Как взвесить плюсы и минусы',
        columns: ['Шаг', 'Связка', 'Пример'],
        rows: [
          ['Назвать выгоду', 'pe de o parte', 'Pe de o parte, câștigăm timp.'],
          ['Указать издержки', 'pe de altă parte', 'Pe de altă parte, plătim mai mult.'],
          ['Сопоставить варианты', 'în timp ce — тогда как', 'Trenul e rapid, în timp ce autobuzul e ieftin.'],
        ],
      },
    ],
    example: { ro: 'Pe de o parte, sala e mare, pe de altă parte, e departe de centru.', ru: 'С одной стороны, зал большой, с другой — далеко от центра.' },
  },
  {
    id: 'connectors-argument',
    title: 'От тезиса к примеру и выводу',
    chapterId: 'G.B2.25',
    summary: 'Проверьте, что делает следующая фраза. Пример поясняет довод, следствие вытекает из него, а итог отвечает на исходный вопрос.',
    keywords: ['эссе', 'аргументация', 'во-первых', 'например', 'следовательно', 'заключение', 'conectori'],
    tables: [
      {
        caption: 'Переходы в аргументированном тексте',
        columns: ['Шаг', 'Связка', 'Пример'],
        rows: [
          ['Выразить мнение', 'consider că — считаю, что', 'Consider că avem nevoie de un test.'],
          ['Начать перечень', 'în primul rând — во-первых', 'În primul rând, verificăm costul.'],
          ['Добавить довод', 'în plus / de asemenea — кроме того', 'În plus, economisim timp.'],
          ['Привести пример', 'de exemplu — например', 'De exemplu, putem lucra online.'],
          ['Вывести следствие', 'prin urmare / așadar — следовательно', 'Prin urmare, putem reduce costurile.'],
          ['Подвести итог', 'în concluzie — в заключение', 'În concluzie, merită să încercăm.'],
        ],
        note: 'После cum ar fi можно назвать примеры внутри фразы, например materiale, cum ar fi hârtia și cartonul («материалы, такие как бумага и картон»).',
      },
    ],
    example: { ro: 'Bugetul e limitat. Prin urmare, propun un test scurt.', ru: 'Бюджет ограничен. Поэтому я предлагаю короткое испытание.' },
  },
];
