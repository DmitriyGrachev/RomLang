# Stage 2 — independent code review findings at fe06ea0 (to fix)

Base for comparisons: 9fd259e (before stage 2). All dates 2026, default 10:00 UTC.

## P1-1. Old journals change due date, chapter status and route
retention-schedule.ts:65, deep-progress.ts:56.
G.B2.26.o2, both events validated by the base version (no schedulePolicy):
- 01.01 control.02 `coincid` correct; 23.01 control.10 `eroare` incorrect; snapshot at 24.01.
- 9fd259e: nextStudyReview 02.01, studyReviewMode retention, chapterDisplayStatus pending-delayed-check, queue retention + control.
- fe06ea0: nextStudyReview 23.01, mode control, status studying, queue control only.
Cause: after a failure the new engine sets readyAt = max(initial admission, failure time); the old engine kept the initial admission for the fallback retention check. On 1 969 comparison histories: 56 schedule differences (43 objectives lost the fallback retention check, 18 changed its date).
Fix: keep the original admission calculation and `retentionFallback` for policy 1, separate from the policy-2 due date. Pin this journal with a comparison test.

## P1-2. An early policy-2 answer spends a fresh family and postpones the review
retention-schedule.ts:46–56, deep-progress.ts:25–30, 120–142.
G.A0.01.o1, all correct, unassisted: 01.01 control.01 `Maria este aici`; 02.01 retention.01 `Ana este acasă.`; 03.01 o1.recovery `Radu este afară` (stale-tab answer); merge incl. duplicate delivery.
Without event 3, on 09.01 `o1.recovery` is available. With event 3, on 09.01 the series and queue are empty, next due **23.01**.
The early answer is correctly excluded from `eligible` but still enters `seen`, `familiarCheckAt` and the bank-exhaustion calculation. The stale-tab test used a three-family objective and missed the two-family case.
Fix: handle early events consistently in every consumer of the schedule and family selection. Decide separately the already-shown item from a stale tab (no fake novelty). Check all 191 two-family objectives.

## P1-3. A late-delivered help event allows independent credit
deep-progress.ts:10–19, retention-schedule.ts:43–56, study-validation.ts:59–81.
G.B2.26.o2, policy 2: 01.01 correct control.02; 02.01 09:59:50 UTC `study/help` targetId=G.B2.26.retention.01; 02.01 10:00 correct retention.01 `Pe baza ambelor texte`; help delivered after the answer.
Chronological delivery: independent=false, retained=false. Late help delivery: both true.
Same with a familiar-family reassessment on 23.01 and a late help from 06.01; a failure of such a reassessment wrongly removes credit.
Fix: for policy 2 take chronological `help` by `targetId` into account when deciding whether evidence is eligible, without changing stored grades. Currently `orderedAttempts` drops help events entirely.

## P2-4. Delivery order of two answers of the same family changes credit
study-validation.ts:59–81, retention-schedule.ts:46–49.
After correct G.B2.26.control.02 on 01.01, send two correct retention.01 on 02.01 and 03.01; validate the 03.01 one first, then deliver 02.01. The earlier gets novel=false, the later novel=true; after sorting both are excluded. Normal delivery: credited; reversed: not.
Fix: under the new policy, account for the chronology of prior contacts with the family. Test with server re-validation in reverse order.

## P2-5. «Сегодня» demands an unavailable maintenance check
deep-progress.ts:48, view-data/today.ts:111–127.
G.B2.26.o2: correct control.02 01.01, retention.01 02.01, retention.06 09.01, o2.recovery 30.01; on 30.03 add help for retention.01, .02, .03, .06 and o2.recovery. On 31.03 the queue is empty, retentionSeries=[], the screen offers training, but «Сегодня» requires a mandatory check and returns done=false even after the 5-task portion.
Fix: separate the nominal maintenance due date from the nearest availability of an item; the mandatory part of the day counts only available items; keep the nominal date for overdue counting.

## P2-6. W6 removed the card length limit
lesson-steps.ts:40–43, 106; README:293 requirement.
249/840 cards exceed 120 words, 22 exceed 200, max 355 (G.B2.25:section:6, no examples/tables). 239 paragraphs moved to earlier cards are then repeated in their own sections.
Fix: split long material inside the existing step into linked compact screens, or keep a short card plus the required rule line; no duplicated paragraphs; add a length-limit test while keeping old step IDs/positions.

## P3
- Old events without `novel`: study-validation.ts:81. Explicit `validateEvent(..., true)` used to restore novel=true from empty prior; now returns undefined; explicit re-validation of correct control.02/retention.01 without the field changes credit. `reduceEvents` keeps the old result. Not a confirmed regression of the published journal (6476988 already had `novel` and `reassessment`), but pin both replay kinds with tests (fall back to the old computation when the stored field is absent).
- Expired exam attempts: exam-engine.ts:185–192. Open R1 and R2 timed on 01.01 with no answers; on 03.01 both still in `pending` though examRemaining=0 and a sufficient score is impossible. Separate them from potentially eligible attempts.
- W5 wording: view-data/today.ts:167 and TodayPage.tsx:171 still say «Глава закреплена» / «Закреплено … глав». Clarify that the forms are credited.

## Verified OK
14 400 generated base-version events keep payload on explicit replay; 1 969 histories: independent, retained, accuracy, credited evidence, completedChapterCount identical. W2, W3 (teacher priority, sample without start, novelty not restored), W4 (1/119/120, portion, day change, queue error), W5 (G.B2.26), W6 (2 677 step IDs and positions identical, 1 837 exercises intact, hidden keys 23→0) OK.
