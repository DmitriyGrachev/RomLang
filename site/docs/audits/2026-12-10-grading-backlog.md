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
