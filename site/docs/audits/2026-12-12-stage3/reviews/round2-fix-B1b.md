# Второй раунд исправлений G.B1.15–28

По [ревью B1b](round2-ling-B1b.md) обработаны все 24 группы P1 и 16 групп P2. Отклонённых замечаний нет. Изменены 99 заданий с автопроверкой, из них 19 резервных, и 3 задания с самопроверкой. Списки ответов изменены в 67 заданиях. ID, цели, семейства, режимы и версии практики сохранены.

База `b2c4269`. SHA коммита с правками и обоими отчётами из каталога `site/` показывает `git log -1 --format=%H -- docs/audits/2026-12-12-stage3/reviews/round2-fix-B1b.md`.

## Решения

Нумерация следует порядку строк в ревью. Две таблицы P1 пронумерованы подряд. В таблицах опущен префикс `G.B1.`.

| Группа | Задания | Решение | Изменение |
|---|---|---|---|
| P1.1 | `18.control.o2.1` | Применено | Убрана готовая форма cumpăra из условия. |
| P1.2 | `15.control.o3.2` | Применено | Добавлено din ce moment с Nu am и N-am. |
| P1.3 | `16.retention.o3.1`, `16.o3.recovery`, `16.practice.o3.1` | Применено | Согласованы обозначения предыдущего и следующего дня. |
| P1.4 | `17.control.o1.2`, `17.control.o3.1`, `17.retention.o1.1`, `17.retention.o3.1`, `17.o1.recovery` | Применено | Добавлены din cauză că и din pricină că, включая варианты с запятой и сокращением. |
| P1.5 | `18.control.o3.1`, `18.retention.o3.1`, `18.o3.recovery`, `18.practice.o3.2` | Применено иначе | Принято de. В коротких полях снегопад и смех заменили рамки с готовым de в atât de. |
| P1.6 | `19.control.o1.2`, `19.control.o3.2`, `19.o1.recovery`, `19.practice.o1.1`, `19.practice.o1.3`, `19.practice.o3.3` | Применено | Добавлены În pofida faptului că и Chiar și dacă. Сохранено Chiar dacă. |
| P1.7 | `19.o2.recovery`, `19.retention.o1.1`, `19.control.o1.1`, `19.practice.o1.2` | Применено | Принято Chiar de для возможного события. |
| P1.8 | `19.control.o2.2`, `19.practice.o2.1`, `19.practice.o2.3` | Применено | Добавлено Chiar și așa, включая вариант с n-am. |
| P1.9 | `20.retention.o3.1`, `20.retention.lectura-aplicata`, `20.practice.o3.3` | Применено | Добавлено Drept consecință, в практике также Din această cauză. |
| P1.10 | `20.o3.recovery`, `20.practice.o3.1`, `20.control.o3.1` | Применено | Приняты Mai mult и Pe deasupra. |
| P1.11 | `22.control.o1.2`, `22.control.o2.1`, `28.control.o1.1`, `28.retention.o1.1` | Применено | Разрешено явное eu. |
| P1.12 | `24.control.o1.2` | Применено | Все шесть сочетаний допускают ca noi să. |
| P1.13 | `24.control.o3.2` | Применено | Указаны a face и parte, чтобы проверить изучаемый оборот. |
| P1.14 | `25.control.o2.2` | Применено | Добавлены și nu и iar nu, снято ограничение подсказки. |
| P1.15 | `27.control.o2.2`, `27.practice.o2.2` | Применено | Принято exclusiv. В контроле уточнено, что страницу видели. |
| P1.16 | `28.control.o3.2` | Применено | Добавлены Din ceea ce știu и два варианта с eu перед știu. |
| P1.17 | `28.retention.lectura-aplicata` | Применено | Разрешены ещё две позиции eu. |
| P1.18 | `15.practice.o1.1`, `16.practice.o2.3`, `26.practice.o3.2`, `27.practice.o3.3`, `28.practice.o3.1` | Применено | Принято разговорное de в косвенном вопросе. |
| P1.19 | `16.practice.o1.1`, `16.practice.o1.2`, `16.practice.o1.3`, `16.practice.o2.2` | Применено | Разрешены явные подлежащие в пересказе и ca eu să. |
| P1.20 | `17.practice.o1.1`, `17.practice.o1.2`, `17.practice.o1.3`, `17.practice.o3.2` | Применено | Добавлены dat fiind că, din cauză că и din pricină că, после запятой также căci. |
| P1.21 | `17.practice.o3.1`, `17.practice.o3.3`, `18.practice.o3.1`, `28.practice.o2.2` | Применено | Принято din această cauză с последующей запятой и без неё. |
| P1.22 | `20.o1.recovery`, `20.practice.o1.2` | Применено | Согласованы четыре маркера примера. |
| P1.23 | `20.practice.o3.2`, `21.practice.o3.2`, `21.practice.o3.3` | Применено | Восстановлены варианты перехода и фактической уступки. |
| P1.24 | `26.practice.o1.2` | Применено | Принято ce в роли подлежащего. |
| P2.1 | `24.retention.o2.1` | Применено | Исправлен выбор короткого поля, оба ключа сохранены. |
| P2.2 | `19.retention.lectura-aplicata` | Применено | В условии явно требуется одно слово. |
| P2.3 | `27.o3.recovery` | Применено | Указано значение «ли». |
| P2.4 | `20.o2.recovery` | Применено | Указательное местоимение согласуется с hărți. |
| P2.5 | `26.o3.recovery` | Применено | Предположение директора передаётся словом probabil. |
| P2.6 | `17.retention.o2.1` | Применено | Подсказка и разбор допускают оба рода. |
| P2.7 | `26.control.o2.2` | Применено | Подсказка отсылает к словарной форме «хранить». |
| P2.8 | `26.retention.o1.1` | Применено | Разобраны оба способа передать место. |
| P2.9 | `21.control.o3.2` | Применено | Уточнено отсутствие бюджета в проекте. |
| P2.10 | `18.retention.o3.1` | Применено иначе | Новая ситуация со снегопадом, чтобы не показывать de в рамке и не повторять сюжет контроля. |
| P2.11 | `19.o1.recovery`, `19.practice.o2.1` | Применено | Новая ситуация с закрытой кассой. Обновлено пояснение существующего исключения для în ciuda faptului că. |
| P2.12 | `15.retention.o2.1`, `15.retention.o3.1` | Применено | Новые ситуации с книгой и бронью зала. |
| P2.13 | `23.retention.o2.1`, `25.retention.o1.1`, `25.retention.o3.1` | Применено | Новые ситуации с профессией тёти, потерей связи и уточнением цены. |
| P2.14 | `26.writing.transfer` | Применено | Шкафчики доступны шестым–восьмым классам. Для пятого класса октябрь остаётся предположением. |
| P2.15 | `26.speaking` | Применено | Даны цвет, размер и назначение жетона. |
| P2.16 | `20.writing.main` | Применено | Критерий допускает любой подходящий пример из записки. |

В 16 резервах из индекса и 9 обычных отсрочках добавлено явное указание вписать только нужный фрагмент. Отдельно от строк ревью по этой причине изменены `15.o1.recovery`, `15.retention.lectura-aplicata`, `16.o1.recovery`, `16.o2.recovery`, `16.retention.lectura-aplicata`, `17.o3.recovery`, `17.retention.lectura-aplicata`, `18.o2.recovery`, `18.retention.lectura-aplicata`, `21.retention.lectura-aplicata`, `22.retention.lectura-aplicata`, `25.o1.recovery`, `26.o2.recovery`, `26.retention.lectura-aplicata`, `26.retention.o3.1`, `27.o2.recovery`, `27.retention.lectura-aplicata`, `28.o2.recovery`.

## Вне индекса на исходном коммите

Координатору нужно проверить создание редакций для 39 заданий.

`G.B1.15.practice.o1.1`

`G.B1.16.practice.o1.1`, `G.B1.16.practice.o1.2`, `G.B1.16.practice.o1.3`, `G.B1.16.practice.o2.2`, `G.B1.16.practice.o2.3`, `G.B1.16.practice.o3.1`

`G.B1.17.practice.o1.1`, `G.B1.17.practice.o1.2`, `G.B1.17.practice.o1.3`, `G.B1.17.practice.o3.1`, `G.B1.17.practice.o3.2`, `G.B1.17.practice.o3.3`

`G.B1.18.practice.o3.1`, `G.B1.18.practice.o3.2`

`G.B1.19.control.o1.1`, `G.B1.19.practice.o1.1`, `G.B1.19.practice.o1.2`, `G.B1.19.practice.o1.3`, `G.B1.19.practice.o2.1`, `G.B1.19.practice.o2.3`, `G.B1.19.practice.o3.3`, `G.B1.19.retention.o1.1`

`G.B1.20.control.o3.1`, `G.B1.20.o1.recovery`, `G.B1.20.o2.recovery`, `G.B1.20.practice.o1.2`, `G.B1.20.practice.o3.1`, `G.B1.20.practice.o3.2`, `G.B1.20.practice.o3.3`

`G.B1.21.practice.o3.2`, `G.B1.21.practice.o3.3`

`G.B1.26.o3.recovery`, `G.B1.26.practice.o1.2`, `G.B1.26.practice.o3.2`

`G.B1.27.practice.o2.2`, `G.B1.27.practice.o3.3`

`G.B1.28.practice.o2.2`, `G.B1.28.practice.o3.1`

## Проверки

- Прошли `check:content`, `check:deep`, `check:practice`, `check:explanations`, `check:language`, `tsc --noEmit`. Нарушений практики нет, новые исключения не добавлены. Перед проверкой типов локально создан серверный каталог.
- Прошли 15 тестов из `deep-alternatives.test.ts`, `grading-backlog.test.ts`, `grading-rules.test.ts`, `stage1-grading.test.ts`. Для генератора истории отдельно закреплены прежние первые ответы `ceea ce` и `raportului`. Прежние строки таблицы и эталонные хеши сохранены.
- `gradeDeepAnswer` принял 531 из 531 ключа. Для 402 вариантов без диакритики получен `spelling`, для 99 ошибочных ответов — `incorrect`. Проверены варианты из ревью. `exercisePresentation` выбрал 55 коротких и 44 длинных поля.
- Полный набор тестов, локальные тесты, линт, сборку и остальные валидаторы по брифу запускает координатор при объединении.

## Итоговые ответы

| Задание | Принимаемые ответы |
|---|---|
| `15.control.o3.2` | `Nu am înțeles de când este valabil abonamentul.`<br>`N-am înțeles de când este valabil abonamentul.`<br>`Nu am înțeles de la ce dată este valabil abonamentul.`<br>`N-am înțeles de la ce dată este valabil abonamentul.`<br>`Nu am înțeles de la ce oră este valabil abonamentul.`<br>`N-am înțeles de la ce oră este valabil abonamentul.`<br>`Nu am înțeles de la ce moment este valabil abonamentul.`<br>`N-am înțeles de la ce moment este valabil abonamentul.`<br>`Nu am înțeles din ce zi este valabil abonamentul.`<br>`Nu am înțeles de la ce zi este valabil abonamentul.`<br>`N-am înțeles din ce zi este valabil abonamentul.`<br>`N-am înțeles de la ce zi este valabil abonamentul.`<br>`Nu am înțeles din ce moment este valabil abonamentul.`<br>`N-am înțeles din ce moment este valabil abonamentul.` |
| `15.o1.recovery` | `unde`<br>`încotro` |
| `15.practice.o1.1` | `dacă`<br>`de` |
| `15.retention.lectura-aplicata` | `unde` |
| `15.retention.o2.1` | `cui` |
| `15.retention.o3.1` | `până când`<br>`până la ce dată`<br>`până la ce oră`<br>`până la ce moment`<br>`până în ce zi`<br>`până la ce zi` |
| `16.o1.recovery` | `lucrează`<br>`ea lucrează` |
| `16.o2.recovery` | `să închidem`<br>`ca noi să închidem` |
| `16.o3.recovery` | `a doua zi`<br>`în ziua următoare`<br>`ziua următoare`<br>`cu o zi mai târziu`<br>`cu o zi după aceea`<br>`în următoarea zi` |
| `16.practice.o1.1` | `vine`<br>`ea vine` |
| `16.practice.o1.2` | `Dan spune: „Lucrez.” Dan spune că lucrează.`<br>`Dan spune: „Lucrez.” Dan spune că el lucrează.` |
| `16.practice.o1.3` | `Ei spun: „Plecăm.” Ei spun că pleacă.`<br>`Ei spun: „Plecăm.” Ei spun că ei pleacă.` |
| `16.practice.o2.2` | `M-a rugat să aștept.`<br>`M-a rugat ca eu să aștept.` |
| `16.practice.o2.3` | `A întrebat dacă biroul este deschis.`<br>`A întrebat de biroul este deschis.` |
| `16.practice.o3.1` | `a doua zi`<br>`în ziua următoare`<br>`ziua următoare`<br>`cu o zi mai târziu`<br>`cu o zi după aceea`<br>`în următoarea zi` |
| `16.retention.lectura-aplicata` | `dacă`<br>`de` |
| `16.retention.o3.1` | `cu o zi înainte`<br>`în ziua precedentă`<br>`în ziua anterioară`<br>`cu o zi mai devreme`<br>`cu o zi mai înainte`<br>`în ziua de dinainte` |
| `17.control.o1.2` | `Nu am răspuns fiindcă găteam.`<br>`N-am răspuns fiindcă găteam.`<br>`Nu am răspuns pentru că găteam.`<br>`Nu am răspuns deoarece găteam.`<br>`N-am răspuns pentru că găteam.`<br>`N-am răspuns deoarece găteam.`<br>`Nu am răspuns întrucât găteam.`<br>`N-am răspuns întrucât găteam.`<br>`Nu am răspuns, deoarece găteam.`<br>`Nu am răspuns, pentru că găteam.`<br>`Nu am răspuns, fiindcă găteam.`<br>`Nu am răspuns, întrucât găteam.`<br>`Nu am răspuns, căci găteam.`<br>`Nu am răspuns dat fiind că găteam.`<br>`Nu am răspuns, dat fiind că găteam.`<br>`N-am răspuns, deoarece găteam.`<br>`N-am răspuns, pentru că găteam.`<br>`N-am răspuns, fiindcă găteam.`<br>`N-am răspuns, întrucât găteam.`<br>`N-am răspuns, căci găteam.`<br>`N-am răspuns dat fiind că găteam.`<br>`N-am răspuns, dat fiind că găteam.`<br>`Nu am răspuns din cauză că găteam.`<br>`Nu am răspuns din pricină că găteam.`<br>`Nu am răspuns, din cauză că găteam.`<br>`Nu am răspuns, din pricină că găteam.`<br>`N-am răspuns din cauză că găteam.`<br>`N-am răspuns din pricină că găteam.`<br>`N-am răspuns, din cauză că găteam.`<br>`N-am răspuns, din pricină că găteam.` |
| `17.control.o3.1` | `Am chemat un taxi pentru că întârziam.`<br>`Am chemat un taxi fiindcă întârziam.`<br>`Am chemat un taxi deoarece întârziam.`<br>`Am chemat un taxi întrucât întârziam.`<br>`Am chemat un taxi, deoarece întârziam.`<br>`Am chemat un taxi, pentru că întârziam.`<br>`Am chemat un taxi, fiindcă întârziam.`<br>`Am chemat un taxi, întrucât întârziam.`<br>`Am chemat un taxi, căci întârziam.`<br>`Am chemat un taxi dat fiind că întârziam.`<br>`Am chemat un taxi, dat fiind că întârziam.`<br>`Am chemat un taxi din cauză că întârziam.`<br>`Am chemat un taxi din pricină că întârziam.`<br>`Am chemat un taxi, din cauză că întârziam.`<br>`Am chemat un taxi, din pricină că întârziam.` |
| `17.o1.recovery` | `pentru că`<br>`fiindcă`<br>`deoarece`<br>`întrucât`<br>`căci`<br>`dat fiind că`<br>`din cauză că`<br>`din pricină că` |
| `17.o3.recovery` | `așadar`<br>`deci`<br>`astfel` |
| `17.practice.o1.1` | `pentru că`<br>`fiindcă`<br>`deoarece`<br>`întrucât`<br>`dat fiind că`<br>`din cauză că`<br>`din pricină că` |
| `17.practice.o1.2` | `Rămân acasă fiindcă sunt obosit.`<br>`Rămân acasă pentru că sunt obosit.`<br>`Rămân acasă deoarece sunt obosit.`<br>`Rămân acasă întrucât sunt obosit.`<br>`Rămân acasă dat fiind că sunt obosit.`<br>`Rămân acasă din cauză că sunt obosit.`<br>`Rămân acasă din pricină că sunt obosit.` |
| `17.practice.o1.3` | `Cererea nu este completă, deoarece lipsește semnătura.`<br>`Cererea nu este completă, pentru că lipsește semnătura.`<br>`Cererea nu este completă, fiindcă lipsește semnătura.`<br>`Cererea nu este completă, întrucât lipsește semnătura.`<br>`Cererea nu este completă, dat fiind că lipsește semnătura.`<br>`Cererea nu este completă, din cauză că lipsește semnătura.`<br>`Cererea nu este completă, din pricină că lipsește semnătura.`<br>`Cererea nu este completă, căci lipsește semnătura.` |
| `17.practice.o3.1` | `așa că`<br>`de aceea`<br>`prin urmare`<br>`astfel că`<br>`drept urmare`<br>`așadar`<br>`în consecință`<br>`deci`<br>`ca urmare`<br>`astfel`<br>`ca atare`<br>`din acest motiv`<br>`așa încât`<br>`astfel încât`<br>`motiv pentru care`<br>`prin urmare,`<br>`drept urmare,`<br>`așadar,`<br>`în consecință,`<br>`ca urmare,`<br>`astfel,`<br>`de aceea,`<br>`ca atare,`<br>`din acest motiv,`<br>`din această cauză`<br>`din această cauză,` |
| `17.practice.o3.2` | `Am intrat pentru că era frig.`<br>`Am intrat fiindcă era frig.`<br>`Am intrat deoarece era frig.`<br>`Am intrat întrucât era frig.`<br>`Am intrat dat fiind că era frig.`<br>`Am intrat din cauză că era frig.`<br>`Am intrat din pricină că era frig.` |
| `17.practice.o3.3` | `Nu aveam numerar, așa că am plătit cu cardul.`<br>`Nu aveam numerar, de aceea am plătit cu cardul.`<br>`Nu aveam numerar, prin urmare am plătit cu cardul.`<br>`Nu aveam numerar, astfel că am plătit cu cardul.`<br>`Nu aveam numerar, drept urmare am plătit cu cardul.`<br>`Nu aveam numerar, așadar am plătit cu cardul.`<br>`Nu aveam numerar, în consecință am plătit cu cardul.`<br>`Nu aveam numerar, deci am plătit cu cardul.`<br>`Nu aveam numerar, ca urmare am plătit cu cardul.`<br>`Nu aveam numerar, astfel am plătit cu cardul.`<br>`Nu aveam numerar, ca atare am plătit cu cardul.`<br>`Nu aveam numerar, din acest motiv am plătit cu cardul.`<br>`Nu aveam numerar, așa încât am plătit cu cardul.`<br>`Nu aveam numerar, astfel încât am plătit cu cardul.`<br>`Nu aveam numerar, motiv pentru care am plătit cu cardul.`<br>`Nu aveam numerar, prin urmare, am plătit cu cardul.`<br>`Nu aveam numerar, drept urmare, am plătit cu cardul.`<br>`Nu aveam numerar, așadar, am plătit cu cardul.`<br>`Nu aveam numerar, în consecință, am plătit cu cardul.`<br>`Nu aveam numerar, ca urmare, am plătit cu cardul.`<br>`Nu aveam numerar, astfel, am plătit cu cardul.`<br>`Nu aveam numerar, de aceea, am plătit cu cardul.`<br>`Nu aveam numerar, ca atare, am plătit cu cardul.`<br>`Nu aveam numerar, din acest motiv, am plătit cu cardul.`<br>`Nu aveam numerar, din această cauză am plătit cu cardul.`<br>`Nu aveam numerar, din această cauză, am plătit cu cardul.` |
| `17.retention.lectura-aplicata` | `furtunii` |
| `17.retention.o1.1` | `deoarece`<br>`pentru că`<br>`fiindcă`<br>`întrucât`<br>`căci`<br>`dat fiind că`<br>`din cauză că`<br>`din pricină că` |
| `17.retention.o2.1` | `colegei`<br>`colegului` |
| `17.retention.o3.1` | `pentru că`<br>`fiindcă`<br>`deoarece`<br>`întrucât`<br>`căci`<br>`dat fiind că`<br>`din cauză că`<br>`din pricină că` |
| `18.control.o2.1` | `Economisesc pentru a cumpăra o bicicletă.` |
| `18.control.o3.1` | `Muzica era atât de tare, încât au vibrat geamurile.`<br>`Muzica era atât de tare, că au vibrat geamurile.`<br>`Muzica era atât de tare, de au vibrat geamurile.` |
| `18.o2.recovery` | `a discuta` |
| `18.o3.recovery` | `încât`<br>`că`<br>`de` |
| `18.practice.o3.1` | `așa că`<br>`astfel că`<br>`prin urmare`<br>`drept urmare`<br>`așadar`<br>`în consecință`<br>`deci`<br>`ca urmare`<br>`astfel`<br>`de aceea`<br>`ca atare`<br>`din acest motiv`<br>`așa încât`<br>`astfel încât`<br>`motiv pentru care`<br>`prin urmare,`<br>`drept urmare,`<br>`așadar,`<br>`în consecință,`<br>`ca urmare,`<br>`astfel,`<br>`de aceea,`<br>`ca atare,`<br>`din acest motiv,`<br>`din această cauză`<br>`din această cauză,` |
| `18.practice.o3.2` | `Era atât de zgomotos, încât nu auzeam.`<br>`Era atât de zgomotos, că nu auzeam.`<br>`Era atât de zgomotos, de nu auzeam.` |
| `18.retention.lectura-aplicata` | `ca să` |
| `18.retention.o3.1` | `încât`<br>`că`<br>`de` |
| `19.control.o1.1` | `Chiar dacă nu răspunde, trimite un mesaj; nu știm dacă va răspunde.`<br>`Chiar și dacă nu răspunde, trimite un mesaj; nu știm dacă va răspunde.`<br>`Chiar de nu răspunde, trimite un mesaj; nu știm dacă va răspunde.` |
| `19.control.o1.2` | `Deși drumul este lung, mergem pe jos.`<br>`Cu toate că drumul este lung, mergem pe jos.`<br>`Chiar dacă drumul este lung, mergem pe jos.`<br>`În ciuda faptului că drumul este lung, mergem pe jos.`<br>`Măcar că drumul este lung, mergem pe jos.`<br>`Chiar și dacă drumul este lung, mergem pe jos.`<br>`În pofida faptului că drumul este lung, mergem pe jos.` |
| `19.control.o2.2` | `Exercițiul era greu. Totuși, am reușit.`<br>`Exercițiul era greu. Cu toate acestea, am reușit.`<br>`Exercițiul era greu. Și totuși, am reușit.`<br>`Exercițiul era greu. Cu toate astea, am reușit.`<br>`Exercițiul era greu. Chiar și așa, am reușit.` |
| `19.control.o3.2` | `Deși era deja târziu, am continuat repetiția.`<br>`Cu toate că era deja târziu, am continuat repetiția.`<br>`Chiar dacă era deja târziu, am continuat repetiția.`<br>`În ciuda faptului că era deja târziu, am continuat repetiția.`<br>`Măcar că era deja târziu, am continuat repetiția.`<br>`Chiar și dacă era deja târziu, am continuat repetiția.`<br>`În pofida faptului că era deja târziu, am continuat repetiția.` |
| `19.o1.recovery` | `Deși`<br>`Cu toate că`<br>`Chiar dacă`<br>`În ciuda faptului că`<br>`Măcar că`<br>`În pofida faptului că`<br>`Chiar și dacă` |
| `19.o2.recovery` | `Chiar dacă`<br>`Chiar și dacă`<br>`Chiar de` |
| `19.practice.o1.1` | `Deși`<br>`Cu toate că`<br>`Chiar dacă`<br>`În ciuda faptului că`<br>`Măcar că`<br>`În pofida faptului că`<br>`Chiar și dacă` |
| `19.practice.o1.2` | `Chiar dacă va ploua, vom merge; încă nu știm cum va fi vremea.`<br>`Chiar și dacă va ploua, vom merge; încă nu știm cum va fi vremea.`<br>`Chiar de va ploua, vom merge; încă nu știm cum va fi vremea.` |
| `19.practice.o1.3` | `Deși eram obosit, am continuat.`<br>`Cu toate că eram obosit, am continuat.`<br>`Chiar dacă eram obosit, am continuat.`<br>`În ciuda faptului că eram obosit, am continuat.`<br>`Măcar că eram obosit, am continuat.`<br>`În pofida faptului că eram obosit, am continuat.`<br>`Chiar și dacă eram obosit, am continuat.` |
| `19.practice.o2.1` | `Totuși`<br>`Cu toate acestea`<br>`Și totuși`<br>`Cu toate astea`<br>`Chiar și așa` |
| `19.practice.o2.3` | `Am sunat. Totuși, nu am primit un răspuns.`<br>`Am sunat. Totuși, n-am primit un răspuns.`<br>`Am sunat. Cu toate acestea, nu am primit un răspuns.`<br>`Am sunat. Cu toate acestea, n-am primit un răspuns.`<br>`Am sunat. Și totuși, nu am primit un răspuns.`<br>`Am sunat. Și totuși, n-am primit un răspuns.`<br>`Am sunat. Cu toate astea, nu am primit un răspuns.`<br>`Am sunat. Cu toate astea, n-am primit un răspuns.`<br>`Am sunat. Chiar și așa, nu am primit un răspuns.`<br>`Am sunat. Chiar și așa, n-am primit un răspuns.` |
| `19.practice.o3.3` | `Deși ploua, am plecat.`<br>`Cu toate că ploua, am plecat.`<br>`Chiar dacă ploua, am plecat.`<br>`În ciuda faptului că ploua, am plecat.`<br>`Măcar că ploua, am plecat.`<br>`În pofida faptului că ploua, am plecat.`<br>`Chiar și dacă ploua, am plecat.` |
| `19.retention.lectura-aplicata` | `Deși` |
| `19.retention.o1.1` | `Chiar dacă`<br>`Chiar și dacă`<br>`Chiar de` |
| `20.control.o3.1` | `Am experiență. De asemenea, cunosc programul.`<br>`Am experiență. În plus, cunosc programul.`<br>`Am experiență. Totodată, cunosc programul.`<br>`Am experiență. Pe lângă aceasta, cunosc programul.`<br>`Am experiență. Mai mult, cunosc programul.`<br>`Am experiență. Pe deasupra, cunosc programul.` |
| `20.o1.recovery` | `De exemplu`<br>`De pildă`<br>`Spre exemplu`<br>`Spre pildă` |
| `20.o2.recovery` | `Acestea` |
| `20.o3.recovery` | `În plus`<br>`De asemenea`<br>`Mai mult`<br>`Pe deasupra` |
| `20.practice.o1.2` | `De exemplu, biletul lunar este mai ieftin.`<br>`De pildă, biletul lunar este mai ieftin.`<br>`Spre exemplu, biletul lunar este mai ieftin.`<br>`Spre pildă, biletul lunar este mai ieftin.` |
| `20.practice.o3.1` | `De asemenea`<br>`În plus`<br>`Totodată`<br>`Pe lângă aceasta`<br>`Mai mult`<br>`Pe deasupra` |
| `20.practice.o3.2` | `Era dificil. Totuși, am reușit.`<br>`Era dificil. Cu toate acestea, am reușit.`<br>`Era dificil. Cu toate astea, am reușit.`<br>`Era dificil. Chiar și așa, am reușit.`<br>`Era dificil. Și totuși, am reușit.` |
| `20.practice.o3.3` | `Nu aveam timp. De aceea, am amânat vizita.`<br>`Nu aveam timp. Prin urmare, am amânat vizita.`<br>`Nu aveam timp. Așadar, am amânat vizita.`<br>`Nu aveam timp. În consecință, am amânat vizita.`<br>`Nu aveam timp. Drept urmare, am amânat vizita.`<br>`Nu aveam timp. Deci, am amânat vizita.`<br>`Nu aveam timp. Ca urmare, am amânat vizita.`<br>`Nu aveam timp. Astfel, am amânat vizita.`<br>`Nu aveam timp. Ca atare, am amânat vizita.`<br>`Nu aveam timp. Din acest motiv, am amânat vizita.`<br>`Nu aveam timp. De aceea am amânat vizita.`<br>`Nu aveam timp. Prin urmare am amânat vizita.`<br>`Nu aveam timp. Așadar am amânat vizita.`<br>`Nu aveam timp. În consecință am amânat vizita.`<br>`Nu aveam timp. Drept urmare am amânat vizita.`<br>`Nu aveam timp. Deci am amânat vizita.`<br>`Nu aveam timp. Ca urmare am amânat vizita.`<br>`Nu aveam timp. Astfel am amânat vizita.`<br>`Nu aveam timp. Ca atare am amânat vizita.`<br>`Nu aveam timp. Din acest motiv am amânat vizita.`<br>`Nu aveam timp. Așa că am amânat vizita.`<br>`Nu aveam timp. Drept consecință, am amânat vizita.`<br>`Nu aveam timp. Din această cauză, am amânat vizita.`<br>`Nu aveam timp. Drept consecință am amânat vizita.`<br>`Nu aveam timp. Din această cauză am amânat vizita.` |
| `20.retention.lectura-aplicata` | `Prin urmare`<br>`Drept urmare`<br>`Așadar`<br>`În consecință`<br>`Deci`<br>`Ca urmare`<br>`Astfel`<br>`De aceea`<br>`Ca atare`<br>`Din acest motiv`<br>`Din această cauză`<br>`Drept consecință` |
| `20.retention.o3.1` | `De aceea`<br>`Prin urmare`<br>`Așadar`<br>`În consecință`<br>`Drept urmare`<br>`Deci`<br>`Ca urmare`<br>`Astfel`<br>`Ca atare`<br>`Din acest motiv`<br>`Din această cauză`<br>`Drept consecință` |
| `20.writing.main` | Самопроверка по критериям |
| `21.control.o3.2` | `Proiectul este util. Totuși, lipsește un buget.`<br>`Proiectul este util. Cu toate acestea, lipsește un buget.`<br>`Proiectul este util. Cu toate astea, lipsește un buget.`<br>`Proiectul este util. Și totuși, lipsește un buget.` |
| `21.practice.o3.2` | `Este ieftin. Totuși, durează prea mult.`<br>`Este ieftin. Cu toate acestea, durează prea mult.`<br>`Este ieftin. Chiar și așa, durează prea mult.`<br>`Este ieftin. Și totuși, durează prea mult.`<br>`Este ieftin. Cu toate astea, durează prea mult.` |
| `21.practice.o3.3` | `Deși este aproape, nu este accesibil.`<br>`Cu toate că este aproape, nu este accesibil.`<br>`Chiar dacă este aproape, nu este accesibil.`<br>`Măcar că este aproape, nu este accesibil.`<br>`Chiar și dacă este aproape, nu este accesibil.`<br>`În ciuda faptului că este aproape, nu este accesibil.`<br>`În pofida faptului că este aproape, nu este accesibil.` |
| `21.retention.lectura-aplicata` | `încercați` |
| `22.control.o1.2` | `Îți mulțumesc pentru invitație.`<br>`Eu îți mulțumesc pentru invitație.` |
| `22.control.o2.1` | `V-aș ruga să trimiteți devizul.`<br>`Eu v-aș ruga să trimiteți devizul.` |
| `22.retention.lectura-aplicata` | `ați` |
| `23.retention.o2.1` | `traducătoare` |
| `24.control.o1.2` | `Trebuie să dăm un sfat vecinei.`<br>`Trebuie să oferim un sfat vecinei.`<br>`Trebuie să îi dăm un sfat vecinei.`<br>`Trebuie să-i dăm un sfat vecinei.`<br>`Trebuie să îi oferim un sfat vecinei.`<br>`Trebuie să-i oferim un sfat vecinei.`<br>`Trebuie ca noi să dăm un sfat vecinei.`<br>`Trebuie ca noi să oferim un sfat vecinei.`<br>`Trebuie ca noi să îi dăm un sfat vecinei.`<br>`Trebuie ca noi să-i dăm un sfat vecinei.`<br>`Trebuie ca noi să îi oferim un sfat vecinei.`<br>`Trebuie ca noi să-i oferim un sfat vecinei.` |
| `24.control.o3.2` | `Această insulă face parte din arhipelag.` |
| `24.retention.o2.1` | `pun accent pe`<br>`eu pun accent pe` |
| `25.control.o2.2` | `Este vineri, nu sâmbătă, corect?`<br>`Este vineri, și nu sâmbătă, corect?`<br>`Este vineri, iar nu sâmbătă, corect?` |
| `25.o1.recovery` | `s-a întrerupt` |
| `25.retention.o1.1` | `pierdut` |
| `25.retention.o3.1` | `clarific` |
| `26.control.o2.2` | `Folosim aplicația pentru a păstra chitanțele.` |
| `26.o2.recovery` | `a nota` |
| `26.o3.recovery` | `probabil` |
| `26.practice.o1.2` | `Este o persoană care traduce texte.`<br>`Este o persoană ce traduce texte.` |
| `26.practice.o3.2` | `Dan întreabă dacă mai sunt locuri.`<br>`Dan întreabă de mai sunt locuri.` |
| `26.retention.lectura-aplicata` | `cu` |
| `26.retention.o1.1` | `în care`<br>`unde` |
| `26.retention.o3.1` | `propunere` |
| `26.speaking` | Самопроверка по критериям |
| `26.writing.transfer` | Самопроверка по критериям |
| `27.control.o2.2` | `Am văzut doar prima pagină.`<br>`Am văzut numai prima pagină.`<br>`Am văzut exclusiv prima pagină.` |
| `27.o2.recovery` | `consideră` |
| `27.o3.recovery` | `dacă`<br>`de` |
| `27.practice.o2.2` | `Am citit doar două capitole.`<br>`Am citit numai două capitole.`<br>`Am citit exclusiv două capitole.` |
| `27.practice.o3.3` | `Nu este clar dacă oferta include transportul.`<br>`Nu este clar de oferta include transportul.` |
| `27.retention.lectura-aplicata` | `încă`<br>`deocamdată` |
| `28.control.o1.1` | `Vineri am verificat toate facturile.`<br>`Vineri eu am verificat toate facturile.`<br>`Vineri am verificat eu toate facturile.` |
| `28.control.o3.2` | `Din câte știu, ședința este joi.`<br>`După câte știu, ședința este joi.`<br>`Din ce știu, ședința este joi.`<br>`Din câte știu eu, ședința este joi.`<br>`După câte știu eu, ședința este joi.`<br>`Din ce știu eu, ședința este joi.`<br>`Din ceea ce știu, ședința este joi.`<br>`Din câte eu știu, ședința este joi.`<br>`După câte eu știu, ședința este joi.` |
| `28.o2.recovery` | `propunem` |
| `28.practice.o2.2` | `Datele erau clare, așa că am continuat.`<br>`Datele erau clare, astfel că am continuat.`<br>`Datele erau clare, de aceea am continuat.`<br>`Datele erau clare, deci am continuat.`<br>`Datele erau clare, prin urmare am continuat.`<br>`Datele erau clare, drept urmare am continuat.`<br>`Datele erau clare, așadar am continuat.`<br>`Datele erau clare, în consecință am continuat.`<br>`Datele erau clare, ca urmare am continuat.`<br>`Datele erau clare, astfel am continuat.`<br>`Datele erau clare, ca atare am continuat.`<br>`Datele erau clare, din acest motiv am continuat.`<br>`Datele erau clare, așa încât am continuat.`<br>`Datele erau clare, astfel încât am continuat.`<br>`Datele erau clare, motiv pentru care am continuat.`<br>`Datele erau clare, prin urmare, am continuat.`<br>`Datele erau clare, drept urmare, am continuat.`<br>`Datele erau clare, așadar, am continuat.`<br>`Datele erau clare, în consecință, am continuat.`<br>`Datele erau clare, ca urmare, am continuat.`<br>`Datele erau clare, astfel, am continuat.`<br>`Datele erau clare, de aceea, am continuat.`<br>`Datele erau clare, ca atare, am continuat.`<br>`Datele erau clare, din acest motiv, am continuat.`<br>`Datele erau clare, din această cauză am continuat.`<br>`Datele erau clare, din această cauză, am continuat.` |
| `28.practice.o3.1` | `dacă`<br>`de` |
| `28.retention.lectura-aplicata` | `Am trimis contractul.`<br>`Eu am trimis contractul.`<br>`Am trimis eu contractul.`<br>`Contractul l-am trimis.`<br>`Contractul l-am trimis eu.`<br>`Contractul eu l-am trimis.`<br>`Am trimis contractul eu.`<br>`Eu contractul l-am trimis.` |
| `28.retention.o1.1` | `am prezentat`<br>`eu am prezentat`<br>`am prezentat eu` |
