# I3 · Правки при сведении

Патч для координатора и I1 относительно `88ffb9d`. Файлы интерфейса в ветке I3 не менялись. После слияния с I1 перенести те же изменения в обновлённые компоненты.

Индексы в хранилище и массивы `base`, `steps` остаются физическими. `readLessonSession` и `reconcileLessonSession` пропускают закрытые позиции. Для перехода назад на целый шаг использовать `lessonCursor(steps, session, index - 1, -1)` из `lesson-session.ts`, при результате меньше нуля перехода нет. Переход на следующую страницу той же теории остаётся прежним. Вопрос к снятому заданию остаётся в итоге без повтора условия.

```diff
--- a/site/app/screens/LessonFlow.tsx
+++ b/site/app/screens/LessonFlow.tsx
@@ -13,5 +13,5 @@
 import {editLessonReport, emptyLessonDraft, lessonAnswerSelection, emptyLessonSession, firstUnansweredLessonStep, lessonResults, lessonCheckpointKey,
   lessonReportBudget, missingLessonAnswer, prepareLessonReport, readLessonSession, reconcileLessonSession, rejectedLessonDraft, saveLessonSession,
-  lessonExposureKey, lessonRepairs, readLessonExposure, saveLessonExposure, shouldKeepLessonCheckpoint,
+  lessonStepIncluded, lessonExposureKey, lessonRepairs, readLessonExposure, saveLessonExposure, shouldKeepLessonCheckpoint,
   type LessonDraft, type LessonSession} from '../../lib/course/lesson-session.ts';
 import type {Navigate} from '../components/CourseApp';
@@ -179,5 +179,7 @@
   const index = clamped ? lastTheoryIndex : session.revisitId
     ? steps.findIndex(step => step.id === session.revisitId) : session.index;
-  const step = steps[index];
+  const step = steps[index];
+  const visibleSteps = steps.filter(entry => lessonStepIncluded(entry, session));
+  const visibleIndex = step ? visibleSteps.indexOf(step) : undefined;
   const [part, setPart] = useState<{id: string; page: number}>();
   const page = part && part.id === step?.id ? part.page : 0;
@@ -317,5 +319,5 @@
         checkpoint({});
       } else if (session.revisitId) {
-        checkpoint({revisitId: firstUnansweredLessonStep(steps.slice(0, session.index), session.receipts)});
+        checkpoint({revisitId: firstUnansweredLessonStep(steps.slice(0, session.index), session.receipts, session)});
       } else {
         checkpoint({index: session.index + 1});
@@ -401,5 +403,5 @@
     const budget = lessonReportBudget((previous.reportContext ?? reportContext(entry, previous)).answer);
     const remaining = budget - report.length;
-    const prompt = entry.exercise.prompt;
+    const prompt = lessonStepIncluded(entry, session) ? entry.exercise.prompt : 'Вопрос к прежнему заданию';
     const label = inSummary ? <LessonPrompt text={prompt.length > 120 ? prompt.slice(0, 119).trimEnd() + '…' : prompt} />
       : 'Почему ответ может быть верным';
@@ -450,5 +452,6 @@
   }

-  const segments: SegmentState[] = steps.map((entry, position) => {
+  const segments: SegmentState[] = visibleSteps.map(entry => {
+    const position = steps.indexOf(entry);
     const attempt = attempts.get(entry.id);
     if (entry.kind === 'practice' && attempt) return marks[lessonFeedback(attempt, entry.exercise).status];
@@ -484,5 +487,5 @@

   return (
-    <LessonShell title={`${chapter.level} · Глава`} steps={segments} counter={lessonStepCounter(steps.length, step ? index : undefined)} stepKey={page ? `${step.id}:${page}` : step?.id ?? 'summary'} feedback={feedback} onClose={closeLesson}>
+    <LessonShell title={`${chapter.level} · Глава`} steps={segments} counter={lessonStepCounter(visibleSteps.length, visibleIndex)} stepKey={page ? `${step.id}:${page}` : step?.id ?? 'summary'} feedback={feedback} onClose={closeLesson}>
       {step?.kind === 'theory' && (
         <section className="rl-lesson-scene rl-lesson-theory">
@@ -581,5 +584,5 @@
       {(rejection ?? error) && <p role="alert">{rejection ?? error}</p>}
       {!step && <LessonSummary chapterTitle={chapter.title} results={lessonResults(base, attempts, unconfirmedAttempts)}
-        repairs={steps.length - base.length} waiting={waitingCount} learning={learning}
+        repairs={visibleSteps.filter(entry => entry.kind === 'practice' && entry.repair).length} waiting={waitingCount} learning={learning}
         retryLookup={currentLookup?.error ? retryLookup : undefined}>
         {summaryQuestions.length > 0 && <section className="rl-lesson-scene">
--- a/site/app/screens/PathPage.tsx
+++ b/site/app/screens/PathPage.tsx
@@ -162,5 +162,7 @@
           onClick={event => selectLevel(item.id, event.currentTarget)}>
           <strong>{item.id}</strong>
-          <small>Формы закреплены · <span className="rl-ds-number">{item.completed} / {item.chapters.length}</span></small>
+          <small>{item.requiredTotal
+            ? <>Формы закреплены · <span className="rl-ds-number">{item.completed} / {item.requiredTotal}</span></>
+            : 'По желанию'}</small>
         </button>)}
       </nav>
--- a/site/app/screens/path-level.tsx
+++ b/site/app/screens/path-level.tsx
@@ -142,5 +142,5 @@
               sectionId: isOpen ? undefined : section.id, chapterId: null,
             })}>
-            <span><small>Раздел {i + 1}{section.entries.length > 0 && ` · ${done} / ${section.entries.length} глав зачтено`}</small>
+            <span><small>{section.optional ? 'По желанию' : 'Раздел ' + (i + 1)}{section.entries.length > 0 && ` · ${done} / ${section.entries.length} глав зачтено`}</small>
               <strong>{section.title}</strong></span>
             <ChevronDown size={18} aria-hidden="true" />
```

## Границы интеграции

- I11 фильтрует главы через `isOptionalChapter` до расчётов «Сегодня», загрузки проверки и повторной попытки. Сохранение факультативного раунда оставлять в хранилище. Ошибки по закрытым заданиям отбирать через `isRetiredExercise`. В ручном повторении допустимы активные проверки факультатива.
- В итогах при переходе к следующей обязательной главе использовать `requiredPath(index.deep)` из `lib/course/learner-path.ts`. При выходе из факультатива использовать `courseContinuation`. Внутри факультатива `chapterNeighbors` оставляет ручное перелистывание восьми глав. Ссылки `soundChapterId` и `grammarChapterId` брать из полного пакета урока. Для показа предпосылок из полного пакета использовать `pathPrerequisites(chapter, index.deep[0].id)`. Индекс уже содержит отфильтрованные предпосылки.
- В диагностике `controlSeries` возвращает активный контроль. Для заданий со звуком нужен проигрыватель, пока его нет, отбирать только выполнимые без звука задания. В `DeepRoadmap` считать практику через `practiceItems`. Показ предыдущего ответа в `DeepCourse` должен оставаться доступным как история.
- Координатор добавляет в `lessonEditions` проверенные пары отпечатков пакетов и прежнюю длину полного префикса, включая закрытые позиции. Сохранить `stageFiveEditions` и `stageFourEditions` для цепочки предков. При равной длине поддержан перенос ключа без расширения. Снимки и общие файлы не изменены.
- В общем тесте `tests/editions.test.ts` в проверке импорта с заниженной политикой 3 для главы политики 4 заменить ожидаемую текущую политику 4 на `SCHEDULE_POLICY` (5). Условие `chapter.sinceSchedulePolicy === 4` оставить. Проверить прежние снимки на составе до политики 5 и на прежнем порядке. После сведения повторить проверки с реальным `retired.json`, заменами и главами A0.09–20.

## Команда целевых тестов из site/

```powershell
node --experimental-strip-types --test --test-reporter=spec tests/daily-study.test.ts tests/deep-navigation.test.ts tests/study-navigation.test.ts tests/next-action.test.ts tests/path.test.ts tests/study-recovery-goals.test.ts tests/study-session.test.ts tests/practice-revisions.test.ts tests/practice-selection.test.ts tests/retention-compatibility.test.ts tests/retention-delivery.test.ts tests/retention-schedule.test.ts tests/review-queue.test.ts tests/deep-engine.test.ts tests/deep-records.test.ts tests/deep-alternatives.test.ts tests/lesson-steps.test.ts tests/lesson-interactions.test.ts tests/replay-stored-grade.test.ts tests/retired-exercises.test.ts tests/learner-path.test.ts
```
