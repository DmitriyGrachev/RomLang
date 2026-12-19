# Волна 3 · APPROVED

Проверен `b00e9ed9b07e97c2e87b01012a4f2c623ba7b4a3`. Все три P3 закрыты. Открытых P1–P3 в объёме ревью нет. Пути от `site/`.

| P3 и коммит | Файл и строки | Личная проверка |
|---|---|---|
| T6 · `b00e9ed` · совпадает с [языковым P3](language-accepted-b.md) | `lib/course/exercise-presentation.ts:34–40,101–105`, `app/components/LearningSession.tsx:376,456,466` | Сравнил 24 задания с `c03e5bd`. В П06 глав 09, 13–16 и К03 глав 13–16 заголовок стал «Запиши на слух». Условия сохранены, включая «Запиши ответ гостя». В остальных 15 заголовки не изменились. В итогах все T6 подписаны «Запиши на слух». |
| Правила 7 → 8 · `b00e9ed` | `lib/course/grading-rules.ts:7`, `lib/course/record-engine.ts:179,216–221`, `lib/course/answer-notes/index.ts:104` | Воспроизведение `phrase.A0.12.08` сохранило зачёт и номер 7. После импорта в пустое хранилище по правилам 8 отклонены `1,2 lei` и `1.2 lei`, принято `12 lei`. При повторном импорте пропущены все три дубля. Разбор старых ответов 7 доступен. |
| Предыдущая карточка · `d02e2be` | `app/screens/ReviewPage.tsx:285–292,316–334,679` | Одновременно отклонён предыдущий ответ и подтверждён текущий перевод. При быстром «Не помню» до перерисовки предупреждение исчезало на `c03e5bd`, сохранилось на `d02e2be` и `b00e9ed`. В очереди одна оценка, повторный клик отклонён. |

**Проверки.** `git diff --check c03e5bd b00e9ed` прошёл. Из `site/` через `node --experimental-strip-types --input-type=module` проверил заголовки, импорт и экспорт в `MemoryLearningStore`, обработку квитанций и сохранение в памяти без React. Прошли 17/17 целевых тестов.

```powershell
node --experimental-strip-types --test --test-reporter=spec --test-name-pattern='^(В короткой практике|Десятичные|Воспроизведение сохраняет|Быстрая самооценка|Старое слово|Импорт |Сервер принимает оба направления|V2 проверяет устаревшую|V2 защищает RU|поздняя помощь|no diagnoses|trusted attempts|live, queued|Офлайн-квитанция)|accepts both punctuation' tests/phrase-presentation.test.ts tests/phrase-accepted.test.ts tests/phrase-cards.test.ts tests/late-lesson-help.test.ts tests/answer-notes.test.ts tests/phrase-grading.test.ts tests/learner-editions.test.ts tests/learner-practice-editions.test.ts
```

**Границы проверки.** Сверил 7 снимков из [browser-final.md](browser-final.md) при 390 и 1280 px. Видны отказ голоса, один разбор «Почему?», итог 2/4 с шестью отложенными заданиями, отметки о помощи в обоих направлениях и выполненная миссия в симуляции. Серия 30/30 в Edge относится к `c03e5bd`. Лично её не повторял, живой звук не подтверждён. Браузер, сервер, генерацию, сборку, tsc, валидаторы и общий прогон не запускал. Правки общих файлов не нужны. Создан только отчёт, без коммита.
