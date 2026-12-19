# G.A0.13 · Ответь курьеру у домофона
Основа — [R6](../a0v2-syllabus.md), разговор 5, с правками языкового ревью. Звуки — G.A0.04, грамматика — G.A1.06. Словарные ссылки для целей взяты по заголовочным словам dexonline. Доступность страниц не проверялась.

## Цели и задания

**Понять звонок и сообщить номер квартиры** (G.A0.13.o1). practice.01 (order), practice.02 (greet), practice.03 (position), practice.04 (number), practice.05 (address), control.01 (bell), control.02 (visitor), retention.01 (repair). Резерв № 1.

**Договориться о передаче заказа** (G.A0.13.o2). practice.06 (unlock), practice.07 (status), practice.08 (payment), practice.09 (repeat), practice.10 (descend), control.03 (gate), control.04 (door), retention.02 (pizza). Резерв № 2.

## Проверка Node
Четыре карточки (18, 27, 33, 23 слов), 10 реплик с переводом и регистром. Группы 2 + 3 + 3 + 2. Всего 14 шагов теории и практики, ещё два действия без зачёта. Контроль — 4, отсрочка — 2, резерв — 2.
Со звуком 6/10 (60 %). Целая фраза T3/T5/T7 — 5/10 (50 %). Оба T7 с вводом полной реплики. Коротких ключей без T1 — 0/8. B.3 — 0.

| Выборка | Русских слов в prompt, среднее / максимум | Латиница, среднее | Слов в разборе, среднее / диапазон | Максимум слов в подсказке |
|---|---|---|---|---|
| Практика | 4.10 / 8 | 44.46 % | 7.80 / 7–9 | 6 |
| Все 16 | 4.06 / 8 | 44.27 % | 7.94 / 7–9 | 6 |

Проверены составимость плиток, совпадение T6 со звуком, ключи выбора и соседние ответы. В prompt и hint нет открытых ключей. В вопросах и ответах контроля и отсрочки нет полных примеров от трёх слов и цепочек из четырёх слов карточек. Регистр и диакритику сверил по тексту.

## Варианты
Для разборов считались группы букв, для доли латиницы — среднее долей среди букв каждого prompt. Ввод без диакритики предусмотрен через acceptMissingMarks. Диктант принимает только услышанную форму. Варианты свободных ответов ниже.

- practice.05 — Apartamentul zece, etajul doi. / Apartamentul zece, la etajul doi. / La apartamentul zece, etajul doi.
- practice.09 — Nu înțeleg. Puteți să repetați? / Nu înțeleg. Puteți repeta?
- practice.10 — Cobor acum. / Acum cobor.
- control.02 — Apartamentul doi, etajul unu. / Apartamentul doi, la etajul unu. / La apartamentul doi, etajul unu.
- control.04 — Lăsați comanda la ușă, vă rog. / Vă rog să lăsați comanda la ușă. / La ușă, vă rog.
- retention.01 — Apartamentul unu, etajul doi. / La apartamentul unu, etajul doi. / Apartamentul unu, la etajul doi.
- retention.02 — Nu, cobor acum. / Nu, acum cobor. / Nu, mulțumesc. Cobor acum.


## Что проверить при сведении
Проверить, что номера с табличек передаются без пересчёта. Приветствие вынесено в начало вместо длинной реплики курьера. Время до звука, длительность урока, отзыв и оценка владельца требуют пилота. Озвучку, интерфейс, независимое ревью и официальные проверки на объединённой копии не проводил.
