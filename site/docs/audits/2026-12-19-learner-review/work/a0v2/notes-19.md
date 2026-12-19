# G.A0.19 · Напиши администратору дома

I6 · Правки V2 и V3 · База ac0bfcb. Программа [R6, разговор 11](../a0v2-syllabus.md) с правками от 19 декабря. Формат по SPEC-A0, SPEC-DATA и SPEC-THEORY.

## Материал

- [dexonline · merge](https://dexonline.ro/definitie/merge) — Значение «работать» для устройства.
- [dexonline · trebui](https://dexonline.ro/definitie/trebui) — Необходимость действия в конструкции с să.
- [DOOM³](https://doom.lingv.ro/studiu_introductiv/reguli_scriere_pronuntare) — произношение по R6. Ссылки курса G.A0.05, G.A1.18 и A1.11. Словарные ссылки для сверки, онлайн не проверялись.

## Цели и задания

Вопрос о приходе администратора дан до ввода. Примеры 5–6 вводят потерю ключей и звонок в домоуправление. Короткий диктант готовит вопрос о подъезде. Жилец уже сообщил о поломке, поэтому в ответе достаточно места. Счётчик воды и содержание дома названы прямо.

- **G.A0.19.o1** — Узнать и сообщить о проблеме в доме. Практика 03, 04, 06, 07, 09. Контроль 01 (T2, intercom), 02 (T5, electricity). Отсрочка 01 (T5, cold-water). Резерв G.A0.19.o1.recovery (T5).
- **G.A0.19.o2** — Уточнить, что нужно сделать жильцу. Практика 01, 02, 05, 08, 10. Контроль 03 (T6, payment-deadline), 04 (T5, payment-place). Отсрочка 02 (T5, keys). Резерв G.A0.19.o2.recovery (T5).

## Допустимые варианты

Диктант принимает услышанную форму. Для свободного ввода и двух резервов движок допускает пропуск диакритики. Варианты резерва перечислены в recovery через знак |.

- practice.05 — Când vine administratorul? / Administratorul când vine? / Când va veni administratorul? / Administratorul când va veni? / Când o să vină administratorul?
- practice.09 — La scara B. / Scara B. / La scara B. Nu merge liftul. / La scara B. Liftul nu merge. / La scara B nu merge liftul. / Liftul nu merge la scara B. / La scara B, liftul nu merge. / La scara B, nu merge liftul.
- practice.10 — Vă mulțumesc pentru ajutor. / Vă mulțumesc mult pentru ajutor! / Vă mulțumesc frumos pentru ajutor.
- control.02 — Nu avem curent. / N-avem curent. / Noi nu avem curent. / Noi n-avem curent. / Nu este curent. / Nu e curent. / Nu avem curent electric. / N-avem curent electric.
- control.04 — Unde plătesc factura de apă? / Unde se plătește factura de apă? / Unde pot plăti factura de apă? / Unde pot să plătesc factura de apă? / Unde achit factura de apă? / Unde pot achita factura de apă? / Unde să plătesc factura de apă? / Unde plătesc factura? / Unde plătesc apa? / Unde pot să achit factura de apă? / Unde trebuie să plătesc factura de apă? / Unde pot plăti pentru apă? / Unde pot să plătesc pentru apă?
- retention.01 — Nu avem apă rece. / N-avem apă rece. / Noi nu avem apă rece. / Noi n-avem apă rece.
- retention.02 — Trebuie să vin azi? / Trebuie să vin astăzi? / Azi trebuie să vin? / Astăzi trebuie să vin?

## Проверка по приложению D

Набор | Заданий | Звук | T3/T5/T7 | Короткие без T1 | Рус. сред. / макс. | Лат. сред. | Лат. общ. | Разбор сред. (мин.–макс.)
---|---|---|---|---|---|---|---|---
Практика | 10 | 60.0% | 50.0% | 0/8 | 4.2 / 7 | 36.5% | 33.4% | 7.3 (6–8)
Все без резервов | 16 | 50.0% | 56.3% | 0/14 | 4.5 / 7 | 36.4% | 34.3% | 7.4 (6–10)

Доли латиницы рассчитаны по буквам условия, сначала как среднее по заданиям, затем по объединённому тексту. В четырёх карточках по 14, 19, 21, 27 слов. Примеры идут группами 2 + 2 + 2 + 3, практика — 2 + 3 + 3 + 2. Всего 14 шагов. Запрещённых форматов B.3 нет.

По подсчёту слов в заголовках и тексте карточек, примерах с переводами и пояснениями, условиях практики, вариантах выбора и разборах объём чтения сократился с 434 до 383 слов. По первым ключам требуется ввести 13 слов, до правок было 20.

Временный скрипт Node.js проверил порядок показа, пары examples и vocabulary, T8 и T9, профиль, семьи, оба резерва, отсутствие утечек и стиль по валидатору из копии R5. Все проверки прошли. Проверка gradeDeepAnswer прошла для всех ключей, включая резервы (60), и для вариантов без диакритики (35). Первые ответы на шесть вопросов есть в речи без подписей. Целевой tsc --noEmit и 24 теста phrase-profile, phrase-grading и audit-practice прошли.

## При сведении

Проверить чтение B как «бе» в la scara B. Длительность урока, время до звука и оценку владельца не измеряли. Предпросмотр и полный прогон выполняет координатор.
