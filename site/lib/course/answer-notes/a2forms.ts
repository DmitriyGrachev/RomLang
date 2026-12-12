import type { AnswerNote } from './types.ts';

export const a2forms: AnswerNote[] = [
  ['G.A2.01.control.o1.2', 'Noi verificați biletele la intrare.', 'Noi verificăm biletele la intrare.', 'person', 'Verificați обращено к «вы». Говорящий включает себя в группу проверяющих, поэтому с noi глагол оканчивается на -ăm.'],
  ['G.A2.01.practice.o3.2', 'Le scriu vecinii.', 'Le scriu vecinilor.', 'form', 'Vecinii отвечает на вопрос «кто?». Здесь соседи получают письма, и дательный падеж множественного числа даёт vecinilor.'],
  ['G.A2.01.retention.o3.1', 'colega', 'colegei', 'form', 'Colega могла бы сама объяснять маршрут. Здесь îi указывает на получателя объяснения, поэтому у слова colegă нужна дательная форма colegei.'],

  ['G.A2.02.control.o1.2', 'Telefonul? O folosesc la serviciu.', 'Telefonul? Îl folosesc la serviciu.', 'pronoun', 'O заменяет слово женского рода. Telefon среднего рода, и в единственном числе его заменяют тем же îl, что и слово мужского рода.'],
  ['G.A2.02.retention.o1.1', 'îi', 'le', 'pronoun', 'Îi заменяет прямое дополнение мужского рода во множественном числе. У среднего рода во множественном числе согласование женское, как видно по două bilete, поэтому здесь le.'],
  ['G.A2.02.retention.o2.1', 'Le nu', 'Nu le', 'order', 'В русском «их не покупаем» местоимение может стоять перед отрицанием. В румынском nu ставится перед всей группой le cumpărăm.'],
  ['G.A2.02.control.o3.2', 'Fetele sunt aici. Îi cunosc.', 'Fetele sunt aici. Le cunosc.', 'pronoun', 'Русское «их» не различает род. В румынском îi в роли прямого дополнения указывает на мужской род, а к fetele относится le.'],

  ['G.A2.03.control.o1.2', 'Eu îți explic traseul.', 'Eu vă explic traseul.', 'pronoun', 'Îți передаёт «тебе», обращение к одному человеку на «ты». Получателей объяснения здесь несколько, поэтому нужно vă.'],
  ['G.A2.03.retention.o2.1', 'place', 'plac', 'agreement', 'Place подходит к одному вечеру. Ne сообщает, кому нравятся вечера, а форму plac определяет множественное число serile.'],
  ['G.A2.03.control.a155-placut', 'Mi-a plăcut', 'Mi-au plăcut', 'agreement', 'Mi- уже передаёт «мне». Вспомогательный глагол согласуется с тем, что понравилось, поэтому для нескольких городов нужно au.'],
  ['G.A2.03.o3.recovery', 'Noi', 'Ne', 'pronoun', 'Noi означает «мы». В обороте с este sete нужно указать, кому хочется пить. Значение «нам» передаёт ne.'],

  ['G.A2.04.control.o1.2', 'Îl fotografiez Vlad la concurs.', 'Îl fotografiez pe Vlad la concurs.', 'preposition', 'В русском «фотографирую Влада» роль имени показывает окончание. В румынском перед именем человека, которого фотографируют, ставят pe даже при наличии îl.'],
  ['G.A2.04.control.o2.2', 'Cine invitați la cină?', 'Pe cine invitați la cină?', 'pronoun', 'Cine без pe спрашивает, кто приглашает. Глагол invitați уже указывает на хозяев, а вопрос о гостях звучит pe cine.'],
  ['G.A2.04.retention.o3.1', 'le', 'îi', 'pronoun', 'Le в роли прямого дополнения подошло бы для двух бабушек. Бабушку и дедушку вместе называют bunici и заменяют местоимением îi.'],

  ['G.A2.05.control.o1.2', 'Ușa magazinul este blocată.', 'Ușa magazinului este blocată.', 'article', 'Magazinul называет сам магазин. Чтобы указать, чья это дверь, замените определённый артикль -ul на родительный -ului.'],
  ['G.A2.05.retention.o1.1', 'copiii', 'copiilor', 'article', 'Copiii означает «дети». В сочетании «рисунки детей» к основе множественного числа copii присоединяется артикль -lor.'],
  ['G.A2.05.retention.o2.1', 'unei cameră', 'unei camere', 'form', 'Unei уже указывает на родительный падеж, но меняется и само существительное. У cameră после unei та же форма camere, что и в două camere.'],
  ['G.A2.05.control.o3.2', 'Le împart elevii caietele.', 'Le împart elevilor caietele.', 'form', 'Elevii отвечает на «кто?». Тетради раздают ученикам, поэтому слово со значением получателя принимает окончание -lor.'],

  ['G.A2.06.control.o1.2', 'Unde este geanta tău?', 'Unde este geanta ta?', 'agreement', 'Tău подошло бы к одному предмету мужского рода. Форму определяет сама сумка, поэтому с geanta нужно ta независимо от пола владельца.'],
  ['G.A2.06.control.o2.2', 'Biletele sunt ai lui.', 'Biletele sunt ale lui.', 'article', 'Ai относится к нескольким предметам мужского рода. Biletele во множественном числе требует ale, а пол владельца уже передан словом lui.'],
  ['G.A2.06.retention.o3.1', 'ei', 'lor', 'pronoun', 'Biroul ei означает «её офис». В первом предложении ele называет нескольких владелиц, и для значения «их» нужна форма lor.'],
  ['G.A2.06.o1.recovery', 'noștri', 'noastre', 'agreement', 'Noștri сочетается с colegii. Слово colegele обозначает женщин, поэтому у притяжательного слова нужна форма женского рода множественного числа noastre.'],

  ['G.A2.07.control.o1.2', 'Voi se întâlniți la bibliotecă.', 'Voi vă întâlniți la bibliotecă.', 'pronoun', 'Se относится к третьему лицу. При обращении к группе на voi и глагол întâlniți, и возвратное vă указывают на второе лицо.'],
  ['G.A2.07.practice.o2.1', 'Mă nu', 'Nu mă', 'order', 'Mă связано с глаголом grăbesc. Отрицание ставится перед всей группой mă grăbesc, поэтому nu идёт первым.'],
  ['G.A2.07.retention.o3.1', 'mă trezesc', 'o trezesc', 'pronoun', 'Mă trezesc означает «я просыпаюсь». Здесь говорящий будит сестру, и на неё указывает местоимение o перед trezesc.'],

  ['G.A2.08.control.o1.2', 'Voi au rezervat două mese.', 'Voi ați rezervat două mese.', 'person', 'Au указывает на «они». С подлежащим voi лицо передаёт вспомогательное ați, а причастие rezervat остаётся прежним.'],
  ['G.A2.08.practice.o2.1', 'face', 'făcut', 'form', 'Face — словарная форма без a. Для прошедшего времени после am нужно причастие făcut, у которого меняется и основа.'],
  ['G.A2.08.o1.recovery', 'a', 'au', 'person', 'A подошло бы к el или ea. Новости слушали несколько человек, поэтому с ei вспомогательный глагол принимает форму au.'],

  ['G.A2.09.control.o1.2', 'Fotografia? O ați văzut?', 'Fotografia? Ați văzut-o?', 'order', 'В настоящем времени o стоит перед глаголом. В perfect compus местоимение o со значением «её» присоединяется дефисом к концу причастия văzut.'],
  ['G.A2.09.retention.o2.1', 's-a', 's-au', 'agreement', 'S-a întors означает «он вернулся» или «она вернулась». Друзей несколько, поэтому после сокращённого s- нужна форма au.'],
  ['G.A2.09.practice.o1.writer-tu', 'm-ai', 'mi-ai', 'pronoun', 'В m-ai форма m- передаёт «меня». У a scrie адресат отвечает на вопрос «кому?», поэтому «мне» перед ai принимает форму mi-.'],
  ['G.A2.09.control.o3.scris', 'Mi-ai nu trimis adresa.', 'Nu mi-ai trimis adresa.', 'order', 'Между ai и причастием trimis отрицание не ставят. Nu должно предшествовать и местоимению mi-, и вспомогательному ai.'],

  ['G.A2.10.control.o1.2', 'Voi erau vecini.', 'Voi erați vecini.', 'person', 'Erau описывает, кем были они. Здесь речь о собеседниках, и второе лицо множественного числа в imperfect обозначает окончание -ți.'],
  ['G.A2.10.practice.o2.2', 'În fiecare seară citea.', 'În fiecare seară citeai.', 'person', 'Citea означает «он читал» или «она читала». В русском «ты читал» лицо видно по местоимению, а здесь его передаёт конечное -i в citeai.'],
  ['G.A2.10.retention.o2.1', 'se juca', 'se jucau', 'agreement', 'Se juca описывает игру одного человека. Для нескольких соседей возвратное se сохраняется, а у глагола появляется конечное -u.'],

  ['G.A2.11.control.o1.2', 'Voi o să aștepta.', 'Voi o să așteptați.', 'tense', 'Aștepta — инфинитив, который подходит после veți. В конструкции с o să лицо выражает сам глагол, поэтому для voi нужна форма așteptați.'],
  ['G.A2.11.control.o2.2', 'Voi veți primiți diplomele vineri.', 'Voi veți primi diplomele vineri.', 'tense', 'В veți уже выражено второе лицо множественного числа. Окончание -ți у primiți повторяет этот показатель, а после veți нужен инфинитив primi.'],
  ['G.A2.11.control.a045-voi', 'Vom o trimite', 'O vom trimite', 'order', 'Местоимение o заменяет заявку целиком. В будущем времени оно стоит перед всей группой vom trimite, поэтому разделять эти два слова нельзя.'],

  ['G.A2.12.retention.o1.1', 'rămân', 'rămână', 'form', 'Părinții rămân сообщает, что родители остаются. После vor să речь идёт об их желании, и для третьего лица нужна форма rămână.'],
  ['G.A2.12.practice.o2.2', 'Trebuie să fi aici.', 'Trebuie să fii aici.', 'orthography', 'При обращении на «ты» в форме să fii пишутся два i. Второе i в fii указывает на собеседника.'],
  ['G.A2.12.control.a299', 'Vreau nu să uit cheile', 'Vreau să nu uit cheile', 'order', 'Отрицание относится к самому действию «забыть». Внутри группы с să поставьте nu непосредственно перед uit.'],
  ['G.A2.12.o2.recovery', 'sunteți', 'fiți', 'form', 'Sunteți подходит для сообщения «вы там». После sper ca voi să у глагола a fi особая форма второго лица множественного числа fiți.'],

  ['G.A2.13.control.o1.2', 'Lua biletul!', 'Ia biletul!', 'form', 'Lua — инфинитив, который встречается в запрете nu lua. Для утвердительной команды одному собеседнику у этого глагола есть особая форма ia.'],
  ['G.A2.13.practice.o2.1', 'Nu vino', 'Nu veni', 'form', 'Vino приглашает подойти. При запрете на «ты» после nu используется инфинитив без a, поэтому форма меняется на veni.'],
  ['G.A2.13.control.o2.2', 'Nu oprește-te pe pod!', 'Nu te opri pe pod!', 'order', 'Oprește-te — утвердительная команда. В запрете на «ты» местоимение te ставят сразу после nu, а глагол принимает форму opri.'],
  ['G.A2.13.retention.o3.1', 'Nu uita', 'Nu uitați', 'person', 'Nu uita адресовано одному человеку на «ты». Предупреждение для нескольких пассажиров сохраняет окончание -ți и при отрицании.'],

  ['G.A2.14.control.o1.2', 'Poți să scrieți adresa?', 'Puteți să scrieți adresa?', 'person', 'Poți задаёт обращение на «ты», а scrieți — на «вы». В вежливой просьбе к одному и тому же человеку обе формы должны соответствовать «вы».'],
  ['G.A2.14.retention.o2.1', 'schimba', 'să schimb', 'interference', 'В русском «хотел бы изменить» второй глагол стоит в инфинитиве. В румынском после aș dori действие самого говорящего передаётся сочетанием să с формой schimb.'],
  ['G.A2.14.control.a014-vocativ', 'Domnul', 'Domnule', 'form', 'Domnul называет мужчину, о котором говорят. При прямом обращении без фамилии звательная форма оканчивается на -ule.'],
  ['G.A2.14.control.a101-transfer', 'Dumneavoastră este', 'Dumneavoastră sunteți', 'agreement', 'Este относится к третьему лицу. Даже когда врач один, вежливое dumneavoastră требует второго лица множественного числа sunteți.'],

  ['G.A2.15.control.o1.2', 'Câte lei costă?', 'Câți lei costă?', 'agreement', 'Câte сочетается с женским и средним родом во множественном числе. Леи считают doi lei, поэтому и в вопросе нужна мужская форма câți.'],
  ['G.A2.15.practice.o2.2', 'Cumpăr două sticle apă.', 'Cumpăr două sticle de apă.', 'interference', 'В русском «две бутылки воды» содержимое обозначено родительным падежом. В румынском единицу меры sticle с названием содержимого apă соединяет de.'],
  ['G.A2.15.control.o3.2', 'În cartier sunt puțin farmacii.', 'În cartier sunt puține farmacii.', 'agreement', 'Русское «мало» не меняется. В румынском количество согласуется с существительным, поэтому перед farmacii нужна форма женского рода множественного числа puține.'],
  ['G.A2.15.o2.recovery', 'două litri de', 'doi litri de', 'agreement', 'Числительное относится к литрам. Litru мужского рода, поэтому для двух литров выбирают doi, даже если дальше названо молоко среднего рода.'],

  ['G.A2.16.control.o1.2', 'Am cumpărat nimic la târg.', 'Nu am cumpărat nimic la târg.', 'order', 'Nimic передаёт «ничего», но в полном отрицательном предложении нужен и показатель отрицания при глаголе. Поставьте nu перед am cumpărat.'],
  ['G.A2.16.control.o2.2', 'Cineva îi lipsește o mănușă.', 'Cuiva îi lipsește o mănușă.', 'form', 'Cineva отвечает на «кто?». Здесь нужно сказать, кому не хватает перчатки. На вопрос cui? отвечает cuiva.'],
  ['G.A2.16.practice.o3.2', 'Nu am niciun întrebare.', 'Nu am nicio întrebare.', 'agreement', 'Niciun сочетается с мужским или средним родом единственного числа. У întrebare артикль o, поэтому и отрицательная форма заканчивается на o.'],
  ['G.A2.16.retention.o3.1', 'nu mai', 'încă nu', 'meaning', 'Nu mai означает «уже не» и подразумевает, что прежде билет был готов. Здесь готовности ещё ждут, поэтому нужно încă nu.'],

  ['G.A2.17.control.o2.2', 'Am primit flori de la vecinilor.', 'Am primit flori de la vecini.', 'preposition', 'Vecinilor передаёт «соседям» или «соседей» без предлога. В сочетании «от соседей» источник уже обозначен предлогом de la, после которого нужна форма vecini.'],
  ['G.A2.17.control.o3.2', 'Farmacia este lângă teatrului.', 'Farmacia este lângă teatru.', 'form', 'Teatrului — форма родительного или дательного падежа. После lângă ориентир стоит в винительном падеже, который здесь совпадает с формой teatru.'],
  ['G.A2.17.retention.o3.1', 'școala', 'școlii', 'article', 'Școala называет саму школу. В обороте în fața следующее слово отвечает на вопрос «чего?», поэтому нужна родительная форма școlii.'],
];
