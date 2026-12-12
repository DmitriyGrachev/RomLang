# Этап 3. Практика до правок

Из site/ запустите npm run audit:practice для пересоздания снимка. Для сравнения без записи используйте npm run audit:practice -- --compare docs/audits/2026-12-12-stage3/metrics/items.json. Дельта равна текущему значению минус исходное. В items.json попадают только задания с метками, поэтому сравниваются абсолютные счётчики и баллы.

Резерв выделен из retention. Каждая метка считается один раз на задание. В matches хранится первое совпадение. choiceShare — доля choice от 0 до 1. Ключ ищется целыми словами после normalizeDeep в prompt, context и translation, без choices и подсказок. instruction отмечает «Используйте» или Use перед ключом, в том числе с a перед инфинитивом.

По §2.3 этапа 0 exampleCopy ищет целый пример от трёх слов в условии или контексте. restored ищет другие примеры в полном ответе и после подстановки в пропуск или «кавычки». examples объединяет обе метки. theoryCopy ищет цельный латинский фрагмент от четырёх слов в sections.body, union объединяет его с examples.

По §9.1 template требует минимум три русских слова после удаления «кавычек» и части от «Перевод:», совпадение минимум в двух главах по всему курсу. shortAnswer требует до двух слов во всех вариантах, oneOpen — до одного вне choice. objectiveFit отмечает короткие ответы при упоминании дискурсивных навыков в названии цели (аргумент, письмо, пересказ и др.). Требуется ручная проверка, особенно для выбора и извлечения из текста.

Приоритет = 10 × keyOpen + 5 × instruction + 8 × examples вне practice + 3 × examples в practice + 2 × objectiveFit + theoryCopy + template. Метки складываются. При равенстве выше меньший ID.

## Сверка с этапом 0

templatesAll охватывает все режимы, остальные столбцы — проверки с резервом. На данных 01a2665 аудит воспроизводит все пять значений из defects.md. Расхождение связано с изменениями заданий в пяти файлах уровней после этапа 0. В §9.2 использована тематическая выборка из 12 глав и в основном кратчайший вариант ответа. Здесь проверяются все главы и самый длинный вариант.

| source | templatesAll | keyInPrompt | keyOpen | examples | union |
| --- | --- | --- | --- | --- | --- |
| Этап 0 | 2456 | 258 | 133 | 690 | 774 |
| Снимок | 2412 | 233 | 112 | 686 | 771 |

## Итоги по уровням и режимам

| group | mode | total | keyInPrompt | keyChoice | keyOpen | instruction | exampleCopy | restored | theoryCopy | template | shortAnswer | oneOpen | objectiveFit | choice | examples | union | priority | choiceShare |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Всего | all | 3686 | 290 | 126 | 164 | 1 | 242 | 1837 | 712 | 2412 | 2175 | 1486 | 122 | 137 | 2048 | 2141 | 14587 | 0.0372 |
| Всего | practice | 1837 | 57 | 5 | 52 | 0 | 171 | 1200 | 422 | 1573 | 947 | 669 | 43 | 5 | 1362 | 1370 | 6687 | 0.0027 |
| Всего | control | 898 | 123 | 105 | 18 | 1 | 46 | 392 | 181 | 557 | 425 | 208 | 33 | 116 | 424 | 468 | 4381 | 0.1292 |
| Всего | retention | 591 | 44 | 16 | 28 | 0 | 23 | 233 | 98 | 282 | 462 | 319 | 28 | 16 | 248 | 283 | 2700 | 0.0271 |
| Всего | recovery | 360 | 66 | 0 | 66 | 0 | 2 | 12 | 11 | 0 | 341 | 290 | 18 | 0 | 14 | 20 | 819 | 0.0000 |
| A0 | all | 236 | 60 | 22 | 38 | 0 | 14 | 4 | 2 | 74 | 212 | 156 | 0 | 29 | 18 | 18 | 535 | 0.1229 |
| A0 | practice | 132 | 25 | 4 | 21 | 0 | 9 | 4 | 2 | 74 | 116 | 100 | 0 | 4 | 13 | 13 | 325 | 0.0303 |
| A0 | control | 48 | 20 | 18 | 2 | 0 | 2 | 0 | 0 | 0 | 45 | 17 | 0 | 25 | 2 | 2 | 36 | 0.5208 |
| A0 | retention | 32 | 7 | 0 | 7 | 0 | 3 | 0 | 0 | 0 | 29 | 19 | 0 | 0 | 3 | 3 | 94 | 0.0000 |
| A0 | recovery | 24 | 8 | 0 | 8 | 0 | 0 | 0 | 0 | 0 | 22 | 20 | 0 | 0 | 0 | 0 | 80 | 0.0000 |
| A1 | all | 732 | 98 | 51 | 47 | 0 | 81 | 301 | 119 | 250 | 474 | 338 | 0 | 55 | 361 | 374 | 2477 | 0.0751 |
| A1 | practice | 390 | 17 | 1 | 16 | 0 | 34 | 221 | 78 | 249 | 259 | 213 | 0 | 1 | 250 | 256 | 1237 | 0.0026 |
| A1 | control | 159 | 51 | 50 | 1 | 0 | 34 | 37 | 23 | 1 | 91 | 23 | 0 | 54 | 61 | 64 | 522 | 0.3396 |
| A1 | retention | 111 | 8 | 0 | 8 | 0 | 13 | 40 | 18 | 0 | 54 | 35 | 0 | 0 | 47 | 51 | 474 | 0.0000 |
| A1 | recovery | 72 | 22 | 0 | 22 | 0 | 0 | 3 | 0 | 0 | 70 | 67 | 0 | 0 | 3 | 3 | 244 | 0.0000 |
| A2 | all | 704 | 16 | 0 | 16 | 0 | 6 | 410 | 130 | 562 | 282 | 226 | 7 | 0 | 412 | 425 | 2947 | 0.0000 |
| A2 | practice | 339 | 1 | 0 | 1 | 0 | 0 | 243 | 66 | 321 | 88 | 63 | 2 | 0 | 243 | 243 | 1130 | 0.0000 |
| A2 | control | 169 | 1 | 0 | 1 | 0 | 4 | 100 | 36 | 159 | 3 | 0 | 0 | 0 | 101 | 105 | 1013 | 0.0000 |
| A2 | retention | 112 | 5 | 0 | 5 | 0 | 2 | 62 | 24 | 82 | 108 | 86 | 3 | 0 | 63 | 69 | 666 | 0.0000 |
| A2 | recovery | 84 | 9 | 0 | 9 | 0 | 0 | 5 | 4 | 0 | 83 | 77 | 2 | 0 | 5 | 8 | 138 | 0.0000 |
| B1 | all | 700 | 25 | 0 | 25 | 0 | 5 | 426 | 158 | 558 | 253 | 182 | 17 | 0 | 427 | 444 | 3196 | 0.0000 |
| B1 | practice | 336 | 4 | 0 | 4 | 0 | 2 | 244 | 84 | 318 | 72 | 48 | 4 | 0 | 244 | 245 | 1182 | 0.0000 |
| B1 | control | 168 | 0 | 0 | 0 | 0 | 1 | 109 | 49 | 159 | 1 | 0 | 0 | 0 | 109 | 119 | 1080 | 0.0000 |
| B1 | retention | 112 | 5 | 0 | 5 | 0 | 1 | 70 | 21 | 81 | 100 | 74 | 6 | 0 | 70 | 76 | 724 | 0.0000 |
| B1 | recovery | 84 | 16 | 0 | 16 | 0 | 1 | 3 | 4 | 0 | 80 | 60 | 7 | 0 | 4 | 4 | 210 | 0.0000 |
| B2 | all | 1314 | 91 | 53 | 38 | 1 | 136 | 696 | 303 | 968 | 954 | 584 | 98 | 53 | 830 | 880 | 5432 | 0.0403 |
| B2 | practice | 640 | 10 | 0 | 10 | 0 | 126 | 488 | 192 | 611 | 412 | 245 | 37 | 0 | 612 | 613 | 2813 | 0.0000 |
| B2 | control | 354 | 51 | 37 | 14 | 1 | 5 | 146 | 73 | 238 | 285 | 168 | 33 | 37 | 151 | 178 | 1730 | 0.1045 |
| B2 | retention | 224 | 19 | 16 | 3 | 0 | 4 | 61 | 35 | 119 | 171 | 105 | 19 | 16 | 65 | 84 | 742 | 0.0714 |
| B2 | recovery | 96 | 11 | 0 | 11 | 0 | 1 | 1 | 3 | 0 | 86 | 66 | 9 | 0 | 2 | 5 | 147 | 0.0000 |

## Первые 40 глав

| chapter | mode | total | keyInPrompt | keyChoice | keyOpen | instruction | exampleCopy | restored | theoryCopy | template | shortAnswer | oneOpen | objectiveFit | choice | examples | union | priority | choiceShare |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| G.A0.01 | all | 33 | 25 | 8 | 17 | 0 | 13 | 4 | 2 | 0 | 20 | 12 | 0 | 8 | 17 | 17 | 243 | 0.2424 |
| G.B2.24 | all | 41 | 2 | 1 | 1 | 0 | 5 | 25 | 15 | 32 | 28 | 16 | 19 | 1 | 30 | 33 | 235 | 0.0244 |
| G.B2.32 | all | 41 | 1 | 0 | 1 | 0 | 4 | 28 | 9 | 29 | 24 | 16 | 9 | 0 | 32 | 32 | 222 | 0.0000 |
| G.B2.30 | all | 42 | 4 | 1 | 3 | 0 | 4 | 24 | 7 | 31 | 32 | 20 | 13 | 1 | 28 | 29 | 218 | 0.0238 |
| G.B2.01 | all | 41 | 4 | 2 | 2 | 0 | 4 | 28 | 5 | 32 | 37 | 35 | 0 | 2 | 32 | 33 | 213 | 0.0488 |
| G.B2.14 | all | 41 | 7 | 2 | 5 | 0 | 5 | 20 | 15 | 30 | 31 | 27 | 0 | 2 | 25 | 26 | 205 | 0.0488 |
| G.B2.26 | all | 41 | 4 | 3 | 1 | 0 | 4 | 25 | 11 | 30 | 32 | 25 | 8 | 3 | 29 | 30 | 199 | 0.0732 |
| G.B2.31 | all | 41 | 6 | 3 | 3 | 1 | 6 | 22 | 9 | 26 | 36 | 17 | 0 | 3 | 28 | 29 | 199 | 0.0732 |
| G.B2.08 | all | 41 | 0 | 0 | 0 | 0 | 4 | 28 | 7 | 32 | 36 | 9 | 0 | 0 | 32 | 33 | 195 | 0.0000 |
| G.B2.27 | all | 41 | 9 | 5 | 4 | 0 | 4 | 23 | 9 | 30 | 31 | 23 | 0 | 5 | 27 | 31 | 195 | 0.1220 |
| G.B2.22 | all | 41 | 4 | 3 | 1 | 0 | 6 | 24 | 13 | 31 | 34 | 18 | 0 | 3 | 30 | 31 | 194 | 0.0732 |
| G.B2.19 | all | 41 | 2 | 2 | 0 | 0 | 4 | 25 | 5 | 32 | 23 | 11 | 12 | 2 | 29 | 30 | 193 | 0.0488 |
| G.B2.11 | all | 41 | 4 | 2 | 2 | 0 | 4 | 25 | 9 | 27 | 32 | 10 | 0 | 2 | 29 | 30 | 188 | 0.0488 |
| G.B2.29 | all | 41 | 1 | 1 | 0 | 0 | 4 | 27 | 3 | 30 | 37 | 36 | 0 | 1 | 31 | 32 | 181 | 0.0244 |
| G.B2.23 | all | 41 | 4 | 2 | 2 | 0 | 6 | 20 | 19 | 28 | 31 | 16 | 0 | 2 | 26 | 27 | 180 | 0.0488 |
| G.B2.13 | all | 41 | 4 | 2 | 2 | 0 | 4 | 23 | 11 | 32 | 25 | 17 | 0 | 2 | 27 | 30 | 179 | 0.0488 |
| G.B2.18 | all | 41 | 2 | 1 | 1 | 0 | 4 | 22 | 13 | 28 | 32 | 25 | 10 | 1 | 26 | 27 | 179 | 0.0244 |
| G.B2.15 | all | 41 | 5 | 2 | 3 | 0 | 4 | 20 | 17 | 31 | 28 | 6 | 4 | 2 | 24 | 27 | 178 | 0.0488 |
| G.B2.12 | all | 41 | 2 | 2 | 0 | 0 | 4 | 25 | 16 | 28 | 27 | 8 | 0 | 2 | 29 | 29 | 176 | 0.0488 |
| G.B2.04 | all | 41 | 3 | 3 | 0 | 0 | 6 | 21 | 5 | 30 | 37 | 15 | 14 | 3 | 26 | 26 | 171 | 0.0732 |
| G.B2.20 | all | 41 | 0 | 0 | 0 | 0 | 4 | 24 | 12 | 32 | 25 | 19 | 0 | 0 | 28 | 29 | 168 | 0.0000 |
| G.B2.16 | all | 41 | 1 | 1 | 0 | 0 | 5 | 23 | 13 | 30 | 33 | 24 | 0 | 1 | 28 | 31 | 167 | 0.0244 |
| G.B1.09 | all | 25 | 3 | 0 | 3 | 0 | 0 | 19 | 7 | 21 | 10 | 8 | 0 | 0 | 19 | 19 | 165 | 0.0000 |
| G.A1.22 | all | 27 | 6 | 2 | 4 | 0 | 7 | 16 | 1 | 11 | 15 | 12 | 0 | 3 | 22 | 22 | 163 | 0.1111 |
| G.B2.17 | all | 42 | 2 | 2 | 0 | 0 | 4 | 24 | 8 | 31 | 35 | 26 | 0 | 2 | 28 | 29 | 163 | 0.0476 |
| G.A2.28 | all | 25 | 2 | 0 | 2 | 0 | 0 | 19 | 7 | 20 | 10 | 8 | 3 | 0 | 19 | 19 | 160 | 0.0000 |
| G.B1.26 | all | 25 | 3 | 0 | 3 | 0 | 0 | 18 | 6 | 21 | 10 | 5 | 0 | 0 | 18 | 19 | 156 | 0.0000 |
| G.B2.25 | all | 41 | 4 | 3 | 1 | 0 | 4 | 18 | 16 | 30 | 28 | 14 | 9 | 3 | 22 | 31 | 155 | 0.0732 |
| G.B1.17 | all | 25 | 1 | 0 | 1 | 0 | 0 | 19 | 11 | 21 | 9 | 5 | 2 | 0 | 19 | 19 | 153 | 0.0000 |
| G.B1.28 | all | 25 | 2 | 0 | 2 | 0 | 1 | 18 | 8 | 19 | 9 | 7 | 3 | 0 | 18 | 18 | 152 | 0.0000 |
| G.B1.12 | all | 25 | 1 | 0 | 1 | 0 | 0 | 19 | 12 | 21 | 10 | 8 | 0 | 0 | 19 | 19 | 150 | 0.0000 |
| G.B1.21 | all | 25 | 1 | 0 | 1 | 0 | 0 | 19 | 6 | 21 | 9 | 7 | 3 | 0 | 19 | 19 | 150 | 0.0000 |
| G.B2.03 | all | 41 | 4 | 2 | 2 | 0 | 5 | 19 | 18 | 28 | 15 | 11 | 0 | 2 | 23 | 25 | 150 | 0.0488 |
| G.A2.26 | all | 25 | 2 | 0 | 2 | 0 | 0 | 18 | 8 | 21 | 9 | 6 | 0 | 0 | 18 | 18 | 148 | 0.0000 |
| G.B2.21 | all | 41 | 1 | 1 | 0 | 0 | 4 | 22 | 8 | 32 | 35 | 15 | 0 | 1 | 26 | 29 | 148 | 0.0244 |
| G.A2.25 | all | 25 | 1 | 0 | 1 | 0 | 0 | 19 | 7 | 21 | 10 | 9 | 0 | 0 | 19 | 19 | 145 | 0.0000 |
| G.B1.25 | all | 25 | 1 | 0 | 1 | 0 | 1 | 18 | 5 | 21 | 9 | 9 | 0 | 0 | 19 | 19 | 143 | 0.0000 |
| G.B1.13 | all | 25 | 1 | 0 | 1 | 0 | 0 | 19 | 5 | 20 | 9 | 5 | 0 | 0 | 19 | 19 | 142 | 0.0000 |
| G.B2.07 | all | 41 | 0 | 0 | 0 | 0 | 4 | 20 | 8 | 32 | 21 | 19 | 0 | 0 | 24 | 26 | 142 | 0.0000 |
| G.A1.14 | all | 29 | 6 | 3 | 3 | 0 | 6 | 17 | 2 | 10 | 19 | 11 | 0 | 3 | 21 | 22 | 140 | 0.1034 |

## Грамматическая матрица

- **A013** G–D, прилагательное перед существительным — G.B2.08.practice.14 (restored, shortAnswer, template), G.B2.08.control.05 (restored, shortAnswer, template), G.B2.08.retention.05 (shortAnswer)
- **A035** Проценты и процентные пункты — G.B2.30.practice.03 (restored, shortAnswer, template), G.B2.30.control.08 (keyInPrompt, keyOpen, template), G.B2.30.control.participare-puncte (shortAnswer, oneOpen), G.B2.30.retention.06 (shortAnswer, oneOpen)
- **A037** Приблизительность и границы — G.B2.30.practice.05 (restored, template), G.B2.30.practice.06 (restored, shortAnswer, oneOpen, objectiveFit, template), G.B2.30.practice.07 (restored, shortAnswer, oneOpen, objectiveFit, template), G.B2.30.control.06 (keyInPrompt, keyOpen, theoryCopy, shortAnswer, oneOpen, objectiveFit, template), G.B2.30.retention.07 (shortAnswer, oneOpen, objectiveFit)
- **A040** Личные ударные D с повтором — G.B2.18.practice.03 (restored, shortAnswer, oneOpen, objectiveFit, template), G.B2.18.control.01 (restored, shortAnswer, oneOpen, objectiveFit, template), G.B2.18.retention.03 (shortAnswer, oneOpen, objectiveFit, template)
- **A059** G–D указательных при имени — G.B2.08.practice.04 (restored, shortAnswer, template), G.B2.08.control.06 (restored, shortAnswer, template), G.B2.08.retention.01 (restored, shortAnswer, template)
- **A064** Вопросы cine / pe cine — G.A2.04.practice.o2.2 (restored), G.A2.04.control.o2.2 (без меток), G.A2.04.retention.o2.1 (shortAnswer, oneOpen, template)
- **A139** Imperativ с двумя клитиками и запрет — G.B2.07.practice.02 (restored, template), G.B2.07.control.02 (restored, template), G.B2.07.retention.02 (theoryCopy, template)
- **A165** Словообразование, префиксы re-/ne-/in- — G.B2.28.practice.08 (restored, shortAnswer, oneOpen, template), G.B2.28.control.01 (restored, shortAnswer, oneOpen, template), G.B2.28.retention.02 (restored, shortAnswer, oneOpen, template)
- **A274** Конечное i, ii и iii — G.A0.06.practice.04 (shortAnswer, oneOpen, template), G.A1.06.practice.12 (без меток), G.A1.04.control.03 (shortAnswer), G.A0.06.control.05 (shortAnswer, oneOpen), G.A0.06.retention.02 (shortAnswer), G.A0.06.retention.03 (shortAnswer)
- **A280** Прописная в имени и географическом названии — G.A0.02.practice.08 (shortAnswer, oneOpen, template), G.A0.07.practice.11 (shortAnswer, oneOpen), G.A0.03.control.05 (shortAnswer, oneOpen), G.A0.07.retention.03 (shortAnswer, oneOpen), G.A0.07.control.05 (shortAnswer, oneOpen)
- **A293** Клитики в condițional, l-aș / aș…-o — G.B2.31.practice.03 (restored, shortAnswer, template), G.B2.31.control.10 (shortAnswer), G.B2.31.retention.06 (shortAnswer)
- **A299** Отрицание внутри să и перед модальным глаголом — G.A1.19.practice.04 (restored, theoryCopy, shortAnswer, oneOpen, template), G.A1.19.control.05 (exampleCopy), G.A1.19.retention.03 (restored, theoryCopy)

## Семь заданий этапа 1

- G.B1.17.control.o3.2 (restored, theoryCopy, template)
- G.B1.18.control.o3.2 (restored, template)
- G.B1.20.retention.o3.1 (restored, template)
- G.B1.28.control.o2.2 (restored, theoryCopy)
- G.B2.13.retention.06 (restored, shortAnswer, oneOpen)
- G.B2.20.control.10 (restored)
- G.B2.30.control.08 (keyInPrompt, keyOpen, template)

Отдельный редакционный вопрос из журнала этапа 1 — G.B2.32.retention.04 (без меток).

## Именованные случаи §2.2

- G.A0.04.retention.02 (shortAnswer, oneOpen)
- G.A2.04.retention.lectura-aplicata (shortAnswer, oneOpen)
- G.B2.23.control.01 (theoryCopy, shortAnswer, oneOpen)
- G.B2.23.control.10 (keyInPrompt, keyOpen, shortAnswer, oneOpen)
- G.B2.23.control.11 (shortAnswer, oneOpen)
- G.B2.23.retention.02 (shortAnswer, oneOpen)
- G.B2.12.retention.05 (restored, theoryCopy)
- G.B2.13.retention.06 (restored, shortAnswer, oneOpen)
- G.B2.19.retention.06 (без меток)
- G.B2.19.control.09 (restored, shortAnswer)
- G.B2.20.control.10 (restored)
- G.B2.20.retention.05 (restored, theoryCopy, shortAnswer)
- G.B2.20.retention.07 (restored, shortAnswer, oneOpen)
- G.B2.24.control.09 (без меток)
