# G.B2.01–10 · Исправления по повторному ревью

Закрыты все 74 замечания по максимальному приоритету на задание (15 P1, 58 P2, 1 P3). Ещё в трёх заданиях главы 02 приняты варианты с подлежащим после глагола. Вместе с семью заданиями вне индекса изменено 84 ID. У G.B2.04.writing.transfer замечаний нет, текст и критерии сохранены.

## Решения

- В таблице приведены применённые правки и полные ключи. Префикс ID — `G.B2.`. A обозначает 38 переходов на короткое поле, Б — 25 уточнений для уже коротких полей. Отклонённых замечаний нет.
- **Иначе применены рекомендации по порядку слов.** Если местоимение сохраняет смысл и целевую форму, принято и логическое выделение после глагола. В 07.control.11 сохранены оба глагола, конструкция с să и порядок клитик. Допустимо явно назвать адресата. Вариант Mi-o puteți trimite? обходит проверяемую конструкцию.
- **Иначе подобраны три глагола.** Проверка объяснений показала, что culegeam, privit и comunicat-o ещё не встречались в теории. В 04.retention.06–07 и 06.retention.06 проверяются те же умения в новых ситуациях с уже изученными формами. Теория и пороги не менялись.
- В резерве 03.o2, 03.o3 и 09.o2 отдельные подсказки заменили названия целей, содержавшие проверяемые формы. В 03.o3 слово ieri уже стоит после пропуска, поэтому вводить его повторно не нужно.
- Для теста воспроизведения добавлен только исходный ключ 06.retention.06 из `50eaca6`. Он нужен генератору при 5000 событиях с seed 1 и 1729. Все прежние записи и хеши сохранены.

**Вне индекса на b2c4269** — `G.B2.03.practice.01`, `G.B2.03.practice.03`, `G.B2.03.practice.05`, `G.B2.03.practice.06`, `G.B2.03.practice.07`, `G.B2.03.practice.08`, `G.B2.03.retention.03`. Координатору нужно проверить их при обновлении редакций.

## Проверки

- Прошли `check:content`, `check:deep`, `check:practice` (0 нарушений), `check:explanations` (0 ухудшений), `check:language` и `tsc --noEmit`.
- Прошли 27 тестов в check-reachability, editions, grading-rules, pedagogy-regressions, deep-alternatives и grading-backlog. Полный набор тестов, сборка, линт, локальные тесты и остальные валидаторы по брифу оставлены координатору.
- В `gradeDeepAnswer` все 128 ключей дали correct, 86 проб без диакритики дали spelling, 84 ошибочных ответа дали incorrect. Отдельно проверены варианты рецензента. В `exercisePresentation` получено 81 короткое поле, 2 задания с выбором и 1 полный вопрос.
- Сверка с `b2c4269` подтвердила состав изменений и неизменность идентификаторов, целей, семейств, режимов и типов. SHA коммита с отчётом из site/ выводит `git log -1 --format=%H -- docs/audits/2026-12-12-stage3/reviews/round2-fix-B2a.md`.

## Правки и ключи

| ID | Замечание и решение | Все ответы |
|---|---|---|
| 01.control.01 | P2 A короткое поле | pregătiserăm |
| 01.control.03 | P2 A короткое поле | aflaseră |
| 01.control.05 | P2 A короткое поле. P1 особая основа и смысл времени | avusesem |
| 01.control.07 | P2 A короткое поле | citiserăm |
| 01.retention.01 | P2 Б уточнён объём ответа | plecaseră |
| 01.retention.03 | P2 Б уточнён объём ответа | fuseserăm |
| 01.retention.04 | P2 Б уточнён объём ответа | închiseserăți |
| 01.retention.05 | P2 A короткое поле | coborâse |
| 02.control.07 | Сопоставление · принято подлежащее после глагола | am avea / noi am avea / am avea noi |
| 02.control.11 | Сопоставление · принято подлежащее после глагола | am ști / noi am ști / am ști noi |
| 02.o3.recovery | P2 Б уточнён объём ответа. Принято подлежащее после глагола | ar înțelege / el ar înțelege / ea ar înțelege / ei ar înțelege / ele ar înțelege / ar înțelege el / ar înțelege ea / ar înțelege ei / ar înțelege ele |
| 02.practice.08 | P2 Б уточнён объём ответа | aș fi |
| 02.practice.16 | P2 A короткое поле | aș fi |
| 02.retention.04 | P2 Б уточнён объём ответа | aș fi ales |
| 02.retention.07 | Сопоставление · принято подлежащее после глагола | aș locui / eu aș locui / aș locui eu |
| 03.control.02 | P1 убрана подсказка из условия | să fi citit |
| 03.control.05 | P1 фрагмент вместо одного слова | să / ca noi să |
| 03.control.06 | P1 убрана подсказка из условия | să fi uitat |
| 03.control.08 | P1 убрана подсказка из условия | ar fi plecat |
| 03.control.10 | P1 убрана подсказка из условия | A spus că a aprobat cererea. |
| 03.control.11 | P1 убрана подсказка из условия | relatare neconfirmată |
| 03.o2.recovery | P2 Б уточнён объём ответа. P2 подсказка без ответа | să / ca eu să |
| 03.o3.recovery | P2 Б уточнён объём ответа. P1 время отмены дано отдельно от даты концерта | ar fi anulat |
| 03.practice.01 | P1 принято el до и после глагольной группы | să fi plecat / ca el să fi plecat / să fi plecat el |
| 03.practice.03 | P1 принято el до и после глагольной группы | să nu fi văzut / ca el să nu fi văzut / să nu fi văzut el |
| 03.practice.05 | P1 принято подлежащее после союза | că / că el |
| 03.practice.06 | P1 принят вариант с ca eu să | să / ca eu să |
| 03.practice.07 | P1 принято el до и после глагола | ar fi plecat / el ar fi plecat / ar fi plecat el |
| 03.practice.08 | P1 принято el до и после глагольной группы | să fi înțeles / ca el să fi înțeles / să fi înțeles el |
| 03.retention.01 | P2 Б уточнён объём ответа. P1 принято el до и после глагольной группы | să fi rămas / ca el să fi rămas / să fi rămas el |
| 03.retention.02 | P2 Б уточнён объём ответа. P1 принято el до и после глагольной группы | să nu fi auzit / ca el să nu fi auzit / să nu fi auzit el |
| 03.retention.03 | P1 принято подлежащее после союза | că / că el |
| 03.retention.04 | P2 Б уточнён объём ответа. Пояснён вариант с ca noi să | să / ca noi să |
| 03.retention.05 | P2 A короткое поле. P1 убрана подсказка из условия | să fi terminat |
| 03.retention.06 | P1 убрана подсказка из условия. Принят вариант с ea после глагола | că rămâne / că ea rămâne / că rămâne ea |
| 03.retention.07 | P2 A короткое поле. P1 убрана подсказка из условия | ar fi sosit |
| 04.control.01 | P2 A короткое поле | citeam |
| 04.control.03 | P2 A короткое поле | ajunseserăm |
| 04.retention.03 | P2 Б уточнён объём ответа. P1 принято явное подлежащее | am plecat / eu am plecat / am plecat eu |
| 04.retention.06 | P2 A короткое поле. P2 иначе · покупка вишни | cumpăram |
| 04.retention.07 | P2 A короткое поле. P2 иначе · солдат услышал шум | a auzit |
| 05.retention.06 | P2 A короткое поле. P2 перенос на рекомендацию | vi-i |
| 06.retention.05 | P2 A короткое поле | li le-a |
| 06.retention.06 | P2 A короткое поле. P2 иначе · вручение повестки дня | ne-a înmânat-o |
| 06.retention.07 | P2 A короткое поле | mi l-au adus |
| 07.control.01 | P2 A короткое поле | Spune-mi-o |
| 07.control.02 | P2 задан отрицательный императив | Nu mi-o lăsa |
| 07.control.03 | P2 A короткое поле | Dați-mi-le |
| 07.control.07 | P2 A короткое поле | Înapoiază-i-l |
| 07.control.08 | P2 задан отрицательный императив | Nu i-o da |
| 07.control.11 | P1 сохранена конструкция с să, принято явное обращение | Puteți să mi-o trimiteți? / Ați putea să mi-o trimiteți? / Dumneavoastră puteți să mi-o trimiteți? / Puteți dumneavoastră să mi-o trimiteți? / Puteți să mi-o trimiteți dumneavoastră? / Dumneavoastră ați putea să mi-o trimiteți? / Ați putea dumneavoastră să mi-o trimiteți? / Ați putea să mi-o trimiteți dumneavoastră? |
| 07.o1.recovery | P2 Б уточнён объём ответа | Arată-mi-l |
| 07.o2.recovery | P2 Б уточнён объём ответа | Nu mi-o da |
| 07.o3.recovery | P2 Б уточнён объём ответа | să mi le trimiteți |
| 07.retention.01 | P2 Б уточнён объём ответа | Lasă-mi-le |
| 07.retention.02 | P2 Б уточнён объём ответа. P2 указаны границы запрета | Nu mi le trimite |
| 07.retention.03 | P2 Б уточнён объём ответа | Trimite-le-o |
| 07.retention.04 | P2 Б уточнён объём ответа | Explicați-li-le |
| 07.retention.05 | P2 A короткое поле | Arată-ni-le |
| 07.retention.06 | P2 A короткое поле. P2 указаны границы запрета | Nu ni le explicați |
| 07.retention.07 | P2 A короткое поле | să ni-l înapoiați |
| 08.control.01 | P2 A короткое поле | școlii |
| 08.control.02 | P3 согласовано прошедшее время | voluntarilor |
| 08.control.03 | P2 A короткое поле | unei vecine |
| 08.control.05 | P2 A короткое поле | noului director |
| 08.control.07 | P2 A короткое поле | asociației |
| 08.control.09 | P2 A короткое поле | unui student |
| 08.retention.01 | P2 Б уточнён объём ответа | acestor elevi |
| 08.retention.02 | P2 Б уточнён объём ответа | acestei studente |
| 08.retention.03 | P2 Б уточнён объём ответа | acestor elevi |
| 08.retention.04 | P2 Б уточнён объём ответа | unui medic |
| 08.retention.05 | P2 A короткое поле | noului căpitan |
| 08.retention.06 | P2 A короткое поле | acestei profesoare |
| 09.control.10 | P2 A короткое поле | cărora |
| 09.o2.recovery | P2 Б уточнён объём ответа. P2 подсказка без перечня форм | căreia |
| 09.retention.06 | P2 A короткое поле | căreia |
| 09.retention.07 | P2 A короткое поле | în a cărei curte |
| 10.control.03 | P2 A короткое поле | sprijinului |
| 10.control.05 | P2 A короткое поле | asupra |
| 10.control.07 | P2 A короткое поле | la |
| 10.o2.recovery | P2 Б уточнён объём ответа | echipei / unei echipe |
| 10.retention.05 | P2 A короткое поле | de |
| 10.retention.06 | P2 A короткое поле | noii vecine |
| 10.retention.07 | P2 A короткое поле | tuturor regulilor |
