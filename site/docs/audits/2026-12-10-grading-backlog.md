# Пропуски в принятых ответах (собрано при ревью Θ3, 10.12.2026)

При переписывании глав Θ3 поля `answers` не менялись: изменение принятых ответов меняет оценку и требует повышения `GRADING_RULES` (AGENTS.md). Ниже — правильные варианты, которые сейчас засчитываются как ошибка. Разборы в главах уже не называют их неверными. Исправлять одним пакетом с повышением `GRADING_RULES` и тестом на воспроизведение старых событий.

## G.A2.19 (относительные местоимения)

- `în care` вместо `unde` (место) — грамматично во всех: `practice.o3.1` (orașul în care locuiesc), `practice.o3.2` (cafeneaua în care ne întâlnim), `practice.o3.3` (școala în care învăț, правка — целое предложение), `control.o3.1` (parcul în care alergăm, правка), `control.o3.2` (biroul în care lucrează Ana), `retention.o3.1` (hotelul în care stăm). ✅ Применено.
- Аудирование: `questions.0` — `prima`, `prima cameră`; `questions.1` — `un recepționer`, `recepționer`, `recepționerul hotelului`; `questions.3` — `balcon`, `balconul camerei`; `transferQuestions.3` — `liniștit`, `loc liniștit`. ✅ Применено.

## G.B1.19 (уступка)

- `în ciuda faptului că` и `măcar că` (разг.) — в `practice.o1.1`, `practice.o1.3`, `practice.o3.3`, `control.o1.2`, `control.o3.2`. ✅ Применено.
- `și totuși`, `cu toate astea` (разг.) — `practice.o2.1`, `practice.o2.3`, `control.o2.2`. ✅ Применено.
- `chiar și dacă` — `control.o1.1`, `retention.o1.1`. ✅ Применено.
- `pe de altă parte` — `control.o2.1`, `retention.o2.1`. ✅ Применено.
- **Ошибка в ключе:** аудирование `transferQuestions[3]` принимает «nu îl consideră acord», а `absența` женского рода → должно быть «nu o consideră acord». ✅ Применено.
- Пример `încă nu știm vremea` — калька; естественнее `încă nu știm cum va fi vremea`. Связан с `practice.o1.2` (рамка задания и ответы) — менять вместе. ✅ Применено.

## G.B2.25 (эссе)

- `practice.01`: `Mai întâi`, `Pentru început`. ✅ Применено.
- `practice.02`, `practice.10`: `De asemenea`, `Pe lângă aceasta`, `Totodată`, `Mai mult`. ✅ Применено.
- `practice.03`, `practice.11`: `Cu toate acestea`, `Însă`. ✅ Применено. ⏭ `Însă` потребовало бы убрать данную сразу за пропуском запятую.
- `practice.04`: `Așadar`, `În consecință`, `Deci`. ✅ Применено.
- `practice.05`, `practice.13`: `De pildă`, `Spre exemplu`, `Bunăoară` (глава сама их учит). ✅ Применено.
- `practice.06`, `practice.14`: `În final`, `În încheiere`. ✅ Применено.
- `control.01`: `Doar`. `control.02`: `Când`, `În cazul în care`. `control.03`, `retention.05`: `spre exemplu`. `control.05`: `nu demonstrează`, `nu confirmă`. `control.11`: `e urmat`. ✅ Применено. ⏭ `Când` вводит время, а здесь отрабатывается условие.

## Задания с неудачной формулировкой (поле `prompt`, менять осторожно)

- `G.A1.08.retention.lectura-aplicata`: «несколько папок» при слове caiet → «тетрадей». ✅ Применено.
- `G.A1.07.retention.01`: «Описывают стол, не его владелицу Ana…» — странная рамка без контекста. ✅ Применено.
- `G.A1.08` аудирование: разборы-заглушки («Просьба дана прямо.», «Ghidul acesta.»), вопрос «О каком городе этот ближайший гид?». ✅ Применено.
- `G.B2.25.retention.04`: в `context` нет точки («…раньше пунктуации Речь о…»). ✅ Применено.

## G.A1.04 / G.B1.03

- `G.A1.04.control.06` («ответ двумя словами»): добавить `două, doi`, `două și doi`. ✅ Применено.
- `G.B1.03.practice.o2.1` («Я ответил преподавательнице»): `unei profesoare` тоже верно (в задании не сказано, что преподавательница известна). ✅ Применено.
- `G.B1.03` аудирование «Кому отправлены документы?»: `documentele coordonatoarei`, `I-am trimis documentele coordonatoarei`. Перенос «Что попросили у владелицы?»: `o copie`, `copie`, `copia planului`. ✅ Применено. ⏭ Отдельное `documentele coordonatoarei` можно понять как «документы координатора», без указания адресата.

## G.B2.21 / G.B2.28 / G.B2.29

- **`G.B2.21.practice.04`, `practice.12`: единственный принятый ответ `Stimate domn` ненормативен — обязательно добавить `Stimate domnule`.** Пример и ловушка с «Stimate domn, vă mulțumesc.» — заменить на «Stimate domnule, …» вместе с этим пакетом. ✅ Применено. ⏭ Сохранены `Stimate domn` и примеры с ним: [DOOM3 фиксирует это обращение](https://doom.lingv.ro/indrumari). Добавлено `Stimate domnule`.
- `G.B2.29.practice.01`, `practice.09`: `adoptăm` (глава сама называет a adopta o decizie). `retention.01`: `Asigurăm`. Необязательно: `practice.02` `adresez`; `G.B2.21.practice.06` `Vă rugăm`; `control.09` `Dumneavoastră ați primit invitația?`. ✅ Применено.

## G.B2.10 / G.B2.16 / G.B2.17

- **`G.B2.17.practice.07`: `Hotărârea`** (глава сама называет hotărâre синонимом decizie) — самый заметный пропуск. ✅ Применено.
- `G.B2.16.practice.06`: `de` (Scrisorile au fost trimise de secretară). `practice.04` `sunt depuse`, `control.05` `sunt rezervate` — верный пассив с a fi (подсказка просит se; низкий приоритет). ✅ В practice.06 добавлено `de`. В practice.04 и control.05 условие теперь требует пассив с `se`. Формы с `a fi` подходят в общей речи и выходят за рамки этих заданий.
- `G.B2.10.practice.14`: `cu regulile` (Conform cu regulile верно) — принять или вписать запрет в `prompt`. Низкий приоритет: `retention.04` `unei întrebări`, `retention.06` `directoarei noi`. ✅ Применено.
- Формулировки: `G.B2.17.retention.07` «безличного заголовка» → «номинального»; `G.B2.17.control.nominalizare-cereri` — условие по-румынски, остальные по-русски. ✅ Применено.

## G.B2.01 / G.B2.07 / G.B2.08

- **G.B2.08: порядок «существительное + указательное», который глава сама учит, не принимается:** `practice.03` `studentului acestuia`, `practice.04` `studentei acesteia`, `practice.05` `oamenilor acestora`, `control.06` `colegelor acestora`, `retention.02` `persoanei acesteia`; и с прилагательным после: `practice.06` `directoarei noi`, `control.05` `directorului nou`, `retention.05` `profesorului nou`. Либо принять оба порядка, либо указать порядок в `context` (как в `retention.01`). ✅ Применено.
- G.B2.08: двусмысленность генитив/датив в «I-am trimis lista lui Andrei», «Am transmis mesajul unei vecine» (`control.08`), «I-am dat răspunsul acestei persoane» (`retention.02`), practice 07, 08, 15, 16, 20 — при правке `prompt` переставить адресата вперёд («I-am trimis lui Andrei lista»). ✅ Применено.
- `G.B2.07.control.11`: `Ați putea să mi-o arătați?` — тоже верно. ✅ Применено.
- G.B2.01: время в `context` не названо, а принимается только mai-mult-ca-perfect: `practice.01` (`a plecat deja`), `practice.08` (`a plătit deja`), `retention.01` (`locuiau`), `retention.02` (`ai făcut`), `retention.03` (`nu am știut`), `retention.04` (`ați închis`). Либо добавить «в mai-mult-ca-perfect» в `context`, либо расширить ответы. Пример `Înainte de mutare, ei locuiseră la Brașov` (examples, `retention.01`) — естественнее `locuiau`; заменить вместе с этим пакетом. ✅ Применено. ⏭ `locuiau` подходит для фонового описания, а в упражнении и примере сохраняется учебная форма предшествования `locuiseră`. Время уточнено в контексте.
- Формулировки: контексты без точки между переводом и инструкцией (G.B2.07 control.01/06, retention.01/05; G.B2.08 retention.02/04); `G.B2.08.control.09` начинается со строчной «i-am»; `G.B2.07.control.10` «отдать этот предмет вам» → «мне». ✅ Применено.

## Третья партия: A2.01/04/10/12/26/28, B1.01/06/10/11/23/28

### G.A2.04
- `practice.o2.2`, `control.o2.2`: при выборе из известной группы возможны «Pe cine îl aștepți?», «Pe cine îl cauți aici?» — ключи покрывают только нейтральные вопросы. ✅ Применено.
### G.A2.10
- `control.o3.2`, `retention.o3.1`: рамки допускают «Dormeam când a izbucnit furtuna.», «Mă îndreptam spre casă când l-am văzut.» — назвать глагол (a începe / a merge) в задании. ✅ Применено.
### G.A2.12
- `practice.o1.1`, `retention.o1.1`, `practice.o3.1`: без указания глагола возможны `ies`, `stea` («остаться»), `nu ajung târziu`. ✅ Применено.
- `retention.o3.1`: «ошибся в номере» допускает «nu noteze greșit» — указать `a greși`. ✅ Применено.
### G.A2.01
- `retention.o3.1`: «коллеге» допускает `colegului`. Аудирование `transferQuestions[0]`: допустимо `bibliotecară` без артикля. ✅ Применено.
### G.A2.26
- `practice.o1.3`: «Putem să modificăm ora?»; `retention.o1.1`: «să alegem»; `practice.o2.3`: «Mâine o să plec mai devreme.» / «Mâine am să plec mai devreme.»; `control.o2.2`: «Acum camera nu e liberă.»; аудирование `questions[0]`: «o singură persoană»; `transferQuestions[3]`: «una mai liniștită». ✅ Применено.
### G.A2.28
- `retention.o1.1`: «Trimit documentele colegei.» двусмысленно (кому/чьи) — рамка без «Îi». ✅ Применено.
- Аудирование `questions[1]`: вопрос описывает просьбу, а в записи — вопрос о возможности отправить копию. `transferQuestions[3]`: нет точного «dacă trebuie să aduc toate materialele din prima zi». ✅ Применено.
- Аудирование: «fotografia telefonului» двусмысленно → «o fotografie făcută cu telefonul». ✅ Применено.
### G.B1.01
- `practice.o2.3`, `control.o2.1`, `control.o3.2`: принять `mergeam`, `locuiam`, `am citit` или уточнить ракурс; `practice.o3.2`: также `am hotărât`. ✅ Применено.
- `retention.o1.1`: русская формулировка «Мы уже ждали, когда открылась дверь» точнее. ✅ Применено.
### G.B1.06
- Аудирование `questions[3]`: говорящий хотел пригласить Ирину, а вопрос «Кому предложили…» подразумевает состоявшееся. `transferQuestions[3]`: также «după eticheta scrisă de mână». ✅ Применено.
### G.B1.10
- `practice.o1.1`, `practice.o1.2`, `control.o1.2`: явное будущее (`voi avea`/`o să am`, `va ploua`/`o să plouă`, `vom primi`/`o să primim`); `control.o1.1`: краткое `e` наряду с `este`. ✅ В practice.o1.1, practice.o1.2 и control.o1.2 условие теперь требует настоящее время в части с `dacă`. В control.o1.1 добавлено краткое `e`.
### G.B1.11
- `practice.o1.1`, `control.o1.1`: «проверен» допускает `controlat` / «Documentele sunt controlate.» ✅ Применено.
- `control.o1.2`: «Комната убрана» допускает «Camera este aranjată.» — уточнить уборку/чистку. ✅ Применено.
- `practice.o2.2`, `retention.o2.1`: «Raportul o să fie verificat mâine.» ✅ Применено.
### G.B1.23
- `practice.o1.1–2`: `Controlul`, «Trebuie să controlez documentele.» — указать `a verifica`. ✅ Применено.
- `control.o1.2`, `retention.o1.1`: «Înregistrarea la curs începe luni.», `mă înregistrez`. ✅ Применено.
- `practice.o2.1–2`, `retention.o2.1`: «organizator al întâlnirii», «Ea este organizatoare a cursului.»; «переводчица» → также `interpretă`. ✅ Применено. ⏭ `interpretă` означает устную переводчицу, а в упражнении речь о профессии в общем смысле.
- `practice.o3.2`, `control.o3.2`: «Vreau să vă înștiințez despre schimbare.», «Trebuie să clarificăm diferența.» ✅ Применено. ⏭ `înștiințez` принадлежит другой семье слов. Это упражнение задаёт `a informa` и проверяет форму этой семьи.
### G.B1.28
- `practice.o1.1`: добавить «уже» в русскую формулировку (фон). ✅ Применено.
- `practice.o2.2`, `control.o2.2`: также `astfel că`, `de aceea`. ✅ Применено.
- `practice.o2.3`, `control.o3.1`: «Am putea să schimbăm ordinea etapelor.», «Puteți să precizați ce etapă vă interesează?» ✅ Применено.
- `control.o3.2`: также «După câte știu», «Din ce știu». ✅ Применено.

### Из лингвистического ревью третьей партии

- `G.A2.04.practice.o3.2`: также `O ascult pe profesoara` (глава говорит, что артикль обычно опускается, а не запрещён). ⏭ Пропущено. С определённым артиклем здесь понадобилось бы уточнение к профессии, например `pe profesoara mea`. В данной рамке `pe profesoară`.
- `G.A2.10.control.o2.2` (`Vara ___ în grădină`, ключ `lucrați`): настоящее и imperfect различаются только русским «работали» — проверить формулировку. ✅ Применено.
- `G.A2.01` аудирование, `transferQuestions` «Для кого рассказчик ищет роман?»: принятый `pentru sora lui` — неверно («для его сестры»); убрать, добавить `pentru sora`. Словарь главы: `"ro": "mariei"` → `Mariei`, перевод «к Марии» странный. ✅ Применено. ⏭ `pentru sora lui` верно при пересказе от третьего лица. Для самостоятельного ответа подходит `pentru sora mea`. `Pentru sora` без продолжения звучит неполно. Условие уточнено.
- `G.A2.26.control.o3.1`: также «Dacă e posibil, aleg camera liniștită.»; `G.A2.28.control.o2.1`: «Nu știu dacă formularul e complet.»; `G.A2.28.control.o3.2`: «…rezervarea pe marți». ✅ Применено. ⏭ В G.A2.26 правится только союз `Că`; `este` дано вне выделения. В G.A2.28.control.o3.2 речь о получении документа, а не о переносе брони на вторник. Краткое `e` добавлено в G.A2.28.control.o2.1, где условие теперь разрешает такую замену.
- **`G.A2.28.practice.o3.3`: «Aș dori să clarific o întrebare» — калька «уточнить вопрос»**; естественнее `clarific un detaliu` / `lămuresc o problemă`. Меняется `prompt` и `answers` → только этим пакетом (старый ответ оставить принятым). Вместе с ним заменить строку в таблице форм, примере и контрасте G.A2.28 (5 мест `clarific o întrebare`, 3 места «уточнить один вопрос»). ✅ После ревью засчитывается только `Aș dori să clarific un detaliu.` Теперь условие называет деталь.
- `G.B1.10.control.o1.1`: «Dacă e liberă camera, o aleg.» (разбор после этого смягчить); `G.B1.10.practice.o2.3`: «Dacă ar fi mai ieftin, l-aș cumpăra». ✅ Применено. `Dacă ar fi mai ieftin, l-aș cumpăra` уже принималось.
- `G.B1.28.practice.o2.2` / `control.o2.2`: также `deci`, `prin urmare`; `control.o3.2`: «Din câte știu eu,». ✅ Применено.
- G.B1.06: примеры/упражнения с `Mă cheamă` в значении «зовёт меня» конфликтуют с основным «меня зовут» — при правке заменить на `Mă strigă pe mine, nu pe tine` (затрагивает `practice.o2.1`). ✅ Применено.

## Четвёртая партия: A2.02/11/13/15/17/18, B1.02/12/13/16/18/24

### G.A2.02
- `control.o2.1`: также «Pe Ana? N-o înțeleg.» `retention.lectura-aplicata`: вопрос «Ai văzut cheia?» в прошедшем, рамка «Da, ___ văd pe raft» — в настоящем; согласовать. ✅ Применено.
### G.A2.11
- `practice.o3.1–3`, `control.o3.1–2`, `retention.o3.1`: рамки допускают `o să` наряду с вариантом на `a avea`. `retention.o1.1`: и `ajungă`, и `sosească`. ✅ Применено.
### G.A2.13
- `practice.o1.2`: «Du-te înainte!»; `control.o1.1`: «Zi adresa!»; `practice.o2.3`: «Nu zice parola!»; `retention.o2.1`: «Nu te urca în acest autobuz!». `retention.lectura-aplicata`: просьба остаться дома vs рамка «Nu veni aici!» — согласовать. ✅ Применено.
### G.A2.15
- Аудирование `transferQuestions[0]`, `[3]`: полные ответы «trei sticle de apă», «șase mere». ✅ Применено.
### G.A2.17
- `control.o1.1`: «Ne întâlnim lângă intrare.»; `practice.o3.1`: `unui magazin`; аудирование `questions[1]`: `către colț`. ✅ Применено.
### G.A2.18
- `practice.o3.1`: `limba română`; `practice.o3.2`: «Aștept un autobuz.»; `control.o3.2`: «Ascult niște muzică.»; `practice.o2.2`: разговорное «Vorbim de excursie.»?; `retention.o2.1`: «Discutăm programul» требует менять данное `program` — при пересмотре рамки. ✅ Применено. ⏭ В retention.o2.1 сохраняется модель с предлогом перед данным `program`. Требование теперь есть в условии.
### G.B1.12
- `control.o1.2`: «Se dau în chirie camere.»; `retention.o1.1`: `controlează`; `retention.o3.1`: `se sprijină`. ✅ Применено.
### G.B1.13
- `practice.o3.1`: `de spălat rufe`; `control.o3.2`: «Este ușor de utilizat.» ✅ Применено.
### G.B1.16
- `control.o1.1`: `e` вместо `este`; `control.o3.1`: `în aceeași zi`; `retention.o3.1`: `cu o zi mai devreme`. Аудирование `questions[2]`: ключ `o confirmare` отвечает не на тот вопрос (взять с собой — `un caiet`). Рамки «Relatând miercuri: …» звучат как учебная помета. ✅ Применено.
### G.B1.02
- `practice.o1.3`: `până să plec`; `retention.o1.1`: `până să`; `control.o2.1`: `a ajuns trenul`; `practice.o3.3`: `Până la urmă`. Два ключа с `înainte ca să` без слов между ca и să — DOOM3 рекомендует `înainte să`; пересмотреть ключи. ✅ Применено. ⏭ В control.o2.1 сохранён глагол `a sosi`, который восстанавливается из ошибочного `a sosire`. Глагол указан в условии.
### G.B1.18
- `practice.o1.1`: `pun o întrebare`; `control.o1.2`: `observați diferența`; `practice.o2.2`: `purta o discuție`; `practice.o3.1`, `o3.3`, `control.o3.2`: `astfel că`. `retention.o1.1`: естественнее «Am lăsat lumina aprinsă». ✅ Применено.
### G.B1.24
- `practice.o1.3`: «Mâine voi depune o cerere.»; `control.o1.2`: `oferim un răspuns`; `practice.o3.1`: `particip`; `control.o3.1`: «Noi participăm la discuție.» ✅ Применено.
- (ревью) `G.A2.18.practice.o3.1`: также `română` («Învăț română»), подсказка «в определённой форме» слишком узкая. `G.A2.17.practice.o3.2`, `control.o3.2`: `lângă școala`, `lângă stația`. Словарь G.A2.18: `tutore` = прежде всего «опекун» — заменить на `profesorul` в самообъяснении. ✅ Применено. ⏭ В данных простых сочетаниях после `lângă` употребляются `școală` и `stație` без определённого артикля.
- (ревью B1-f) **`înainte ca să` (без слов между) принимается ошибочно**: убрать из ответов `G.B1.02.practice.o1.3` («Am verificat adresa înainte ca să plec.») и `G.B1.02.retention.o1.1`; DOOM3 — `înainte să` / `înainte ca X să`. `G.B1.24.practice.o3.1`: также `particip`; `control.o3.1`: «Noi participăm la discuție.»; `G.B1.18.practice.o2.2` («Am venit pentru a ___»): узкий ключ `discuta` — уточнить условие или расширить. G.B1.24: `atelier` переведено «мастерская» (пример, контраст, `practice.o3.1` prompt) — точнее «семинар/воркшоп»; менять вместе с prompt. ✅ Применено.
- (ревью B1-e) G.B1.16: рамки «Relatând miercuri/de acasă/joi/vineri: …» в примерах, `prompt` и `answers` двусмысленны (субъект relatând читается как субъект a spus) — заменить согласованно на «Miercuri povestim: „A spus că …”». `G.B1.13.practice.o3.2`: также «Caut un loc de parcare.» (или указать супин в условии). ✅ Применено.
- (ревью A2-e) `G.A2.11` цель `o3`: во всех шести заданиях рамка допускает `o să` — указать «с a avea» в условии. ✅ Применено.

## Пятая партия: A2.05/07/08/21/22/25, B1.05/07/08 (B1.09/17/26 — после доработки)

### G.B1.09
- `practice.o3.1`: также `Aș vrea`; `control.o3.2`: «Aș dori să întreb ceva.» ✅ Применено.
### G.B1.17
- Рамки на причину: также `întrucât`; `practice.o3.1`, `practice.o3.3`, `control.o3.2`: `astfel că`; `retention.o2.1`: `colegului` (пол не уточнён). ✅ Применено.
### G.B1.26
- `practice.o1.3`: `în care`; `retention.o1.1`: `unde`; `practice.o3.1`: `zice că`; `control.o3.2`: `solicită`. `control.o3.1`: рамка «să schimbe ora» предполагает известного исполнителя — естественнее «să se schimbe ora» (менять рамку). ✅ Применено.
### G.A2.05
- **Аудирование `transferQuestions[0]`: принятый `al vecinei` не согласуется с `cheia` — должен быть `a vecinei`** (ошибочный ключ). `questions[3]`: краткий `profesoarei`. ✅ Применено.
### G.A2.21
- `practice.o1.2`, `control.o1.1`: `Pe urmă`; `control.o1.2`: «Înainte de a pleca», «Înainte să plec»; `retention.o1.1`: `Până la urmă`; `practice.o2.2`: `După lecție`; `retention.o3.1`: `Munceam`. ✅ Применено.
### G.A2.22
- `practice.o1.1`: `mai puțin scump`; `control.o1.2`: `mai puțin grea`; `control.o2.1`: `tare`; аудирование `transferQuestions[3]`: `albastră`, `culoarea albastră`; `practice.o1.2`: решить, принимать ли `ca` вместо `decât`. ✅ Применено.
### G.A2.07
- Аудирование `questions[3]`: также `naratorul` (и «рассказчик» — язык ответа не указан). ✅ Применено. ⏭ Русское «рассказчик» заменено явным требованием отвечать по-румынски.
### G.A2.08
- `control.o3.1`: «N-au răspuns ieri.»; аудирование `questions[3]`: `cu un card`. ✅ Применено.
### G.A2.25
- Аудирование `transferQuestions[0]`: «numai dacă o împingem tare»; `transferQuestions[2]`: русское «разбирать» ≠ «să schimbăm». Рамка «Am sunat proprietarul» (конкретный владелец → «L-am sunat pe proprietar»); «De la robinet curge apă» без контекста не значит утечку. ✅ Применено.
### G.B1.05
- `practice.o2.2`: «Subiectul pe care îl discutăm este important.»; `practice.o3.1–2`, `control.o3.2`, `retention.o3.1`: также `în care`. ✅ Применено.
### G.B1.08
- `control.o3.2`: «Telefonul? Nu-l utiliza!» ✅ Применено.
### G.B1.07
- Рамки «își … pentru ea/el/ei» избыточны; «cina Anei» двусмысленно. ✅ Применено.
### Из ревью пятой партии
- G.A2.21: также `În final am urcat în tren.` (`practice.o1.3`), «Înaintea plecării am luat apă.» (`control.o1.2`). G.A2.22 `practice.o1.2`: «Camera este mai mare ca bucătăria.»; `control.o2.1`: «Este tare frumos, îmi place mult.» ✅ Применено.
- G.A2.25 `control.o3.2`: «Care document trebuie să aduc?»; `control.o2.2`: «Am încercat o altă priză.» ✅ Применено.
- G.B1.05: `în care` — добавить соответственно `în care`, «Ziua în care am ajuns era ploioasă.», «Sala în care ne întâlnim este la etaj.», `în care` (`practice.o3.1`, `o3.2`, `control.o3.2`, `retention.o3.1`); книжное `ce` в субъектной роли (`practice.o1.1`, «Vecinii ce vin sunt prietenoși.» в `control.o1.2`); `control.o2.1`: заменить неестественную пару на «Ajutorul de care am nevoie este greu de găsit.» ✅ Применено.
- G.B1.07: при правке рамок убрать избыточные `pentru ea/el/ei` из примеров и ответов («Ana își cumpără o carte.», «Radu își pregătește cina.»; `practice.o2.1`, `o2.3`, `control.o2.2`), порядок «Radu îi pregătește Anei cina» (`control.o2.1`, контрасты, ловушки), «Le aleg copiilor locurile» в таблице форм. ✅ Применено.

## Шестая партия Θ3 (A2.03/09/14/16/20/23, B1.04/15/20/21/25/27)

### G.B1.04 (автор)
- Аудирование `questions[3]`: принять краткое `de lângă parc`; `transferQuestions[3]`: `caietul cu copertă verde`. ✅ Применено.

### G.B1.21 (автор)
- `practice.o3.1`, `control.o3.1`: принять `însă`. ✅ Применено.
- `practice.o3.2`, `control.o3.2`: принять `Cu toate acestea`. ✅ Применено.
- `practice.o3.3`, `retention.o3.1`: принять `Cu toate că`. ✅ Применено.
- `practice.o2.2`: принять `Ar trebui să pornim mai devreme.` ✅ Применено.
- Аудирование: `prețul și accesul ușor` (последний вопрос основного блока), `ora propusă` (последний вопрос переносного блока); вопрос о месте встречи — принять краткое `cafenea`. ✅ Применено.

### G.B1.27 (автор)
- `control.o1.2`: принять `orarului`. ✅ Применено.
- `practice.o2.1`: `Din punctul meu de vedere`; `practice.o2.3`: `Cel mai probabil`; `retention.o2.1`: книжное `cu putință`; `practice.o3.1`: `se specifică`. ✅ Применено.
- Аудирование `transferQuestions[3]`: принять `numai primul episod` (как в записи); место встречи — краткое `cafenea`. ✅ Применено.

### G.B1.15 (автор; текущая оценка отклоняет)
- `retention.o1.1`: `încotro`. `practice.o3.2`: `cât timp`. `control.o3.2`: `de la ce dată`, `de la ce oră`. `retention.o3.1`: `până la ce dată`, `până la ce oră`. ✅ Применено.

### G.B1.20 (автор)
- `practice.o1.1`: `Mai întâi`. `practice.o1.2`: `De pildă`, `Spre exemplu`. `practice.o1.3`: `Așadar`, `În consecință`. `control.o1.2`: `În schimb`. `retention.o1.1`: `În încheiere`. ✅ Применено.
- `practice.o3.1`, `control.o3.1`: `Pe lângă aceasta`. `practice.o3.2`, `control.o3.2`: разг. `Cu toate astea`. `practice.o3.3`, `retention.o3.1`: `În consecință`. ✅ Применено.

### G.B1.25 (автор)
- `practice.o2.1`, `retention.lectura-aplicata`: `ori`. `practice.o3.2`: `Adică avem nevoie de încă o copie.` `practice.o3.3`: `În realitate`. ✅ Применено.

### ПРИОРИТЕТ: неверные ключи (ревью astra)
- **G.B1.04 `practice.o2.1`, `control.o2.1`, `control.o2.2`** — рамки/ключи закрепляют ненормативное `aleg cea liniștită`, `aleg cel scurt`, `prefer cea de la parter`. Норма: `Dintre camere, o aleg pe cea liniștită.`, `Dintre trasee, îl aleg pe cel scurt.`, `Dintre săli, o prefer pe cea de la parter.` (теория исправлена; рамки и полные ответы — в пакете оценки). ✅ Применено.
- **G.B1.25 `practice.o3.2`** — запятая `Adică, avem…` задана в prompt и единственном ответе; норма `Adică avem nevoie de încă o copie.` (теория исправлена). ✅ Применено.
- **G.B1.25 аудирование** — вопросы 1 и 3 спрашивают место встречи/что принесли; после правки сценария спрашивать «как общались» / «что продиктовал». ✅ После ревью вопросы 1–3 спрашивают о собеседнице, времени разговора и продиктованном номере.

### Доп. варианты (ревью astra)
- G.B1.21 `practice.o2.1`: `să verificăm`; `control.o2.1`: `Ați putea să comparați prețurile.`; `control.o3.1`: `Sunt de acord cu scopul, însă nu cu metoda.` ✅ Применено.
- G.B1.27 `practice.o2.1`: `În opinia mea`; `retention.o3.1`: `părere`; `retention.lectura-aplicata`: условие дословно показывает `încă` в предыдущем предложении. ✅ Применено.
- G.B1.15 `practice.o3.2`: `Întreb cât timp durează vizita.` ✅ Применено.
- G.B1.20 `control.o3.1`: `Am experiență. Pe lângă aceasta, cunosc programul.` ✅ Применено.
- G.B1.25 `retention.lectura-aplicata`: лучше спрашивать число мест (как в coverage). ✅ Применено.

### G.A2.14 (автор)
- `practice.o2.1`: `un singur bilet`; `practice.o3.2`: `însă`; `practice.o3.3`: `nu vreau`; `control.o2.2`: `transmiteți`; `control.o3.2`: `te rog` (обращение не задано); нейтр. `Putem schimba ora?`. ✅ Применено.
### G.A2.20 (автор)
- условные рамки `practice.o2.1`, `practice.o2.3`, `control.o2.2`: `în cazul în care`; `practice.o3.1`, `practice.o3.3`: `atunci când`; причина `practice.o3.2`, `control.o3.1`, `retention.o3.1`: `fiindcă`, `deoarece`. ✅ Применено.
### G.A2.23 (автор)
- `practice.o3.1`, `control.o3.2`: `vreme de`; `retention.lectura-aplicata`: `în`. `practice.o1.2`, `retention.o1.1`: уточнить в prompt, что промежуток уже прошёл. `practice.o2.1`: пересмотреть принятое `până la vineri` (норма `până vineri`). ✅ Применено.
### G.A2.16 / G.A2.03 (автор)
- G.A2.16 `practice.o3.3`, `retention.o3.1`: `Deocamdată nu`; `retention.lectura-aplicata`: `Deocamdată`; `control.o2.1`: `Ai găsit vreun lucru?`; аудирование `transferQuestions[3]`: `parter`. ✅ Применено.
- G.A2.03 аудирование `questions[3]`: `un ceai`. ✅ Применено.

### Ревью astra A2-i / A2-j (доп. варианты)
- G.A2.14 `practice.o1.1`, `retention.lectura-aplicata`: принять `Ați putea` (рамка вежливой просьбы); `practice.o3.2`: `Nu pot luni, însă pot marți.`; `control.o3.2`: `Putem schimba ora, te rog?` ✅ Применено.
- G.A2.20 `retention.o3.1`: требование «из двух слов» только в подсказке. ✅ Применено.
- G.A2.23 `practice.o2.1`: **неверный ключ** — принимает `până la vineri`; норма `până vineri`. `practice.o3.1`, `control.o3.2`: `Am lucrat trei ore.`; `retention.lectura-aplicata`: `în` (`Începe în cinci minute`). ✅ Применено. ⏭ Полный ответ `Am lucrat trei ore.` относится к control.o3.2. В practice.o3.1 другая рамка, «Am stat acolo ___ două zile», и нужен только пропуск.
- G.A2.03 `practice.o3.1–3`: `Mi-este`, `Ți-este foame?`, `I-e sete.` ✅ Применено.
- G.A2.16 `practice.o3.3`: `Deocamdată nu a sosit coletul; îl aștept.` ✅ Применено.

## Седьмая партия Θ3 (A2.06/24/27, B1.14/22, B2.02/03/04/05/06/09)

### G.A2.06 (автор)
- `practice.o3.1` `Telefonul său`, `practice.o3.2` `Cartea sa`, `control.o3.1` `Cheile sale`, `control.o3.2` `Bicicleta sa` — при однозначном владельце. ✅ Применено.
- Аудирование `transferQuestions[1]`: ключ принимает `a colegei`, для пропущенного `caietul` нужно `al colegei` (**возможный неверный ключ**). ✅ Применено.
### G.A2.24 (автор)
- `practice.o3.2`, `retention.o3.1`: `pentru că`. Проверить естественность `Îmi pare rău de întârziere`. ✅ `pentru că` добавлено. Форма `Îmi pare rău de întârziere` употребляется наряду с вариантом на `pentru` и сохранена. [Примеры употребления](https://context.reverso.net/translation/english-romanian/SORRY%2BFOR%2BTHE%2BDELAY)
### G.A2.27 (автор)
- `control.o2.1`: `Tot mă doare`; `practice.o3.2`: разг. `La cât trebuie să vin?`; `practice.o3.3`: `Care document trebuie să aduc?`. ✅ Применено.
### G.B1.14 (автор)
- `practice.o3.1`, `control.o3.1`, `retention.o3.1`: `fiindcă`, `deoarece`. `practice.o3.2`, `practice.o3.3`, `control.o3.2`: `în vreme ce`, `cât timp`. ✅ Применено.
- Аудирование `transferQuestions[3]`: «Что предложила уставшая коллега?» → «О чём попросила…» (в записи `a cerut o pauză`). ✅ Применено.
### G.B1.22 (автор)
- `practice.o2.3`: `Aș vrea să modific data.`; `practice.o3.3`: `Cu respect, Andrei Popescu.`; `retention.o3.1`: `în legătură cu`, `referitor la`. ✅ Применено.
### G.B2.02 (автор)
- `retention.04`: разг. `verificam`; лучше явно запросить condițional perfect. ✅ Условие явно запрашивает `condițional perfect`. Разговорное `verificam` грамматично в другой модели.
### G.B2.03 (автор)
- `practice.08`, `practice.16`: `că a înțeles`; `control.02`: `să citească`; `control.06`: `a uitat` (`Oare a uitat adresa?`). ✅ Во всех четырёх упражнениях условие теперь явно требует `conjunctiv perfect`. Изъявительное наклонение и `conjunctiv prezent` возможны в этих рамках при другой учебной цели.
### G.B2.04 (автор)
- `control.08`: `au văzut`; `retention.04`: `ai citit` — или явно запросить время. ✅ Control.08 явно требует `mai-mult-ca-perfect`, retention.04 — `imperfect` для привычки.
### G.B2.05/06/09 (автор)
- G.B2.05 аудирование `questions[1]`: `prețurile materialelor`. G.B2.06 `questions[1]`: `2 anexe`; `questions[2]`: `în al doilea mesaj`. G.B2.09 `transferQuestions[0]`: `2`; `transferQuestions[3]`: `o copie a fotografiei de dinainte de renovare`. ✅ Применено.
- G.B2.05 `control.02`: помета `vouă` рядом с `v-o amintiți` (возвратная роль v-) — уточнить. ✅ Применено.

### Ревью astra B1-k
- G.B1.14 `practice.o3.2`, `practice.o3.3`, `control.o3.2`: `pe când`. `retention.lectura-aplicata`: инструкция «Сохраните eu» допускает `eu citeam`. ✅ Применено.
- G.B1.22 `practice.o2.3`: `Eu aș dori să modific data.`; `retention.o3.1`: `în legătură cu`. ✅ Применено.
- G.B1.14 / G.B1.22 аудирование `questions[2]`, `transferQuestions[2]`: спрашивают, что «нужно было иметь с собой», а в записи `am pregătit` — переформулировать. ✅ Применено.
### Ревью astra B2-a
- G.B2.02 `practice.04`, `practice.12`, `control.08`: стяжения `n-aș fi semnat`, `n-ai fi pierdut`. ✅ Применено.
- G.B2.02 `practice.05/06/07`, `retention.03`: рус. условие допускает гипотезу в настоящем (`Tu ai alege alt traseu`, `ar pleca`, `ați rămâne`, `ați înțelege`) — добавить явный прошлый ориентир. ✅ В контекст добавлены прошлые ориентиры: «вчера», «в тот день» и «в тот раз».
- G.B2.02 `retention.04`: разг. `verificam` (теория главы допускает imperfect в обеих частях). ✅ Оба imperfect возможны в разговорной модели. Условие этого упражнения теперь явно запрашивает `condițional perfect`.
### Ревью astra A2-k
- **G.A2.06 аудирование `transferQuestions[1]`: неверный ключ `a colegei` → `al colegei` (caietul).** ✅ Применено.
- G.A2.06 `practice.o3.1`: `său`; `practice.o3.2`: `Radu are o carte. Cartea sa este aici.`; `control.o3.1`: `Mara are două chei. Cheile sale sunt aici.`; `control.o3.2`: `Dan are o bicicletă. Bicicleta sa este roșie.` ✅ Применено.
- G.A2.27 `practice.o2.2`: `De cât timp vă doare?`; `retention.o2.1`: `De cât timp`; `practice.o3.2`: `La cât trebuie să vin?`. ✅ Применено.
- G.A2.24 `control.o3.1`: инструкция требует исправить только `la` → ответ `Ne este dor de casă.` (ключ принимает `Ne e dor de casă.`). ✅ Для правки выделенного предлога сохранено данное `este`. В разборе краткая форма показана как вариант в свободной речи.
### Ревью astra B2-b
- **G.B2.06 `control.10`: принять `mi-au înmânat-o`** (число подлежащего не задано). ✅ Применено.
- G.B2.05 `control.02` prompt: `Voi «vă-o» amintiți: vouă, întâmplarea.` → `Voi «vă-o» amintiți. Глагол — a-și aminti, прямое дополнение — întâmplarea.` ✅ Применено.

## Восьмая партия Θ3 (B2.11–15/18–20/22–24/26) — для GRADING_RULES 4

### G.B2.11–13 (автор + ревью astra B2-c)
- G.B2.11 `practice.14`: `înainte de semnat` допускает именное прочтение — в `prompt` явно потребовать инфинитив (ключ `de a semna`). Варианты `să semnezi`, `să pleci`, `a învăța` — проверить по рамкам. — ✅ Применено. В рамках с înainte указан инфинитив, а после am început сохранена конструкция с să. ⏭ `să semnezi`, `să pleci`, `a învăța` грамматичны, но проверяются заданные формы.
- G.B2.12 `practice.09`, `.16`: принять причинные союзы, принятые в `.01`/`.08` (`deoarece`, `fiindcă`, `întrucât`); в `.16` после запятой — также `căci`. `practice.02`, `.10`, `control.02`, `retention.01`: целевое `să`. `practice.04`, `.12`, `control.03`, `retention.03`, `.07`: `în caz că`. `pentru ca să` — книжно, проверить. — ✅ Применено. ⏭ `pentru ca să` оставлено за рамками заданий на нейтральные целевые связки `ca să` и `să`: в `practice.02`, `.10`, `control.02`, `retention.01` условие просит связку из одного или двух слов.
- G.B2.12 `retention.05`: в условии напечатан ответ `a putea citi`. G.B2.13 `retention.06`: в условии напечатан `totuși`. — ✅ Применено.
- G.B2.13 `practice.09`: `Cu toate că`; `.16`: `Deși`; `.13`: `dar și`; `practice.02`, `.10`, `control.04`: `chiar și dacă`; `control.10`: `în ciuda unor obstacole`. — ✅ Применено.

### G.B2.14/15/18 (автор + ревью astra B2-d)
- G.B2.14 `practice.06`, `.14`: `în ziua următoare`, `ziua următoare`; `context`: «В понедельник Ана сказала, что придёт на следующий день. Её слова пересказывают в среду.» (сейчас смешаны «он» и Ana). — ✅ Применено.
- G.B2.14 `retention.05.prompt`: «Вставьте начало косвенного вопроса» → «Впишите весь косвенный вопрос после a întrebat.» (ключ `cine conduce echipa`). — ✅ Применено.
- G.B2.15 `retention.05.prompt`: «Предполагается прошлое повреждение…» → «Возможно, предмет упал. Дополните E posibil ___. Используйте să fi и глагол a cădea.» — ✅ Применено.
- G.B2.15 `practice.10`: `e`, `că este`, `că e` (как в `.02`). `practice.08`, `.16`: `După câte știu`. `practice.12`: `să verificăm`; `retention.04`: `să vină` (или явно требовать инфинитив). `retention.01`: `să fie`, `să existe`. `retention.02`: `În baza datelor`. `Conform datelor` — проверить; формулировка `retention.05` — см. выше. — ✅ Применено, включая `Conform datelor` со значением «согласно данным». ⏭ В `retention.04` вместо `să vină` условие прямо требует краткий инфинитив.
- G.B2.18 `practice.06`, `.14`, `control.05`, `retention.04`: `fapt care`, `lucru care`. — ✅ Применено уточнение условия: просят относительное местоимение для отсылки ко всему сообщению. ⏭ `fapt care`, `lucru care` убраны по ревью: это не относительное местоимение, принимается только `ceea ce`.

### G.B2.19/20/22 (автор B2-e; ревью astra — в работе)
- G.B2.19 `practice.02`, `.10`: `pentru că`, `fiindcă`, `întrucât`. `practice.03`, `.11`, `control.02`: `de pildă`, `spre exemplu`. `practice.12`: `în consecință`, `așadar`. `practice.05`, `.13`, `control.11`: `din propria experiență`. `practice.06`, `.14`: `în ansamblu`. `practice.08`, `.16`: `ținând cont că`, `dat fiind că`. — ✅ Применено.
- G.B2.20 `practice.04`, `.12`: `Cu toate acestea`, `Chiar și așa`. `control.03`: `Totuși`, `Chiar și așa`. `practice.08`, `.16`: `În cazul acesta`. `retention.02`: `În realitate`. — ✅ Применено.
- G.B2.22 `practice.07`, `.15`: `cel puțin`. `practice.08`, `.16`: `Numai azi`, `Doar astăzi`, `Numai astăzi`. `control.01`: `numai verificăm`. `control.02`: `să precizați`. — ✅ Применено. ⏭ В `control.02` указан краткий инфинитив: после условного `Ați putea` форма `să precizați` возможна, но упражнение проверяет `preciza`.

### G.B2.23/24/26 (автор + ревью astra B2-f)
- G.B2.23 `practice.06`, `.14`: `începând cu vineri`; также `începând de vineri`, `cel târziu vineri` по рамкам. `control.05`: `numărul de pagini` — проверить. `dacă` в условных рамках. — ✅ Применено. Вариант срока `cel târziu vineri` добавлен в `practice.05/.13`, `dacă` — в `practice.04`. ⏭ Для `practice.06/.14` крайний срок меняет смысл начала работы. В `retention.06` сочетание `cu condiția dacă` здесь не подходит.
- G.B2.24 `practice.02`: `Cu privire la`, `În ceea ce privește` перед `solicitarea mea`. `o plângere`, `lămurirea`, `o lămurire`, `cel târziu luni` — по рамкам. (После ревью `control.01` принимает `clarificarea` и `lămurirea`; `o lămurire` убрано, потому что даёт «Solicit o lămurire costului».) `control.09`: из условия убрать «Используйте în legătură cu.» (выдаёт ответ). `retention.07.prompt`: «Дополните обращение к директору-женщине формой слова stimat: «___ doamnă directoare,»» (сейчас точка вместо запятой). — ✅ Применено.
- G.B2.26 `practice.05`, `.13`: принимать `în timp ce`, `iar`, `pe când` в обоих (после исправления — обновить разбор `.13`). `control.07`: неподвижное `eșantion` → `acest eșantion` (тогда `despre/privind acest eșantion`). `Pornind de la ambele texte`, `cu privire la` — по рамкам. — ✅ Применено.
- Ревью astra B2-e: G.B2.20 `practice.05/.13`, `.06/.14` `context`: запятые после «С одной стороны», «С другой стороны». Ответ напечатан в `prompt`: G.B2.19 `control.09`, `retention.06`; G.B2.20 `control.10`, `retention.05`, `retention.07`. — ✅ Применено.

## Девятая партия Θ3 (B2.27/30/31/32) — для GRADING_RULES 4

### G.B2.27/30 (автор + ревью astra B2-g)
- G.B2.27 `practice.03`, `.11`: принимать `plângere` наряду с `reclamație`. `practice.15`: перенести варианты из `.07` (`Până la urmă`, `În sfârșit`). `control.05`: `importantă`, `esențială`. `control.02`: в условии напечатан ответ `eventual`. — ✅ Применено.
- G.B2.30 `practice.04`, `.12`: `cincizeci la sută`. `practice.05`: `Cam`. `control.02`: `o legătură`. `control.08`: `o sută la sută`. `retention.04`: `s-a redus la jumătate`, `s-a redus cu jumătate` (или явно требовать `a se înjumătăți`). `practice.13`: в условии напечатан `aproximativ`. `control.07`: рамка «în doi ani» → «din doi ani diferiți». `retention.05`: назвать единицу (минуты). — ✅ Применено.
- G.B2.30 русские условия и контексты: пропущены пробелы (`с15до12минут`, `с40%до50%`, `Около60ответов`) в `practice.03/.11`, `control.09/.10`, `retention.05/.06/.07` — проверить и в других главах. — ✅ Применено.

### G.B2.31/32 (автор + ревью astra B2-h)
- G.B2.31 `practice.01`: `se petrece`. `practice.06`, `.14`: `drept`. `practice.07`: `să producă`. `control.02`: `dar și`. `control.06`: `ce anume`. `retention.04`: `În general`, `În linii mari`. — ✅ Применено. ⏭ Для `practice.01/.07` указаны глаголы `a se desfășura` и `a crea`, поэтому `se petrece` и `să producă` вне рамок задания.
- G.B2.32 `practice.07`: `par să indice`. `control.02`: `În ciuda faptului că`. `retention.01`: `să fi sărit peste`. `retention.04`: `Așadar`, `În consecință`, `Drept urmare`. — ✅ Применено.
- Ревью astra B2-h: G.B2.31 `practice.01`, `.07` — если проверяется конкретный глагол, дать в условии `a se desfășura` / `a crea`. G.B2.32 `control.11`: `Drept urmare`. G.B2.32 `retention.05`: явно попросить форму с `-ră-` (ключ `deciseserăm`). G.B2.31 `retention.03`: рамка `Nu ___ spectatorii au avut aceeași reacție.` (ответ `toți`) вместо `Reacția mea nu reprezintă toți spectatorii`. Не добавлять `Îl recomand` / `O recomand` в ключи «я бы рекомендовал». — ✅ Применено. ⏭ `Îl recomand` / `O recomand` выражают настоящее вместо условного «я бы рекомендовал».

## A0/A1 (Θ3, партия 10) — для GRADING_RULES 4

### G.A0.02–04 (автор A0-a)
- G.A0.02 `practice.12`: `tara` можно прочесть как `țara` без диакритики, ключ ждёт `țară` — в условии уточнить «словарная форма». — ✅ Применено.
- G.A0.04 `practice.11`, `.12`: добавить в условие переводы «гостиница», «страна» (`otel` → `oțel` «сталь»; `tară` — отдельное слово). — ✅ Применено.
- G.A0.04 `practice.10`: отклоняется `joc=жок` без пробелов вокруг `=` — нормализовать пробелы. — ✅ Применено.
- G.A0.02 `practice.10`, `retention.03`, G.A0.03 `practice.12`: засчитывается строчное `românia` — проверить `caseSensitive` (ср. c21e083). — ✅ Применено.

### G.A0.05/06/08 (автор A0-b)
- G.A0.05 `retention.01`: принимать `gel, cinci` (разделитель в условии не указан). — ✅ Применено.
- G.A0.08 `practice.03`: разговорное `Mersi!` для «Спасибо!». — ✅ Применено.

### G.A1.01–03 (автор A1-a)
- G.A1.01 `practice.15`, `retention.02`: принимать краткое `e` (`Ana nu e studentă.`, `Irina nu e aici?`). — ✅ Применено.
- G.A1.02 `control.06`, `retention.02`: принимать варианты с местоимением (`Tu ai timp?`, `Eu am nevoie de un ghid.`). — ✅ Применено.
- G.A1.03 `practice.15`, `.16`: принимать `Nu avem timp.`, `Sunteți vecinul?` (без `noi` / `dumneavoastră`), если условие не требует явного местоимения. — ✅ Применено для `practice.15`. ⏭ `Sunteți vecinul?` грамматично. В `practice.16` теперь требуется явное вежливое местоимение; принимаются `Dumneavoastră sunteți vecinul?` и `Sunteți dumneavoastră vecinul?`.
- Ревью astra A1-a: G.A1.02 `practice.12` — в условии `Sunt douăzeci de ani.` указать цель «Скажите, что вам двадцать лет» (иначе читается как «прошло двадцать лет»); G.A1.03 `practice.16` — указать, что ищут конкретного соседа и нужно явное вежливое местоимение. — ✅ Применено.
- Ревью astra A0-b: G.A0.08 `practice.03` — либо принимать `Mersi!`, либо уточнить условие («слово благодарности из этой главы с буквой с запятой снизу»). G.A0.06 `practice.11` — в условии «Сохраните значение „один студент“» (иначе подходит `doi studenți`). G.A0.06 `control.06` — убрать кнопку `copil`. G.A0.06 аудирование «Сколько детей?» — заменить отдельное `un` на `unul`. G.A0.08 `retention.03` — «не узнаёт слово в печатном тексте». G.A0.08 аудирование: `Paul spune măr` — Паул сам произносит проверяемое слово; уточнить сценарий. — ✅ Применено.

### G.A1.05/06/09 (автор A1-b)
- G.A1.05 `practice.05`: `puțină` в `Vreau puțină apă` — если проверяется артикль, сказать это в условии. — ✅ Применено уточнение про артикль. ⏭ `puțină` выражает количество и не является артиклем.
- G.A1.06 `practice.02`, `.04`–`.08`: допускают осмысленное неопределённое прочтение (`O carte este pe masă`, `Un băiat este aici`, `Unde este un telefon?`) — добавить контекст определённости в условия. `.09`: `cartea` при исправлении `o cartea`. — ✅ Применено уточнение определённости. ⏭ `cartea` в `practice.09` меняет заданное значение «какая-то книга».
- G.A1.09 `practice.15`: принимать `sale` в `scaunele sale` или прямо просить неизменяемую форму. — ✅ Применено уточнение про неизменяемую форму. ⏭ `sale` согласуется с `scaunele` и выходит за рамки задания.
- Ревью astra A0-a: значение до подсказки — G.A0.02 `practice.11` («союз „и“»; `si` — нота), `.12` («страна, форма без артикля»); G.A0.03 `practice.09` («яблоко»; `mâr` — рычание). G.A0.03 `retention.02`: показаны целые `nor`, `bun`, хотя сказано «гласные вычеркнуты» — показать `n_r`, `b_n`; `retention.03`: «служит гласным второго слога». G.A0.03 аудирование «Что лежит в сумке?»: принимать `pâine`, `o pâine` наряду с `pâinea`. — ✅ Применено.
- Ревью astra A1-b: G.A1.09 `practice.15` — «Вставьте неизменяемую форму со значением «её»» (или принимать `sale`); `retention.02` — «одной из неизменяемых форм lui / ei» (или принимать `sa`); `control.06` — «какое слово передаёт вежливое обращение к владельцу книг?». G.A1.05 `practice.05`, `.06` — «Вставьте неопределённый артикль» (сейчас отклоняются `puțină`, `câteva`); `practice.11` — «Сохраните значение „несколько детей“»; `practice.15` — «Передайте «несколько книг» с помощью неопределённого артикля». G.A1.06 `practice.09` — «Сохраните значение „какая-то книга“». — ✅ Применено. ⏭ В `G.A1.09 retention.02` требуется неизменяемая форма `ei`, а `sa` согласуется с существительным. В `G.A1.05 practice.06` `câteva` — количественная форма, а задание проверяет артикль.

### G.A1.10–20 (авторы A1-c…f)
- G.A1.10 `control.05`: `Nu lucrați aici?` (без `voi`); `retention.03`: `Dumneavoastră nu locuiți aici?`. G.A1.11 аудирование `questions[1]`: `Merge cu autobuzul.` (без имени); `practice.panou-la-gara`: русское условие «обеих группах» расходится с румынской рамкой (одна сестра). — ✅ Применено.
- G.A1.12 `practice.04`: `ceașcă` для «чашка». G.A1.13 `practice.05`: `aproape de`; `control.03`: `Pe birou e o carte`. G.A1.14 `practice.02`, `.15`: `către gară`, `înspre gară`. — ✅ Применено.
- G.A1.16 `control.01`: `la ora 14:15`; `control.05`: `marți la nouă și cincisprezece`; `retention.01`: `la nouă și cincisprezece`; аудирование (дата): `două iunie`, `pe două iunie`. G.A1.17 `control.03`: `Maria unde este?`, `Unde-i Maria?`; `retention.02`: `Unde locuiești tu?`. — ✅ Применено.
- G.A1.18 `control.05`: `Trebuie să cumpăr bilet` (без `un`). G.A1.19 `practice.14`: `Noi vrem să mergem`; `practice.12`: условие `Noi vrem să fac o pauză` — явно задать общего исполнителя. G.A1.20 `control.05`, `retention.03`: `Eu voi merge mâine`, `Eu voi veni luni`. — ✅ Применено.

### G.A1.10–20 — находки лингвистического ревью (astra)

- **G.A1.10 `practice.somn-tu`**, **G.A1.11 `retention.lectura-aplicata`**: условие называет глагол (a dormi / a merge), и ответ копируется из условия. Переформулировать: «формой того же глагола, что в «Noi dormim noaptea» / «Noi mergem la curs»». — ✅ Применено.
- **G.A1.10 `control.05`**: принимать `Nu lucrați aici?` или требовать «Сохраните voi в начале». **`retention.03`**: принимать `Dumneavoastră nu locuiți aici?` или «Местоимение опустите». — ✅ Применено.
- **G.A1.11 `practice.panou-la-gara`**: «Обе группы видят табло» → «Моя сестра видит табло в холле, а мы видим табло на платформе». **`practice.03`**: принимать `prepar` или добавить «Используйте a face». — ✅ Применено: условие просит форму a face для eu, ключ только `fac`. ⏭ `prepar` убрано (синоним, а не форма a face).
- **G.A1.12 `practice.04`**: принимать `ceașcă` или уточнить «кружку». — ✅ Применено.
- **G.A1.13 `control.03`**: принимать `Pe birou e o carte` или требовать сохранить este. **`practice.16`**: условие допускает `Lângă ușă este geanta.`. Вопросы ко второй записи: «сумка» → «чемодан» (valiză). — ✅ Применено.
- **G.A1.14 `practice.02`, `practice.15`**: принимать `către`/`înspre` (и полные фразы) или требовать spre в условии. **`control.03.prompt`** → «Вы уже умеете сказать «Sunt în magazin». Теперь скажите, что входите в магазин. Начните с Intru.» — ✅ Применено.
- **G.A1.16 `listening.questions[1]`**: принимать `două iunie`, `pe două iunie`. **`practice.02/.07/.08/.14`**: принимать `în fiecare luni`, `treizeci`, `până la`, `șapte și treizeci` или сузить условие (в `practice.02` условие просит день недели одним словом, ключ `lunea`; `în fiecare luni` убрано). **`control.01/.05`, `retention.01`**: `la ora 14:15`, `marți la nouă și cincisprezece`. **`retention.lectura-aplicata`**: согласовать «число часов», подсказку и ключ `14 / 14.00 / 14:00`. — ✅ Применено. Формы doi и două для второго дня месяца сверены с [DOOM³](https://doom.lingv.ro/cautare/q/.2/?orderBy=.2).
- **G.A1.17 `control.03`**: принимать `Maria unde e/este/se află?` (после этого добавить в теорию порядок «Maria unde e?» — правка отложена). **`retention.02`**: принимать `Tu unde locuiești?`. — ✅ Применено. ⏭ Дополнение теории о порядке слов отложено, как указано в ревью.
- **G.A1.19 `practice.12` (приоритет)**: условие помечает ошибкой грамматичную фразу `Noi vrem să fac o pauză` (смена исполнителя). Новое условие: «Вся группа хочет сделать перерыв. Исправьте форму после să и запишите всю фразу: Noi vrem să face o pauză.» Ключ `Noi vrem să facem o pauză.` верен. Разбор уже исправлен. — ✅ Применено.
- **G.A1.19 `practice.08`**: добавить «Используйте a face» (иначе `pregătești`/`prepari`). **`practice.14`**: принимать `Noi vrem să mergem` или «Как в образце, опустите местоимение». **`control.04`**: «третью форму» → «форму для третьего лица единственного числа». — ✅ Применено.
- **G.A1.20 `control.05`**: «Вы говорите о себе. Передайте «Merg mâine» формой будущего с voi.» — ✅ Применено.

### G.A1.21–24 (автор A1-g)
- G.A1.21 `control.05`: `Am citit cartea până la sfârșit`; `retention.01`: `Ieri ei au venit`. — ✅ Применено.
- G.A1.22 `control.04`: `Anei` (ответ на «кому?»). — ✅ Применено уточнение по ревью. ⏭ `Anei` подходит к вопросу «кому?». После ревью условие стало вопросом о форме местоимения: Ана говорит о себе, ключ `Îmi`, варианты `Îmi` / `Îți` / `Îi`, имя не нужно.
- G.A1.23 `practice.09`: `Îmi este frig.`; `control.05`, `retention.03`: `Am nevoie de programare`; аудирование `transferQuestions.0`: `I-e sete`. — ✅ Применено.
- G.A1.24 `practice.02`: `însă`; `practice.03`: `fiindcă`, `deoarece`; `practice.04`: `după aceea`, `pe urmă`; `practice.14`: `Pentru că lucrez, nu vin`; `control.03`, `retention.02`: `Am mers ieri la curs`. — ✅ Применено.
- Ревью A1-g (astra): G.A1.23 `control.05`, `retention.03` — принимать `Am nevoie de programare` (одобрено ревьюером); `practice.09` — `Îmi e frig`; G.A1.24 `practice.12` — `fiindcă`/`deoarece`; `control.03`, `retention.02` — уточнить «о себе» или принимать `Ieri au mers la curs`; G.A1.21 `retention.01` — `Ei ieri au venit`; G.A1.22 `control.04` — prompt «Кто произносит реплику? Выберите имя»; G.A1.21 `listening.transferQuestions[1].prompt` «Кто купил гид?» → «путеводитель»; G.A1.23 `control.02`, `.06`, `retention.01` — ответ виден в prompt. **G.A1.24 `listening.script`**: «Mulțumesc, Paul.» → «Mulțumesc! Cu drag, Paul.» (запятая делает Paul обращением; ключ считает Паула автором). — ✅ Применено. ⏭ `Ieri au mers la curs` меняет лицо. Уточнено, что автор пишет о себе. Сценарий `G.A1.24` изменён после проверки озвучки: текст читает браузер, привязанного аудиофайла или хеша сценария нет.

## Правки по двум ревью (код + лингвистика) к пакету GRADING_RULES 4

- ✅ Тесты: в тесте импорта `rules === 4` проверяется литералом. Добавлен тест со старой квитанцией `control` (rules 3, G.A1.24.control.03): после воспроизведения оценка прежняя (точность 0,5, самостоятельного освоения нет), после импорта — новая (точность 1, освоение засчитано).
- ✅ MUST-FIX: G.B2.24 `control.01` без `o lămurire`; G.A0.02 `retention.03` принимает `În România` (регистр сохранён, `în românia` / `În românia` отклоняются); G.A1.22 `control.04` — вопрос о форме `Îmi`; G.A1.16 `retention.lectura-aplicata` — время словами в условии; G.B2.18 — условие просит относительное местоимение, только `ceea ce`; G.B2.23 `practice.05` — подсказка без требования соединить слова; G.A1.24 `control.03`, `retention.02` — `Am mers la curs ieri`; G.B2.19 `retention.06` — `drept urmare`; G.B2.14 `practice.06`, `.14` — день относительно реплики, без названия дня недели; G.A1.09 `control.06` — ответ не напечатан в условии.
- ✅ SHOULD-FIX: разборы и подсказки согласованы с расширенными ключами (A1.01, A1.02, A1.03, A1.10, A1.12, A1.13, A1.14, A1.18, A1.19, A1.23, A1.24, A0.08, B2.13, B2.26, B2.27, B2.31); G.A1.11 `practice.03` и G.A1.16 `practice.02` — ключи сужены до `fac` и `lunea` (`prepar` и `în fiecare luni` добавлены этим же пакетом); B2.12 `retention.05` и B2.31 `retention.03` — формулировки без «полный/краткий инфинитив» и «местоимение»; G.A1.03 `practice.16` принимает `Sunteți dumneavoastră vecinul?`; G.A0.08 `retention.03` — имена по-русски и «латиницей»; G.B2.30 `retention.07` — рамка `în jur ___ șase răspunsuri` (ответ `de` остаётся однозначным); русские падежи имён в G.A1.09 `retention.02`, G.A1.13 (аудирование) и «знак процента» в G.B2.30 `retention.06`.
- ✅ G.B2.12 `practice.02`, `.10`, `control.02`, `retention.01`: «Используйте связку из одного или двух слов» — `pentru ca să` обоснованно не принимается.

## Итог пакета GRADING_RULES 4

В колонке ✅ каждое изменённое упражнение, вопрос аудирования или сценарий учтены один раз. В колонке ⏭ посчитаны отклонённые предложения, включая варианты, для которых уточнили условие.

| Глава | ✅ | ⏭ |
|---|---:|---:|
| A0.02 | 4 | 0 |
| A0.03 | 5 | 0 |
| A0.04 | 3 | 0 |
| A0.05 | 1 | 0 |
| A0.06 | 3 | 0 |
| A0.08 | 4 | 0 |
| A1.01 | 2 | 0 |
| A1.02 | 3 | 0 |
| A1.03 | 2 | 1 |
| A1.05 | 4 | 2 |
| A1.06 | 7 | 1 |
| A1.09 | 3 | 2 |
| A1.10 | 3 | 0 |
| A1.11 | 4 | 0 |
| A1.12 | 1 | 0 |
| A1.13 | 5 | 0 |
| A1.14 | 3 | 0 |
| A1.16 | 9 | 0 |
| A1.17 | 2 | 1 |
| A1.18 | 1 | 0 |
| A1.19 | 4 | 0 |
| A1.20 | 2 | 0 |
| A1.21 | 3 | 0 |
| A1.22 | 1 | 1 |
| A1.23 | 7 | 0 |
| A1.24 | 8 | 1 |
| B2.11 | 4 | 3 |
| B2.12 | 12 | 1 |
| B2.13 | 8 | 0 |
| B2.14 | 3 | 0 |
| B2.15 | 8 | 1 |
| B2.18 | 4 | 2 |
| B2.19 | 15 | 0 |
| B2.20 | 13 | 0 |
| B2.22 | 6 | 1 |
| B2.23 | 6 | 2 |
| B2.24 | 9 | 0 |
| B2.26 | 4 | 0 |
| B2.27 | 5 | 0 |
| B2.30 | 15 | 0 |
| B2.31 | 8 | 4 |
| B2.32 | 6 | 0 |
| Всего | 220 | 23 |

В B2.18 отклонены два варианта, `fapt care` и `lucru care`. Каждый учтён один раз на все четыре задания.

## Изменённые условия в пакете GRADING_RULES 4

- **G.B2.11.practice.06** — «Вставьте только пропущенный фрагмент: Înainte ___, citește.» → «Дополните фразу, выразив действие «подписать» инфинитивом. Впишите только пропуск: Înainte ___, citește.»
- **G.B2.11.practice.14** — «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Înainte «de semnat», citește.» → «Выразите действие «подписать» инфинитивом. Впишите только замену: Înainte «de semnat», citește.»
- **G.B2.11.retention.02** — «Вернитесь к правилу без подсказок и дополните: Înainte ___, verifică ușa.» → «Дополните фразу, выразив действие «уйти» инфинитивом: Înainte ___, verifică ușa.»
- **G.B2.11.control.08** — «Приведите выделенный фрагмент к указанному смыслу и конструкции, сохранив остальную фразу. Ответ — только замена: Am început «să învață».» → «Исправьте выделенную конструкцию с să и впишите её целиком: Am început «să învață».»
- **G.B2.12.practice.02** — «Вставьте только пропущенный фрагмент: Am venit ___ discutăm.» → «Вставьте только пропущенный фрагмент: Am venit ___ discutăm. Используйте связку из одного или двух слов.»
- **G.B2.12.practice.10** — «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Am venit «pentru că» discutăm.» → «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Am venit «pentru că» discutăm. Используйте связку из одного или двух слов.»
- **G.B2.12.control.02** — «Приведите выделенный фрагмент к указанному смыслу и конструкции, сохранив остальную фразу. Ответ — только замена: Economisim «pentru că» renovăm sala.» → «Приведите выделенный фрагмент к указанному смыслу и конструкции, сохранив остальную фразу. Ответ — только замена: Economisim «pentru că» renovăm sala. Используйте связку из одного или двух слов.»
- **G.B2.12.retention.01** — «Вернитесь к правилу без подсказок и дополните: Am repetat ___ mă audă.» → «Вернитесь к правилу без подсказок и дополните: Am repetat ___ mă audă. Используйте связку из одного или двух слов.»
- **G.B2.12.retention.05** — «Поставили дополнительную лампу ради чтения. Дополните: Am pus o lampă pentru ___. Используйте a putea citi.» → «Поставили дополнительную лампу, чтобы иметь возможность читать. Дополните Am pus o lampă pentru ___, поставив глагол «мочь» в инфинитив с a, а «читать» — в инфинитив без a.»
- **G.B2.13.retention.06** — «Передайте контраст отдельным наречием: E riscant. ___, încercăm. Используйте totuși.» → «Передайте значение «тем не менее» одним наречием: E riscant. ___, încercăm.»
- **G.B2.14.practice.06** — «Вставьте только пропущенный фрагмент: Luni a spus că va veni ___.» → «Вставьте только пропущенный фрагмент: Luni Ana a spus că va veni ___. Назовите день относительно момента исходной реплики, без названия дня недели.»
- **G.B2.14.practice.14** — «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Luni a spus că va veni «mâine».» → «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Luni Ana a spus că va veni «mâine». Назовите день относительно момента исходной реплики, без названия дня недели.»
- **G.B2.14.retention.05** — «Прямая реплика: «Cine conduce echipa?» Вставьте начало косвенного вопроса после a întrebat.» → «Она спросила, кто руководит командой. Впишите весь косвенный вопрос после a întrebat, используя a conduce и echipă.»
- **G.B2.18.practice.06** — «Вставьте только пропущенный фрагмент: A întârziat, ___ ne-a surprins.» → «Вставьте относительное местоимение, отсылающее ко всему предыдущему сообщению: A întârziat, ___ ne-a surprins.»
- **G.B2.18.practice.14** — «Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: A întârziat, «care» ne-a surprins.» → «Приведите выделенный фрагмент к указанному смыслу и конструкции. Нужно относительное местоимение, отсылающее ко всему предыдущему сообщению. Ответ — только замена: A întârziat, «care» ne-a surprins.»
- **G.B2.18.control.05** — «Восстановите фрагмент для указанного смысла вместо формы «cine»: Au schimbat ora, ___ ne încurcă.» → «Восстановите относительное местоимение, отсылающее ко всему предыдущему сообщению, вместо формы «cine»: Au schimbat ora, ___ ne încurcă.»
- **G.B2.18.retention.04** — «Вернитесь к правилу без подсказок и дополните: A refuzat, ___ a schimbat planul.» → «Вернитесь к правилу без подсказок и дополните относительным местоимением, отсылающим ко всему предыдущему сообщению: A refuzat, ___ a schimbat planul.»
- **G.B2.15.retention.04** — «Вернитесь к правилу без подсказок и дополните: Poate ___ mâine.» → «Передайте «Он может прийти завтра». Дополните Poate ___ mâine, используя краткий инфинитив.»
- **G.B2.15.retention.05** — «Предполагается прошлое повреждение: E posibil ___. Используйте să fi и a cădea для объекта.» → «Возможно, предмет упал. Дополните E posibil ___. Используйте să fi и глагол a cădea.»
- **G.B2.19.control.09** — «В абзаце нет основания тезиса. Вставьте причинный союз с deoarece: Alegem varianta B ___ are costuri fixe.» → «Обоснуйте выбор: Alegem varianta B ___ are costuri fixe. Вставьте нейтральный причинный союз.»
- **G.B2.19.retention.06** — «Два предложения дают основание и итог. Дополните: Bugetul este insuficient; ___, reducem etapa. Используйте prin urmare.» → «Вставьте маркер логического вывода: Bugetul este insuficient; ___, reducem etapa.»
- **G.B2.20.control.03** — «Восстановите фрагмент для указанного смысла вместо формы «Cu toate acestea că»: ___, avantajul rămâne.» → «Восстановите фрагмент для указанного смысла вместо формы «Deși»: ___, avantajul rămâne.»
- **G.B2.20.control.10** — «Добавьте уступительный переход после признанного риска: Există riscuri. ___, un test mic este posibil. Используйте totuși.» → «После признания риска добавьте маркер со значением «тем не менее»: Există riscuri. ___, un test mic este posibil.»
- **G.B2.20.retention.05** — «Ограничьте согласие предметом: Aveți dreptate ___ costului. Используйте în privința.» → «Уточните, что согласие касается стоимости: Aveți dreptate ___ costului. Вставьте оборот с существительным privință.»
- **G.B2.20.retention.07** — «Назовите условие пересмотра: Aș schimba decizia ___ testul ar eșua. Используйте dacă.» → «Назовите условие пересмотра: Aș schimba decizia ___ testul ar eșua. Вставьте нейтральный однословный союз со значением «если».»
- **G.B2.22.control.02** — «Приведите выделенный фрагмент к указанному смыслу и конструкции, сохранив остальную фразу. Ответ — только замена: Ați putea «precizați» ce așteptați?» → «Замените выделенную форму кратким инфинитивом, сохранив остальную фразу: Ați putea «precizați» ce așteptați?»
- **G.B2.23.control.05** — «Восстановите фрагмент для указанного смысла вместо формы «am putea fi terminat»: Dacă reducem paginile, ___ termina mai devreme.» → «Восстановите фрагмент для указанного смысла вместо формы «am putea fi terminat»: Dacă reducem numărul de pagini, ___ termina mai devreme.»
- **G.B2.24.control.09** — «Укажите предмет нового письма: Vă contactez ___ factura duplicată. Используйте în legătură cu.» → «Укажите предмет нового письма: Vă contactez ___ factura duplicată. Вставьте оборот с существительным legătură.»
- **G.B2.24.retention.07** — «Проверьте адресата-женщину: ___ doamnă directoare. Вставьте форму stimat.» → «Дополните обращение к директору-женщине формой слова stimat: «___ doamnă directoare,»»
- **G.B2.26.control.07** — «Восстановите фрагмент для указанного смысла вместо формы «la»: Nu avem informații ___ eșantion.» → «Восстановите фрагмент для указанного смысла вместо формы «la»: Nu avem informații ___ acest eșantion.»
- **G.B2.27.control.02** — «Замените выделенное выражение словом eventual со смыслом возможного дополнительного варианта: Putem discuta «în cele din urmă» și mâine.» → «Замените выделенный фрагмент одним наречием со значением «при необходимости»: Putem discuta «în cele din urmă» și mâine.»
- **G.B2.30.practice.13** — «Замените точное число приблизительной оценкой с помощью aproximativ: «Exact» o sută de persoane au răspuns.» → «Замените выделенное слово маркером приблизительной оценки: «Exact» o sută de persoane au răspuns.»
- **G.B2.30.control.07** — «Восстановите фрагмент для указанного смысла вместо формы «același»: Comparăm ___ perioadă în doi ani.» → «Восстановите фрагмент для указанного смысла вместо формы «același»: Comparăm ___ perioadă din doi ani diferiți.»
- **G.B2.30.control.09** — «Время изменилось с15до12минут. Дополните: a scăzut ___ trei minute.» → «Время изменилось с 15 до 12 минут. Дополните: a scăzut ___ trei minute.»
- **G.B2.30.control.10** — «Доля выросла с40%до50%. Какова разница в процентных пунктах? Ответьте числом.» → «Доля выросла с 40% до 50%. Какова разница в процентных пунктах? Ответьте числом.»
- **G.B2.30.retention.05** — «От12к18: укажите начальную рамку a crescut ___ douăsprezece la optsprezece.» → «Время выросло с 12 до 18 минут. Укажите выражение для начальной величины: a crescut ___ douăsprezece la optsprezece minute.»
- **G.B2.30.retention.06** — «Число выросло с8до12. Укажите относительный рост в процентах, с символом%.» → «Число выросло с 8 до 12. Укажите относительный рост в процентах, со знаком процента.»
- **G.B2.30.retention.07** — «Около60ответов: заполните устойчивую рамку în jur ___ șaizeci de răspunsuri.» → «Около шести ответов: заполните устойчивую рамку în jur ___ șase răspunsuri.»
- **G.B2.31.practice.01** — «Вставьте только пропущенный фрагмент: Povestea ___ într-un sat.» → «Вставьте форму a se desfășura в настоящем времени: Povestea ___ într-un sat.»
- **G.B2.31.practice.07** — «Вставьте только пропущенный фрагмент: Autorul reușește ___ tensiune.» → «Дополните фразу формой a crea: Autorul reușește ___ tensiune.»
- **G.B2.31.retention.03** — «Вернитесь к правилу без подсказок и дополните: Reacția mea nu reprezintă ___ spectatorii.» → «Вставьте слово со значением «все», согласовав его со spectatorii: Nu ___ spectatorii au avut aceeași reacție.»
- **G.B2.32.retention.05** — «Решение принято раньше выступления. Вставьте a decide для noi в предпрошедшем: Noi ___ deja.» → «Решение принято раньше выступления. Вставьте a decide для noi в предпрошедшем. Используйте форму с -ră-: Noi ___ deja.»
- **G.A0.02.practice.11** — «Исправьте указанную ошибку; запишите всю правильную строку: si» → «Исправьте написание союза «и» и запишите его целиком: si.»
- **G.A0.02.practice.12** — «Исправьте указанную ошибку; запишите всю правильную строку: tara» → «Исправьте написание слова «страна» в словарной форме без артикля. Запишите слово целиком: tara.»
- **G.A0.02.practice.10** — «Исправьте указанную ошибку; запишите всю правильную строку: Romînia» → «Исправьте написание названия страны и запишите его целиком: Romînia»
- **G.A0.02.retention.03** — «Карточки: «în — в; și — и». На подписи маршрута требуется «в Румынии», не союз. Дополните всю подпись: «___ România».» → «Подпишите маршрут по-румынски: «в Румынии». Выберите подходящее слово из карточек «în — в; și — и» и напишите всю подпись.»
- **G.A0.03.practice.09** — «Исправьте указанную ошибку; запишите всю правильную строку: mâr» → «Исправьте написание слова «яблоко» и запишите его целиком: mâr.»
- **G.A0.03.retention.02** — «В карточке «nor — облако; bun — хороший» вычеркнуты гласные. Нужна подпись к облаку, не оценка качества. Восстановите румынское слово.» → «В карточке «n_r — облако; b_n — хороший» вычеркнуты гласные. Нужна подпись к облаку, не оценка качества. Восстановите румынское слово.»
- **G.A0.03.retention.03** — «В списке «pomi, taxi» только второе слово обозначает транспорт. Выпишите его конечную букву, которая здесь образует полный слог.» → «В списке «pomi, taxi» только второе слово обозначает транспорт. Выпишите его конечную букву, которая здесь служит гласным второго слога.»
- **G.A0.04.practice.11** — «Исправьте указанную ошибку; запишите всю правильную строку: otel» → «Исправьте написание слова «гостиница» и запишите его целиком: otel.»
- **G.A0.04.practice.12** — «Исправьте указанную ошибку; запишите всю правильную строку: tară» → «Исправьте написание слова «страна» и запишите его целиком: tară.»
- **G.A0.06.practice.11** — «Исправьте указанную ошибку; запишите всю правильную строку: un studenți» → «Исправьте ошибку, сохранив значение «один студент». Запишите всю строку: un studenți.»
- **G.A0.08.retention.03** — «Ana пишет țară правильно, но не узнаёт его в записи. Paul понимает запись, но пишет tara. Кому прежде нужна проверка scriere? Ответ именем.» → «Ана пишет țară правильно, но не узнаёт слово в печатном тексте. Паул узнаёт слово в печатном тексте, но пишет tara. Кому прежде нужна проверка scriere? Ответьте именем латиницей.»
- **G.A0.08.questions:1** — «Какое слово говорит Paul?» → «Какое слово Paul просит Ану написать?»
- **G.A1.02.practice.12** — «Исправьте указанную ошибку; запишите всю правильную строку: Sunt douăzeci de ani.» → «Скажите, что вам двадцать лет. Исправьте фразу и запишите её целиком: Sunt douăzeci de ani.»
- **G.A1.03.practice.16** — «Обратитесь вежливо к одному: «Tu ești vecinul?»» → «Вы ищете конкретного соседа. Задайте одному человеку вопрос вежливо, с явным местоимением: «Tu ești vecinul?»»
- **G.A1.05.practice.05** — «Вставьте только пропущенный фрагмент: Vreau ___ apă. Перевод: Я хочу немного воды.» → «Вставьте только неопределённый артикль: Vreau ___ apă. Перевод: Я хочу немного воды.»
- **G.A1.05.practice.06** — «Вставьте только пропущенный фрагмент: Avem ___ scaune. Перевод: У нас есть несколько стульев.» → «Вставьте только неопределённый артикль: Avem ___ scaune. Перевод: У нас есть несколько стульев.»
- **G.A1.05.practice.11** — «Исправьте указанную ошибку; запишите всю правильную строку: niște copil» → «Исправьте ошибку, сохранив значение «несколько детей». Запишите всю строку: niște copil.»
- **G.A1.05.practice.15** — «Замените o carte неопределённой группой.» → «Передайте «несколько книг» с помощью неопределённого артикля.»
- **G.A1.06.practice.02** — «Вставьте только пропущенный фрагмент: ___ este pe masă. Перевод: Книга на столе.» → «Вы уже говорили о книге. Скажите, что она на столе. Впишите пропущенное существительное с определённым артиклем: ___ este pe masă.»
- **G.A1.06.practice.04** — «Вставьте только пропущенный фрагмент: ___ este aici. Перевод: Мальчик здесь.» → «Вы ищете знакомого мальчика. Скажите, что он здесь. Впишите пропущенное существительное с определённым артиклем: ___ este aici.»
- **G.A1.06.practice.05** — «Вставьте только пропущенный фрагмент: ___ este mică. Перевод: Дом маленький.» → «Вы обсуждаете дом на фотографии. Скажите, что он маленький. Впишите пропущенное существительное с определённым артиклем: ___ este mică.»
- **G.A1.06.practice.06** — «Вставьте только пропущенный фрагмент: ___ sunt albe. Перевод: Стулья белые.» → «Вы обсуждаете стулья на фотографии. Скажите, что они белые. Впишите пропущенное существительное с определённым артиклем: ___ sunt albe.»
- **G.A1.06.practice.07** — «Вставьте только пропущенный фрагмент: ___ sunt acasă. Перевод: Дети дома.» → «Вы знаете, о чьих детях идёт речь. Скажите, что они дома. Впишите пропущенное существительное с определённым артиклем: ___ sunt acasă.»
- **G.A1.06.practice.08** — «Вставьте только пропущенный фрагмент: Unde este ___? Перевод: Где телефон?» → «Вы спрашиваете про телефон, который только что лежал на столе. Впишите пропущенное существительное с определённым артиклем: Unde este ___?»
- **G.A1.06.practice.09** — «Исправьте указанную ошибку; запишите всю правильную строку: o cartea» → «Исправьте группу, сохранив значение «какая-то книга»: o cartea.»
- **G.A1.09.practice.15** — «Вставьте «её»: «scaunele ...».» → «Вставьте неизменяемую форму со значением «её»: «scaunele ...».»
- **G.A1.09.retention.02** — «В записке только два владельца: Ana и Dan. Книга принадлежит Ana, не Dan. Завершите «Cartea ... este aici» короткой формой третьего лица.» → «В записке только два владельца: Ana и Dan. Книга принадлежит Ане, а не Дану. Завершите «Cartea ... este aici» коротким неизменяемым словом со значением «её».»
- **G.A1.09.control.06** — «В «cărțile dumneavoastră» какое слово обозначает вежливого владельца?» → «Вы говорите владельцу книг «Ваши книги». Чем дополнить «cărțile ___» при вежливом обращении?»
- **G.A1.10.practice.somn-tu** — «Однокурсник спит днём. Вставьте форму a dormi: «Tu ___ ziua».» → «Однокурсник спит днём. Дополните «Tu ___ ziua» формой того же глагола, что в «Noi dormim noaptea».»
- **G.A1.11.practice.03** — «Вставьте только пропущенный фрагмент: Eu ___ o cafea. Перевод: Я готовлю кофе.» → «Вставьте форму a face для eu: Eu ___ o cafea. Перевод: Я готовлю кофе.»
- **G.A1.11.practice.panou-la-gara** — «Обе группы видят табло. Впишите a vedea («видеть») в каждую фразу. Запишите ответы по порядку через запятую.» → «Моя сестра видит табло в холле, а мы видим табло на платформе. Впишите a vedea («видеть») в каждую фразу. Запишите ответы по порядку через запятую.»
- **G.A1.11.retention.lectura-aplicata** — «Radu идёт на занятие. Дополните «Radu ___ la curs» формой a merge.» → «Radu идёт на занятие. Дополните «Radu ___ la curs» формой того же глагола, что в «Noi mergem la curs».»
- **G.A1.13.transferQuestions:0** — «Где сумка в начале поиска?» → «Где чемодан в начале поиска?»
- **G.A1.13.transferQuestions:1** — «Какого цвета сумка Irina?» → «Какого цвета чемодан Ирины?»
- **G.A1.14.control.03** — «Преобразуйте «Sunt în magazin» в вход внутрь с Intru.» → «Вы уже умеете сказать «Sunt în magazin». Теперь скажите, что входите в магазин. Начните с Intru.»
- **G.A1.16.practice.02** — «Вставьте только пропущенный фрагмент: Lucrez ___. Перевод: Я работаю по понедельникам.» → «Запишите день недели одним словом с определённым артиклем: Lucrez ___. Перевод: Я работаю по понедельникам.»
- **G.A1.16.retention.lectura-aplicata** — «Семинар указан как «joi, ora 14.00». Впишите число часов в подтверждение «Vin joi la ora ___», используя цифры.» → «Семинар указан как «joi, la ora paisprezece». Дополните «Vin joi la ora ___»: запишите время цифрами, с минутами или без.»
- **G.A1.19.practice.08** — «Вставьте только пропущенный фрагмент: Tu vrei să ___ o cafea? Перевод: Ты хочешь приготовить кофе?» → «Вставьте только пропущенный фрагмент: Tu vrei să ___ o cafea? Перевод: Ты хочешь приготовить кофе? Используйте a face.»
- **G.A1.19.practice.12** — «Исправьте указанную ошибку; запишите всю правильную строку: Noi vrem să fac o pauză.» → «Вся группа хочет сделать перерыв. Исправьте форму после să и запишите всю фразу: Noi vrem să face o pauză.»
- **G.A1.19.control.04** — «Впишите третью форму veni после să: «Ana vrea să ...».» → «Впишите форму глагола a veni для третьего лица единственного числа после să: «Ana vrea să ...».»
- **G.A1.20.control.05** — «Из «Merg mâine» сделайте явное будущее с voi.» → «Вы говорите о себе. Передайте «Merg mâine» формой будущего с voi.»
- **G.A1.21.transferQuestions:1** — «Кто купил гид?» → «Кто купил путеводитель?»
- **G.A1.22.control.04** — ««Ana: Îmi plac merele». Кому нравятся яблоки?» → «Ана говорит о себе: «___ plac merele». Выберите форму для пропуска.»
- **G.A1.23.control.02** — ««Mi-e sete»: какое ощущение названо, frig/sete?» → «Какое слово завершает фразу «Mi-e ___» со значением «Мне хочется пить»?»
- **G.A1.23.control.06** — «Запись: «Marți, la 16:00». Выпишите время цифрами для подтверждения.» → «Запись: «Marți, la ora șaisprezece». Выберите время в цифровом формате с часами и минутами.»
- **G.A1.23.retention.01** — «Ana сказала «Mi-e sete». Теперь Ana и Paul оба хотят пить и говорят вместе. Перепишите ощущение с ne e, не меняя sete.» → «Ana сказала «Mi-e sete». Теперь Ana и Paul оба хотят пить и говорят вместе. Перепишите фразу от их имени, используя ne и краткую форму a fi.»
- **G.A1.24.control.03** — «Измените сегодняшний факт на вчерашний: «Azi merg la curs».» → «Вы говорите о себе. Перенесите сегодняшний факт на вчера: «Azi merg la curs».»
- **G.A1.24.retention.02** — «Сообщение «Ieri merg la curs. Azi sunt acasă. Mâine o să vin» содержит одну временную ошибку. Исправьте только первую фразу.» → «Вы пишете о себе. Сообщение «Ieri merg la curs. Azi sunt acasă. Mâine o să vin» содержит одну временную ошибку. Исправьте только первую фразу.»

## Этап 1 программы pre-waves (2026-12-12)

Сравнение с `72f4ea0` в рамках ещё не выпущенных правил 4. Сводка выше относится к исходному пакету. Здесь изменены 33 упражнения. Ещё пять проверены без правок. ID в таблице приведены без префикса `G.`.

В нейтральной речи для вывода или результата принимаются десять связок — `prin urmare`, `drept urmare`, `așadar`, `în consecință`, `deci`, `ca urmare`, `astfel`, `de aceea`, `ca atare`, `din acest motiv`. Внутри сложного предложения перед сказуемым без промежуточной запятой подходят также `așa că` и `astfel că`. В полных ответах меняется только связка. В официальной просьбе набор сужен до девяти вариантов, поскольку краткое `deci` звучит слишком разговорно для выбранного тона письма.

| ID | Было | Стало | Почему |
|---|---|---|---|
| A0.04.retention.02 | Различие в `hotel / cheie` объяснено заранее | Две карточки по буквам, ответ `gheață` | Ученик сам отличает `gh` перед e от начальной h в `hartă`. |
| A0.04.retention.03 | На карте уже есть `sud` | Исправить `sut` на `sud` | Проверяется конечная согласная в названии юга. |
| A2.04.control.o1.1 | `O caut pe Irina.` | `O întâlnesc pe Mara.` | Новая встреча, прежнее различие между человеком и местом. |
| A2.04.control.o3.1 | `Le invit pe fete.` | `Le salut pe vecine.` | Женское множественное число в новом приветствии. |
| A2.04.retention.lectura-aplicata | `Ana îl caută ___ Paul` | `Radu o așteaptă ___ Sofia` | Другие люди и действие, перед именем по-прежнему нужно `pe`. |
| B1.17.practice.o3.1 | 4 связки | 12 связок | Нейтральный рассказ о реакции на холод. |
| B1.17.practice.o3.3 | 4 фразы | 12 фраз | Оплата картой стала следствием отсутствия наличных. |
| B1.17.control.o3.2 | 4 фразы | 12 фраз | Выбор другой группы вызван нехваткой мест. |
| B1.17.o3.recovery | `așadar` | Без изменений | Требуется выписать слово из цитаты. |
| B1.18.practice.o3.1 | `așa că`, `astfel că` | 12 связок | Рассказчик ушёл из-за позднего часа. |
| B1.18.practice.o3.3 | 2 фразы | 12 фраз | Знание получено в результате проверки. |
| B1.18.control.o3.2 | 2 фразы | 12 фраз | Другой поезд уже выбран из-за нехватки мест. |
| B1.20.practice.o1.3 | 3 фразы, подсказан предлог | 10 фраз, подсказка о смысле | Выбор маршрута следует из доводов. |
| B1.20.retention.o1.1 | Итог смешан со следствием | Завершение выступления, `În concluzie` или `În încheiere` | «В заключение» прямо указывает на конец речи. Причинная связь этого не выражает. |
| B1.20.practice.o3.3 | 4 фразы | 10 фраз | Нехваткой времени объясняется перенос визита. |
| B1.20.retention.o3.1 | 4 связки | 10 связок | Вывод о неполной заявке из отсутствия подписи. Официальное письмо не задано. |
| B1.20.retention.lectura-aplicata | Требовалось два слова с `urmare`, принималось только `Prin urmare` | 10 связок, без лексической подсказки | Лист ожидания открывают из-за нехватки мест. |
| B1.25.practice.o2.3 | `Deci vin la zece, corect?` | Без изменений | Исправляется только последнее слово реплики. |
| B1.28.practice.o2.2 | 5 фраз | 12 фраз | Нейтральный отчёт о решении продолжить работу. |
| B1.28.control.o2.2 | 10 фраз | 24 фразы | Следствие отсутствия ответа. Сохранены обе формы отрицания, `Nu am` и `N-am`. |
| B2.12.retention.05 | Указано, где поставить `a` | Два значения по-русски и требование двух инфинитивов | В `a putea citi` ученик сам распределяет частицы. |
| B2.13.retention.06 | Значение «тем не менее», одно наречие | Без изменений, `Totuși` | Готовый ответ уже убран. В рамке нужна однословная уступка. |
| B2.19.practice.04 | 3 связки | 10 связок | Пересмотр плана вызван превышением бюджета. |
| B2.19.practice.12 | 3 замены | 10 замен | Решение следует из превышения бюджета. Маркер примера исключён. |
| B2.19.control.03 | 3 связки | 10 связок | Отсутствие подтверждения ведёт к отсрочке. |
| B2.19.control.09 | Уже дано описание причины | Без изменений, `deoarece`, `pentru că`, `fiindcă`, `întrucât` | Нужен нейтральный причинный союз перед основанием выбора. |
| B2.19.retention.04 | 3 связки | 10 связок | Рекомендация пилотного этапа завершает нейтральное рассуждение. |
| B2.19.retention.06 | 5 связок, включая `drept urmare`, условие уже открыто | 10 связок | Нехватка средств объясняет сокращение этапа. |
| B2.20.control.10 | 3 варианта уступки | Ещё `Cu toate astea`, `În ciuda acestui fapt`, `Chiar și în aceste condiții` | В обсуждении можно признать риск и всё же предложить пробу. |
| B2.20.retention.05 | Указано `privință` | `în privința`, `în problema`, `în chestiunea` | Область согласия задаётся по смыслу. Все три оборота допускают родительный `costului`. |
| B2.20.retention.07 | Нейтральное однословное «если» | Без изменений, `dacă` | Ключ уже скрыт. Книжные и многословные формы вне заданного регистра и формата. |
| B2.23.control.01 | `amânăm` и `a amâna` в условии | Перенос работы описан по-русски | Ученик вспоминает `amâna` после `am putea`. |
| B2.23.retention.02 | Повтор примера об обещанном сроке и `a garanta` | Доставка к пятнице, `garanta` или `asigura` | В переговорах оговаривают, что не могут гарантировать или обеспечить доставку. |
| B2.23.control.11 | Указано `a garanta` | Русский смысл, `garanta` или `asigura` | Предел обязательств касается успеха. После `putem` нужен краткий инфинитив. |
| B2.24.control.09 | Подсказано `legătură` | `în legătură cu`, `cu privire la`, `referitor la`, `în ceea ce privește`, `privind`, `despre` | Обороты делового и нейтрального стиля вводят тему письма с заданной формой `factura duplicată`. |
| B2.25.practice.04 | 4 связки, подсказка о двух словах | 10 связок | Предложение провести тест следует из доводов. |
| B2.32.retention.04 | 4 связки, стиль не указан | Официальная просьба, 9 связок | Для запроса сведений явно задан деловой тон. |
| B2.32.control.11 | Две связки с указанным `urmare` | Нейтральное сообщение о выборе проекта, 10 связок | Ограниченный бюджет служит основанием для решения. |

### Независимое лингвистическое ревью этапа 1 (astra high, 2026-12-12)

Проверены все 38 строк таблицы выше. Правки в 15 упражнениях, числа вариантов в таблице выше даны до этого ревью.

- B1.17.practice.o3.1, B1.17.practice.o3.3, B1.17.control.o3.2, B1.18.practice.o3.1, B1.18.practice.o3.3, B1.18.control.o3.2, B1.28.practice.o2.2: 12 → 24 варианта. Добавлены `așa încât`, `astfel încât`, `motiv pentru care` и варианты обособления связок запятыми. `așa că`, `astfel că`, `așa încât`, `astfel încât`, `motiv pentru care` с запятой сразу после них не принимаются.
- B1.28.control.o2.2: 24 → 48, явно разрешено сокращение `N-am`.
- B1.20.practice.o1.3: 10 → 21, морфологический намёк в условии заменён на `De exemplu` (в снимке подсказок `authored` 543 → 544).
- B1.20.practice.o3.3: 10 → 21, обе записи `Deci alegem…` и `Deci, alegem…`.
- B1.20.retention.o1.1: добавлено `În final`.
- B2.19.retention.04: добавлено `În concluzie`.
- B2.20.control.10: добавлены `În pofida acestui fapt`, `Și totuși`.
- B2.24.control.09: добавлено `privitor la`.
- B2.25.practice.04: уточнена подсказка (ключи прежние: новый ключ менял порядок практики и ломал воспроизведение истории).

Осталось на этап 3 (перенос навыка): ситуации в B1.17.control.o3.2, B1.18.control.o3.2, B1.20.retention.o3.1, B1.28.control.o2.2, B2.13.retention.06, B2.20.control.10 дословно повторяют примеры главы. B2.32.retention.04: запрет `deci` в официальной просьбе — редакционное решение, ревьюер считает его спорным; пересмотреть на этапе 3.

### Ревью этапа 1, круг 1 (постоянный ревьюер, CHANGES REQUESTED R01–R05)

- R05: B2.32.retention.04 принимает `Deci` (10 вариантов). Значение следствия нормативно (DEX), в разборе рекомендовано `Prin urmare` / `În consecință` для официального письма. Строка «9 связок» выше устарела.
- R02: G.B2.07 П4 — общий шаблон `Regizorul a indicat {}.` снят (засчитывал «Regizorul a indicat fereastra.»); `format: "full"` с явными полными ответами («Reperul este fereastra», «Regizorul a indicat masa de lângă fereastră»). П3 принимает `pe masa de lângă fereastră`. G.B2.27 О2: круговой ключ `actualul` удалён.
- R01/R03/R04: формат ответа обязателен для каждого вопроса аудирования (`frames`, `format: "full"` или `format: "short"`), подсказка формата у каждого вопроса, образец полного ответа с заглавной буквой, ASCII-кавычки принимаются; см. `docs/audits/2026-12-12-stage1/listening-frames.md`.
- В этап 3 добавлено B2.30.control.08: контекст показывает принимаемый ответ `100%`.
