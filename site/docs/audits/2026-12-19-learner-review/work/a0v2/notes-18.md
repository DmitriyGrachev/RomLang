# G.A0.18 · Объясни, что болит

I6 · Финальная сверка V2 и V3 · База 056689e. Программа [R6, разговор 10](../a0v2-syllabus.md) с правками от 19 декабря. Формат по SPEC-A0, SPEC-DATA и SPEC-THEORY.

## Материал

- [dexonline · durea](https://dexonline.ro/definitie/durea) — Значение боли и форма doare.
- [dexonline · rețetă](https://dexonline.ro/definitie/rețetă) — Рецепт как документ от врача.
- [DOOM³](https://doom.lingv.ro/studiu_introductiv/reguli_scriere_pronuntare) — произношение по R6. Ссылки курса G.A0.04, G.A1.23 и A1.41. Словарные ссылки для сверки, онлайн не проверялись.

## Цели и задания

Перед вводом показан вопрос о покупке без рецепта. В răceală слог cea звучит примерно как «ча». Самочувствие объяснено до сборки, время еды входит в третью пару примеров. Вывеска проверяется в контроле 04. Советов по лечению нет. В практике 02 и контроле 01 нужно услышать, что предположил врач. Вопрос о покупке без рецепта остался в практике 05. В практике 10 фармацевт спрашивает, есть ли вопросы. Посетитель уточняет время относительно еды по примеру 6.

- **G.A0.18.o1** — Описать самочувствие и сказать, что болит. Практика 01, 02, 03, 08, 09. Контроль 01 (T2, better), 02 (T5, back). Отсрочка 01 (T5, dentist). Резерв G.A0.18.o1.recovery (T5).
- **G.A0.18.o2** — Понять вывеску и уточнить условия покупки в аптеке. Практика 04, 05, 06, 07, 10. Контроль 03 (T6, pharmacy-message), 04 (T5, open-night). Отсрочка 02 (T5, for-head). Резерв G.A0.18.o2.recovery (T5).

## Допустимые варианты

Диктант принимает услышанную форму. Для свободного ввода и двух резервов движок допускает пропуск диакритики. Варианты резерва перечислены в recovery через знак |.

- practice.05 — Aveți ceva fără rețetă? / Aveți ceva și fără rețetă? / Există ceva fără rețetă? / Aveți ceva fără prescripție? / Aveți ceva fără rețetă, vă rog?
- practice.09 — Mă simt rău. / Nu mă simt bine. / Mi-e rău. / Îmi este rău. / Nu mă simt prea bine.
- practice.10 — Înainte sau după masă? / Înainte de masă sau după masă? / Înainte de masă sau după? / Înainte sau după ce mănânc? / Îl iau înainte sau după masă? / Se ia înainte sau după masă? / Trebuie să-l iau înainte sau după masă? / Da. Înainte sau după masă? / Da, înainte sau după masă?
- control.02 — Mă doare spatele. / Mă doare spatele acum. / Mă doare la spate.
- control.04 — Farmacia e deschisă nonstop. / Farmacia este deschisă nonstop. / E deschisă nonstop. / Este deschisă nonstop. / Farmacia e deschisă și noaptea. / Farmacia este deschisă și noaptea. / E deschisă și noaptea. / Este deschisă și noaptea. / Farmacia e deschisă noaptea. / Farmacia este deschisă noaptea. / E deschisă noaptea. / Este deschisă noaptea. / Farmacia e deschisă zi și noapte. / Farmacia este deschisă zi și noapte. / Farmacia este deschisă și pe timp de noapte. / E deschisă zi și noapte. / Este deschisă zi și noapte.
- retention.01 — Mă doare dintele. / Mă doare un dinte.
- retention.02 — Aveți ceva pentru durerea de cap? / Ceva pentru durerea de cap, vă rog. / Aveți ceva pentru dureri de cap? / Ceva pentru dureri de cap, vă rog. / Ceva pentru durerea de cap. / Am nevoie de ceva pentru durerea de cap. / Am nevoie de ceva pentru dureri de cap. / Ceva pentru dureri de cap. / Aveți ceva pentru durere de cap? / Ceva pentru durere de cap, vă rog. / Am nevoie de ceva pentru durere de cap. / Ceva pentru durere de cap. / Aveți ceva pentru durerea de cap, vă rog?

## Проверка по приложению D

Набор | Заданий | Звук | T3/T5/T7 | Короткие без T1 | Рус. сред. / макс. | Лат. сред. | Лат. общ. | Разбор сред. (мин.–макс.)
---|---|---|---|---|---|---|---|---
Практика | 10 | 60.0% | 50.0% | 0/8 | 4.0 / 5 | 39.2% | 38.3% | 6.9 (6–8)
Все без резервов | 16 | 50.0% | 56.3% | 0/14 | 4.4 / 7 | 39.8% | 38.8% | 7.3 (6–9)

Доли латиницы рассчитаны по буквам условия, сначала как среднее по заданиям, затем по объединённому тексту. В четырёх карточках соответственно 32, 25, 25, 27 слов. Примеры идут группами 2 + 2 + 2 + 3, практика — 2 + 3 + 3 + 2. Всего 14 шагов. Запрещённых форматов B.3 нет.

В заголовках и тексте карточек, примерах с переводами и пояснениями, условиях практики, вариантах выбора и разборах теперь 389 слов. В базе 056689e было 368. По первым ключам практики объём ввода сохранился (16 слов).

Проверки в памяти через `node --experimental-strip-types --input-type=module` прошли. Сверены порядок шагов, подготовка, проекции, профиль, семьи и резервы. Валидаторы практики, стиля и метрик объяснений нарушений не нашли. `gradeDeepAnswer` принял все ключи с резервами (76), в том числе при снятии диакритики там, где это меняет запись (61). Все дистракторы отклонены (7). Проверены ключи шести вопросов аудирования и наличие первых ответов в репликах без подписей.

## При сведении

Проверить произношение cea в răceală и ț в rețetă. Длительность урока, время до звука и оценку владельца не измеряли. Предпросмотр и полный прогон выполняет координатор.
