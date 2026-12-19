# Волна 2 · CHANGES REQUESTED

Проверен `4e8059a29f7c2cc76b485344b29e5c66107cd6ae` по четырём `wave-2-*-final.md`. Открыто одно P2. Открытых P1 и P3 нет. Пути от `site/`.

## P2 · I7 · «а значит» с румынской цитатой проходит как объяснение

`scripts/explanations-metrics.mjs:152,158`, `scripts/validate-style.mjs:91`. В копии G.A0.12.control.03 (`content/deep/A0.json:2599–2609`, ответ `Zece lei.`) заменить только разбор на `Это ответ на вопрос «Cât costă?», а значит, он правильный.` У `explanationIssues(e, true)` и `violations([chapter])` результат `[]`. С «поэтому» обе проверки дают `specific`. Любая латиница, даже имя Ana, позволяет связке заменить причину. Без цитаты исходный тест уже проходит.

Исключить вводное «а значит, …» из признаков перевода даже при наличии латиницы. Добавить эту пару в `tests/explanations-metrics.test.ts:35–44` и `tests/style.test.ts:85–91`, сохранив положительный пример «Cobor значит „я спускаюсь“». Правки общих файлов не нужны.

| Проверено | Результат |
|---|---|
| P1 · .07.o1 · `tests/retired-bank.test.ts:173–222` | Во всех пяти заданиях, включая резерв, нет повтора образца за кавычками. Диктору переданы слово и слог. Ключ `62210b16/64762` связан с `647e9ac/54059`, 23 шага. |
| P1 · звук · `app/screens/ReviewPage.tsx:625–626`, `tests/review-interactions.test.ts:344–383` | Через настоящий обработчик SayButton с имитацией голоса проверены уход через 800 мс после старта и ответ во время речи. До завершения сравнение закрыто, для RU → RO записана помощь, серия 0. |
| P2 · импорт · `lib/course/learning-io.ts:45–58,85`, `tests/phrase-cards.test.ts:242–275` | 480/480 перестановок в памяти дали ожидаемые помощь и серию в обоих направлениях, включая границу суток и более поздний показ. Повторный импорт сохранил принятую оценку. RO → RU остаётся самооценкой. |
| UI · APPROVED | Подтверждены отказ и повтор V1, пересчёт итога 10 → 9 и восстановление миссии другой вкладки. |

## Точечные проверки из site/

```powershell
node --experimental-strip-types --test --test-reporter=spec --test-name-pattern='^(G\.A0\.07\.o1|в разборе фразы|пустой разбор|Черновик RU|Дослушивание|Без завершённого|Завершение звука|отмена при ожидании|частичный звук|Импорт |V2 |Старое слово)' tests/retired-bank.test.ts tests/explanations-metrics.test.ts tests/style.test.ts tests/review-interactions.test.ts tests/audio-playback.test.ts tests/phrase-cards.test.ts
node --experimental-strip-types --test --test-reporter=spec --test-name-pattern='^(V1 не открывает|V1 различает|поздняя доставка|для восстановленной|Если чтение вернулось)' tests/v1-help-durability.test.ts tests/late-lesson-help.test.ts tests/life-missions.test.ts
```

18/18 и 5/5. Дополнительно `node --experimental-strip-types --input-type=module -` для метрик, ключа и импорта, из `site/tests/` с `--input-type=module-typescript` для двух сценариев плеера. Создан только этот отчёт, без коммита. Сборку, генерацию, общие прогоны, tsc, браузер и сервер не запускал. Других вопросов нет.
