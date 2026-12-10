# Пропуски в принятых ответах (собрано при ревью Θ3, 10.12.2026)

При переписывании глав Θ3 поля `answers` не менялись: изменение принятых ответов меняет оценку и требует повышения `GRADING_RULES` (AGENTS.md). Ниже — правильные варианты, которые сейчас засчитываются как ошибка. Разборы в главах уже не называют их неверными. Исправлять одним пакетом с повышением `GRADING_RULES` и тестом на воспроизведение старых событий.

## G.A2.19 (относительные местоимения)

- `în care` вместо `unde` (место) — грамматично во всех: `practice.o3.1` (orașul în care locuiesc), `practice.o3.2` (cafeneaua în care ne întâlnim), `practice.o3.3` (școala în care învăț, правка — целое предложение), `control.o3.1` (parcul în care alergăm, правка), `control.o3.2` (biroul în care lucrează Ana), `retention.o3.1` (hotelul în care stăm).
- Аудирование: `questions.0` — `prima`, `prima cameră`; `questions.1` — `un recepționer`, `recepționer`, `recepționerul hotelului`; `questions.3` — `balcon`, `balconul camerei`; `transferQuestions.3` — `liniștit`, `loc liniștit`.

## G.B1.19 (уступка)

- `în ciuda faptului că` и `măcar că` (разг.) — в `practice.o1.1`, `practice.o1.3`, `practice.o3.3`, `control.o1.2`, `control.o3.2`.
- `și totuși`, `cu toate astea` (разг.) — `practice.o2.1`, `practice.o2.3`, `control.o2.2`.
- `chiar și dacă` — `control.o1.1`, `retention.o1.1`.
- `pe de altă parte` — `control.o2.1`, `retention.o2.1`.
- **Ошибка в ключе:** аудирование `transferQuestions[3]` принимает «nu îl consideră acord», а `absența` женского рода → должно быть «nu o consideră acord».
- Пример `încă nu știm vremea` — калька; естественнее `încă nu știm cum va fi vremea`. Связан с `practice.o1.2` (рамка задания и ответы) — менять вместе.

## G.B2.25 (эссе)

- `practice.01`: `Mai întâi`, `Pentru început`.
- `practice.02`, `practice.10`: `De asemenea`, `Pe lângă aceasta`, `Totodată`, `Mai mult`.
- `practice.03`, `practice.11`: `Cu toate acestea`, `Însă`.
- `practice.04`: `Așadar`, `În consecință`, `Deci`.
- `practice.05`, `practice.13`: `De pildă`, `Spre exemplu`, `Bunăoară` (глава сама их учит).
- `practice.06`, `practice.14`: `În final`, `În încheiere`.
- `control.01`: `Doar`. `control.02`: `Când`, `În cazul în care`. `control.03`, `retention.05`: `spre exemplu`. `control.05`: `nu demonstrează`, `nu confirmă`. `control.11`: `e urmat`.

## Задания с неудачной формулировкой (поле `prompt`, менять осторожно)

- `G.A1.08.retention.lectura-aplicata`: «несколько папок» при слове caiet → «тетрадей».
- `G.A1.07.retention.01`: «Описывают стол, не его владелицу Ana…» — странная рамка без контекста.
- `G.A1.08` аудирование: разборы-заглушки («Просьба дана прямо.», «Ghidul acesta.»), вопрос «О каком городе этот ближайший гид?».
- `G.B2.25.retention.04`: в `context` нет точки («…раньше пунктуации Речь о…»).

## G.A1.04 / G.B1.03

- `G.A1.04.control.06` («ответ двумя словами»): добавить `două, doi`, `două și doi`.
- `G.B1.03.practice.o2.1` («Я ответил преподавательнице»): `unei profesoare` тоже верно (в задании не сказано, что преподавательница известна).
- `G.B1.03` аудирование «Кому отправлены документы?»: `documentele coordonatoarei`, `I-am trimis documentele coordonatoarei`. Перенос «Что попросили у владелицы?»: `o copie`, `copie`, `copia planului`.

## G.B2.21 / G.B2.28 / G.B2.29

- **`G.B2.21.practice.04`, `practice.12`: единственный принятый ответ `Stimate domn` ненормативен — обязательно добавить `Stimate domnule`.** Пример и ловушка с «Stimate domn, vă mulțumesc.» — заменить на «Stimate domnule, …» вместе с этим пакетом.
- `G.B2.29.practice.01`, `practice.09`: `adoptăm` (глава сама называет a adopta o decizie). `retention.01`: `Asigurăm`. Необязательно: `practice.02` `adresez`; `G.B2.21.practice.06` `Vă rugăm`; `control.09` `Dumneavoastră ați primit invitația?`.

## G.B2.10 / G.B2.16 / G.B2.17

- **`G.B2.17.practice.07`: `Hotărârea`** (глава сама называет hotărâre синонимом decizie) — самый заметный пропуск.
- `G.B2.16.practice.06`: `de` (Scrisorile au fost trimise de secretară). `practice.04` `sunt depuse`, `control.05` `sunt rezervate` — верный пассив с a fi (подсказка просит se; низкий приоритет).
- `G.B2.10.practice.14`: `cu regulile` (Conform cu regulile верно) — принять или вписать запрет в `prompt`. Низкий приоритет: `retention.04` `unei întrebări`, `retention.06` `directoarei noi`.
- Формулировки: `G.B2.17.retention.07` «безличного заголовка» → «номинального»; `G.B2.17.control.nominalizare-cereri` — условие по-румынски, остальные по-русски.

## G.B2.01 / G.B2.07 / G.B2.08

- **G.B2.08: порядок «существительное + указательное», который глава сама учит, не принимается:** `practice.03` `studentului acestuia`, `practice.04` `studentei acesteia`, `practice.05` `oamenilor acestora`, `control.06` `colegelor acestora`, `retention.02` `persoanei acesteia`; и с прилагательным после: `practice.06` `directoarei noi`, `control.05` `directorului nou`, `retention.05` `profesorului nou`. Либо принять оба порядка, либо указать порядок в `context` (как в `retention.01`).
- G.B2.08: двусмысленность генитив/датив в «I-am trimis lista lui Andrei», «Am transmis mesajul unei vecine» (`control.08`), «I-am dat răspunsul acestei persoane» (`retention.02`), practice 07, 08, 15, 16, 20 — при правке `prompt` переставить адресата вперёд («I-am trimis lui Andrei lista»).
- `G.B2.07.control.11`: `Ați putea să mi-o arătați?` — тоже верно.
- G.B2.01: время в `context` не названо, а принимается только mai-mult-ca-perfect: `practice.01` (`a plecat deja`), `practice.08` (`a plătit deja`), `retention.01` (`locuiau`), `retention.02` (`ai făcut`), `retention.03` (`nu am știut`), `retention.04` (`ați închis`). Либо добавить «в mai-mult-ca-perfect» в `context`, либо расширить ответы. Пример `Înainte de mutare, ei locuiseră la Brașov` (examples, `retention.01`) — естественнее `locuiau`; заменить вместе с этим пакетом.
- Формулировки: контексты без точки между переводом и инструкцией (G.B2.07 control.01/06, retention.01/05; G.B2.08 retention.02/04); `G.B2.08.control.09` начинается со строчной «i-am»; `G.B2.07.control.10` «отдать этот предмет вам» → «мне».

## Третья партия: A2.01/04/10/12/26/28, B1.01/06/10/11/23/28

### G.A2.04
- `practice.o2.2`, `control.o2.2`: при выборе из известной группы возможны «Pe cine îl aștepți?», «Pe cine îl cauți aici?» — ключи покрывают только нейтральные вопросы.
### G.A2.10
- `control.o3.2`, `retention.o3.1`: рамки допускают «Dormeam când a izbucnit furtuna.», «Mă îndreptam spre casă când l-am văzut.» — назвать глагол (a începe / a merge) в задании.
### G.A2.12
- `practice.o1.1`, `retention.o1.1`, `practice.o3.1`: без указания глагола возможны `ies`, `stea` («остаться»), `nu ajung târziu`.
- `retention.o3.1`: «ошибся в номере» допускает «nu noteze greșit» — указать `a greși`.
### G.A2.01
- `retention.o3.1`: «коллеге» допускает `colegului`. Аудирование `transferQuestions[0]`: допустимо `bibliotecară` без артикля.
### G.A2.26
- `practice.o1.3`: «Putem să modificăm ora?»; `retention.o1.1`: «să alegem»; `practice.o2.3`: «Mâine o să plec mai devreme.» / «Mâine am să plec mai devreme.»; `control.o2.2`: «Acum camera nu e liberă.»; аудирование `questions[0]`: «o singură persoană»; `transferQuestions[3]`: «una mai liniștită».
### G.A2.28
- `retention.o1.1`: «Trimit documentele colegei.» двусмысленно (кому/чьи) — рамка без «Îi».
- Аудирование `questions[1]`: вопрос описывает просьбу, а в записи — вопрос о возможности отправить копию. `transferQuestions[3]`: нет точного «dacă trebuie să aduc toate materialele din prima zi».
- Аудирование: «fotografia telefonului» двусмысленно → «o fotografie făcută cu telefonul».
### G.B1.01
- `practice.o2.3`, `control.o2.1`, `control.o3.2`: принять `mergeam`, `locuiam`, `am citit` или уточнить ракурс; `practice.o3.2`: также `am hotărât`.
- `retention.o1.1`: русская формулировка «Мы уже ждали, когда открылась дверь» точнее.
### G.B1.06
- Аудирование `questions[3]`: говорящий хотел пригласить Ирину, а вопрос «Кому предложили…» подразумевает состоявшееся. `transferQuestions[3]`: также «după eticheta scrisă de mână».
### G.B1.10
- `practice.o1.1`, `practice.o1.2`, `control.o1.2`: явное будущее (`voi avea`/`o să am`, `va ploua`/`o să plouă`, `vom primi`/`o să primim`); `control.o1.1`: краткое `e` наряду с `este`.
### G.B1.11
- `practice.o1.1`, `control.o1.1`: «проверен» допускает `controlat` / «Documentele sunt controlate.»
- `control.o1.2`: «Комната убрана» допускает «Camera este aranjată.» — уточнить уборку/чистку.
- `practice.o2.2`, `retention.o2.1`: «Raportul o să fie verificat mâine.»
### G.B1.23
- `practice.o1.1–2`: `Controlul`, «Trebuie să controlez documentele.» — указать `a verifica`.
- `control.o1.2`, `retention.o1.1`: «Înregistrarea la curs începe luni.», `mă înregistrez`.
- `practice.o2.1–2`, `retention.o2.1`: «organizator al întâlnirii», «Ea este organizatoare a cursului.»; «переводчица» → также `interpretă`.
- `practice.o3.2`, `control.o3.2`: «Vreau să vă înștiințez despre schimbare.», «Trebuie să clarificăm diferența.»
### G.B1.28
- `practice.o1.1`: добавить «уже» в русскую формулировку (фон).
- `practice.o2.2`, `control.o2.2`: также `astfel că`, `de aceea`.
- `practice.o2.3`, `control.o3.1`: «Am putea să schimbăm ordinea etapelor.», «Puteți să precizați ce etapă vă interesează?»
- `control.o3.2`: также «După câte știu», «Din ce știu».

### Из лингвистического ревью третьей партии

- `G.A2.04.practice.o3.2`: также `O ascult pe profesoara` (глава говорит, что артикль обычно опускается, а не запрещён).
- `G.A2.10.control.o2.2` (`Vara ___ în grădină`, ключ `lucrați`): настоящее и imperfect различаются только русским «работали» — проверить формулировку.
- `G.A2.01` аудирование, `transferQuestions` «Для кого рассказчик ищет роман?»: принятый `pentru sora lui` — неверно («для его сестры»); убрать, добавить `pentru sora`. Словарь главы: `"ro": "mariei"` → `Mariei`, перевод «к Марии» странный.
- `G.A2.26.control.o3.1`: также «Dacă e posibil, aleg camera liniștită.»; `G.A2.28.control.o2.1`: «Nu știu dacă formularul e complet.»; `G.A2.28.control.o3.2`: «…rezervarea pe marți».
- **`G.A2.28.practice.o3.3`: «Aș dori să clarific o întrebare» — калька «уточнить вопрос»**; естественнее `clarific un detaliu` / `lămuresc o problemă`. Меняется `prompt` и `answers` → только этим пакетом (старый ответ оставить принятым). Вместе с ним заменить строку в таблице форм, примере и контрасте G.A2.28 (5 мест `clarific o întrebare`, 3 места «уточнить один вопрос»).
- `G.B1.10.control.o1.1`: «Dacă e liberă camera, o aleg.» (разбор после этого смягчить); `G.B1.10.practice.o2.3`: «Dacă ar fi mai ieftin, l-aș cumpăra».
- `G.B1.28.practice.o2.2` / `control.o2.2`: также `deci`, `prin urmare`; `control.o3.2`: «Din câte știu eu,».
- G.B1.06: примеры/упражнения с `Mă cheamă` в значении «зовёт меня» конфликтуют с основным «меня зовут» — при правке заменить на `Mă strigă pe mine, nu pe tine` (затрагивает `practice.o2.1`).

## Четвёртая партия: A2.02/11/13/15/17/18, B1.02/12/13/16/18/24

### G.A2.02
- `control.o2.1`: также «Pe Ana? N-o înțeleg.» `retention.lectura-aplicata`: вопрос «Ai văzut cheia?» в прошедшем, рамка «Da, ___ văd pe raft» — в настоящем; согласовать.
### G.A2.11
- `practice.o3.1–3`, `control.o3.1–2`, `retention.o3.1`: рамки допускают `o să` наряду с вариантом на `a avea`. `retention.o1.1`: и `ajungă`, и `sosească`.
### G.A2.13
- `practice.o1.2`: «Du-te înainte!»; `control.o1.1`: «Zi adresa!»; `practice.o2.3`: «Nu zice parola!»; `retention.o2.1`: «Nu te urca în acest autobuz!». `retention.lectura-aplicata`: просьба остаться дома vs рамка «Nu veni aici!» — согласовать.
### G.A2.15
- Аудирование `transferQuestions[0]`, `[3]`: полные ответы «trei sticle de apă», «șase mere».
### G.A2.17
- `control.o1.1`: «Ne întâlnim lângă intrare.»; `practice.o3.1`: `unui magazin`; аудирование `questions[1]`: `către colț`.
### G.A2.18
- `practice.o3.1`: `limba română`; `practice.o3.2`: «Aștept un autobuz.»; `control.o3.2`: «Ascult niște muzică.»; `practice.o2.2`: разговорное «Vorbim de excursie.»?; `retention.o2.1`: «Discutăm programul» требует менять данное `program` — при пересмотре рамки.
### G.B1.12
- `control.o1.2`: «Se dau în chirie camere.»; `retention.o1.1`: `controlează`; `retention.o3.1`: `se sprijină`.
### G.B1.13
- `practice.o3.1`: `de spălat rufe`; `control.o3.2`: «Este ușor de utilizat.»
### G.B1.16
- `control.o1.1`: `e` вместо `este`; `control.o3.1`: `în aceeași zi`; `retention.o3.1`: `cu o zi mai devreme`. Аудирование `questions[2]`: ключ `o confirmare` отвечает не на тот вопрос (взять с собой — `un caiet`). Рамки «Relatând miercuri: …» звучат как учебная помета.
### G.B1.02
- `practice.o1.3`: `până să plec`; `retention.o1.1`: `până să`; `control.o2.1`: `a ajuns trenul`; `practice.o3.3`: `Până la urmă`. Два ключа с `înainte ca să` без слов между ca и să — DOOM3 рекомендует `înainte să`; пересмотреть ключи.
### G.B1.18
- `practice.o1.1`: `pun o întrebare`; `control.o1.2`: `observați diferența`; `practice.o2.2`: `purta o discuție`; `practice.o3.1`, `o3.3`, `control.o3.2`: `astfel că`. `retention.o1.1`: естественнее «Am lăsat lumina aprinsă».
### G.B1.24
- `practice.o1.3`: «Mâine voi depune o cerere.»; `control.o1.2`: `oferim un răspuns`; `practice.o3.1`: `particip`; `control.o3.1`: «Noi participăm la discuție.»
- (ревью) `G.A2.18.practice.o3.1`: также `română` («Învăț română»), подсказка «в определённой форме» слишком узкая. `G.A2.17.practice.o3.2`, `control.o3.2`: `lângă școala`, `lângă stația`. Словарь G.A2.18: `tutore` = прежде всего «опекун» — заменить на `profesorul` в самообъяснении.
- (ревью B1-f) **`înainte ca să` (без слов между) принимается ошибочно**: убрать из ответов `G.B1.02.practice.o1.3` («Am verificat adresa înainte ca să plec.») и `G.B1.02.retention.o1.1`; DOOM3 — `înainte să` / `înainte ca X să`. `G.B1.24.practice.o3.1`: также `particip`; `control.o3.1`: «Noi participăm la discuție.»; `G.B1.18.practice.o2.2` («Am venit pentru a ___»): узкий ключ `discuta` — уточнить условие или расширить. G.B1.24: `atelier` переведено «мастерская» (пример, контраст, `practice.o3.1` prompt) — точнее «семинар/воркшоп»; менять вместе с prompt.
- (ревью B1-e) G.B1.16: рамки «Relatând miercuri/de acasă/joi/vineri: …» в примерах, `prompt` и `answers` двусмысленны (субъект relatând читается как субъект a spus) — заменить согласованно на «Miercuri povestim: „A spus că …”». `G.B1.13.practice.o3.2`: также «Caut un loc de parcare.» (или указать супин в условии).
- (ревью A2-e) `G.A2.11` цель `o3`: во всех шести заданиях рамка допускает `o să` — указать «с a avea» в условии.

## Пятая партия: A2.05/07/08/21/22/25, B1.05/07/08 (B1.09/17/26 — после доработки)

### G.B1.09
- `practice.o3.1`: также `Aș vrea`; `control.o3.2`: «Aș dori să întreb ceva.»
### G.B1.17
- Рамки на причину: также `întrucât`; `practice.o3.1`, `practice.o3.3`, `control.o3.2`: `astfel că`; `retention.o2.1`: `colegului` (пол не уточнён).
### G.B1.26
- `practice.o1.3`: `în care`; `retention.o1.1`: `unde`; `practice.o3.1`: `zice că`; `control.o3.2`: `solicită`. `control.o3.1`: рамка «să schimbe ora» предполагает известного исполнителя — естественнее «să se schimbe ora» (менять рамку).
### G.A2.05
- **Аудирование `transferQuestions[0]`: принятый `al vecinei` не согласуется с `cheia` — должен быть `a vecinei`** (ошибочный ключ). `questions[3]`: краткий `profesoarei`.
### G.A2.21
- `practice.o1.2`, `control.o1.1`: `Pe urmă`; `control.o1.2`: «Înainte de a pleca», «Înainte să plec»; `retention.o1.1`: `Până la urmă`; `practice.o2.2`: `După lecție`; `retention.o3.1`: `Munceam`.
### G.A2.22
- `practice.o1.1`: `mai puțin scump`; `control.o1.2`: `mai puțin grea`; `control.o2.1`: `tare`; аудирование `transferQuestions[3]`: `albastră`, `culoarea albastră`; `practice.o1.2`: решить, принимать ли `ca` вместо `decât`.
### G.A2.07
- Аудирование `questions[3]`: также `naratorul` (и «рассказчик» — язык ответа не указан).
### G.A2.08
- `control.o3.1`: «N-au răspuns ieri.»; аудирование `questions[3]`: `cu un card`.
### G.A2.25
- Аудирование `transferQuestions[0]`: «numai dacă o împingem tare»; `transferQuestions[2]`: русское «разбирать» ≠ «să schimbăm». Рамка «Am sunat proprietarul» (конкретный владелец → «L-am sunat pe proprietar»); «De la robinet curge apă» без контекста не значит утечку.
### G.B1.05
- `practice.o2.2`: «Subiectul pe care îl discutăm este important.»; `practice.o3.1–2`, `control.o3.2`, `retention.o3.1`: также `în care`.
### G.B1.08
- `control.o3.2`: «Telefonul? Nu-l utiliza!»
### G.B1.07
- Рамки «își … pentru ea/el/ei» избыточны; «cina Anei» двусмысленно.
### Из ревью пятой партии
- G.A2.21: также `În final am urcat în tren.` (`practice.o1.3`), «Înaintea plecării am luat apă.» (`control.o1.2`). G.A2.22 `practice.o1.2`: «Camera este mai mare ca bucătăria.»; `control.o2.1`: «Este tare frumos, îmi place mult.»
- G.A2.25 `control.o3.2`: «Care document trebuie să aduc?»; `control.o2.2`: «Am încercat o altă priză.»
- G.B1.05: `în care` — добавить соответственно `în care`, «Ziua în care am ajuns era ploioasă.», «Sala în care ne întâlnim este la etaj.», `în care` (`practice.o3.1`, `o3.2`, `control.o3.2`, `retention.o3.1`); книжное `ce` в субъектной роли (`practice.o1.1`, «Vecinii ce vin sunt prietenoși.» в `control.o1.2`); `control.o2.1`: заменить неестественную пару на «Ajutorul de care am nevoie este greu de găsit.»
- G.B1.07: при правке рамок убрать избыточные `pentru ea/el/ei` из примеров и ответов («Ana își cumpără o carte.», «Radu își pregătește cina.»; `practice.o2.1`, `o2.3`, `control.o2.2`), порядок «Radu îi pregătește Anei cina» (`control.o2.1`, контрасты, ловушки), «Le aleg copiilor locurile» в таблице форм.

## Шестая партия Θ3 (A2.03/09/14/16/20/23, B1.04/15/20/21/25/27)

### G.B1.04 (автор)
- Аудирование `questions[3]`: принять краткое `de lângă parc`; `transferQuestions[3]`: `caietul cu copertă verde`.

### G.B1.21 (автор)
- `practice.o3.1`, `control.o3.1`: принять `însă`.
- `practice.o3.2`, `control.o3.2`: принять `Cu toate acestea`.
- `practice.o3.3`, `retention.o3.1`: принять `Cu toate că`.
- `practice.o2.2`: принять `Ar trebui să pornim mai devreme.`
- Аудирование: `prețul și accesul ușor` (последний вопрос основного блока), `ora propusă` (последний вопрос переносного блока); вопрос о месте встречи — принять краткое `cafenea`.

### G.B1.27 (автор)
- `control.o1.2`: принять `orarului`.
- `practice.o2.1`: `Din punctul meu de vedere`; `practice.o2.3`: `Cel mai probabil`; `retention.o2.1`: книжное `cu putință`; `practice.o3.1`: `se specifică`.
- Аудирование `transferQuestions[3]`: принять `numai primul episod` (как в записи); место встречи — краткое `cafenea`.

### G.B1.15 (автор; текущая оценка отклоняет)
- `retention.o1.1`: `încotro`. `practice.o3.2`: `cât timp`. `control.o3.2`: `de la ce dată`, `de la ce oră`. `retention.o3.1`: `până la ce dată`, `până la ce oră`.

### G.B1.20 (автор)
- `practice.o1.1`: `Mai întâi`. `practice.o1.2`: `De pildă`, `Spre exemplu`. `practice.o1.3`: `Așadar`, `În consecință`. `control.o1.2`: `În schimb`. `retention.o1.1`: `În încheiere`.
- `practice.o3.1`, `control.o3.1`: `Pe lângă aceasta`. `practice.o3.2`, `control.o3.2`: разг. `Cu toate astea`. `practice.o3.3`, `retention.o3.1`: `În consecință`.

### G.B1.25 (автор)
- `practice.o2.1`, `retention.lectura-aplicata`: `ori`. `practice.o3.2`: `Adică avem nevoie de încă o copie.` `practice.o3.3`: `În realitate`.

### ПРИОРИТЕТ: неверные ключи (ревью astra)
- **G.B1.04 `practice.o2.1`, `control.o2.1`, `control.o2.2`** — рамки/ключи закрепляют ненормативное `aleg cea liniștită`, `aleg cel scurt`, `prefer cea de la parter`. Норма: `Dintre camere, o aleg pe cea liniștită.`, `Dintre trasee, îl aleg pe cel scurt.`, `Dintre săli, o prefer pe cea de la parter.` (теория исправлена; рамки и полные ответы — в пакете оценки).
- **G.B1.25 `practice.o3.2`** — запятая `Adică, avem…` задана в prompt и единственном ответе; норма `Adică avem nevoie de încă o copie.` (теория исправлена).
- **G.B1.25 аудирование** — вопросы 1 и 3 спрашивают место встречи/что принесли; после правки сценария спрашивать «как общались» / «что продиктовал».

### Доп. варианты (ревью astra)
- G.B1.21 `practice.o2.1`: `să verificăm`; `control.o2.1`: `Ați putea să comparați prețurile.`; `control.o3.1`: `Sunt de acord cu scopul, însă nu cu metoda.`
- G.B1.27 `practice.o2.1`: `În opinia mea`; `retention.o3.1`: `părere`; `retention.lectura-aplicata`: условие дословно показывает `încă` в предыдущем предложении.
- G.B1.15 `practice.o3.2`: `Întreb cât timp durează vizita.`
- G.B1.20 `control.o3.1`: `Am experiență. Pe lângă aceasta, cunosc programul.`
- G.B1.25 `retention.lectura-aplicata`: лучше спрашивать число мест (как в coverage).

### G.A2.14 (автор)
- `practice.o2.1`: `un singur bilet`; `practice.o3.2`: `însă`; `practice.o3.3`: `nu vreau`; `control.o2.2`: `transmiteți`; `control.o3.2`: `te rog` (обращение не задано); нейтр. `Putem schimba ora?`.
### G.A2.20 (автор)
- условные рамки `practice.o2.1`, `practice.o2.3`, `control.o2.2`: `în cazul în care`; `practice.o3.1`, `practice.o3.3`: `atunci când`; причина `practice.o3.2`, `control.o3.1`, `retention.o3.1`: `fiindcă`, `deoarece`.
### G.A2.23 (автор)
- `practice.o3.1`, `control.o3.2`: `vreme de`; `retention.lectura-aplicata`: `în`. `practice.o1.2`, `retention.o1.1`: уточнить в prompt, что промежуток уже прошёл. `practice.o2.1`: пересмотреть принятое `până la vineri` (норма `până vineri`).
### G.A2.16 / G.A2.03 (автор)
- G.A2.16 `practice.o3.3`, `retention.o3.1`: `Deocamdată nu`; `retention.lectura-aplicata`: `Deocamdată`; `control.o2.1`: `Ai găsit vreun lucru?`; аудирование `transferQuestions[3]`: `parter`.
- G.A2.03 аудирование `questions[3]`: `un ceai`.

### Ревью astra A2-i / A2-j (доп. варианты)
- G.A2.14 `practice.o1.1`, `retention.lectura-aplicata`: принять `Ați putea` (рамка вежливой просьбы); `practice.o3.2`: `Nu pot luni, însă pot marți.`; `control.o3.2`: `Putem schimba ora, te rog?`
- G.A2.20 `retention.o3.1`: требование «из двух слов» только в подсказке.
- G.A2.23 `practice.o2.1`: **неверный ключ** — принимает `până la vineri`; норма `până vineri`. `practice.o3.1`, `control.o3.2`: `Am lucrat trei ore.`; `retention.lectura-aplicata`: `în` (`Începe în cinci minute`).
- G.A2.03 `practice.o3.1–3`: `Mi-este`, `Ți-este foame?`, `I-e sete.`
- G.A2.16 `practice.o3.3`: `Deocamdată nu a sosit coletul; îl aștept.`

## Седьмая партия Θ3 (A2.06/24/27, B1.14/22, B2.02/03/04/05/06/09)

### G.A2.06 (автор)
- `practice.o3.1` `Telefonul său`, `practice.o3.2` `Cartea sa`, `control.o3.1` `Cheile sale`, `control.o3.2` `Bicicleta sa` — при однозначном владельце.
- Аудирование `transferQuestions[1]`: ключ принимает `a colegei`, для пропущенного `caietul` нужно `al colegei` (**возможный неверный ключ**).
### G.A2.24 (автор)
- `practice.o3.2`, `retention.o3.1`: `pentru că`. Проверить естественность `Îmi pare rău de întârziere`.
### G.A2.27 (автор)
- `control.o2.1`: `Tot mă doare`; `practice.o3.2`: разг. `La cât trebuie să vin?`; `practice.o3.3`: `Care document trebuie să aduc?`.
### G.B1.14 (автор)
- `practice.o3.1`, `control.o3.1`, `retention.o3.1`: `fiindcă`, `deoarece`. `practice.o3.2`, `practice.o3.3`, `control.o3.2`: `în vreme ce`, `cât timp`.
- Аудирование `transferQuestions[3]`: «Что предложила уставшая коллега?» → «О чём попросила…» (в записи `a cerut o pauză`).
### G.B1.22 (автор)
- `practice.o2.3`: `Aș vrea să modific data.`; `practice.o3.3`: `Cu respect, Andrei Popescu.`; `retention.o3.1`: `în legătură cu`, `referitor la`.
### G.B2.02 (автор)
- `retention.04`: разг. `verificam`; лучше явно запросить condițional perfect.
### G.B2.03 (автор)
- `practice.08`, `practice.16`: `că a înțeles`; `control.02`: `să citească`; `control.06`: `a uitat` (`Oare a uitat adresa?`).
### G.B2.04 (автор)
- `control.08`: `au văzut`; `retention.04`: `ai citit` — или явно запросить время.
### G.B2.05/06/09 (автор)
- G.B2.05 аудирование `questions[1]`: `prețurile materialelor`. G.B2.06 `questions[1]`: `2 anexe`; `questions[2]`: `în al doilea mesaj`. G.B2.09 `transferQuestions[0]`: `2`; `transferQuestions[3]`: `o copie a fotografiei de dinainte de renovare`.
- G.B2.05 `control.02`: помета `vouă` рядом с `v-o amintiți` (возвратная роль v-) — уточнить.

### Ревью astra B1-k
- G.B1.14 `practice.o3.2`, `practice.o3.3`, `control.o3.2`: `pe când`. `retention.lectura-aplicata`: инструкция «Сохраните eu» допускает `eu citeam`.
- G.B1.22 `practice.o2.3`: `Eu aș dori să modific data.`; `retention.o3.1`: `în legătură cu`.
- G.B1.14 / G.B1.22 аудирование `questions[2]`, `transferQuestions[2]`: спрашивают, что «нужно было иметь с собой», а в записи `am pregătit` — переформулировать.
### Ревью astra B2-a
- G.B2.02 `practice.04`, `practice.12`, `control.08`: стяжения `n-aș fi semnat`, `n-ai fi pierdut`.
- G.B2.02 `practice.05/06/07`, `retention.03`: рус. условие допускает гипотезу в настоящем (`Tu ai alege alt traseu`, `ar pleca`, `ați rămâne`, `ați înțelege`) — добавить явный прошлый ориентир.
- G.B2.02 `retention.04`: разг. `verificam` (теория главы допускает imperfect в обеих частях).
### Ревью astra A2-k
- **G.A2.06 аудирование `transferQuestions[1]`: неверный ключ `a colegei` → `al colegei` (caietul).**
- G.A2.06 `practice.o3.1`: `său`; `practice.o3.2`: `Radu are o carte. Cartea sa este aici.`; `control.o3.1`: `Mara are două chei. Cheile sale sunt aici.`; `control.o3.2`: `Dan are o bicicletă. Bicicleta sa este roșie.`
- G.A2.27 `practice.o2.2`: `De cât timp vă doare?`; `retention.o2.1`: `De cât timp`; `practice.o3.2`: `La cât trebuie să vin?`.
- G.A2.24 `control.o3.1`: инструкция требует исправить только `la` → ответ `Ne este dor de casă.` (ключ принимает `Ne e dor de casă.`).
### Ревью astra B2-b
- **G.B2.06 `control.10`: принять `mi-au înmânat-o`** (число подлежащего не задано).
- G.B2.05 `control.02` prompt: `Voi «vă-o» amintiți: vouă, întâmplarea.` → `Voi «vă-o» amintiți. Глагол — a-și aminti, прямое дополнение — întâmplarea.`
