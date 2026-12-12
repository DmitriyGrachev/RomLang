# Раунд 2. Совпадения проверок с теорией (D1, R02)

Сравнение с 7efb3e4 по одинаковым расширенным правилам. Проверены 1849 заданий контроля, отсрочки и резерва. Переписаны 123 задания в 68 главах, включая все 28 из R02. В 81 задании изменился первый ключ. ID, цели, семейства, режимы, виды и настройки оценки сохранены. Новых заданий нет.

Аудит ищет цельные латинские фрагменты от четырёх слов в обоих направлениях. Например, короткая строка таблицы может оказаться внутри длинного ответа. Сравнение учитывает и текст после подстановки ответа в условие или контекст. Строки таблиц проверяются по отдельным ячейкам. Учитываются разделы, углублённые объяснения, примеры, сопоставления, ошибки и исправления, вопросы для самопроверки, словарь, справочные примечания и текст схем. Для целых примеров сохранён дополнительный порог от трёх слов.

## Изменение метрик

В таблице приведены все срабатывания до применения исключений. В обеих последних метриках одно задание может учитываться одновременно. Для всех режимов открытые ключи и прямые инструкции остались на нуле. После применения точечных исключений check:practice показывает violations=0, new=0, theoryCopy=0, examples=0.

| Группа | Изменено заданий | Открытый ключ | Инструкция | Пример или подстановка | Теория |
| --- | ---: | ---: | ---: | ---: | ---: |
| Все проверки | 123 | 0 → 0 | 0 → 0 | 104 → 9 | 130 → 9 |
| Контроль | 92 | 0 → 0 | 0 → 0 | 75 → 5 | 95 → 5 |
| Отсрочка | 25 | 0 → 0 | 0 → 0 | 25 → 4 | 29 → 4 |
| Резерв | 6 | 0 → 0 | 0 → 0 | 4 → 0 | 6 → 0 |
| G.A1.02 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A1.08 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A1.10 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A1.14 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A1.15 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A1.16 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A1.19 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A1.20 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.A1.24 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.A2.04 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.06 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.10 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.11 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.12 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.15 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.16 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.18 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.19 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.20 | 3 | 0 → 0 | 0 → 0 | 3 → 0 | 3 → 0 |
| G.A2.21 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.A2.22 | 2 | 0 → 0 | 0 → 0 | 1 → 0 | 2 → 0 |
| G.A2.26 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.A2.28 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.01 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.02 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.03 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.04 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.05 | 3 | 0 → 0 | 0 → 0 | 1 → 0 | 3 → 0 |
| G.B1.07 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.08 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.09 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.10 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.12 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.13 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B1.14 | 4 | 0 → 0 | 0 → 0 | 2 → 0 | 4 → 0 |
| G.B1.15 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.16 | 2 | 0 → 0 | 0 → 0 | 3 → 1 | 3 → 1 |
| G.B1.18 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.19 | 5 | 0 → 0 | 0 → 0 | 4 → 2 | 5 → 2 |
| G.B1.20 | 2 | 0 → 0 | 0 → 0 | 3 → 1 | 3 → 1 |
| G.B1.21 | 2 | 0 → 0 | 0 → 0 | 2 → 1 | 3 → 1 |
| G.B1.22 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B1.24 | 3 | 0 → 0 | 0 → 0 | 3 → 0 | 3 → 0 |
| G.B1.26 | 3 | 0 → 0 | 0 → 0 | 1 → 0 | 3 → 0 |
| G.B1.27 | 0 | 0 → 0 | 0 → 0 | 1 → 1 | 1 → 1 |
| G.B1.28 | 2 | 0 → 0 | 0 → 0 | 1 → 0 | 2 → 0 |
| G.B2.02 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B2.03 | 4 | 0 → 0 | 0 → 0 | 4 → 0 | 4 → 0 |
| G.B2.04 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.07 | 3 | 0 → 0 | 0 → 0 | 3 → 0 | 3 → 0 |
| G.B2.09 | 5 | 0 → 0 | 0 → 0 | 3 → 0 | 5 → 0 |
| G.B2.11 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.B2.12 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.14 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.15 | 2 | 0 → 0 | 0 → 0 | 2 → 1 | 3 → 1 |
| G.B2.16 | 3 | 0 → 0 | 0 → 0 | 3 → 0 | 3 → 0 |
| G.B2.17 | 1 | 0 → 0 | 0 → 0 | 0 → 0 | 1 → 0 |
| G.B2.19 | 1 | 0 → 0 | 0 → 0 | 2 → 1 | 2 → 1 |
| G.B2.20 | 3 | 0 → 0 | 0 → 0 | 3 → 1 | 4 → 1 |
| G.B2.21 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B2.22 | 5 | 0 → 0 | 0 → 0 | 4 → 0 | 5 → 0 |
| G.B2.23 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.24 | 3 | 0 → 0 | 0 → 0 | 1 → 0 | 3 → 0 |
| G.B2.25 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.26 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B2.27 | 1 | 0 → 0 | 0 → 0 | 1 → 0 | 1 → 0 |
| G.B2.29 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |
| G.B2.30 | 3 | 0 → 0 | 0 → 0 | 2 → 0 | 3 → 0 |
| G.B2.32 | 2 | 0 → 0 | 0 → 0 | 2 → 0 | 2 → 0 |

## Устойчивые выражения

Десять исключений для девяти заданий. Каждый допуск ограничен точным сочетанием ID и фрагмента. Две новые ситуации с уступкой допускают тот же четырёхсловный союзный оборот. В остальных семи заданиях совпала только изучаемая формула, задания оставлены без изменений.

| ID | Фрагмент | Обоснование |
| --- | --- | --- |
| G.B1.16.retention.o3.1 | cu o zi înainte | Устойчивое обозначение предыдущего дня при пересказе. Проверяется замена ieri. |
| G.B1.19.control.o1.2 | în ciuda faptului că | Один из допустимых союзных оборотов уступки. Ситуация с пешей прогулкой новая. |
| G.B1.19.control.o3.2 | în ciuda faptului că | Допустимый переход от именной уступки к придаточному о поздней репетиции. |
| G.B1.20.control.o1.1 | în al doilea rând | Исправляется сам маркер второго довода о бесплатном входе. |
| G.B1.21.control.o1.2 | mi se pare că | Проверяется союз в формуле личного впечатления о фильме. |
| G.B1.27.control.o2.1 | mi se pare că | Исправляется число глагола в формуле личной оценки инструкции. |
| G.B2.15.retention.06 | nu aveți voie să | Проверяется устойчивая формула запрета при вежливом обращении. |
| G.B2.19.retention.02 | în al doilea rând | Изучаемое порядковое числительное входит в маркер второго довода о маршруте поезда. |
| G.B2.20.retention.06 | pe de o parte | Первая половина парной связки задана для сопоставления цены и времени поездки. |
| G.B2.20.retention.06 | pe de altă parte | Восстанавливается вторая половина той же парной связки. |

## Проверка ответов

Через gradeDeepAnswer проверены 201 принятый вариант и по одному ошибочному ответу на каждое из 123 заданий. В открытых заданиях 165 вариантов с удалённой диакритикой получили статус spelling. Для заданий с выбором проверены все варианты. Формат ввода проверен через exercisePresentation для 59 фрагментов и 6 резервных заданий. Во всех этих случаях поле короткое.

Прошли npm test (1049), test:local (12), tsc --noEmit, сборка, все 10 команд check:* и audit:practice --compare. Линтер сообщил о семи предупреждениях в неизменённых файлах. Валидатор пояснений показал 14 улучшений, ухудшений нет. Индекс языка после генерации не изменился. Тест истории использует прежние первые ответы при генерации входных событий, хеши воспроизведения сохранены.

Снимок помощи в практике остался прежним. Из 1837 заданий 224 без панели помощи, 528 с авторскими материалами. SHA-256 — 3c0f84e5fa71fb8efabee2b7071b726ce7366fdbf5c6eaaf81c466ee25fe42b7.

## Изменённые задания

Слева от стрелки приведено совпадение до правки, справа — новая ситуация или рамка задания. В последнем столбце перечислены все принимаемые варианты в порядке ключа.

### A1

| ID | Было → стало | Ключи |
| --- | --- | --- |
| G.A1.02.control.04 | am treizeci de ani → На встрече Ирина говорит «Am douăzeci și patru de ani». Выберите её возраст. | douăzeci și patru |
| G.A1.08.control.06 | aceste cărți acele cărți → На столе рядом с вами лежат две ручки, а у окна ещё две. Как указать на те, что под рукой? | aceste pixuri |
| G.A1.10.control.grup-la-parter | cheia de la recepție → Sunteți la etaj. Voi ___ la parter. La restaurant noi ___ meniul. | coborâți, cerem / coborâți,cerem / coborâți / cerem / coborâți/cerem / coborâți cerem / coborâți; cerem / coborâți;cerem |
| G.A1.14.retention.03 | la final la hotel → Маршрут «Întâi la gară, apoi la muzeu, la final la parc». Поездку на вокзал отменили. Запишите только слова, называющие оставшиеся пункты, без предлогов, по порядку через пробел. | muzeu parc |
| G.A1.15.control.05 | 3 pâini 4 lei 12 lei → В чеке «5 mere × 2 lei = 10 lei». Сколько яблок купили? Запишите только слово, обозначающее количество. | cinci |
| G.A1.16.control.05 | șapte și un sfert → В афише «marți, 10:15». Запишите только фрагмент с днём и временем словами в порядке день, предлог la, час и минуты через și. Используйте разговорную модель без ora. | marți la zece și un sfert / marți la zece și cincisprezece / marți, la zece și un sfert / marți, la zece și cincisprezece / marți la zece și cincisprezece minute / marți, la zece și cincisprezece minute |
| G.A1.19.o2.recovery | vrea să fie acolo → Поставь a fi после să. Mara speră să ___ medic. | fie |
| G.A1.20.retention.01 | noi o să venim → Виктор обещает «Eu o să aduc sucul». Теперь он и брат обещают это вместе. Начните с noi и сохраните остальные слова, изменив форму глагола. | Noi o să aducem sucul |
| G.A1.20.retention.lectura-aplicata | noi o să venim → Noi o să ___ cina. | facem |
| G.A1.24.control.04 | mâine o să vin → «Ieri am lucrat de acasă. Duminică o să vin la birou». Выберите глагольную группу, которая передаёт будущий план. | o să vin |
### A2

| ID | Было → стало | Ключи |
| --- | --- | --- |
| G.A2.04.control.o3.2 | o întreb pe vecină → ___ invit pe Maria. | O invit pe Maria. |
| G.A2.06.control.o2.2 | calculatorul este al tău → Rucsacul este ___ tău. | Rucsacul este al tău. |
| G.A2.10.control.o1.1 | noi aveam mult timp → Noi «avea» o bucătărie mică. | Noi aveam o bucătărie mică. |
| G.A2.11.control.o3.1 | noi avem să discutăm → Noi «am să» pregătim prânzul. | Noi avem să pregătim prânzul. |
| G.A2.12.control.o3.1 | vă rog să nu fumați → Vă rog să «deschideți» fereastra. | Vă rog să nu deschideți fereastra. |
| G.A2.15.control.o2.2 | un litru de lapte → Cumpără un kilogram ___ orez. | Cumpără un kilogram de orez. |
| G.A2.16.control.o1.1 | nimeni nu a răspuns → Nimeni «a» deschis ușa. | Nimeni nu a deschis ușa. / Nimeni n-a deschis ușa. |
| G.A2.18.control.o2.2 | mă întâlnesc cu vecina → Vorbesc ___ directorul. | Vorbesc cu directorul. |
| G.A2.19.control.o2.2 | camera pe care o aleg → Geanta pe care ___ cumpăr este scumpă. | Geanta pe care o cumpăr este scumpă. |
| G.A2.20.control.o2.1 | întreb că mai sunt bilete → Întreb «că» funcționează liftul. | Întreb dacă funcționează liftul. / Întreb de funcționează liftul. |
| G.A2.20.control.o2.2 | dacă termini devreme vino → ___ găsești cheia, sună-mă. | Dacă găsești cheia, sună-mă. / În cazul în care găsești cheia, sună-mă. |
| G.A2.20.control.o3.1 | nu vin ca să am o programare → Rămân acasă «ca să» am febră. | Rămân acasă pentru că am febră. / Rămân acasă fiindcă am febră. / Rămân acasă deoarece am febră. / Rămân acasă întrucât am febră. |
| G.A2.21.control.o1.2 | înainte de a pleca → ___ am citit meniul. | Înainte de a comanda am citit meniul. / Înainte de a comanda, am citit meniul. / Înainte să comand am citit meniul. / Înainte să comand, am citit meniul. / Înaintea comenzii am citit meniul. / Înaintea comenzii, am citit meniul. / Înainte de comandă am citit meniul. / Înainte de comandă, am citit meniul. |
| G.A2.22.control.o2.1 | foarte frumos îmi place mult → Supa este «la foarte» gustoasă. | Supa este foarte gustoasă. / Supa este tare gustoasă. |
| G.A2.22.control.o2.2 | prea puțin timp nu terminăm → Cafeaua este ___ fierbinte, nu pot să o beau. | Cafeaua este prea fierbinte, nu pot să o beau. |
| G.A2.26.control.o1.1 | aș dori să schimb → Aș dori să «anulați» comanda. | Aș dori să anulez comanda. |
| G.A2.26.control.o3.2 | vă rog să confirmați → Vă rog ___ celălalt zbor. | Vă rog să verificați celălalt zbor. |
| G.A2.28.control.o3.1 | vă rog să confirmați → Vă rog să «completezi» formularul. | Vă rog să completați formularul. |
| G.A2.28.retention.o3.1 | vă rog să trimiteți → Vă rog ___ numărul comenzii. | să verificați |
### B1

| ID | Было → стало | Ключи |
| --- | --- | --- |
| G.B1.01.control.o1.1 | a ploua când am ajuns la gară → Copilul «a dormi» când s-a întors tata. | Copilul dormea când s-a întors tata. |
| G.B1.01.retention.o3.1 | am început un curs → Apoi ___ să scriu un roman. | am început |
| G.B1.02.control.o3.1 | eu am cumpărat biletele → Eu am pus masa. «Între de timp», Irina tăia pâinea. | Eu am pus masa. Între timp, Irina tăia pâinea. |
| G.B1.03.retention.o1.1 | intrarea unei clădiri vechi → Acoperișul unei ___ vechi este roșu. | școli |
| G.B1.04.control.o3.1 | cel mai simplu plan → Acesta este «cea» mai lung pod. | Acesta este cel mai lung pod. |
| G.B1.04.retention.o3.1 | cei mai apropiați vecini → Aceștia sunt ___ mai înalți elevi. | cei |
| G.B1.05.control.o2.1 | ajutorul de care am nevoie → Documentul «la care» am nevoie este pe masă. | Documentul de care am nevoie este pe masă. |
| G.B1.05.control.o3.1 | îi răspund este aici → Profesoara «căruia» îi scriu locuiește la Iași. | Profesoara căreia îi scriu locuiește la Iași. |
| G.B1.05.control.o3.2 | ne întâlnim este la etaj → Hotelul ___ ne-am cazat este lângă mare. | Hotelul unde ne-am cazat este lângă mare. / Hotelul în care ne-am cazat este lângă mare. / Hotelul la care ne-am cazat este lângă mare. |
| G.B1.07.retention.o2.1 | le aleg copiilor locurile → Ei ___ pregătesc copiilor micul dejun. | le |
| G.B1.08.control.o2.2 | pot să îl trimit → Contractul? Pot ___ semnez. | Contractul? Pot să îl semnez. / Contractul? Pot să-l semnez. |
| G.B1.09.control.o3.2 | aș vrea să întreb → ___ să comand un taxi. | Aș vrea să comand un taxi. / Aș dori să comand un taxi. / Eu aș vrea să comand un taxi. / Eu aș dori să comand un taxi. |
| G.B1.10.control.o1.1 | dacă este liberă camera o aleg → Dacă biletul «sunt» valabil, îl folosesc. | Dacă biletul este valabil, îl folosesc. / Dacă biletul e valabil, îl folosesc. |
| G.B1.12.retention.o2.1 | aici se merge pe jos → În această bibliotecă se ___ în liniște. | citește |
| G.B1.13.control.o3.2 | e ușor de folosit → Imprimanta e greu ___. | Imprimanta e greu de folosit. / Imprimanta e greu de utilizat. |
| G.B1.14.control.o2.1 | în timp ce ana deschidea aplicația → В записи «Traversând strada, a început ploaia» улицу переходил Vlad. Замените начальный оборот частью с în timp ce. Поставьте имя перед глаголом a traversa в imperfect. Запишите только замену без запятой. | În timp ce Vlad traversa strada |
| G.B1.14.control.o3.1 | fiind frig am intrat → Am rămas acasă «ca să» eram bolnav. | Am rămas acasă pentru că eram bolnav. / Am rămas acasă fiindcă eram bolnav. / Am rămas acasă deoarece eram bolnav. / Am rămas acasă întrucât eram bolnav. / Am rămas acasă dat fiind că eram bolnav. |
| G.B1.14.o2.recovery | am văzut-o pe ana → Разверните «Urcând scările, am auzit muzică» во временную часть от первого лица с a urca в imperfect. În timp ce ___ scările, am auzit muzică. | urcam / eu urcam |
| G.B1.14.retention.lectura-aplicata | în timp ce eu citeam → În timp ce ___ vasele, am spart un pahar. | spălam / eu spălam |
| G.B1.15.control.o1.2 | vreau să aflu dacă mai sunt locuri → Vreau să aflu ___ micul dejun este inclus. | Vreau să aflu dacă micul dejun este inclus. / Vreau să aflu de micul dejun este inclus. |
| G.B1.15.control.o2.2 | pe cine ai invitat → Nu am înțeles ___ ai întâlnit în parc. | Nu am înțeles pe cine ai întâlnit în parc. / N-am înțeles pe cine ai întâlnit în parc. |
| G.B1.16.control.o3.1 | a spus că pleacă → Marți Elena a spus că predă raportul «azi». | Marți Elena a spus că predă raportul în ziua aceea. / Marți Elena a spus că predă raportul în acea zi. / Marți Elena a spus că predă raportul în aceeași zi. / Marți Elena a spus că predă raportul în ziua respectivă. |
| G.B1.16.control.o3.2 | spune că aici lucrează → Pavel explică faptul că ___ se antrenează. | Pavel explică faptul că aici se antrenează. |
| G.B1.18.control.o2.1 | verific pentru a evita greșelile → Economisesc pentru a «cumpărăm» o bicicletă. | Economisesc pentru a cumpăra o bicicletă. |
| G.B1.18.control.o3.1 | textul era atât de clar → Muzica era atât de tare, «ca să» au vibrat geamurile. | Muzica era atât de tare, încât au vibrat geamurile. / Muzica era atât de tare, că au vibrat geamurile. |
| G.B1.19.control.o1.2 | deși camera este mică este comodă → ___ drumul este lung, mergem pe jos. | Deși drumul este lung, mergem pe jos. / Cu toate că drumul este lung, mergem pe jos. / Chiar dacă drumul este lung, mergem pe jos. / În ciuda faptului că drumul este lung, mergem pe jos. / Măcar că drumul este lung, mergem pe jos. / Chiar și dacă drumul este lung, mergem pe jos. |
| G.B1.19.control.o2.1 | trenul este rapid în schimb autobuzul este ieftin → Apartamentul este spațios. «De aceea», casa costă mai puțin. | Apartamentul este spațios. În schimb, casa costă mai puțin. / Apartamentul este spațios. Pe de altă parte, casa costă mai puțin. |
| G.B1.19.control.o3.2 | cu toate că eram obosit am răspuns → ___ era deja târziu, am continuat repetiția. | Deși era deja târziu, am continuat repetiția. / Cu toate că era deja târziu, am continuat repetiția. / Chiar dacă era deja târziu, am continuat repetiția. / În ciuda faptului că era deja târziu, am continuat repetiția. / Măcar că era deja târziu, am continuat repetiția. / Chiar și dacă era deja târziu, am continuat repetiția. |
| G.B1.19.o2.recovery | chiar dacă ar ploua am pleca → Укажи гипотетическую уступку «даже если». ___ ar ninge, am merge la concert. | Chiar dacă / Chiar și dacă |
| G.B1.19.retention.lectura-aplicata | avem loc cu toții → ___ biletele sunt scumpe, sala este plină. | Deși |
| G.B1.20.control.o2.1 | aceștia descriu aceeași problemă → Am cumpărat două dicționare. «Aceștia» conțin exemple. | Am cumpărat două dicționare. Acestea conțin exemple. |
| G.B1.20.control.o2.2 | acesta are trei etape → Am găsit o cheie. ___ deschide garajul. | Am găsit o cheie. Aceasta deschide garajul. |
| G.B1.21.control.o1.1 | nu sunt de acord → Nu suntem de acord «despre» această decizie. | Nu suntem de acord cu această decizie. |
| G.B1.21.control.o3.1 | sunt de acord cu scopul → Suntem de acord cu data, «pentru că» nu cu locul întâlnirii. | Suntem de acord cu data, dar nu cu locul întâlnirii. / Suntem de acord cu data, însă nu cu locul întâlnirii. |
| G.B1.22.control.o2.1 | v-aș ruga să precizați ora → «Te-aș ruga» să trimiteți devizul. | V-aș ruga să trimiteți devizul. |
| G.B1.22.control.o2.2 | ați putea trimite lista completă → ___ prelungi abonamentul? | Ați putea prelungi abonamentul? |
| G.B1.24.control.o1.2 | trebuie să dăm un răspuns → Trebuie ___ un sfat vecinei. | Trebuie să dăm un sfat vecinei. / Trebuie să oferim un sfat vecinei. / Trebuie să îi dăm un sfat vecinei. / Trebuie să-i dăm un sfat vecinei. / Trebuie să îi oferim un sfat vecinei. / Trebuie să-i oferim un sfat vecinei. |
| G.B1.24.control.o3.1 | luăm parte la discuție → Noi «facem parte» la concurs. | Noi luăm parte la concurs. / Noi participăm la concurs. |
| G.B1.24.retention.lectura-aplicata | fac parte din comisie → Cei doi violoniști fac parte ___ orchestră. | din |
| G.B1.26.control.o2.2 | este util pentru a → Folosim aplicația pentru a ___ chitanțele. | Folosim aplicația pentru a păstra chitanțele. |
| G.B1.26.control.o3.1 | el spune că este → Mara crede că e «sigur» ca avionul să întârzie. | Mara crede că e posibil ca avionul să întârzie. |
| G.B1.26.retention.o3.1 | este doar o propunere → Expertul a prezentat noua dată ca pe o ___. | propunere |
| G.B1.28.control.o2.1 | am întrebat ca să → Am recitit mesajul ca să «înțelege» cererea. | Am recitit mesajul ca să înțeleg cererea. |
| G.B1.28.retention.o2.1 | ar trebui să confirmăm → Ar trebui să ___ traseul. | schimbăm |
### B2

| ID | Было → стало | Ключи |
| --- | --- | --- |
| G.B2.02.control.01 | ar fi putut verifica → Ea ___ anunța echipa. | ar fi putut |
| G.B2.02.control.05 | ați fi găsit intrarea → Cu o lanternă, voi ___ poteca. | ați fi găsit |
| G.B2.03.control.01 | să fi plecat deja → Este posibil ca pachetul ___ deja. | să fi ajuns |
| G.B2.03.control.03 | să nu fi văzut → E posibil ca invitații ___ adresa. | să nu fi găsit |
| G.B2.03.control.05 | a cerut să verificăm → Antrenorul ne-a cerut ___ repetăm exercițiul. | să |
| G.B2.03.control.07 | e posibil ca noi → Este posibil ca redactorii ___ greșit titlul. | să fi interpretat |
| G.B2.04.control.06 | ea a deschis ușa → Lia «închide» cartea. | a închis |
| G.B2.07.control.05 | nu ni le trimiteți → ___ înainte de luni! | Nu ni le înapoiați |
| G.B2.07.control.11 | poți să mi-o arăți → Poți să mi-o trimiți? | Puteți să mi-o trimiteți? / Ați putea să mi-o trimiteți? |
| G.B2.07.o3.recovery | să mi le dați → Попроси вежливо прислать тебе фотографии. Замени mie и fotografiile клитиками и поставь a trimite в conjunctiv. Vă rog ___ prin e-mail. | să mi le trimiteți |
| G.B2.09.control.04 | persoana căreia i-am dat cheia → Pianista «căruia» i-am oferit rolul a acceptat. | căreia |
| G.B2.09.control.05 | voluntarii cărora le-am mulțumit → Studenții ___ le-am împrumutat cărțile s-au întors. | cărora |
| G.B2.09.control.09 | al a ai ale → Pictorița ___ tablouri le admirăm locuiește la Oradea. | ale cărei |
| G.B2.09.o2.recovery | autoarea căreia i-am scris → Укажи адресата женского рода формой care в дательном падеже. Medicul a sunat-o pe pacienta ___ i-a prescris tratamentul. | căreia |
| G.B2.09.retention.05 | al a ai ale → Muzicienii ___ dirijor a plecat caută un înlocuitor. | al căror |
| G.B2.11.control.10 | citind afișul s-a deschis ușa → Пассажир ждал поезд. К какому подлежащему ошибочно отнесено действие a aștepta в записи «Așteptând trenul, a sosit autobuzul»? | autobuzul |
| G.B2.12.control.06 | au trimis un ghid ca noi → Au deschis fereastra ca noi «să vedeți» grădina. | să vedem |
| G.B2.14.control.06 | ca noi să verificăm → Directorul a insistat ca noi «să trimiteți» invitațiile. | să trimitem |
| G.B2.15.control.10 | nu este necesar să → Анкету можно сдать и завтра. Как сказать посетителю, что заполнять её сегодня необязательно? | Nu e obligatoriu să completați formularul azi. |
| G.B2.15.retention.03 | este recomandabil să păstrați copia → Este recomandabil ___ adresa. | să verificați |
| G.B2.16.control.01 | planurile au fost revizuite → Orarele au fost ___. | revizuite |
| G.B2.16.control.03 | rezultatele vor fi comunicate → Cele două săli vor fi ___. | deschise |
| G.B2.16.retention.04 | nu au fost acceptate → Cele două colete ___. | nu au fost trimise / n-au fost trimise |
| G.B2.17.control.10 | decizia a fost publicată → В предложении «Traducerea a fost tipărită ieri» определите значение слова traducerea. | rezultat |
| G.B2.19.control.06 | din punctul meu de vedere → Din «punct nostru» de vedere, taxa este prea mare. | punctul nostru |
| G.B2.20.control.01 | sunt de acord cu → Suntem de acord ___ propunerea colegei. | cu |
| G.B2.20.retention.01 | aveți dreptate în privința termenului → Aveți dreptate ___ prețului biletului. | în privința / în problema / în chestiunea |
| G.B2.20.retention.05 | sunt de acord cu → Suntem de acord cu redactorul doar ___ titlului. | în privința / în problema / în chestiunea |
| G.B2.21.retention.03 | îți scriu ție nu colegului → Îți încredințez ___ cheia, nu fratelui. | ție |
| G.B2.21.retention.04 | vă scriu dumneavoastră nu firmei → Vă ofer ___ postul, nu asistentului. | dumneavoastră |
| G.B2.22.control.05 | ar trebui să discutăm → Poate ___ să amânăm întâlnirea. | ar trebui |
| G.B2.22.control.06 | vă rog să clarificați → Vă rog «să precizezi» data livrării. | să precizați |
| G.B2.22.control.07 | nu vreau să presupun → Nu vreau ___ că totul este gata. | să spun |
| G.B2.22.control.09 | vreți să spuneți că → Коллега предложил другой зал. Как проверить содержание его предложения, не приписывая ему мотив? | Vreți să mutăm ședința în sala mare? |
| G.B2.22.retention.05 | vă referiți la costul transportului → Vă referiți ___ data examenului? | la |
| G.B2.23.control.02 | vă rog să precizezi criteriul → V-aș ruga «să precizezi» termenul de depunere. | să precizați |
| G.B2.24.control.02 | vă rog să îmi → V-aș ruga «să îmi confirmi» primirea mesajului. | să îmi confirmați / să-mi confirmați |
| G.B2.24.control.08 | închei mesajul cu stima tu → Redactorul încheie scrisoarea «cu stima ta». | cu stimă |
| G.B2.24.o2.recovery | vă rog să îmi → Вежливо попроси сообщить номер заявки. Поставь a comunica в нужную форму. V-aș ruga să îmi ___ numărul cererii. | comunicați |
| G.B2.25.control.02 | dacă lipsesc datele limităm concluzia → «Deci» eșantionul este mic, limităm concluziile. | Dacă / În cazul în care |
| G.B2.26.control.08 | din cele două texte → Din rapoarte nu «rezultăm» nicio concluzie clară. | rezultă |
| G.B2.26.retention.01 | pe baza ambelor texte → ___, putem compara criteriile de selecție. | Pe baza ambelor recenzii / Pe baza celor două recenzii / Pornind de la ambele recenzii / Pornind de la cele două recenzii / În baza ambelor recenzii / În baza celor două recenzii |
| G.B2.27.control.06 | se preface că știe → Cântăreața «se preface că» a scris piesa. | pretinde că |
| G.B2.29.control.05 | am făcut o propunere → Ea a ___ o propunere interesantă. | făcut |
| G.B2.29.control.10 | am ținut cont de → Organizatorii au ținut cont ___ vreme. | de |
| G.B2.30.control.07 | perioadă din doi ani diferiți → Comparăm distanțele parcurse în ___ perioadă. | aceeași |
| G.B2.30.control.09 | a scăzut cu trei minute → Prețul a scăzut ___ cinci lei. | cu |
| G.B2.30.retention.05 | de la douăsprezece la optsprezece → Numărul participanților a crescut ___ patruzeci la șaizeci. | de la |
| G.B2.32.control.10 | autoarea ale cărei rezultate → Arhitecta ___ proiecte le admirăm locuiește la Cluj. | ale cărei |
| G.B2.32.retention.01 | este posibil să fi omis o etapă → Este posibil ca cititorul ___ un capitol. | să fi omis / să fi sărit peste |
