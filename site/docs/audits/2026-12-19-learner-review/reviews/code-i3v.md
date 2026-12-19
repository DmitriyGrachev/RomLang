# V1 · I3v · CHANGES REQUESTED

Проверен `git diff 88ffb9d..feat/lf-i3v-profile -- site`, SHA `56988f4571f3912041f8bd386c51ebb3adb8cba5`. Учтены уточнения SPEC-A0 и SPEC-DATA от 19.12 в основной копии (`5dd66c3`). Пути ниже от `site/`. P1 не выявлены.

| Приоритет и место | Воспроизведение и нужное изменение |
|---|---|
| P2 · `scripts/validate-phrase-profile.mjs:184–185`, `scripts/validate-profile-pools.mjs:16–24` | В G.A0.17–19 у .o1 контроль T2 + T6, у .o2 два T5. Проверка проходит, хотя первую цель можно зачесть без самостоятельного составления ответа. В G.A0.17 замена единственной плановой отсрочки .o1 на T4 с выбором тоже проходит. Проверять **на каждую цель** T5 и один из T2/T6 в контроле, минимум один плановый T5 в отсрочке. Исправить положительную фикстуру `tests/phrase-profile.test.ts:49–54`, где также оба T5 у одной цели, добавить отрицательные тесты. |
| P2 · `scripts/validate-deep.mjs:58–59`, `scripts/validate-profile-pools.mjs:46–57` | К G.A0.01 добавил в памяти практику T3 с policy 5, revision 2, ключом «Eu sunt aici.» и плитками «Eu», «aici», «tu». Проверки состава и утечек прошли, хотя «sunt» собрать нельзя. Проверять составимость всех вариантов там, где есть плитки, включая дополнения к старым главам. Применять проверку шаблона к новым заданиям с template. |
| P2 · `scripts/validate-practice.mjs:23–25` | В G.A0.17.control.01 заменил неверный вариант на точный текст аудио «Cât e ora?». Ошибок нет, ученик видит расшифровку до ответа без фиксации помощи. Проверять каждый вариант в поиске transcript, отдельно от поиска ключа, который в choice обязан присутствовать. |
| P3 · `scripts/validate-phrase-profile.mjs:193–196`, `scripts/validate-profile-pools.mjs:79–81` | Резерв G.A0.17.o1 «Ответь на вопрос. [Не знаю]» проходит. Для фраз проверять румынские ключи каждого варианта. После сведения с I3 проверить у созданного резерва T5, transform и acceptMissingMarks, сохранив прежние резервы. |

## Проверки в I3v

- `node --experimental-strip-types --test tests/phrase-profile.test.ts` и та же команда для `tests/audit-practice.test.ts` — 8/8 и 7/7.
- `node scripts/validate-deep.mjs` — 144 главы, 0 ошибок и предупреждений. `node --experimental-strip-types scripts/validate-practice.mjs` — 0 нарушений. `git diff --check 88ffb9d..feat/lf-i3v-profile -- site` — чисто.
- `node --experimental-strip-types --input-type=module` — вызвал checkPhraseProfile, checkAuthoredPool, checkActivePools после addRecoveryChecks и violations на 12 файлах `work/a0v2` и изменённых копиях в памяти. На исходных черновиках 09–16 и 20 суммарно 39 отметок аудита, включая 29 transcript. Перед вставкой разобрать их с авторами, не расширять базовую линию автоматически. Черновики 17–19 проходят все четыре проверки.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false` — TS2307 в `lib/course/server-catalog.ts:1`, отсутствует `.generated/server/grading-catalog.json`. Не генерировал из-за режима чтения. Точечно через `node --input-type=module -e` и TypeScript API с настройками tsconfig для двух тестов, deep-types и validate-deep — 0 диагностик.

При сведении переключить `expected.A0` в `scripts/validate-deep.mjs:6` на 20 вместе со вставкой глав и повторить проверки с каталогом и retired.json. Ветка не меняет replay, оценку, запись помощи или UI. Полный прогон, сборку и браузер не запускал. Изменён только этот отчёт, без коммита.
