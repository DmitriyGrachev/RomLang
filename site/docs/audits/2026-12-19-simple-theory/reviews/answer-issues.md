# A1 · Проверка ключей ответов, 19.12.2026

По 15 ревью всех 26 глав и выборочной сверке с `content/deep/A1.json` ошибочных эталонов и лишних заданий не выявлено. В главах 01–24 у `practice.13` свободное объяснение. Статус `pending` ожидаем.

Единственный незачёт при слепом решении — `G.A1.11.control.05`. Прежнее «самостоятельно» подсказало ответ `Eu fac singur un ceai`. Теперь просят «Я готовлю чай», ключ `Eu fac un ceai` подходит.

Ниже опущен префикс `G.A1.`. Отказы воспроизведены через `gradeDeepAnswer` без БД. Для пропусков указан только ввод ученика.

## Что стоит пересмотреть отдельно

**`24.practice.04` — предложить добавить `după care`.** В «Iau pâine, după care merg acasă» сохранены оба действия и их порядок. Условие просит передать «затем» без ограничения по числу слов. Движок отклоняет этот вариант и принимает `apoi`, `după aceea`, `pe urmă`.

## Если разрешить более свободный ответ

Следующие варианты передают нужный смысл, но выходят за уточнённые условия. При сохранении ограничений расширять ключи не требуется.

| Задания | Что отклонено и с чем сравнить |
|---|---|
| `16.practice.07`, `16.practice.14` | `treizeci de minute` и `șapte și treizeci de minute`. В первом пропуске нужно одно слово, во втором задании исключено `minute`. |
| `16.retention.01` | `la zece și-un sfert`. Требуется раздельное написание. В `16.control.05` принимается `marți la zece și-un sfert`. |
| `17.practice.04`, `17.practice.16`, `17.retention.03` | `Din ce motiv` в двух пропусках и `Din ce motiv vii?` в целом вопросе. Нужны два слова вместо трёх. В `17.control.05` оборот принимается. |
| `10.retention.ziua-pentru-film` | `În genere, hotărăsc`. В `10.control.orar-de-somn` принято `În genere`. Теперь требуется `obicei`, хотя ключ по-прежнему принимает `De regulă, hotărăsc` и `În general, hotărăsc`. |
| `24.practice.12`, `24.retention.01` | `Pentru că lucrez, nu vin.` принято в `24.practice.14`, здесь задано начало `Nu vin`. Во втором задании `Paul nu vine, pentru că lucrează.` исключено прямым указанием писать без запятой. |
| `17.practice.11`, `17.practice.12`, `24.practice.16` | `Unde e gara?`, `Cine e la ușă?`, `Ana are o geantă. Geanta e mică.` В этих правках сохраняется `este`. |
| `03.practice.12`, `23.control.01` | `Eu n-am timp.` вместо перестановки `nu`, `Îți este frig.` вместо формы с дефисом `Ți-e frig`. |
| `08.practice.02`, `08.practice.07`, `08.control.05` | Разговорные `asta`, `aia` вне таблицы. В `ghidul acela` изменён заданный порядок слов. |
| `11.practice.07`, `11.practice.11`, `21.practice.06` | `luați`, `Noi luăm o pauză.`, `preparat` естественны в контексте. Везде требуется `a face`. |
| `10.retention.a157`, `21.practice.05` | `nu vorbești franceză` не тренирует форму на `-ește`. Вариант `fost` передаёт посещение занятия, но требуется `a merge`. |
| `05.practice.05`, `05.practice.06`, `05.practice.15`, `05.practice.timbre-postale`, `05.control.ciuperci-pentru-supa`, `05.retention.otet-in-salata` | По порядку отклонены `puțină`, `câteva`, `câteva cărți`, `câteva timbre`, `câteva ciuperci`, `puțin oțet`. Выбор ограничен `un`, `o`, `niște`. |

## Где меняется сама задача

- **Кто действует или сколько предметов.** В `11.control.02` с `face` получается «я сделаю» вместо «вы делаете». В `12.practice.09` ответ `Ei se trezesc` меняет «я» на «они», в `19.practice.09` `Vreau să mergem` — «пойду» на «пойдём». В `22.practice.10` и `23.practice.10` ответы `Îmi place mărul` и `Mă doare piciorul` меняют число.
- **Объём правки.** В `02.practice.12` добавляется `Eu`, в `12.retention.02`, `18.practice.11` и `20.practice.15` исчезают `Tu`, `Eu`, `Noi`. В `20.practice.14` и `20.control.01` без `ea` и `ele` теряется явное указание на участника.
- **Способ ответа.** В `06.practice.02/.04/.06/.07` местоимения `Ea/El/Ele/Ei` обходят изменение существительного. В `20.practice.09–11` смена модели будущего выходит за замену одного слова. В `25.practice.t01` возраст нужен цифрами, без `ani`.
