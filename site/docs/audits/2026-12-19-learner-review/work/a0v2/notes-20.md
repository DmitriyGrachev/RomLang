# G.A0.20 · Попроси прислать сообщение

I6 · Волна 2 · База 2a77045. Программа [R6, разговор 12](../a0v2-syllabus.md) с правками от 19 декабря. Формат по SPEC-A0, SPEC-DATA и SPEC-THEORY.

## Материал

- [dexonline · auzi](https://dexonline.ro/definitie/auzi) — Слуховое восприятие и форма aud.
- [dexonline · primi](https://dexonline.ro/definitie/primi) — Получение сообщения или документа.
- [DOOM³](https://doom.lingv.ro/studiu_introductiv/reguli_scriere_pronuntare) — произношение по R6. Ссылки курса G.A0.03, G.A1.03 и A1.23. Словарные ссылки для сверки, онлайн не проверялись.

## Цели и задания

- **G.A0.20.o1** — Понять звонящего и сообщить о проблеме со связью. Практика 01, 02, 03, 04. Контроль 01 (restored), 03 (signal). Отсрочка 01. Резерв G.A0.20.o1.recovery.
- **G.A0.20.o2** — Попросить письменный ответ и подтвердить получение. Практика 05, 06, 07, 08, 09, 10. Контроль 02 (address), 04 (photo). Отсрочка 02. Резерв G.A0.20.o2.recovery.

## Допустимые варианты

Ввод без диакритики обрабатывает acceptMissingMarks. В диктанте ключ совпадает с audio. Ниже перечислены варианты свободного ввода. В резерве они разделены знаком | в JSON.

- G.A0.20.practice.05 — Îmi puteți scrie un mesaj? / Puteți să-mi scrieți un mesaj? / Puteți să îmi scrieți un mesaj? / Îmi puteți trimite un mesaj? / Puteți să-mi trimiteți un mesaj?
- G.A0.20.practice.09 — Nu vă aud bine. Îmi puteți scrie un mesaj? / Nu vă aud bine. Îmi puteți trimite un mesaj? / Nu vă aud bine. Puteți să-mi scrieți un mesaj? / Nu vă aud bine. Puteți să îmi scrieți un mesaj?
- G.A0.20.practice.10 — Da, vă rog. / Da, vă rog frumos.
- G.A0.20.control.02 — Îmi puteți trimite adresa? / Puteți să-mi trimiteți adresa? / Puteți să îmi trimiteți adresa? / Trimiteți-mi adresa, vă rog. / Îmi trimiteți adresa, vă rog? / Îmi puteți scrie adresa?
- G.A0.20.control.04 — Am primit poza. / Am primit fotografia. / Am primit o poză.
- G.A0.20.retention.01 — Nu vă aud deloc. / Deloc nu vă aud.
- G.A0.20.retention.02 — Îmi puteți trimite numărul de telefon? / Puteți să-mi trimiteți numărul de telefon? / Puteți să îmi trimiteți numărul de telefon? / Trimiteți-mi numărul de telefon, vă rog. / Îmi trimiteți numărul de telefon, vă rog? / Îmi puteți scrie numărul de telefon?

## Проверка Node

Команда из корня — node - с проверкой полей в памяти. Слова с дефисом считались одним словом. Доля латиницы рассчитана среди букв prompt двумя способами. Первая колонка долей латиницы усредняет проценты заданий, вторая объединяет тексты. Короткий ключ — первое решение длиной до слова без T1.

Набор | Число | Звук | T3/T5/T7 | Короткие | Рус. сред. | Рус. макс. | Лат. сред. | Лат. общ. | Разбор сред. | Диапазон
---|---|---|---|---|---|---|---|---|---|---
Практика | 10 | 60.0% | 50.0% | 12.5% | 4.6 | 8 | 36.2% | 35.1% | 8.2 | 7–10
Все | 16 | 50.0% | 56.3% | 7.1% | 4.8 | 8 | 37.6% | 36.5% | 8.3 | 7–10

Проверено 8 пар примеров и переводов. Карточки по 16, 18, 27, 19 слов. Группы 2 + 3 + 3 + 2 дают 14 шагов с теорией. Практика T1–T7 по типам — 2, 1, 2, 1, 1, 1, 2. Звуковой выбор 3, текстовый 1. В обоих T7 нужен ввод полной реплики. Максимум слов в подсказке — 5.

Четыре контроля, две отсрочки и два отдельных резерва. По две независимые семьи контроля на цель. По каждой цели есть открытый ответ. Диалоги по 6 и 4 реплик с тремя вопросами каждый. Запрещённых форматов B.3, соседних одинаковых ключей, видимых открытых ответов и повторов длинных примеров или четырёхсловных фрагментов карточек в проверках — 0. Обе сборки составимы с одной лишней плиткой.

## Что проверить при сведении

Прослушать название WhatsApp. Для кратких местоимений дополнительно подходят G.A2.02 и G.A2.03. Не измерялись время до звука, длительность урока, отзыв и оценка владельца. Проверка экрана, звучания, независимая языковая проверка и официальные валидаторы остаются координатору.
