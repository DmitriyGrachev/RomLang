# V1 · I3g · APPROVED

Проверен `feat/lf-i3g-grading` на `8bd04d126e46c6618b25a1110bbaf24a292a870c` относительно `88ffb9d` по SPEC-DATA и SPEC-A0. Замечаний P1 и P2 нет. Вердикт учитывает предусмотренное сведение с I3v.

| Изменение | Результат проверки |
|---|---|
| Оценка и компактный ключ | Правила 7. Точное совпадение приоритетно. Пропуск знаков при включённом флаге даёт `correct` и нормативный `canonical`. Подмена знака, опечатка и неверный выбор отклоняются. |
| История и импорт | Воспроизведение сохраняет оценку. Импорт перепроверяет ответ по редакции. На старом задании без версии и с правилами 5/6 пропуск знаков остаётся `spelling`. |
| Помощь и доступность | После подсказки правильная фраза сохраняет `assisted` и не даёт самостоятельного зачёта. Разметка не менялась. Показ замечания по сохранённой паре относится к I1. |

**P3 · `site/tests/phrase-grading.test.ts:58–63`.** Тест очереди передаёт в `receipt` сырой ответ без `courseVersion` и `chapterVersion` с пустой историей. Стоит закрепить сценарий с подсказкой перед контрольной фразой и повторной доставкой уже нормализованной попытки. Проверить `correct`, `canonical`, `assisted: true` и отсутствие этой попытки в `objectiveProgress` → `evidence`. Вручную проверено в памяти, дефекта нет.

## Проверки

| Команда из `site/` или способ | Результат |
|---|---|
| `git diff --check 88ffb9d..feat/lf-i3g-grading -- site` из корня | Чисто |
| `node --experimental-strip-types --test --test-reporter=spec tests/answer-notes.test.ts tests/deep-grading-diacritics.test.ts tests/editions.test.ts tests/listening-editions.test.ts tests/phrase-grading.test.ts` | 86/86, включая снимки 6476988 и fb2326e |
| `node --experimental-strip-types --test --test-reporter=spec tests/server-catalog.test.ts` | 5/5 |
| `node --experimental-strip-types --input-type=module` со скриптом в памяти | Серверный каталог совпал побайтно, сверены 4 887 ключей. На 12 черновиках из `work/a0v2` проверены 228 вариантов без знаков и 168 случаев помощи в двух каталогах, включая повторную доставку. |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false --pretty false` | Отдельная ветка не проходит. Через TypeScript Compiler API с одним полем I3v в памяти получено 0 ошибок. |

**Координатору при сведении.** В `site/lib/course/deep-types.ts:17` требуется `acceptMissingMarks?: boolean` от I3v для `deep-grading.ts:7–8`. После подключения резервов T5 и редакций пересобрать серверный каталог, повторить `tsc` и `check:bundles`. Последний создаёт временные файлы, поэтому в режиме только чтения не запускался. Полный прогон, сборка и браузер не запускались. Открытых вопросов нет. Создан только этот отчёт, без коммита.
