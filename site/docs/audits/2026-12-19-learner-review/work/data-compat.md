# R5. Совместимость данных

База `2a77045`, волна 0. Уточнения после [ревью](../reviews/wave-0.md) согласованы с [SPEC-DATA](../../../superpowers/specs/2026-12-19-SPEC-DATA.md) и [SPEC-A0](../../../superpowers/specs/2026-12-19-SPEC-A0.md). Сохраняем `DEEP_VERSION = 3.0.0`, все ID и события. Личный журнал не читался.

## Порядок работ

1. **Развести полный каталог и учебный маршрут.** В `content/deep/A0.json` перед .01 вставить G.A0.09–20 по номеру, `strand: "Румынский для жизни в Бухаресте"`. В `validate-deep.mjs` до вставки ожидается 8 глав A0, после — строго 20. Получится 156 глав, обязательных 148. `pathProjection` группирует A0 по `strand`. В `legacyLessonIds` указать существующий старый урок по теме связанной главы A1. Оставить `prerequisites: []`, порядок задаёт массив. `soundChapterId` ведёт к .01–08, `grammarChapterId` — к A1 или A2.
2. **D3.** `learner-path.ts:isOptionalChapter(id)` для 8 точных ID .01–08. Раздел сохраняет прежний ID из `strand`, в представлении получает заголовок «Звуки и письмо — подробно» и отметку о необязательности. Временный первый шаг до .09 — G.A1.25, без ссылки на G.A1.03 как обязательную предпосылку. Скрыть обязательность G.A0.08 для G.A1.01. В `scripts/build-content-bundles.mjs` синхронизировать порядок `pathProjection`, `index.deep`, `section.chapterIds`, `route.json`, `today.json`. При перестановке соединять главы по ID, сейчас `todayProjection` берёт `path.chapters[index]`. Сверить `content-client.ts`, `check-content-bundles.mjs:verifyPath`.
3. **Навигация.** `view-data/path.ts:pathProgress` и `PathPage.tsx` показывают все главы, счётчик обязательных отдельно. Для `courseContinuation`, `studyContinuation`, следующей главы из итога и `view-data/today-content.ts` использовать только обязательные, в том числе при закладке или сохранённом раунде. Проверить `if (saved)` в `next-action.ts` и `savedSession` — сбрасывать указатель *в расчёте* при отсутствии разрешённого шага, сохранение не удалять. Фильтровать до `loadProjectedReviewQueue` (включая retry), `todayViewData` и подсчётов dueChecks, nextDue, plan, allRetained. Иначе проверка вернётся в строке «Повторение». При входе с «Сегодня», включая повторную загрузку, открывать только отфильтрованную очередь. Если отдельного режима нет, исключить факультатив из всех автоматических повторений, ручной доступ оставить в «Пути».
4. **Что увидит ученик.** После практики .01 её действие в необязательном разделе — «Проверить себя», статус до контроля «В процессе». У .02 доступны продолжение и сохранённый ввод. «Сегодня» ведёт к .09 (временно A1.25), без старых проверок. Позднейшее продвижение по A1–B2 не сбрасывать. В «Прогрессе» сохраняются прежние оценки, зачёты, активность по дням, история помощи и работ.

## Вывод из оборота

- I3r хранит в `content/deep/retired.json` массив строк ID, включая генерируемые резервы. I3 реализует `learner-path.ts:isRetiredExercise(id, policy = 5)`. Не вырезать упражнения из `deep.ts`, полного пакета, серверных ключей, архива, карты семейств и истории `help/attempt/review`. Не добавлять признак к каждому старому объекту — это изменит отпечатки.
- `lesson-steps.ts` строит прежний полный порядок *до* пропуска. Сопоставлять позиции по ID, при скрытом шаге переходить к следующему доступному. Пропускать скрытые позиции при переходах в обе стороны, при выборе `revisitId`, повторах и подсчёте итога. В `LessonFlow.tsx` выводить видимый номер и длину. Сохранять ввод, помощь, обращения и неподтверждённые квитанции при исходном ID. В `practice-progress.ts` признавать ранее завершённую серию, для остальных считать только доступные задания.
- В `deep-progress.ts` отбирать активные в `objectiveAccess`, `controlSeries`, `retentionSeries`, `retentionAccess`. В `practice-draft.ts` проверять выборку, запасную практику и восстановленные ID. В `study-session-core.ts` охватить подбор, ошибки и сохранённый раунд. В `review-queue.ts` фильтровать и симуляцию `creditablePractice`. Сохранённые ответы/подсказки остаются контактами даже для закрытых семейств. Режим исторического сравнения оставить прежним.
- **Замены до отключения.** У каждой цели остаются практика, ≥2 независимых семей контроля вне практики, ≥1 продуктивная (кроме прежних исключений) и свежая отсрочка с отдельным резервом. Проверять активный набор после `addRecoveryChecks`, не только исходный JSON. Девять выражений B.3 по `prompt` дают **69/19/15** совпадений практики/контроля/отсрочки и отдельно **6** резервов A0. Практика по .01–08 — 6, 9, 10, 8, 9, 9, 10, 8. При первом подсчёте пропустил выражение `/учебн\S* помет/i` и `G.A0.07.practice.10`. Без ручного разбора 15 из 24 целей ниже порога 1/2/2, G.A0.07.o2 остаётся без заданий. Список сверить с R1. Добавлять новые ID и свежие семьи в конец. Выведенный резерв сохранять в `recovery.json`, новый оформить отдельным `retention` с `recovery:true`. Для замены практикой повысить текущий максимум `practiceRevision` на 1 только у дополнений, простое скрытие и новые главы остаются без повышения.
- **Расписание 5.** Изменение пула отсрочек меняет допуск к повторному контролю. В `retention-schedule.ts:effectiveAttempts` проверять на момент *каждой* квитанции наличие хотя бы одного задания семейства с `(sinceSchedulePolicy ?? 1) <= policy && !isRetiredExercise(id, policy)`. В `deep-progress.ts:chapterHistory` отдельно строить текущий пул для `firstFamilyReady`. Для новых глав и замен указать `sinceSchedulePolicy:5`, у главы он распространяется на резерв. В `study-validation.ts` явно разрешить 4 после повышения, при импорте сохранять допустимые 2–4 с проверкой границы появления, как сейчас для 2–3. Доверенный журнал с отсутствующей версией или 1–4 воспроизводить по старой политике. Импорт без политики следует существующей ветке импорта, новые ответы и офлайн-доставка получают текущую. Устаревший ответ на закрытый ID принять в историю, для новой отправки использовать `intent:'training'`, без повышения зачёта. Срок следующего занятия может измениться, прошедшие зачёты сохраняются.

## Как восстановить итог прежней серии

1. В `readLessonSession` разобрать исходную очередь с её `:repair` по проверенной паре отпечатков. **До сдвига** при `saved.index === oldSteps + saved.repairIds.length` зафиксировать границу серии, даже если был `revisitId`. При нескольких обновлениях сохранить первоначальную границу. Пример для .01 — 27 основных шагов, 20 ответов. После добавления одного шага физический индекс итога 28, граница остаётся 27. Хранить привязку к проверенной редакции в локальной контрольной точке, разрешить и валидировать поле при повторном чтении. Не выводить границу из числа ответов или произвольного индекса.
2. В `reconcileLessonSession` сначала сверить все квитанции с журналом, очередью и конфликтами. Для старого итога собрать обязательные шаги по ID из исходного префикса **и его повторов** после сверки, исключив выведенные ID. Простое `slice(0, oldSteps)` потеряет повторы. Проверить сохранённый `revisitId` и искать `firstUnansweredLessonStep` только в этой выборке. Реальный пропуск, отклонение или подтверждённое отсутствие старого ответа возвращает на его шаг. При повторе после показа решения сохранить `retryAssisted`. Ожидание синхронизации и сбой поиска не означают пропуск.
3. В `LessonFlow.tsx` применять ту же границу при повторном поиске после исправления, расчёте `lessonResults` по основным шагам и проверке `shouldKeepLessonCheckpoint`. Сохранять ожидающие ответы и обращения, включая скрытые. Без пропусков открывать итог, дополнения не требовать и не создавать за них квитанции. Сохранить границу при перезагрузке, снять при явном старте новой серии. Незаконченный основной проход продолжает текущую серию по ID.

## Контракт I3 и авторов

- `work/a0v2/G.A0.NN.json` — плоский `DeepChapter` с `profile:"phrase"`, плюс извлекаемые `recovery` (строка с одним `[ответ|вариант]` на цель), `coverage` (по ID цели, существующие section, example.ro, genre, source, transferPrompt) и объект `mission`. Координатор разносит их в `deep/recovery.json`, `coverage/A0.json` и `content/phrase-missions.json` (по ID главы). На две цели `.o1/.o2` требуются **4 контроля**. По SPEC-A0 на каждую цель приходится T5 и один из T2/T6, одна новая текстовая отсрочка и один дополнительный резерв. В `addRecoveryChecks` для фраз использовать T5, `acceptMissingMarks:true` и исходный ключ. Отсрочку через сутки подтверждает `study.attempt`, отметка карточки не даёт зачёт.
- `deep-types.ts` и `validate-deep.mjs` — профиль только у новых A0. Валидатор допускает 8–12 практик, 3–4 контроля при двух свежих семьях на цель, 2–3 отсрочки. Авторы готовят четыре раздела по ≤40 слов с двумя или более примерами, 8–10 фраз и 10 практик по группам 2/3/3/2, всего 14 шагов. Сохранить массивы forms/contrasts/pitfalls/selfExplanation (минимумы 1/1/2/1), speaking с рубрикой, короткий чат writing с transferPrompt, планом, rubric, targetWords, обе разные записи listening с вопросами и format/frames. Поля требуются сборщику и клиентам. Сохранять общие проверки ID, контекста, семей, источников, вариантов и ссылок. У старых глав оставить стандартный профиль.
- У упражнений `template:"T1"…"T7"`, `audio?:string` — румынский текст, `tokens?:string[]`, `choicesInRomanian?:boolean`. T1/T2/T4 — choice с разными вариантами и ровно одним правильным, T1 на русском, T2/T4 на румынском. Выбор на слух — только валидный choice с аудио T1/T2 или соответствующая реплика T7. Считать отдельно от текстового выбора (≤⅓ заданий), продуктивным не считать. T3 — transform, точная сборка ключа из разных позиций и 1–2 лишних плитки. T5/T6 — transform с вводом. T7 — отдельный ID и аудио на реплику, последние две практики. Для фраз `buildLessonSteps` сохраняет авторский порядок без перегруппировки `practiceBatches`. T8/T9 не являются попытками. Кроме `LessonFlow`, звук нужен в `DeepCourse` и `LearningSession` на контроле и при повторении.
- **GRADING_RULES 7.** Для T5/T6 и текстового T7 предложен флаг `acceptMissingMarks:true` в ключе новой задачи. Передавать через `DeepAnswerKey`, `StudyValidationChapter`, `gradingCatalog` и редакции. В `gradeDeepAnswer` после точного совпадения использовать `omitsRomanianMarks` только для такого ввода. Хранить в answers нормативные варианты с диакритикой. Автоматически принимать полное/частичное отсутствие знаков с `correct` и нормативным `canonical`, замечание выводить из сохранённой пары answer/canonical. Подмену знака отклонять. ASCII-дубль в answers обошёл бы замечание. Сохранить `spelling` старых глав, правила 5 и 6 в `answer-notes/index.ts`, прежнюю проверку choice и экзаменов. При доверенном чтении брать сохранённые status/canonical. При импорте — `importAnswerKey` нужной редакции, при отсутствии ключа pending. Клиент не задаёт флаг и оценку.
- До совместного предпросмотра I7 выделяет профиль в `explanations-metrics.mjs` и `validate-explanations.mjs`. Сейчас обязательны по 80 слов в limits/interference, ≥15 в разборе. `sortChapters` по номеру ошибочно считает старый A0 уже изученным. Исключить его из накопленного словаря новых глав. В `validate-practice` и `audit-practice` проверить утечки также через audio, не считать неизбежную диктовку T6 подсказкой. Для контроля и отсрочки нужны свежие ситуации, дословные копии примеров от трёх слов блокируются. Прежние базовые линии не ослаблять.

## I9 и I10

- **Карточки.** При сборке извлекать из `vocabulary` .09–20 отдельную колоду со стабильными ID, например `phrase.A0.09.01`, один ID на повторяющуюся фразу с тем же смыслом. Зарегистрировать в `data.ts:catalog.wordIds/wordRecall`, `today.wordIds`, индексе владельцев, серверных ключах и `lazy-catalog.ts`. Для показа использовать отдельный пакет фраз, подключить в `ReviewPage.tsx` и проверке `verifyMembership`. `Level` у старых словарей только A1–B2, сохранить их состав. `wordSource` сейчас видит лишь существующие `wordReviews`. Первый срок вывести из завершения практики главы + DAY_MS для каждого отсутствующего режима, без фиктивных ответов, учесть в `nextDue`. После ответа штатные `wordReview`, `wordExposure`, `scheduleWordPractice` с независимыми сроками 1/3/7/14/30. recognition — сначала только звук, самооценка до раскрытия перевода. Досрочное раскрытие считается помощью и не наращивает серию, защитить и обратное направление. При недоступном звуке разрешить тренировку с текстом без зачёта слуха. recall — русский запрос, проверяемый ввод, озвучка решения после ответа. Устное сравнение с образцом только для самопроверки. Старые карточки, оценки и расписания не менять.
- **Задание в жизни.** `life-missions.ts` выбирает среди завершённых уроков, фиксирует первое предложение на день `bucharestDay`. Локально `romlang-life-v1:[accountScope,day]` → {missionId, result?} с двумя исходами, для гостя и при недоступном хранилище в памяти. Без синхронизации и экспорта. `realLife` привязан к прежним диалогам и хранит последнее поле text, его не переиспользовать. Ни XP, ни событий, ни зачёта.

## Сведение и проверки

Координатору обновить оба файла редакций (`scripts/build-editions.mjs --published 6476988 --base fb2326e` через Node с `--experimental-strip-types`), затем пересобрать `build-content-bundles.mjs --grading-only` **после** редакций, обновить listening-cues и языковой индекс. Прежние задания не редактировать. Для изменённых пакетов проверить точную цепочку `lesson-editions`, `theory-draft-keys`, `audio-draft-keys`. Контрольные суммы в `lesson-interactions.test.ts:1536` и `lesson-steps.test.ts` проверять на прежнем наборе и порядке 144 глав с прежними псевдонимами или проверенной миграцией префикса, новые тестировать отдельно.

I3/V4 добавить две фиксированные истории по 1 000 событий (версия 17 без stamps и смешанная 2–4 с поздней помощью, дубликатами, training и закрытыми резервами). Проверять на базе и кандидате `validateEvent(...,true)`, `reduceEvents`, оценки, цели, дни, работы, слова. Отдельно история .01/.02 с подсказкой, закладкой, раундом и черновиком на выведенном шаге, после него, на repair и итоге. Включить перенос итога с добавленной практикой, старым повтором, несколькими пропусками, отклонённой квитанцией, повторной загрузкой и новой серией. Проверить импорт копии v17 из `6476988` и политик 2–4 с подменённой оценкой и повторным импортом, отсутствие дублей. Пустая история, D3, «Путь», «Сегодня» с ошибкой загрузки и retry, «Повторение», «Прогресс», достижимость каждой цели после помощи и через 24 ч/21 день, все режимы карточек, смена дня и аккаунта.

На базе из `site/` выполнены `git grep -l -E 'G\.A0\.(09|[1-9][0-9])' 6476988 HEAD -- content lib scripts tests app` (совпадений нет), выборка Node по deepChapters (144 главы, 432 цели, 432 резерва, 432 coverage, «Buna ziua» → spelling), `node --experimental-strip-types --test --test-reporter=dot tests/editions.test.ts tests/retention-compatibility.test.ts tests/practice-revisions.test.ts tests/replay-stored-grade.test.ts` (52 прошли). Предпросмотр `--smoke` прошёл на копии, включая deep, practice, teaching, explanations и статистику 8 глав, 212 заданий. Стиль, новые главы, V4, полный прогон, типы и сборка ещё не проверены.

Перепроверка R5 из `site/` через `node --experimental-strip-types --input-type=module -` в памяти. Из таблицы B.3 извлечены все 9 выражений, после снятия экранирования Markdown каждое задание из `deepChapters` считалось один раз при любом совпадении. Подтверждены 69/19/15 + 6 и дефицит у 15 целей. На .01 воспроизведён сбой базы при переносе 27 → 28, `reconcileLessonSession` ошибочно возвращает новое задание. Модель поиска внутри прежней серии прошла 5 случаев. Подтверждённая серия, ожидающая квитанция и выведенный шаг оставляют итог. Отклонённый или подтверждённо отсутствующий активный ответ возвращает к прежнему ID. Дополнительно при переносе с повтором (28 → 29) проверены три набора квитанций. При двух отклонениях модель находит сначала основной шаг, при отклонении только повтора — его `:repair`, при полном подтверждении — итог. Реализация и тесты перезагрузки остаются I3.

## Предпросмотр без записи в репозиторий

Команды PowerShell из `site/`. `--smoke` для базового среза. `--partial` для имеющихся глав, только в копии подставляет число глав в expected. `--all` требует все 12 и настоящий expected.A0=20. Указать рабочую копию со сведёнными I3 и I7, до вставки новых глав. В обоих рабочих режимах отсутствие валидатора стиля означает ошибку. Запускаются эквиваленты команд check через Node. Метрики приложения D приведены отдельно по практикам каждой главы, B.3 и шаблоны проверяют валидаторы I3/I7. Время и оценку ученика проверяет V3.

```powershell
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$report = Get-Content docs/audits/2026-12-19-learner-review/work/data-compat.md -Raw -Encoding utf8
$code = [regex]::Match($report, '(?ms)^```js\r?\n(.*?)^```').Groups[1].Value
if (-not $code) { throw 'Не найден блок js' }
$code | node --input-type=module - --partial
if ($LASTEXITCODE) { throw 'Предпросмотр не прошёл' }
```

<details>
<summary>Код предпросмотра (Node 22.13+)</summary>

```js
import * as fs from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname,join,basename} from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const site = process.cwd(), review = 'docs/audits/2026-12-19-learner-review';
const mode = process.argv[2] ?? '--partial';
assert(['--smoke','--partial','--all'].includes(mode));
const smoke = mode === '--smoke';
const read = p => fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'');
const json = p => JSON.parse(read(p));
const safe = p => { assert(!fs.lstatSync(p).isSymbolicLink(),p); return true };
const work = join(site,review,'work/a0v2');
const ids = Array.from({length:12},(_,i)=>'G.A0.'+String(i+9).padStart(2,'0'));
const a0 = 'content/deep/A0.json', old = json(a0);
assert.deepEqual(old.map(c=>c.id),Array.from({length:8},(_,i)=>'G.A0.0'+(i+1)));
const drafts = [], reserve = {}, links = {};
if (!smoke) {
  safe(dirname(work)); safe(work);
  for (const name of fs.readdirSync(work).filter(n=>/\.json$/i.test(n)).sort()) {
    const file = join(work,name);
    assert(safe(file) && fs.statSync(file).isFile());
    const {recovery,coverage,mission,...c} = json(file);
    assert(ids.includes(c.id) && name===c.id+'.json' && c.level==='A0' && c.profile==='phrase', name);
    assert(mission && typeof mission==='object' && !Array.isArray(mission), name+' mission');
    assert(Array.isArray(recovery) && recovery.length===c.objectives.length, name+' recovery');
    assert.deepEqual(Object.keys(coverage).sort(),c.objectives.map(o=>o.id).sort());
    for (const [i,o] of c.objectives.entries()) {
      const link = coverage[o.id];
      assert(o.id===c.id+'.o'+(i+1) && /\[[^\]]+\]/u.test(recovery[i]),o.id);
      assert(c.sections.some(s=>s.key===link.section) && c.examples.some(e=>e.ro===link.example),o.id);
      links[o.id]=link;
    }
    reserve[c.id]=recovery; drafts.push(c);
  }
  assert(drafts.length,'Нет глав');
  if (mode==='--all') assert.deepEqual(drafts.map(c=>c.id),ids);
}
const temp = fs.realpathSync(tmpdir());
const root = fs.mkdtempSync(join(temp,'romlang-a0-'));
const at = p => join(root,p);
try {
  for (const p of ['package.json','scripts','lib/course','content',review+'/scripts']) {
    fs.mkdirSync(dirname(at(p)),{recursive:true});
    fs.cpSync(resolve(site,p),at(p),{recursive:true,filter:safe});
  }
  function prepend(p, additions) {
    const raw=read(at(p)), i=raw.search(/\S/u)+1;
    const before=JSON.parse(raw);
    for(const k of Object.keys(additions)) if(!Array.isArray(additions)) assert(!Object.hasOwn(before,k),k);
    const insert=JSON.stringify(additions).slice(1,-1);
    fs.writeFileSync(at(p),raw.slice(0,i)+insert+',\n'+raw.slice(i));
  }
  if (!smoke) {
    prepend(a0,drafts);
    prepend('content/deep/recovery.json',reserve);
    prepend('content/coverage/A0.json',links);
    const p=at('scripts/validate-deep.mjs'), src=read(p);
    const count=/(\bexpected\s*=\s*\{\s*A0\s*:\s*)(8|20)(?=\s*,)/g;
    assert.equal([...src.matchAll(count)].length,1,'Сверить expected с I3');
    if (mode==='--partial') fs.writeFileSync(p,src.replace(count,(_,prefix)=>prefix+(8+drafts.length)));
    fs.mkdirSync(at('metrics'));
    fs.writeFileSync(at('metrics/A0.json'),JSON.stringify(drafts));
  }
  function run(...args) {
    const r=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit',shell:false});
    if (r.error) throw r.error;
    if (r.status!==0) process.exitCode=1;
  }
  run('scripts/validate-deep.mjs');
  run('--experimental-strip-types','scripts/validate-practice.mjs');
  run('scripts/validate-teaching.mjs');
  run('scripts/validate-explanations.mjs');
  const style='scripts/validate-style.mjs';
  if (!smoke || fs.existsSync(at(style))) run('--experimental-strip-types',style);
  else console.log('SMOKE only — check:style unavailable');
  run(review+'/scripts/task-stats.mjs',smoke?'content/deep':'metrics','A0');
  if (!smoke) for (const c of drafts) {
    const p=c.exercises.filter(x=>x.mode==='practice'), n=p.length;
    const count=(s,r)=>(s.match(r)??[]).length;
    const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
    const ru=p.map(e=>count(e.prompt,/[а-яё]+(?:-[а-яё]+)*/giu));
    const lat=p.map(e=>count(e.prompt,/\p{Script=Latin}/gu)/Math.max(1,count(e.prompt,/\p{L}/gu)));
    const full=p.filter(e=>['T3','T5','T7'].includes(e.template));
    const other=p.filter(e=>e.template!=='T1');
    const short=other.filter(e=>e.answers[0].trim().split(/\s+/u).length===1);
    const audio=p.filter(e=>e.audio?.trim()).length;
    const why=avg(p.map(e=>count(e.explanation,/\S+/gu)));
    const steps=c.sections.length+n;
    console.log(c.id,{n,steps,audio,full:full.length,short:short.length,other:other.length,
      ruMean:avg(ru),ruMax:Math.max(...ru),lat:avg(lat),why});
    if (!p.every(e=>/^T[1-7]$/.test(e.template)) || n<8 || n>12 || steps>16 ||
      audio*2<n || full.length*3<n || short.length*10>other.length*3 ||
      avg(ru)>12 || Math.max(...ru)>20 || avg(lat)<.3 || why<6 || why>20) process.exitCode=1;
  }
} finally {
  assert(dirname(root)===temp && /^romlang-a0-[A-Za-z0-9]{6}$/.test(basename(root)) && safe(root));
  fs.rmSync(root,{recursive:true,maxRetries:3});
}
```

</details>
