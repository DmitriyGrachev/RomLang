# Этап 3, круг 2. D1b · R07

Коммит `7c0544c6786be162ce7456cc0a6240d0de3cea0e` в ветке `t3/align-b1-b2-accepted-alternatives`.

В резерве G.B2.25.o2.recovery после уже данного numai принимаются `dacă` и `în cazul în care`. Фраза «Argumentul rămâne valabil numai în cazul în care eșantionul nu se schimbă.» восстанавливается из второго варианта. В поле вводится только связка. В тесте пройдены две разные семьи контроля, отсрочка и резерв. После каждого из двух правильных вариантов retained остаётся true, а после `pentru că` становится false. Повторять numai внутри пропуска нельзя.

## Охват и метод

Проверены 60 глав, 180 целей и 1 038 проверочных заданий B1–B2, включая 180 резервных. Скрипт d1b-scan.mjs в этой же папке сравнил 5 592 направленные пары в пределах целей. На итоговых данных он рассмотрел 8 955 переносов отдельных ключей, выполнил 1 283 пробные подстановки через gradeDeepAnswer, включая заведомо несовместимые для ручного отбора. Для разных конструкций сверены смысл, заданные слова, число слов, лицо, управление и пунктуация. Автоматический перебор не доказывает полноту всех возможных формулировок на румынском.

Изменены 67 заданий по 41 цели в 29 главах. Число ключей увеличилось с 1 591 до 1 722. Проверены все 286 итоговых ключей изменённых заданий, в том числе варианты без диакритики, и по одному неверному ответу на каждое задание. В 55 заданиях ответом служит фрагмент, у всех поле short. Остальные 12 требуют полную запись. Варианты без диакритики обрабатываются движком как spelling при пропуске знаков. Отдельных ключей без диакритики не добавлено.

ID, цели, семейства, типы и режимы прежние. Новых заданий нет. Правила оценивания и версии не менялись. В G.B1.17.control.o1.1 исходная рамка дополнена указанием на час пик. При объединении с D1 нужно сверить эту рамку и новый вариант с că в G.B1.18.control.o3.1, а также обороты в G.B2.20.retention.01.

## Согласованность по целям

В таблице указано число ключей до и после. Для каждого столбца перечислены изменённые задания. Прочерк означает, что в этом режиме правки не потребовались.

| Цель | Контроль | Отсрочка | Резерв | Решение |
|---|---|---|---|---|
| `G.B1.02.o1` | — | — | `o1.recovery` 1 → 4 | Союзы одновременности из контроля. |
| `G.B1.08.o2` | — | — | `o2.recovery` 1 → 1 | Раздельное написание после уже данного să. Дефис отдельно от să невозможен. |
| `G.B1.09.o3` | — | — | `o3.recovery` 1 → 4 | Допустимо явное подлежащее в том же лице. |
| `G.B1.10.o3` | `control.o3.1` 1 → 2 | `retention.o3.1` 1 → 2 | `o3.recovery` 1 → 2 | Для «ли» допустимы dacă и de. |
| `G.B1.11.o2` | `control.o2.2` 1 → 2 | — | — | Краткая форма связки в настоящем времени. |
| `G.B1.14.o3` | `control.o3.1` 3 → 5 | — | — | Расширены причинные связки. Перед căci в полном ответе ставится запятая. |
| `G.B1.15.o1` | `control.o1.2` 1 → 2 | — | `o1.recovery` 1 → 2 | Для «ли» допустимы dacă и de. Направление переезда допускает unde и încotro. |
| `G.B1.15.o3` | `control.o3.2` 8 → 12 | — | — | Начало срока можно обозначить и через zi. Для обеих форм отрицания. |
| `G.B1.16.o1` | `control.o1.2` 1 → 2 | — | `o1.recovery` 1 → 2 | Допустимо явное подлежащее в том же лице. |
| `G.B1.16.o2` | `control.o2.1` 1 → 2 | `retention.lectura-aplicata` 1 → 2 | `o2.recovery` 1 → 2 | Сохранено согласование с исполнителем в конструкции ca … să. Для «ли» допустимы dacă и de. |
| `G.B1.16.o3` | — | — | `o3.recovery` 2 → 5 | Обороты со значением следующего дня. |
| `G.B1.17.o1` | `control.o1.1` 4 → 11<br>`control.o1.2` 8 → 22 | — | `o1.recovery` 3 → 6 | Добавлено обстоятельство часа пик, чтобы не повторять фразу из теории. Расширены причинные связки. Перед căci в полном ответе ставится запятая. Расширены причинные связки. Перед căci в полном ответе ставится запятая. |
| `G.B1.17.o3` | `control.o3.1` 4 → 11 | `retention.o3.1` 4 → 6 | — | Расширены причинные связки. Перед căci в полном ответе ставится запятая. Причинные связки после запятой. |
| `G.B1.18.o3` | `control.o3.1` 1 → 2 | — | `o3.recovery` 1 → 2 | Союзы следствия после указания степени. |
| `G.B1.19.o1` | — | — | `o1.recovery` 2 → 5 | Допущены равнозначные маркеры уступки. |
| `G.B1.19.o2` | — | — | `o2.recovery` 1 → 2 | Допущены равнозначные маркеры уступки. |
| `G.B1.20.o3` | — | `retention.lectura-aplicata` 10 → 11 | `o3.recovery` 1 → 2 | Расширены связки следствия и вывода. Оба двухсловных маркера добавления. |
| `G.B1.27.o3` | — | — | `o3.recovery` 1 → 2 | Для «ли» допустимы dacă и de. |
| `G.B2.02.o3` | `control.11` 1 → 2 | — | `o3.recovery` 1 → 5 | Допустимо явное подлежащее в том же лице. |
| `G.B2.03.o1` | — | `retention.01` 1 → 2<br>`retention.02` 1 → 2 | — | Сохранено согласование с исполнителем в конструкции ca … să. |
| `G.B2.03.o2` | `control.05` 1 → 2 | `retention.04` 1 → 2 | `o2.recovery` 1 → 2 | Сохранено согласование с исполнителем в конструкции ca … să. |
| `G.B2.10.o2` | — | — | `o2.recovery` 1 → 2 | Допустим и неопределённый артикль в дательном падеже. |
| `G.B2.12.o1` | — | `retention.02` 4 → 10 | — | Причинные обороты из контроля перед сообщением о занятости. |
| `G.B2.12.o2` | `control.07` 1 → 3 | — | — | Союзы следствия после указания степени. |
| `G.B2.12.o3` | `control.03` 2 → 3 | — | — | Допущена полная условная связка în cazul în care. |
| `G.B2.13.o1` | — | — | `o1.recovery` 2 → 6 | Допущены равнозначные маркеры уступки. |
| `G.B2.14.o1` | `control.05` 2 → 2<br>`control.09` 1 → 2 | `retention.01` 1 → 2 | `o1.recovery` 1 → 2 | Короткое поле для союза косвенного вопроса. Для «ли» допустимы dacă и de. |
| `G.B2.14.o2` | `control.02` 1 → 2 | `retention.03` 1 → 2 | — | Сохранено согласование с исполнителем в конструкции ca … să. |
| `G.B2.15.o2` | `control.08` 1 → 2 | `retention.03` 1 → 2 | — | Сохранено согласование с исполнителем в конструкции ca … să. |
| `G.B2.19.o1` | `control.01` 4 → 5 | — | `o1.recovery` 3 → 4 | Причинная связка после запятой. Однословный союз после запятой. |
| `G.B2.19.o2` | `control.03` 12 → 13 | `retention.04` 11 → 13<br>`retention.06` 12 → 13 | `o2.recovery` 2 → 4 | Расширены связки следствия и вывода. Все четыре двухсловных маркера примера из контроля. |
| `G.B2.20.o1` | — | `retention.01` 1 → 3 | — | Обороты о предмете согласия перед родительным падежом. |
| `G.B2.20.o2` | `control.03` 3 → 11 | — | — | Допущены равнозначные маркеры уступки. |
| `G.B2.20.o3` | `control.07` 1 → 2 | `retention.07` 1 → 1 | `o3.recovery` 1 → 2 | Допущена полная условная связка în cazul în care. Короткое поле для однословного нейтрального союза. |
| `G.B2.21.o1` | — | `retention.05` 1 → 2 | — | Допустимо явное подлежащее в том же лице. |
| `G.B2.22.o3` | `control.01` 2 → 3 | — | — | Ограничение действия с exclusiv. |
| `G.B2.24.o2` | `control.01` 2 → 3 | — | — | Существительное из отсрочки с определённым артиклем. |
| `G.B2.25.o2` | — | — | `o2.recovery` 1 → 2 | Допущена полная условная связка în cazul în care. |
| `G.B2.26.o3` | — | — | `o3.recovery` 1 → 2 | Для «ли» допустимы dacă и de. |
| `G.B2.29.o3` | — | `retention.01` 3 → 6 | — | Допустимо явное подлежащее в том же лице. |
| `G.B2.30.o2` | — | — | `o2.recovery` 1 → 5 | Допустим числовой ответ с десятичными нулями и точкой или запятой. |

## Где варианты не взаимозаменяемы

- Условие, вопрос «ли» и утверждение проверяются раздельно. В B2.20.retention.07 и B2.12.retention.03 требуется одно нейтральное слово. В B2.25 вторая частица ограничения дублировала бы уже данное numai.
- В B1.11.o3.recovery требуется предлог из двух слов. B1.02.o3.recovery запрашивает одно слово. B1.20.o3.recovery требует два. В B1.19.retention.lectura-aplicata нужен однословный союз.
- В B1.08.o2.recovery после напечатанного să нужно отдельное слово. В другом задании после напечатанного дефиса вводится только l. Уже заданные местоимения и предлоги не дублируются. В B2.04.control.03 прямо запрошена рекомендуемая литературная форма.
- Стяжения n-am и nu-i проверены с учётом синтаксиса. В B2.15.o2.recovery уже есть nu este, nu e, nu-i. Свободный ввод не подменяет фиксированные варианты выбора. Порядок слов в B1.28.retention.lectura-aplicata уже представлен шестью вариантами.
- Целевое spre a доступно вместе с pentru a во всех трёх сопоставимых полях B2.12. В B1.18 перед инфинитивом уже стоит pentru либо этот предлог указан в инструкции. В конструкциях ca … să и cu condiția ca … să сохранено согласование субъекта с глаголом.
- В B2.19.control.09 запрошен нейтральный союз без предшествующей запятой. В полных ответах перед căci есть запятая, а в коротких полях она дана в рамке. Числовые ключи B2.30 допускают разные разделители, но в ответах прописью по-прежнему требуются слова и заданный разделитель.

## Аудит по главам

Сравнение с исходной веткой 7efb3e4. В первых двух столбцах учитываются все режимы, в последних трёх только проверочные задания.

| Глава | keyOpen | instruction | exampleCopy | restored | theoryCopy |
|---|---|---|---|---|---|
| G.B1.02 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.08 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.09 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.10 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.11 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.14 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.15 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.16 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.17 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.18 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.19 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1 |
| G.B1.20 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B1.27 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.02 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.03 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.10 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.12 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.13 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 1 |
| G.B2.14 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.15 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.19 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.20 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.21 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.22 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.24 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.25 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.26 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.29 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |
| G.B2.30 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 | 0 → 0 |

Два совпадения theoryCopy в G.B1.19.o1.recovery и G.B2.13.o1.recovery полностью укладываются в проверяемый союз `în ciuda faptului că`. Уступительные ситуации с холодом и ростом бюджета различаются. Заменой контекста совпадение не устранить. Для расширенного аудита D1 это два кандидата на исключение только по фиксированной связке. Список исключений не менялся.

## Проверки

- npm test прошёл полностью, 1 048 из 1 048 тестов. test:local прошёл, 12 из 12.
- tsc --noEmit и npm run build прошли. ESLint выдал 7 предупреждений вне изменённых файлов, ошибок нет.
- Прошли все десять проверок check:content, check:teaching, check:explanations, check:language, check:depth, check:deep, check:visuals, check:practice, check:lexicon и check:bundles. В последней проверены 474 файла и 5 тестов серверного каталога. SHA-256 каталога оценивания 97915f7e3996241c33d6982503b6f09da81aba3395a9bcfd8b323048e6578213.
- audit:practice -- --compare выполнен. В check:practice всего 0 нарушений, новых 0. Индекс языка после сборки содержит 10 326 записей слов и 13 893 записи фраз, изменений в Git нет.
- Отдельная проверка all practice help triggers прошла. Снимок прежний, empty = 224, authored = 528, SHA-256 3c0f84e5fa71fb8efabee2b7071b726ce7366fdbf5c6eaaf81c466ee25fe42b7.
- git diff --cached --check прошёл. В коммите только три файла учебного контента и два теста. Индекс языка, базовые показатели и снимки не коммитились.

## Итоговые ответы всех изменённых заданий

На каждой строке отдельный вариант ввода. Для изменённых инструкций указан итоговый текст.

### G.B1.02.o1.recovery

1 → 4 · `short`. Союзы одновременности из контроля.

Задание после правки

> Пока я писал, он читал. Вставьте временную связку.
> ___ scriam, el citea.

```text
În timp ce
Pe când
Când
În vreme ce
```

### G.B1.08.o2.recovery

1 → 1 · `short`. Раздельное написание после уже данного să. Дефис отдельно от să невозможен.

Задание после правки

> Вставьте краткое местоимение для dosarul. Напишите его отдельным словом, без стяжения.
> Vreau să ___ consult.

```text
îl
```

### G.B1.09.o3.recovery

1 → 4 · `short`. Допустимо явное подлежащее в том же лице.

Задание после правки

> Смягчите просьбу с помощью a putea в условном наклонении. Обратитесь к одному человеку на «вы».
> ___ închide ușa, vă rog?

```text
Ați putea
Dumneavoastră ați putea
Dvs. ați putea
Dv. ați putea
```

### G.B1.10.control.o3.1

1 → 2 · `long`. Для «ли» допустимы dacă и de.

```text
Întreb dacă pot modifica ora.
Întreb de pot modifica ora.
```

### G.B1.10.retention.o3.1

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B1.10.o3.recovery

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B1.11.control.o2.2

1 → 2 · `long`. Краткая форма связки в настоящем времени.

```text
Formularul este completat de Ana.
Formularul e completat de Ana.
```

### G.B1.14.control.o3.1

3 → 5 · `long`. Расширены причинные связки. Перед căci в полном ответе ставится запятая.

```text
Fiind frig, am intrat: am intrat pentru că era frig.
Fiind frig, am intrat: am intrat fiindcă era frig.
Fiind frig, am intrat: am intrat deoarece era frig.
Fiind frig, am intrat: am intrat întrucât era frig.
Fiind frig, am intrat: am intrat dat fiind că era frig.
```

### G.B1.15.control.o1.2

1 → 2 · `long`. Для «ли» допустимы dacă и de.

```text
Vreau să aflu dacă mai sunt locuri.
Vreau să aflu de mai sunt locuri.
```

### G.B1.15.o1.recovery

1 → 2 · `short`. Направление переезда допускает unde и încotro.

Задание после правки

> Я не знаю, куда он переехал. Вставьте вопросительное слово со значением направления.
> Nu știu ___ s-a mutat.

```text
unde
încotro
```

### G.B1.15.control.o3.2

8 → 12 · `long`. Начало срока можно обозначить и через zi. Для обеих форм отрицания.

```text
Nu am înțeles de când este valabil abonamentul.
N-am înțeles de când este valabil abonamentul.
Nu am înțeles de la ce dată este valabil abonamentul.
N-am înțeles de la ce dată este valabil abonamentul.
Nu am înțeles de la ce oră este valabil abonamentul.
N-am înțeles de la ce oră este valabil abonamentul.
Nu am înțeles de la ce moment este valabil abonamentul.
N-am înțeles de la ce moment este valabil abonamentul.
Nu am înțeles din ce zi este valabil abonamentul.
Nu am înțeles de la ce zi este valabil abonamentul.
N-am înțeles din ce zi este valabil abonamentul.
N-am înțeles de la ce zi este valabil abonamentul.
```

### G.B1.16.control.o1.2

1 → 2 · `long`. Допустимо явное подлежащее в том же лице.

```text
Noi spunem: „Am cumpărat bilete.” Noi spunem că avem bilete.
Noi spunem: „Am cumpărat bilete.” Noi spunem că noi avem bilete.
```

### G.B1.16.o1.recovery

1 → 2 · `short`. Допустимо явное подлежащее в том же лице.

```text
lucrează
ea lucrează
```

### G.B1.16.control.o2.1

1 → 2 · `long`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
Ne-a rugat să trimitem fotografiile.
Ne-a rugat ca noi să trimitem fotografiile.
```

### G.B1.16.retention.lectura-aplicata

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B1.16.o2.recovery

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să închidem
ca noi să închidem
```

### G.B1.16.o3.recovery

2 → 5 · `short`. Обороты со значением следующего дня.

```text
a doua zi
în ziua următoare
ziua următoare
cu o zi mai târziu
cu o zi după aceea
```

### G.B1.17.control.o1.1

4 → 11 · `long`. Добавлено обстоятельство часа пик, чтобы не повторять фразу из теории. Расширены причинные связки. Перед căci в полном ответе ставится запятая.

Задание после правки

> Я выбрал метро, потому что в час пик оно быстрее. Исправьте выделенную связку, чтобы передать причину выбора. Запишите фразу целиком.
> Am ales metroul «ca să» este mai rapid la ora de vârf.

```text
Am ales metroul pentru că este mai rapid la ora de vârf.
Am ales metroul fiindcă este mai rapid la ora de vârf.
Am ales metroul deoarece este mai rapid la ora de vârf.
Am ales metroul întrucât este mai rapid la ora de vârf.
Am ales metroul, deoarece este mai rapid la ora de vârf.
Am ales metroul, pentru că este mai rapid la ora de vârf.
Am ales metroul, fiindcă este mai rapid la ora de vârf.
Am ales metroul, întrucât este mai rapid la ora de vârf.
Am ales metroul, căci este mai rapid la ora de vârf.
Am ales metroul dat fiind că este mai rapid la ora de vârf.
Am ales metroul, dat fiind că este mai rapid la ora de vârf.
```

### G.B1.17.control.o1.2

8 → 22 · `long`. Расширены причинные связки. Перед căci в полном ответе ставится запятая.

Задание после правки

> Я не ответил, потому что готовил ужин. Вставьте причинную связку. Сохраните все слова, отрицание можно сократить. Поставьте запятую, если она нужна. Запишите фразу целиком.
> Nu am răspuns ___ găteam.

```text
Nu am răspuns fiindcă găteam.
N-am răspuns fiindcă găteam.
Nu am răspuns pentru că găteam.
Nu am răspuns deoarece găteam.
N-am răspuns pentru că găteam.
N-am răspuns deoarece găteam.
Nu am răspuns întrucât găteam.
N-am răspuns întrucât găteam.
Nu am răspuns, deoarece găteam.
Nu am răspuns, pentru că găteam.
Nu am răspuns, fiindcă găteam.
Nu am răspuns, întrucât găteam.
Nu am răspuns, căci găteam.
Nu am răspuns dat fiind că găteam.
Nu am răspuns, dat fiind că găteam.
N-am răspuns, deoarece găteam.
N-am răspuns, pentru că găteam.
N-am răspuns, fiindcă găteam.
N-am răspuns, întrucât găteam.
N-am răspuns, căci găteam.
N-am răspuns dat fiind că găteam.
N-am răspuns, dat fiind că găteam.
```

### G.B1.17.o1.recovery

3 → 6 · `short`. Расширены причинные связки. Перед căci в полном ответе ставится запятая.

Задание после правки

> Мы ушли, потому что было уже поздно. Вставьте причинный союз после запятой.
> Am plecat, ___ se făcuse târziu.

```text
pentru că
fiindcă
deoarece
întrucât
căci
dat fiind că
```

### G.B1.17.control.o3.1

4 → 11 · `long`. Расширены причинные связки. Перед căci в полном ответе ставится запятая.

```text
Am chemat un taxi pentru că întârziam.
Am chemat un taxi fiindcă întârziam.
Am chemat un taxi deoarece întârziam.
Am chemat un taxi întrucât întârziam.
Am chemat un taxi, deoarece întârziam.
Am chemat un taxi, pentru că întârziam.
Am chemat un taxi, fiindcă întârziam.
Am chemat un taxi, întrucât întârziam.
Am chemat un taxi, căci întârziam.
Am chemat un taxi dat fiind că întârziam.
Am chemat un taxi, dat fiind că întârziam.
```

### G.B1.17.retention.o3.1

4 → 6 · `short`. Причинные связки после запятой.

Задание после правки

> Я отменил тренировку из-за сильного дождя. Введите причину после решения. Впишите только пропущенный фрагмент.
> Am anulat antrenamentul, ___ ploua tare.

```text
pentru că
fiindcă
deoarece
întrucât
căci
dat fiind că
```

### G.B1.18.control.o3.1

1 → 2 · `long`. Союзы следствия после указания степени.

```text
Textul era atât de clar, încât l-am înțeles imediat.
Textul era atât de clar, că l-am înțeles imediat.
```

### G.B1.18.o3.recovery

1 → 2 · `short`. Союзы следствия после указания степени.

```text
încât
că
```

### G.B1.19.o1.recovery

2 → 5 · `short`. Допущены равнозначные маркеры уступки.

```text
Deși
Cu toate că
Chiar dacă
În ciuda faptului că
Măcar că
```

### G.B1.19.o2.recovery

1 → 2 · `short`. Допущены равнозначные маркеры уступки.

```text
Chiar dacă
Chiar și dacă
```

### G.B1.20.retention.lectura-aplicata

10 → 11 · `short`. Расширены связки следствия и вывода.

```text
Prin urmare
Drept urmare
Așadar
În consecință
Deci
Ca urmare
Astfel
De aceea
Ca atare
Din acest motiv
Din această cauză
```

### G.B1.20.o3.recovery

1 → 2 · `short`. Оба двухсловных маркера добавления.

```text
În plus
De asemenea
```

### G.B1.27.o3.recovery

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B2.02.control.11

1 → 2 · `short`. Допустимо явное подлежащее в том же лице.

Задание после правки

> В прошлом мы не учились, поэтому сейчас нам не хватает знаний. Передайте обратное следствие с a ști для noi. Впишите только пропущенный фрагмент.
> Dacă am fi studiat, acum ___ mai mult.

```text
am ști
noi am ști
```

### G.B2.02.o3.recovery

1 → 5 · `short`. Допустимо явное подлежащее в том же лице.

```text
ar înțelege
el ar înțelege
ea ar înțelege
ei ar înțelege
ele ar înțelege
```

### G.B2.03.retention.01

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să fi rămas
ca el să fi rămas
```

### G.B2.03.retention.02

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să nu fi auzit
ca el să nu fi auzit
```

### G.B2.03.control.05

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

Задание после правки

> Она попросила нас проверить цифру. Замените связку сообщения связкой просьбы. Впишите только замену.
> Ea a cerut «că» verificăm cifra.

```text
să
ca noi să
```

### G.B2.03.retention.04

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să
ca noi să
```

### G.B2.03.o2.recovery

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să
ca eu să
```

### G.B2.10.o2.recovery

1 → 2 · `short`. Допустим и неопределённый артикль в дательном падеже.

```text
echipei
unei echipe
```

### G.B2.12.retention.02

4 → 10 · `short`. Причинные обороты из контроля перед сообщением о занятости.

```text
pentru că
deoarece
fiindcă
întrucât
din cauză că
dat fiind că
din pricina faptului că
din cauza faptului că
din pricină că
dat fiind faptul că
```

### G.B2.12.control.07

1 → 3 · `short`. Союзы следствия после указания степени.

Задание после правки

> Переведите мысленно фразу «Было так многолюдно, что мы ждали снаружи». Какой союз вводит следствие после указания степени? Запишите только слово перед «am așteptat afară».

```text
încât
că
de
```

### G.B2.12.control.03

2 → 3 · `short`. Допущена полная условная связка în cazul în care.

Задание после правки

> Мы останемся, если программа продолжится. Вставьте связку условия. Впишите только пропущенный фрагмент.
> Rămânem ___ programul continuă.

```text
dacă
în caz că
în cazul în care
```

### G.B2.13.o1.recovery

2 → 6 · `short`. Допущены равнозначные маркеры уступки.

```text
Deși
Cu toate că
Chiar dacă
Măcar că
În ciuda faptului că
În pofida faptului că
```

### G.B2.14.control.05

2 → 2 · `short`. Короткое поле для союза косвенного вопроса.

Задание после правки

> Посетитель хочет узнать, открыт ли музей по понедельникам. Впишите только слово, которое вводит косвенный вопрос.
> Vizitatorul a întrebat ___ muzeul este deschis lunea.

```text
dacă
de
```

### G.B2.14.retention.01

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B2.14.control.09

1 → 2 · `short`. Для «ли» допустимы dacă и de.

Задание после правки

> Прямая реплика «Ai rezervat sala?» Впишите только слово, которое вводит косвенный вопрос.
> A întrebat ___ am rezervat sala.

```text
dacă
de
```

### G.B2.14.o1.recovery

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B2.14.control.02

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să
ca noi să
```

### G.B2.14.retention.03

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să
ca noi să
```

### G.B2.15.control.08

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să cerem
ca noi să cerem
```

### G.B2.15.retention.03

1 → 2 · `short`. Сохранено согласование с исполнителем в конструкции ca … să.

```text
să păstrați
ca dumneavoastră să păstrați
```

### G.B2.19.control.01

4 → 5 · `short`. Причинная связка после запятой.

Задание после правки

> Предложение полезно, потому что сокращает число шагов. Введите основание оценки. Впишите только пропущенный фрагмент.
> Propunerea este utilă, ___ reduce pașii.

```text
pentru că
deoarece
fiindcă
întrucât
căci
```

### G.B2.19.o1.recovery

3 → 4 · `short`. Однословный союз после запятой.

```text
deoarece
fiindcă
întrucât
căci
```

### G.B2.19.control.03

12 → 13 · `short`. Расширены связки следствия и вывода.

Задание после правки

> Рейс отменили. Покажите, что из этого следует решение вернуть деньги. Впишите только пропущенную группу.
> Zborul a fost anulat. ___, vom restitui banii.

```text
în consecință
prin urmare
așadar
drept urmare
deci
ca urmare
astfel
de aceea
ca atare
din acest motiv
Din această cauză
Drept consecință
În concluzie
```

### G.B2.19.retention.04

11 → 13 · `short`. Расширены связки следствия и вывода.

```text
Prin urmare
În consecință
Așadar
Drept urmare
Deci
Ca urmare
Astfel
De aceea
Ca atare
Din acest motiv
În concluzie
Drept consecință
Din această cauză
```

### G.B2.19.retention.06

12 → 13 · `short`. Расширены связки следствия и вывода.

Задание после правки

> Жюри допускает работы к конкурсу по итогам проверки. Передайте вывод. Впишите только пропущенный фрагмент.
> Toate piesele respectă regulamentul. ___, le admitem în concurs.

```text
prin urmare
așadar
în consecință
deci
drept urmare
ca urmare
astfel
de aceea
ca atare
din acest motiv
În concluzie
Drept consecință
Din această cauză
```

### G.B2.19.o2.recovery

2 → 4 · `short`. Все четыре двухсловных маркера примера из контроля.

```text
De exemplu
De pildă
Spre exemplu
Spre pildă
```

### G.B2.20.retention.01

1 → 3 · `short`. Обороты о предмете согласия перед родительным падежом.

```text
în privința
în problema
în chestiunea
```

### G.B2.20.control.03

3 → 11 · `short`. Допущены равнозначные маркеры уступки.

Задание после правки

> Несмотря на всё это, преимущество сохраняется. Введите уступку перед уже поставленной запятой. Впишите только пропущенный фрагмент.
> ___, avantajul rămâne.

```text
Cu toate acestea
Totuși
Chiar și așa
Cu toate astea
În ciuda acestui fapt
Chiar și în aceste condiții
În pofida acestui fapt
Și totuși
În ciuda acestui lucru
În pofida acestui lucru
Și cu toate acestea
```

### G.B2.20.control.07

1 → 2 · `short`. Допущена полная условная связка în cazul în care.

Задание после правки

> Я бы согласился, если бы у нас было подтверждение. Выразите условие согласия. Впишите только пропущенный фрагмент.
> Aș accepta ___ am avea confirmarea.

```text
dacă
în cazul în care
```

### G.B2.20.retention.07

1 → 1 · `short`. Короткое поле для однословного нейтрального союза.

Задание после правки

> Согласие на заказ зависит от скидки. Запишите только слово со значением «если» в нейтральном стиле.
> Am accepta oferta ___ ați reduce prețul transportului.

```text
dacă
```

### G.B2.20.o3.recovery

1 → 2 · `short`. Допущена полная условная связка în cazul în care.

```text
dacă
în cazul în care
```

### G.B2.21.retention.05

1 → 2 · `long`. Допустимо явное подлежащее в том же лице.

```text
Dorești să participi?
Tu dorești să participi?
```

### G.B2.22.control.01

2 → 3 · `short`. Ограничение действия с exclusiv.

Задание после правки

> Сегодня мы только проверяем, ремонт в планы не входит. Впишите только пропущенную группу с ограничительной частицей и формой a verifica для noi.
> Azi ___, nu reparăm.

```text
doar verificăm
numai verificăm
exclusiv verificăm
```

### G.B2.24.control.01

2 → 3 · `short`. Существительное из отсрочки с определённым артиклем.

Задание после правки

> Вы просите разъяснить стоимость. Замените деепричастие существительным с определённым артиклем. Впишите только замену.
> Solicit «clarificând» costului.

```text
clarificarea
lămurirea
explicația
```

### G.B2.25.o2.recovery

1 → 2 · `short`. Допущена полная условная связка în cazul în care.

```text
dacă
în cazul în care
```

### G.B2.26.o3.recovery

1 → 2 · `short`. Для «ли» допустимы dacă и de.

```text
dacă
de
```

### G.B2.29.retention.01

3 → 6 · `short`. Допустимо явное подлежащее в том же лице.

```text
Oferim
Acordăm
Asigurăm
Noi oferim
Noi acordăm
Noi asigurăm
```

### G.B2.30.o2.recovery

1 → 5 · `short`. Допустим числовой ответ с десятичными нулями и точкой или запятой.

```text
6
6,0
6,00
6.0
6.00
```
