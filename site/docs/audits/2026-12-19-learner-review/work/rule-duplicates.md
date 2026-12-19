# I12 · Где повторяются правила

В каждой строке указаны основная глава статьи и дополнительные места из карты 30 правил R9, разбора de и замечаний о чтении. Это адреса для сверки при редактуре. Среди них есть применения правила, поэтому перед сокращением нужно проверить, есть ли в тексте объяснение. Пустая ячейка означает, что повтор пока не отмечен. Поисковые совпадения из полной ведомости R9 автоматически не добавлены.

Сначала стоит сверить границу 119/120 в numbers-de, позицию o в pronouns-position и чтение ge в spelling-protective-h. Сохранять локальный пример и ссылаться на статью за полной таблицей. Тексты заданий менять только через редакции.

I2 может лениво загрузить `lib/course/grammar-tables/registry.ts`. Функция `ruleIdsForMaterial(id)` возвращает ID для `grammarEntry`, обратная связь доступна через `materialsForRule(id)`. Ссылка на источник берётся из `article.source`.

## Проверка терминов для координатора

Выполнить из `site/` в PowerShell. Аргумент `--root` указывает на каталог с исходными материалами. Сценарий и словарь берутся из текущей ветки. Установка зависимостей в архиве не нужна. Флаг `--init` создаёт файл один раз и отказывается перезаписывать его.

```powershell
$base = Join-Path $env:TEMP ("romlang-terms-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $base
git archive --format=zip --output="$base/base.zip" 2a77045:site content app lib/course
Expand-Archive -LiteralPath "$base/base.zip" -DestinationPath "$base/site"
node --experimental-strip-types scripts/validate-terms.mjs --root "$base/site" --init
node --experimental-strip-types scripts/validate-terms.mjs --root "$base/site" --report
node --experimental-strip-types scripts/validate-terms.mjs --tighten
node --experimental-strip-types scripts/validate-terms.mjs
```

Для `package.json` добавить `"check:terms": "node --experimental-strip-types scripts/validate-terms.mjs"`. Лимиты лежат в `content/coverage/terms-baseline.json`. При росте проверка завершается с ошибкой и не записывает изменения. После исправления повторить `--tighten`. Отчёт о ранних упоминаниях охватывает понятия с известной главой введения. Совпадение слова ещё не доказывает, что в этом месте нужен термин.

## Указатель повторов

| Статья | Главы | Старые уроки | Академия | Обзор |
|---|---|---|---|---|
| verbs-fi | G.A1.01 | A1.03 | ACA.A1.01 | GrammarSystemGuide |
| verbs-avea | G.A1.02 |  |  |  |
| verbs-first | G.A1.10 |  |  | GrammarSystemGuide |
| verbs-second | G.A1.11 |  |  |  |
| verbs-third | G.A1.11 |  |  | GrammarSystemGuide |
| verbs-fourth | G.A1.10 |  |  | GrammarSystemGuide |
| verbs-lua-veni | G.A1.11 |  |  |  |
| verbs-da-sta-manca | G.A1.11 |  |  |  |
| verbs-modal | G.A1.18 | A1.11, A2.02 | ACA.A2.06 |  |
| verbs-reflexive | G.A1.12 |  |  |  |
| verbs-reflexive-dative | G.B1.07 |  |  |  |
| verbs-participles | G.A2.08 |  |  |  |
| moods-indicativ-prezent | G.A1.10, G.A1.11 | A1.10 | ACA.A1.06 |  |
| moods-participiu | G.A1.21 |  |  |  |
| moods-perfect-compus | G.A2.08, G.A1.21 | A1.15, A2.05 | ACA.A2.01 |  |
| moods-imperfect | G.A2.10, G.B1.01 | A2.08, B1.01 |  |  |
| moods-conjunctiv-prezent | G.A2.12, G.A1.18, G.A1.19 | A2.03 | ACA.A2.03 |  |
| moods-viitor | G.A2.11, G.A1.20 | A1.16, A2.09 | ACA.A2.03 |  |
| moods-imperativ | G.A2.13 |  |  |  |
| moods-conditional-prezent | G.B1.09 | B1.13 | ACA.B1.03 |  |
| moods-pasiv | G.B1.11 |  |  |  |
| moods-pasiv-se | G.B1.12 |  |  |  |
| moods-supin | G.B1.13 |  |  |  |
| moods-gerunziu | G.B1.14 |  |  |  |
| moods-mai-mult-ca-perfect | G.B2.01 |  |  |  |
| moods-conditional-perfect | G.B2.02 |  |  |  |
| moods-conjunctiv-perfect | G.B2.03 |  |  |  |
| moods-perfect-simplu | G.B2.04 |  |  |  |
| moods-viitor-in-trecut | G.B2.04 |  |  |  |
| moods-infinitiv | G.B2.11 |  |  |  |
| moods-viitor-anterior | G.B2.15 |  |  |  |
| moods-prezumtiv | G.B2.15 |  |  | GrammarSystemGuide |
| pronouns-subject | G.A1.03, G.A0.01 | A1.03 | ACA.A1.01 |  |
| pronouns-address | G.B2.21, G.A1.03 | A1.04 | ACA.A1.01 |  |
| pronouns-accusative | G.B1.06 |  |  |  |
| pronouns-dative | G.A2.03, G.A1.22, G.A2.05 | A2.14 | ACA.A2.02 |  |
| pronouns-experiencer | G.A1.23, G.A1.22, G.A2.03, G.A2.05 | A2.14 | ACA.A2.02 |  |
| pronouns-reflexive | G.B1.07 |  |  |  |
| pronouns-se | G.B1.12, G.A1.12, G.A2.07 | A2.01 | ACA.A1.06 |  |
| pronouns-doubling | G.B1.06, G.A2.04 | A2.13, B1.07 |  |  |
| pronouns-perfect | G.A2.09 |  |  |  |
| pronouns-position | G.B1.08, G.A2.02 | A2.13 | ACA.A2.07 |  |
| pronouns-dative-se | G.B1.35 |  |  |  |
| pronouns-pairs | G.B2.05 |  |  |  |
| pronouns-pairs-perfect | G.B2.06 |  |  |  |
| pronouns-pairs-moods | G.B2.05 |  |  |  |
| pronouns-pairs-imperative | G.B2.07 |  |  |  |
| pronouns-demonstratives | G.A1.08 |  |  |  |
| pronouns-possessives | G.A2.06 |  |  |  |
| pronouns-al-cel | G.B1.04 |  |  |  |
| pronouns-questions | G.A1.17, G.A0.01 | A1.12 |  |  |
| pronouns-indefinite-negative | G.A2.16 |  |  |  |
| pronouns-each-other | G.A2.30 |  |  |  |
| pronouns-identity | G.B1.29 |  |  |  |
| pronouns-relative | G.B1.05 |  |  |  |
| pronouns-relative-free | G.B1.29 |  |  |  |
| pronouns-demonstrative-cases | G.B2.08 |  |  |  |
| pronouns-relative-cases | G.B2.09 |  |  |  |
| pronouns-indefinite-cases | G.B2.33 |  |  |  |
| pronouns-plural-cases | G.B2.33 |  |  |  |
| pronouns-emphasis | G.B2.18 |  |  |  |
| nouns-gender | G.A1.04, G.A1.07 | A1.05 |  |  |
| nouns-plural | G.A1.04, G.A1.06 | A1.06 |  |  |
| nouns-indefinite | G.A1.05 | A1.06 | ACA.A1.07 |  |
| nouns-definite | G.A1.06 | A1.07 | ACA.A1.04 |  |
| nouns-adjectives | G.A1.07 | A1.08 | ACA.A1.10 |  |
| nouns-demonstratives | G.A1.08 |  |  |  |
| nouns-possessives | G.A1.09, G.A2.06, G.B1.04 | A1.18, B1.06 |  |  |
| nouns-cases | G.A2.01 |  |  |  |
| nouns-genitive-dative | G.A2.05, G.B1.03 | A2.15, B1.05 | ACA.A2.02 |  |
| nouns-possessive-article | G.A2.06 |  |  |  |
| nouns-vocative | G.A2.14 |  |  |  |
| nouns-comparison | G.A2.22 |  |  |  |
| nouns-cel | G.B1.04 |  |  |  |
| nouns-same-other | G.B1.29 |  |  |  |
| nouns-case-agreement | G.B2.08 |  |  |  |
| nouns-demonstrative-cases | G.B2.08 |  |  |  |
| nouns-formal-address | G.B2.21 |  |  |  |
| numbers-counting | G.A1.15 |  |  |  |
| numbers-gender | G.A1.15 | A1.13 | ACA.A1.03 |  |
| numbers-de | G.A1.15, G.A1.02, G.A2.15, G.A2.29 | A1.09, A1.13 | ACA.A1.02, ACA.A2.07 |  |
| numbers-clock | G.A1.16 | A1.14 | ACA.A1.03 |  |
| numbers-dates | G.A1.16 | A1.14 | ACA.A1.03 |  |
| numbers-quantity | G.A2.15 |  |  |  |
| numbers-measures | G.A2.15 |  |  |  |
| numbers-ordinals | G.A2.29 |  |  |  |
| numbers-hundreds | G.A2.29 |  |  |  |
| numbers-repetition | G.A2.29 |  |  |  |
| numbers-groups | G.A2.29 |  |  |  |
| numbers-distribution | G.A2.29 |  |  |  |
| numbers-fractions | G.A2.29 |  |  |  |
| prepositions-place | G.A1.13 |  |  |  |
| prepositions-route | G.A1.14, G.A1.13 | A1.19 | ACA.A1.11 |  |
| prepositions-calendar | G.A1.16 |  |  |  |
| prepositions-person | G.A2.04, G.B1.06 | A2.13, B1.07 |  |  |
| prepositions-landmarks | G.A2.17 |  |  |  |
| prepositions-verbs | G.A2.18 |  |  |  |
| prepositions-duration | G.A2.23 | A2.11 | ACA.B1.14 |  |
| prepositions-relative | G.B1.05 |  |  |  |
| prepositions-cause | G.B1.17 |  |  |  |
| prepositions-cases | G.B2.10 |  |  |  |
| prepositions-compound | G.B2.10 |  |  |  |
| prepositions-notices | G.B2.35 |  |  |  |
| connectors-join | G.A1.24 |  |  |  |
| connectors-clause | G.A2.20 |  |  |  |
| connectors-comparison | G.A2.22 |  |  |  |
| connectors-time | G.B1.02 |  |  |  |
| connectors-condition | G.B1.10, G.A2.20 | B1.14 | ACA.B1.04 |  |
| connectors-cause | G.B1.17, G.A1.24 | B1.11 |  |  |
| connectors-purpose | G.B1.18 |  |  |  |
| connectors-concession | G.B1.19 |  |  |  |
| connectors-past-condition | G.B2.02 |  |  |  |
| connectors-basis | G.B2.12 |  |  |  |
| connectors-contrast | G.B2.13 |  |  |  |
| connectors-analogy | G.B2.34 |  |  |  |
| connectors-balance | G.B2.20 |  |  |  |
| connectors-argument | G.B2.25 |  |  |  |
| spelling-diacritics | G.A0.02, G.A0.01 | A1.01 |  |  |
| spelling-protective-h | G.A0.05 | A1.02 |  |  |
| spelling-final-i | G.A0.06 |  |  |  |
| spelling-fi-fii | G.B1.30 |  |  |  |
| spelling-homophones | G.B1.30 |  |  |  |
| spelling-past-pronouns | G.B2.06, G.A2.09, G.B1.08 | A2.06 | ACA.A2.07 |  |
| spelling-commands | G.B2.07, G.A2.09, G.B1.08 | A2.06 | ACA.A2.07 |  |
| spelling-once | G.A2.29 |  |  |  |
| spelling-negatives | G.A2.16, G.A0.01, G.A1.03, G.A1.12 | A1.12 | ACA.A1.01 |  |
| spelling-capitals | G.B1.30 |  |  |  |
| spelling-question-mark | G.B1.30, G.A0.01, G.A1.17 | A1.12 |  |  |
| spelling-comma-address | G.B1.30 |  |  |  |
| spelling-comma-clauses | G.B1.30 |  |  |  |
