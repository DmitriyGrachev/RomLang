export type EndingGroup = 'a' | 'ea' | 'e' | 'i' | 'î' | 'articles';

export type EndingCard = {
  id: string;
  group: EndingGroup;
  lemma?: string;
  cue: string;
  prompt: string;
  answers: string[];
  explanation: string;
  ru: string;
};

type SixForms = [string, string, string, string, string, string];
type Verb = {
  group: Exclude<EndingGroup, 'articles'>;
  lemma: string;
  meaning: string;
  model: string;
  note: string;
  ro: SixForms;
  ru: SixForms;
  roTail: string;
  ruTail: string;
};

// The pronouns and both paradigms share the conventional eu, tu, el/ea, noi, voi, ei/ele order.
const subjects = [
  { id: '1s', ro: 'Eu', ru: 'Я' }, { id: '2s', ro: 'Tu', ru: 'Ты' },
  { id: '3s', ro: 'Ea', ru: 'Она' }, { id: '1p', ro: 'Noi', ru: 'Мы' },
  { id: '2p', ro: 'Voi', ru: 'Вы' }, { id: '3p', ro: 'Ei', ru: 'Они' },
] as const;

const verbs: Verb[] = [
  {
    group: 'a', lemma: 'cânta', meaning: 'петь', model: 'без -ez',
    ro: ['cânt', 'cânți', 'cântă', 'cântăm', 'cântați', 'cântă'],
    ru: ['пою', 'поёшь', 'поёт', 'поём', 'поёте', 'поют'],
    roTail: 'în cor.', ruTail: 'в хоре.',
    note: 'Глагол спрягается без -ez. Перед -i во втором лице единственного числа t превращается в ț. У обоих третьих лиц одинаковое окончание -ă.',
  },
  {
    group: 'a', lemma: 'pleca', meaning: 'уходить', model: 'без -ez',
    ro: ['plec', 'pleci', 'pleacă', 'plecăm', 'plecați', 'pleacă'],
    ru: ['ухожу', 'уходишь', 'уходит', 'уходим', 'уходите', 'уходят'],
    roTail: 'devreme de acasă.', ruTail: 'из дома рано.',
    note: 'Глагол спрягается без -ez. В третьем лице обоих чисел гласная основы e превращается в ea.',
  },
  {
    group: 'a', lemma: 'învăța', meaning: 'изучать', model: 'без -ez',
    ro: ['învăț', 'înveți', 'învață', 'învățăm', 'învățați', 'învață'],
    ru: ['изучаю', 'изучаешь', 'изучает', 'изучаем', 'изучаете', 'изучают'],
    roTail: 'limba română.', ruTail: 'румынский язык.',
    note: 'Гласная перед ț меняется в зависимости от лица. У tu там e, в третьем лице обоих чисел — a, в остальных формах — ă.',
  },
  {
    group: 'a', lemma: 'lucra', meaning: 'работать', model: 'с -ez',
    ro: ['lucrez', 'lucrezi', 'lucrează', 'lucrăm', 'lucrați', 'lucrează'],
    ru: ['работаю', 'работаешь', 'работает', 'работаем', 'работаете', 'работают'],
    roTail: 'la bibliotecă.', ruTail: 'в библиотеке.',
    note: 'В единственном числе и в третьем лице множественного числа появляется z. У noi и voi личное окончание присоединяется прямо к основе без z.',
  },
  {
    group: 'a', lemma: 'desena', meaning: 'рисовать', model: 'с -ez',
    ro: ['desenez', 'desenezi', 'desenează', 'desenăm', 'desenați', 'desenează'],
    ru: ['рисую', 'рисуешь', 'рисует', 'рисуем', 'рисуете', 'рисуют'],
    roTail: 'o hartă.', ruTail: 'карту.',
    note: 'В единственном числе и в третьем лице множественного числа в форме появляется z. У noi и voi окончание присоединяется к основе без z.',
  },
  {
    group: 'ea', lemma: 'vedea', meaning: 'видеть', model: 'чередование в основе',
    ro: ['văd', 'vezi', 'vede', 'vedem', 'vedeți', 'văd'],
    ru: ['вижу', 'видишь', 'видит', 'видим', 'видите', 'видят'],
    roTail: 'gara de aici.', ruTail: 'отсюда вокзал.',
    note: 'Перед окончанием второго лица единственного числа d переходит в z. У eu и ei совпадают формы с ă, во всех остальных лицах в основе e.',
  },
  {
    group: 'ea', lemma: 'tăcea', meaning: 'молчать', model: 'чередование в основе',
    ro: ['tac', 'taci', 'tace', 'tăcem', 'tăceți', 'tac'],
    ru: ['молчу', 'молчишь', 'молчит', 'молчим', 'молчите', 'молчат'],
    roTail: 'câteva secunde.', ruTail: 'несколько секунд.',
    note: 'В основе под ударением пишется a. У noi и voi ударение переходит на окончание, а в основе пишется ă.',
  },
  {
    group: 'ea', lemma: 'putea', meaning: 'мочь', model: 'особые формы',
    ro: ['pot', 'poți', 'poate', 'putem', 'puteți', 'pot'],
    ru: ['могу', 'можешь', 'может', 'можем', 'можете', 'могут'],
    roTail: 'veni mâine.', ruTail: 'прийти завтра.',
    note: 'В единственном числе чередуются o и oa, а t перед i переходит в ț. У noi и voi в основе сохраняется u инфинитива.',
  },
  {
    group: 'ea', lemma: 'avea', meaning: 'иметь', model: 'особые формы',
    ro: ['am', 'ai', 'are', 'avem', 'aveți', 'au'],
    ru: ['имею', 'имеешь', 'имеет', 'имеем', 'имеете', 'имеют'],
    roTail: 'acces la internet.', ruTail: 'доступ к интернету.',
    note: 'У этого глагола шесть разных форм. Согласная v сохраняется у noi и voi, а в остальных формах исчезает.',
  },
  {
    group: 'ea', lemma: 'bea', meaning: 'пить', model: 'особые формы',
    ro: ['beau', 'bei', 'bea', 'bem', 'beți', 'beau'],
    ru: ['пью', 'пьёшь', 'пьёт', 'пьём', 'пьёте', 'пьют'],
    roTail: 'apă după masă.', ruTail: 'воду после еды.',
    note: 'Короткая основа меняется в зависимости от лица. У eu и ei форма одинакова. У noi и voi перед личным окончанием сохраняется e.',
  },
  {
    group: 'e', lemma: 'merge', meaning: 'идти', model: 'по образцу a merge',
    ro: ['merg', 'mergi', 'merge', 'mergem', 'mergeți', 'merg'],
    ru: ['иду', 'идёшь', 'идёт', 'идём', 'идёте', 'идут'],
    roTail: 'pe jos la gară.', ruTail: 'пешком на вокзал.',
    note: 'Основа на g сохраняется на письме во всех шести формах. У eu и ei к ней не добавляется окончание.',
  },
  {
    group: 'e', lemma: 'face', meaning: 'делать', model: 'по образцу a merge',
    ro: ['fac', 'faci', 'face', 'facem', 'faceți', 'fac'],
    ru: ['делаю', 'делаешь', 'делает', 'делаем', 'делаете', 'делают'],
    roTail: 'o pauză.', ruTail: 'перерыв.',
    note: 'Основа на c сохраняется на письме во всех шести формах. У eu и ei к ней не добавляется окончание.',
  },
  {
    group: 'e', lemma: 'spune', meaning: 'рассказывать', model: 'по образцу a merge',
    ro: ['spun', 'spui', 'spune', 'spunem', 'spuneți', 'spun'],
    ru: ['рассказываю', 'рассказываешь', 'рассказывает', 'рассказываем', 'рассказываете', 'рассказывают'],
    roTail: 'o poveste.', ruTail: 'историю.',
    note: 'В форме tu перед i выпадает n. Во всех остальных лицах n сохраняется.',
  },
  {
    group: 'e', lemma: 'scrie', meaning: 'писать', model: 'по образцу a scrie',
    ro: ['scriu', 'scrii', 'scrie', 'scriem', 'scrieți', 'scriu'],
    ru: ['пишу', 'пишешь', 'пишет', 'пишем', 'пишете', 'пишут'],
    roTail: 'un mesaj scurt.', ruTail: 'короткое сообщение.',
    note: 'Основа заканчивается на i. Во втором лице единственного числа прибавляется ещё одна i, а в первом лице единственного и третьем множественного — u.',
  },
  {
    group: 'e', lemma: 'alege', meaning: 'выбирать', model: 'по образцу a merge',
    ro: ['aleg', 'alegi', 'alege', 'alegem', 'alegeți', 'aleg'],
    ru: ['выбираю', 'выбираешь', 'выбирает', 'выбираем', 'выбираете', 'выбирают'],
    roTail: 'un loc la fereastră.', ruTail: 'место у окна.',
    note: 'Конечная g основы сохраняется на письме. У tu после неё ставится -i, у ea — -e, а у noi и voi добавляются -em и -eți.',
  },
  {
    group: 'i', lemma: 'vorbi', meaning: 'говорить', model: 'с -esc',
    ro: ['vorbesc', 'vorbești', 'vorbește', 'vorbim', 'vorbiți', 'vorbesc'],
    ru: ['говорю', 'говоришь', 'говорит', 'говорим', 'говорите', 'говорят'],
    roTail: 'în română la curs.', ruTail: 'по-румынски на занятии.',
    note: 'В единственном числе и у ei появляется расширение основы с -esc- или -eșt-. У noi и voi личное окончание присоединяется прямо к основе на b.',
  },
  {
    group: 'i', lemma: 'citi', meaning: 'читать', model: 'с -esc',
    ro: ['citesc', 'citești', 'citește', 'citim', 'citiți', 'citesc'],
    ru: ['читаю', 'читаешь', 'читает', 'читаем', 'читаете', 'читают'],
    roTail: 'ziarul dimineața.', ruTail: 'газету по утрам.',
    note: 'В единственном числе и у ei появляется расширение основы с -esc- или -eșt-. У noi и voi окончание присоединяется к основе на t.',
  },
  {
    group: 'i', lemma: 'primi', meaning: 'получать', model: 'с -esc',
    ro: ['primesc', 'primești', 'primește', 'primim', 'primiți', 'primesc'],
    ru: ['получаю', 'получаешь', 'получает', 'получаем', 'получаете', 'получают'],
    roTail: 'un colet.', ruTail: 'посылку.',
    note: 'В единственном числе и у ei появляется расширение основы с -esc- или -eșt-. У noi и voi окончание присоединяется к основе на m.',
  },
  {
    group: 'i', lemma: 'dormi', meaning: 'спать', model: 'без -esc',
    ro: ['dorm', 'dormi', 'doarme', 'dormim', 'dormiți', 'dorm'],
    ru: ['сплю', 'спишь', 'спит', 'спим', 'спите', 'спят'],
    roTail: 'opt ore pe noapte.', ruTail: 'восемь часов за ночь.',
    note: 'В третьем лице единственного числа перед -e гласная o превращается в oa. В остальных формах o сохраняется.',
  },
  {
    group: 'i', lemma: 'veni', meaning: 'приходить', model: 'без -esc',
    ro: ['vin', 'vii', 'vine', 'venim', 'veniți', 'vin'],
    ru: ['прихожу', 'приходишь', 'приходит', 'приходим', 'приходите', 'приходят'],
    roTail: 'la curs seara.', ruTail: 'на занятия вечером.',
    note: 'В единственном числе и у ei в основе пишется i. Особенность формы tu — две i подряд. У noi и voi в основе сохраняется e.',
  },
  {
    group: 'i', lemma: 'auzi', meaning: 'слышать', model: 'без -esc',
    ro: ['aud', 'auzi', 'aude', 'auzim', 'auziți', 'aud'],
    ru: ['слышу', 'слышишь', 'слышит', 'слышим', 'слышите', 'слышат'],
    roTail: 'muzică pe stradă.', ruTail: 'музыку на улице.',
    note: 'В основе чередуются d и z. Перед -i, -im и -iți пишется z. У eu, ea и ei сохраняется d.',
  },
  {
    group: 'î', lemma: 'coborî', meaning: 'спускаться', model: 'без -ăsc',
    ro: ['cobor', 'cobori', 'coboară', 'coborâm', 'coborâți', 'coboară'],
    ru: ['спускаюсь', 'спускаешься', 'спускается', 'спускаемся', 'спускаетесь', 'спускаются'],
    roTail: 'pe scări.', ruTail: 'по лестнице.',
    note: 'Обе формы третьего лица совпадают и содержат oa. У noi и voi пишется â внутри слова, в окончаниях -âm и -âți.',
  },
  {
    group: 'î', lemma: 'doborî', meaning: 'сбивать', model: 'без -ăsc',
    ro: ['dobor', 'dobori', 'doboară', 'doborâm', 'doborâți', 'doboară'],
    ru: ['сбиваю', 'сбиваешь', 'сбивает', 'сбиваем', 'сбиваете', 'сбивают'],
    roTail: 'toate popicele.', ruTail: 'все кегли.',
    note: 'В третьем лице обоих чисел гласная o переходит в oa. У noi и voi употребляются окончания -âm и -âți.',
  },
  {
    group: 'î', lemma: 'hotărî', meaning: 'определять, решать', model: 'с -ăsc',
    ro: ['hotărăsc', 'hotărăști', 'hotărăște', 'hotărâm', 'hotărâți', 'hotărăsc'],
    ru: ['определяю', 'определяешь', 'определяет', 'определяем', 'определяете', 'определяют'],
    roTail: 'data excursiei.', ruTail: 'дату экскурсии.',
    note: 'В единственном числе и у ei основа расширяется с помощью -ăsc- или -ășt-. У noi и voi окончания -âm и -âți присоединяются прямо к основе.',
  },
  {
    group: 'î', lemma: 'urî', meaning: 'ненавидеть', model: 'с -ăsc',
    ro: ['urăsc', 'urăști', 'urăște', 'urâm', 'urâți', 'urăsc'],
    ru: ['ненавижу', 'ненавидишь', 'ненавидит', 'ненавидим', 'ненавидите', 'ненавидят'],
    roTail: 'cozile lungi.', ruTail: 'длинные очереди.',
    note: 'В единственном числе и у ei появляются -ăsc- или -ășt-. У noi и voi после r идут окончания -âm и -âți.',
  },
];

type Article = {
  lemma: string;
  meaning: string;
  gender: 'м.' | 'ж.' | 'ср.';
  forms: [
    [answer: string, prompt: string, ru: string, note: string],
    [answer: string, prompt: string, ru: string, note: string],
  ];
};

const nouns: Article[] = [
  {
    lemma: 'vecin', meaning: 'сосед', gender: 'м.',
    forms: [
      ['vecinul', 'Am un vecin nou. Azi ___ vine la cafea.', 'У меня новый сосед. Сегодня он приходит на кофе.', 'К vecin присоединяется -ul.'],
      ['vecinii', 'Avem doi vecini noi. Azi ___ vin la cafea.', 'У нас двое новых соседей. Сегодня они приходят на кофе.', 'К множественному числу vecini присоединяется ещё одна i.'],
    ],
  },
  {
    lemma: 'copil', meaning: 'ребёнок', gender: 'м.',
    forms: [
      ['copilul', 'În parc este un copil. Acum ___ aleargă spre terenul de joacă.', 'В парке ребёнок. Сейчас он бежит к игровой площадке.', 'В единственном числе к copil прибавляется -ul.'],
      ['copiii', 'În parc sunt trei copii. Acum ___ aleargă spre terenul de joacă.', 'В парке трое детей. Сейчас они бегут к игровой площадке.', 'Форма множественного числа copii уже содержит две i. Артикль добавляет третью.'],
    ],
  },
  {
    lemma: 'câine', meaning: 'собака', gender: 'м.',
    forms: [
      ['câinele', 'În curte este un câine. Aud cum latră ___.', 'Во дворе собака. Я слышу, как она лает.', 'У существительного câine единственное число с артиклем образуется с помощью -le.'],
      ['câinii', 'În curte sunt doi câini. Aud cum latră ___.', 'Во дворе две собаки. Я слышу, как они лают.', 'Сначала câine переходит в câini. К этому множественному числу прибавляется -i.'],
    ],
  },
  {
    lemma: 'casă', meaning: 'дом', gender: 'ж.',
    forms: [
      ['casa', 'Ana are o casă. Iată ___ ei.', 'У Аны есть дом. Вот её дом.', 'В casă конечная ă заменяется на a.'],
      ['casele', 'Ana are două case. Iată ___ ei.', 'У Аны два дома. Вот её дома.', 'Множественное число case получает артикль -le.'],
    ],
  },
  {
    lemma: 'carte', meaning: 'книга', gender: 'ж.',
    forms: [
      ['cartea', 'Am cumpărat o carte. Citești și tu ___ mea?', 'Я купил книгу. Ты тоже читаешь мою книгу?', 'К существительному carte в единственном числе присоединяется -a.'],
      ['cărțile', 'Am cumpărat două cărți. Citești și tu ___ mele?', 'Я купил две книги. Ты тоже читаешь мои книги?', 'Множественное число cărți сохраняет ă и ț и получает артикль -le.'],
    ],
  },
  {
    lemma: 'stradă', meaning: 'улица', gender: 'ж.',
    forms: [
      ['strada', 'Pe hartă văd o stradă. Cum se numește ___ aceasta?', 'Я вижу на карте улицу. Как называется эта улица?', 'В stradă конечная ă заменяется на a. После формы с артиклем можно поставить aceasta.'],
      ['străzile', 'Pe hartă văd două străzi. Cum se numesc ___ acestea?', 'Я вижу на карте две улицы. Как называются эти улицы?', 'Форма множественного числа străzi получает -le. Согласная z сохраняется.'],
    ],
  },
  {
    lemma: 'stea', meaning: 'звезда', gender: 'ж.',
    forms: [
      ['steaua', 'Văd o stea pe cer. Privește și tu ___ aceea!', 'Я вижу на небе звезду. Посмотри и ты на ту звезду!', 'К форме stea добавляется -ua, как в паре stea — steaua.'],
      ['stelele', 'Văd trei stele pe cer. Privește și tu ___ acelea!', 'Я вижу на небе три звезды. Посмотри и ты на те звёзды!', 'Множественное число stele уже заканчивается на -le. С артиклем получается stelele.'],
    ],
  },
  {
    lemma: 'zi', meaning: 'день', gender: 'ж.',
    forms: [
      ['ziua', 'Miercuri am liber. Este ___ mea preferată.', 'В среду у меня выходной. Это мой любимый день.', 'У слова zi особая форма с артиклем — ziua.'],
      ['zilele', 'Sâmbăta și duminica am liber. Sunt ___ mele preferate.', 'По субботам и воскресеньям у меня выходные. Это мои любимые дни.', 'Множественное число zile получает артикль -le.'],
    ],
  },
  {
    lemma: 'tren', meaning: 'поезд', gender: 'ср.',
    forms: [
      ['trenul', 'Aștept un tren. Uite, vine ___ meu!', 'Я жду поезд. Смотри, вот идёт мой поезд!', 'В единственном числе у tren артикль -ul.'],
      ['trenurile', 'Pe panou văd trei trenuri. Toate ___ de pe panou au întârziere.', 'На табло я вижу три поезда. Все поезда на табло опаздывают.', 'Сначала прибавляется показатель множественного числа -uri, затем артикль -le.'],
    ],
  },
  {
    lemma: 'scaun', meaning: 'стул', gender: 'ср.',
    forms: [
      ['scaunul', 'Am adus un scaun. Pun ___ lângă masă.', 'Я принёс стул. Я ставлю его рядом со столом.', 'К основе scaun присоединяется -ul.'],
      ['scaunele', 'Am adus două scaune. Pun ___ lângă masă.', 'Я принёс два стула. Я ставлю их рядом со столом.', 'Форма множественного числа scaune получает -le.'],
    ],
  },
  {
    lemma: 'ou', meaning: 'яйцо', gender: 'ср.',
    forms: [
      ['oul', 'Am fiert un ou. Pun ___ în salată.', 'Я сварил яйцо. Я кладу его в салат.', 'Слово ou уже заканчивается на u, поэтому прибавляется только -l.'],
      ['ouăle', 'Am fiert trei ouă. Pun ___ în salată.', 'Я сварил три яйца. Я кладу их в салат.', 'Форма множественного числа ouă сохраняет ă и получает -le.'],
    ],
  },
  {
    lemma: 'teatru', meaning: 'театр', gender: 'ср.',
    forms: [
      ['teatrul', 'În oraș este un teatru. Știi unde se află ___?', 'В городе есть театр. Ты знаешь, где он находится?', 'К teatru присоединяется -l, поэтому в конце получается -ul.'],
      ['teatrele', 'În oraș sunt două teatre. Știi unde se află ___?', 'В городе два театра. Ты знаешь, где они находятся?', 'К форме множественного числа teatre присоединяется -le.'],
    ],
  },
];

type IndefiniteKind = 'masculine' | 'neuter' | 'feminine' | 'plural' | 'mass';
type IndefiniteExample = [kind: IndefiniteKind, lemma: string, meaning: string, prompt: string, ru: string];

const indefiniteForms = {
  masculine: { answer: 'un', slot: 'sg', context: 'мужской род, единственное число', note: 'При первом упоминании одного предмета или человека мужского рода перед существительным ставится un.' },
  neuter: { answer: 'un', slot: 'sg', context: 'средний род, единственное число', note: 'В единственном числе средний род принимает тот же неопределённый артикль un, что и мужской род.' },
  feminine: { answer: 'o', slot: 'sg', context: 'женский род, единственное число', note: 'Перед существительным женского рода в единственном числе ставится неопределённый артикль o.' },
  plural: { answer: 'niște', slot: 'pl', context: 'несколько предметов или людей', note: 'При первом упоминании нескольких предметов или людей перед существительным во множественном числе ставится niște.' },
  mass: { answer: 'niște', slot: 'mass', context: 'неопределённое количество вещества', note: 'Перед названием вещества niște обозначает некоторое его количество. Само существительное остаётся в единственном числе.' },
} as const;

const indefiniteExamples: IndefiniteExample[] = [
  ['masculine', 'vecin', 'сосед', 'La ușă așteaptă ___ vecin. Nu îl cunosc.', 'У двери ждёт какой-то сосед. Я с ним не знаком.'],
  ['masculine', 'câine', 'собака', 'În parc aleargă ___ câine cu o minge.', 'В парке бегает какая-то собака с мячом.'],
  ['neuter', 'scaun', 'стул', 'Îmi poți aduce ___ scaun, te rog?', 'Можешь принести мне стул, пожалуйста?'],
  ['neuter', 'bilet', 'билет', 'Aș dori ___ bilet pentru mâine.', 'Я хотел бы билет на завтра.'],
  ['feminine', 'carte', 'книга', 'Caut ___ carte pentru sora mea.', 'Я ищу книгу для сестры.'],
  ['feminine', 'cheie', 'ключ', 'Pe jos am găsit ___ cheie. A cui este?', 'Я нашёл на земле ключ. Чей он?'],
  ['feminine', 'hartă', 'карта', 'La intrare primim ___ hartă a orașului.', 'У входа нам дают карту города.'],
  ['feminine', 'geantă', 'сумка', 'În vitrină văd ___ geantă verde.', 'В витрине я вижу зелёную сумку.'],
  ['plural', 'copil', 'ребёнок', 'La poartă așteaptă ___ copii cu ghiozdane.', 'У ворот ждут несколько детей с рюкзаками.'],
  ['plural', 'floare', 'цветок', 'Pentru bunica am cumpărat ___ flori.', 'Я купил для бабушки несколько цветов.'],
  ['mass', 'orez', 'рис', 'Pentru supă ne mai trebuie ___ orez.', 'Для супа нам нужно ещё немного риса.'],
  ['mass', 'apă', 'вода', 'Mai vrei ___ apă în pahar?', 'Хочешь ещё немного воды в стакан?'],
];

// Keep progress keys independent of display order and compatible with ASCII event IDs.
function formId(kind: 'verb' | 'article' | 'indefinite', lemma: string, slot: string): string {
  const key = lemma.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return `ending.${kind}.${key}.${slot}`;
}

function cardsForVerb(verb: Verb): EndingCard[] {
  return subjects.map((subject, index) => {
    const answer = verb.ro[index];
    return {
      id: formId('verb', verb.lemma, subject.id),
      group: verb.group,
      lemma: verb.lemma,
      cue: `a ${verb.lemma} — ${verb.meaning} · настоящее время · ${subject.ru.toLowerCase()} · ${verb.model}`,
      prompt: `${subject.ro} ___ ${verb.roTail}`,
      answers: [answer],
      explanation: `${subject.ro} ${answer}. ${verb.note}`,
      ru: `${subject.ru} ${verb.ru[index]} ${verb.ruTail}`,
    };
  });
}

function cardsForNoun(noun: Article): EndingCard[] {
  return noun.forms.map(([answer, prompt, ru, note], index) => {
    const singular = index === 0;
    return {
      id: formId('article', noun.lemma, singular ? 'sg' : 'pl'),
      group: 'articles',
      cue: `${noun.lemma} — ${noun.meaning} (${noun.gender} р.) · ${singular ? 'единственное' : 'множественное'} число · с определённым артиклем`,
      prompt,
      answers: [answer],
      explanation: note,
      ru,
    };
  });
}

function cardForIndefinite([kind, lemma, meaning, prompt, ru]: IndefiniteExample): EndingCard {
  const { answer, slot, context, note } = indefiniteForms[kind];
  return {
    id: formId('indefinite', lemma, slot),
    group: 'articles',
    cue: `${lemma} — ${meaning} · ${context} · впишите только неопределённый артикль`,
    prompt,
    answers: [answer],
    explanation: note,
    ru,
  };
}

export const endingCards: EndingCard[] = [
  ...verbs.flatMap(cardsForVerb),
  ...nouns.flatMap(cardsForNoun),
  ...indefiniteExamples.map(cardForIndefinite),
];
