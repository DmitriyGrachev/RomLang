# Stage 2 — honest progress and exam accounting (RomLang)

Read `AGENTS.md` at the repo root first and follow it strictly. Report in Russian.

Repo `C:\Users\dimag\RomLang`; your worktree starts at the current `feat/pre-waves` head (stage 1 approved and merged). Windows: `npm.cmd` / `npx.cmd`, run from `site/`. The app is in `site/`.

Source documents (read the parts named in your workstream):
- plan: `site/docs/audits/2026-12-12-stage0/README.md`, section «Этап 2. Честный учёт прогресса и экзаменов»;
- defect evidence with file/line references and reproduction tables: `site/docs/audits/2026-12-12-stage0/defects.md` §3–8 and §10.

## Non-negotiable constraints (all workstreams)
- **The event journal is append-only.** Never delete/rename event types, payload fields, or chapter/objective/exercise IDs. You may add new optional payload fields. Old journals must replay with identical stored grades (`replay=true` keeps stored `result`/`score`/`rules`).
- Pattern for versioned behaviour already used in the codebase: `lib/course/record-engine.ts` stamps `q.rules = GRADING_RULES` only when `!replay` and keeps the stored value on replay. Use the same pattern for any new policy version: stamp on live validation, keep on replay, treat a missing field as the old policy. No silent mass recomputation of history.
- Do not change `DEEP_VERSION`, `GRADING_RULES`, D1 schema/migrations, `.openai/hosting.json`, `components/ui/**`.
- Study-day dates use `Europe/Bucharest` everywhere (there is already a helper — find and reuse it; do not add a dependency).
- Mastery is never credited for viewing theory, hints, or repeating a familiar item; self-assessment ≠ teacher assessment; the course never assigns a CEFR level.
- Logic goes in `lib/course/` as pure functions with tests in `tests/`; components only render. Existing code is dense — do **not** reformat files; new code readable.
- Do not import `lib/course/data.ts` or large JSON into new client code.
- No new dependencies. No push/PR/merge. Commit in your own branch with trailer `Co-Authored-By: Codex <noreply@openai.com>`.
- Done = green `npm.cmd test`, `npx.cmd --no-install tsc --noEmit`, `npm.cmd run lint` (no new errors), `npm.cmd run build`, `npm.cmd run test:local`, and `check:*` validators you touch. Report anything you could not run.
- Browser checks are done later by the coordinator on the sandbox port 5174. **Never** use port 5173 (owner's real progress).

## Acceptance common to every workstream
- A before/after test on in-memory events for every behaviour you change.
- A replay test: an old journal (events without your new fields) reproduces the same stored grades and the old behaviour up to the cut-over point.
- The matching scenario from `defects.md` gives the corrected result (encode it as a test).

## Report (Russian)
Design note (what changed and why, the policy/version mechanism if any), files changed, tests added (what each proves), check results, known limits, doubts, commit SHA.

---

## W1 — early retention and one due-date calculation (README item 1; defects §3) — effort HIGH
Problem: a retention answer given before the objective's due date still advances the interval and consumes a fresh family (360/360 objectives allow an early second retention; 169/360 an early third). Screen (`DeepCourse.tsx`), practice selection (`practice-draft.ts` → `deep-progress.ts`), queue (`review-queue.ts`), «Сегодня» (`view-data/today.ts`) and credit compute due dates differently; one place uses UTC days, another Bucharest days.
Required:
1. One pure function (e.g. `lib/course/retention-schedule.ts`) computing, per objective, the next due moment and state from the evidence; screen, queue, «Сегодня» and credit all use it.
2. New schedule policy version (e.g. `SCHEDULE_POLICY = 2`, stamped on new deep `study` attempt evidence on live validation, kept on replay; missing = 1). Under policy ≥ 2 an answer before the due moment is **training**: it does not advance the interval, does not count as retention evidence, and the UI routes an early visit to training with familiar items instead of spending a fresh family. Policy-1 evidence keeps exactly its old effect (no retroactive change of existing series); the cut-over is pinned by tests.
3. Bucharest study day everywhere in these calculations (remove the UTC line noted in defects §3).
4. Optional, non-blocking: a pure detector for histories with suspiciously accelerated intervals (policy-1 early retention) that the UI may use to *offer* an extra early diagnostic check — never removes credit.
5. Tests: stale tab (an answer validated with an older client state), delayed sync, duplicate delivery of the same event, Bucharest day boundaries, DST change, early vs overdue answer, the G.B2.26.o2 table from defects §3.

## W2 — listening statistics (README item 2; defects §4) — effort MEDIUM
Problem: progress averages independent and assisted listening attempts together (G.B2.01: 3/4 independent then 4/4 with transcript → «3,5 из 4»).
Required: show separately the first independent attempt, later independent repeats, and attempts with help (transcript or not played) — per scenario and in totals; keep a total activity counter. Old data marked assisted is labelled «с помощью» without inventing a reason. Optionally add an optional new payload field linking help to the exact attempt (stamped on live validation only). Files: `lib/course/view-data/progress.ts`, `app/screens/ProgressPage.tsx` (listening block only), `lib/course/study-validation.ts` if needed. Do not touch the chapter-status block of ProgressPage (W5 owns it).

## W3 — exam assessment source and novelty (README items 3–4; defects §5–6) — effort HIGH
Item 3: keep the latest review separately per (component × source). The readiness indicator uses the **latest teacher assessment**, including a lower one; a later self-assessment does not cancel it; history shows both. Test self-without-teacher and the reverse order; reproduce the R1 table from defects §5.
Item 4: an introductory sample that does not spend a reserve paper and emits no `start`; before start show how many independent variants remain and the consequences for the indicator; when exhausted show an honest «новых вариантов нет» status plus the list of eligible old attempts; never present a familiar attempt as new; never restore novelty of an opened paper (changing format/version must not restore it). Keep old snapshots, profiles and first-opening semantics. The repeat-readiness-after-exhaustion item (new independent variants with new IDs) stays OPEN — do not author new papers; just make the status honest. Files: `lib/course/exam-engine.ts`, `lib/course/exams.ts`, `app/components/ExamLab.tsx`, tests.

## W4 — finite daily plan (README item 5; defects §7) — effort MEDIUM
Problem: «План на сегодня выполнен» appears only when the whole course is retained.
Required: the day's volume is finite by Bucharest date: the chosen portion plus mandatory reviews; the next chapter is offered as optional extra; «done» is never declared when the queue failed to load; course completion is shown separately. Keep it computed from already-saved activity (no new persistent state unless strictly needed; if needed, versioned and safe when absent). Files: `lib/course/view-data/today.ts`, `app/screens/TodayPage.tsx`, tests. Another workstream (W1) changes only the due-date computation inside today.ts — keep your edits to the plan composition and done flag, and keep changes local to minimise merge conflicts.

## W5 — chapter status split (README item 6; defects §8) — effort MEDIUM
Required: separate (a) «формы закреплены» = current objective credit; (b) «продуктивная работа выполнена» = writing, speaking, transfer; (c) origin of assessment: self-check vs teacher. Old credit stays; the new evidence shows «нет данных» until there is work. `completedChapterCount` and route navigation are **not** blocked or changed. Wording must not overclaim (no «освоено»). Files: `lib/course/view-data/path.ts`, chapter-status parts of `app/screens/ProgressPage.tsx` and the chapter screen that shows status, `lib/course/next-action.ts` only if needed for labels, tests (G.B2.26 scenario from defects §8: credited forms, productive work «нет данных»).

## W6 — theory before the exercise that needs it (README item 7; defects §10) — effort MEDIUM
Problem: `lib/course/lesson-steps.ts` trims sections to ~120 words and may hide the exact rule line an early exercise needs (A2.06 practice.o2.1 needs `al`; A2.12 practice.o2.1 needs `fiu`; B2.01 practice.03 needs `-sem`; B2.12 practice.05 needs `cu condiția să`, practice.03 asks `încât` before its example).
Required: when building lesson steps, ensure the rule paragraph or table row that contains an exercise's key (or is linked to the exercise's section) is shown on a card before the first exercise that needs it — e.g. split long sections into linked screens of whole paragraphs; link each exercise to its section. Keep step IDs and saved-position restore compatible (a saved position from the old step list must still resume sensibly — test it). Texts are not edited (stage 9 does that). Tests: the four examples above plus a course-wide check that no practice exercise's key first appears only in hidden text of an already-passed section (report the count before/after). Files: `lib/course/lesson-steps.ts`, `app/screens/LessonFlow.tsx` (render only), tests.
