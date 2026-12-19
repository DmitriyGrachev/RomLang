# I3r · Исправления после V1

Ветка `feat/lf-i3r-renewal`, исходный SHA `d746073601de578af41004903de07d249b66b91a`. Исправления оставлены без коммита по просьбе координатора.

| Замечание | Изменение от site/ |
|---|---|
| P1 · `content/deep/A0.json` | В пяти заданиях G.A0.07.o1 выделен слог в одном из двух слов. В аудио только варианты. Оба контроля требуют открытого ответа обычным словом. |
| P2 · `content/deep/A0.json` | В конец G.A0.06 добавлена практика «Studenți. Taxi.» с ответом `studenți`. Редакция 2 при прежнем максимуме 1. Завершение прежней серии сохранено. |
| P2 · `content/deep/A1.json` | В отсрочке G.A1.07.o2 нужна одна форма `verde` для `un pom` и `o carte`. |
| P3 · `tests/retired-bank.test.ts` | Полный каталог после генерации резервов, штатный отбор, проверка политики 5 в самой квитанции. Добавлены регрессии P1–P2, помощь, воспроизведение и поздняя доставка для всех 145 выведенных ID. |

## Ручная проверка G.A0.07.o1

При снятии регистра в каждом условии остаются два возможных образца. В таблице показано, как меняется ответ при переносе выделения на другое слово пары. В обоих случаях варианты записи те же.

| Шаг | Образец и ответ | Второй возможный образец и ответ |
|---|---|---|
| Практика | luCREZ → cafea | BUnă → casă |
| Контроль 1 | ciTEȘte → mașină | LECție → sâmbătă |
| Контроль 2 | fruMOS → copil | MAsă → carte |
| Отсрочка | LUcru → sunet | norMAL → oraș |
| Резерв | farmaCIe → România (ro-mâ-NI-a) | cuVINtele → familie |

## Целевые проверки из site/

| Команда | Результат |
|---|---|
| `node --experimental-strip-types --test tests/retired-bank.test.ts tests/retired-exercises.test.ts tests/exercise-visibility.test.ts tests/practice-revisions.test.ts` | 22/22. У 102/102 целей доступны две семьи контроля, отсрочка и отдельный резерв. У 98 есть открытый контроль. Проверены подсказка, ошибки, сутки и повтор через 21 день. |
| `npm.cmd run check:deep` | 144 главы, 4528 заданий, 0 ошибок и предупреждений. |
| `git diff --check`, `git show d746073:site/content/deep/…`, `node --experimental-strip-types --input-type=module`, `Import-Csv` | Прежние главы без добавлений политики 5 совпали. Все 93 ID «вывести» R1 закрыты. Активны 994 задания в 796 семьях, проверка `checkActivePools` прошла. |
| `npm.cmd run check:practice` | 58 срабатываний. При исключении аудио только в памяти остались 2 в G.A0.02. |
| `npm.cmd run check:explanations` | 8 отклонений только по средней длине разборов в A0.02–07, A1.01, A1.04. |
| `npx.cmd --no-install tsc --noEmit --incremental false` | Единственная ошибка TS2307 в `lib/course/server-catalog.ts:1`. Отсутствует `.generated/server/grading-catalog.json`. |
| `node node_modules/typescript/bin/tsc --noEmit --target es2017 --lib dom,dom.iterable,esnext --strict --skipLibCheck --module esnext --moduleResolution bundler --resolveJsonModule --esModuleInterop --allowImportingTsExtensions --types node,@cloudflare/workers-types tests/retired-bank.test.ts` | Типы теста и зависимостей прошли. |

## Координатору

- В `scripts/validate-practice.mjs` и `scripts/audit-practice.mjs` разграничить скрытый звук и видимый текст для прежних глав. 56 совпадений приходятся на диктанты и ответы из записи. В `G.A0.02.control.mesaj` и `G.A0.02.control.pe-tabla` снятие диакритики при проверке превращает заданную ошибку в ключ. Для таких исправлений сравнивать с сохранением диакритики.
- Сверять среднюю длину прежних разборов отдельно от коротких добавлений по C.1. Обновить привязки, языковой индекс и серверный каталог при сведении. Проверить реальное звучание, отказ звука и показ текста с отметкой помощи. Здесь проверены условия и строки аудио. Браузер, сервер, сборка и полный прогон не запускались.
