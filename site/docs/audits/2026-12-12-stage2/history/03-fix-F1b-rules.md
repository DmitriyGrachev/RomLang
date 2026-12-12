# Stage 2 fix F1b — policy-2 scheduling rules, order-independent (RomLang)

Read `AGENTS.md` first and follow it; then the common constraints of
`C:\Users\dimag\AppData\Local\Temp\claude\62725b02b0b2ad25\71f4c833-57b7-4b74-961a-be435574531e\scratchpad\stage2-brief.md`.
Repo `C:\Users\dimag\RomLang`; your worktree starts at `5ba3113` (branch `stage2/progress-integrity`). Windows: `npm.cmd`/`npx.cmd` from `site/`. Report in Russian.

The second independent review found new defects in the policy-2 logic; the full report with exact journals is
`C:\Users\dimag\AppData\Local\Temp\review-5ba3113-7749\review.md` (P1-A, P1-B, P1-C, P2-D, P2-E, P3-F). Patching journal by journal does not converge. Re-implement the policy-2 part on the following rules (coordinator's design decision). Keep the policy-1 compatibility harness (`tests/retention-compatibility.test.ts`, fixture `tests/fixtures/retention-9fd259e.ts`) green and unchanged in meaning.

## Rules
1. **Policy-1 events are frozen.** Events without `schedulePolicy` are evaluated only with their stored fields (`novel`, `assisted`, `reassessment`, `result`) and the legacy logic. No policy-2 event may change how a policy-1 event counts (fixes P1-A: a late policy-2 event dated between old events must not remove old credit).
2. **Policy-2 derived flags are computed at reduce time from the full chronological journal**, never from delivery order: for a policy-2 attempt at time t:
   - exposure history = all attempts (any policy, any role) and `help` events of that family/target with timestamp < t (ties: define a deterministic order, e.g. by id);
   - effective novelty = no prior exposure of that family;
   - effective assistance = explicit help requested on this attempt OR a `help` for this target before t (and not before the last ≥21-day gap, matching the existing reassessment rule). To make this possible, new events must store the *explicitly* requested help separately from the derived flag (add an optional payload field, stamped on live validation; old events: use stored `assisted`). Explicitly requested help is never overwritten;
   - reassessment = familiar family with ≥ `FAMILIAR_CHECK_DAYS` since its last exposure;
   - stored grades (`status`/`result`) are never changed.
   This makes every permutation of the same events give the same result (fixes P1-B, P2-4 class). Test all permutations of the review's journals (A,B,H,C etc., incl. H one millisecond closer to C, and correct C).
3. **Role of a policy-2 attempt** (computed by the same rules): *evidence* if at t the objective's next check is due (t ≥ due) and the attempt is eligible (effectively novel and unassisted, or a valid reassessment); otherwise *training*. Training attempts never change evidence, intervals, credit, nor the novelty of policy-1 events; they only count as exposure for later policy-2 novelty (so a familiar item cannot fake a first credit).
4. **One function decides access** for the next attempt: the due moment and the list of items that can currently produce evidence are computed under policy 2 for *every* history, including histories that contain only policy-1 events (the next attempt will be accepted under policy 2). Screen (`DeepCourse.tsx`), practice selection (`practice-draft.ts`), retentionAccess, queue (`review-queue.ts`) and «Сегодня» (`view-data/today.ts`) all use it (fixes P1-C: no early retention opened on first visit after the update).
5. **Selection prefers items that can produce evidence** (fixes P2-D): when the check is due, offer first an available family with no prior exposure; if none, a reassessment-eligible family; only if none, a familiar item offered explicitly as training. The queue and the mandatory part of «Сегодня» include an objective only when an evidence-capable item is available now; the nominal due date stays for overdue counting.
6. **UI says what the answer will do** (fixes P2-E): the screen labels the attempt as «проверка» (may change credit; warn that an error affects credit when credit exists) or «тренировка» (cannot change credit or dates) using the same role function; a training answer must not remove credit or move dates. The coverage atlas (`lib/course/coverage.ts`, `app/components/CoverageAtlas.tsx`) uses the effective novelty from rule 2, so it no longer depends on delivery order.
7. **P3-F**: include the empty journal and a help-only journal in the compatibility tests; document (code comment + test) the deliberate difference between the historical candidate list and the policy-2 access list; do not open items before admission just to match the old list.

## Tests (required)
- Every journal in review.md as a regression test, plus permutation tests (all delivery orders give identical snapshot results).
- Mixed policy-1 → policy-2 transitions after the first and after the third check; a policy-2 early event inserted between two credited policy-1 events (correct and incorrect), and a full chapter.
- First visit after update with policy-1-only history: no evidence-capable retention before due on 360/360 objectives (sweep).
- «Сегодня» done/mandatory consistent with the queue on the review's journals (incl. G.B2.26.o2 24.02 case).
- Keep all existing tests green; the policy-1 harness unchanged.

Do not touch exams, lesson steps, progress views beyond what rule 6 needs. Run `npm.cmd test`, `npx.cmd --no-install tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:local`, `check:deep`, `check:bundles`. Commit with trailer `Co-Authored-By: Codex <noreply@openai.com>`. No push/PR/merge.
Report (Russian): design as implemented (rules 1–7 → functions), each review finding → cause, fix, test; permutation/sweep numbers; check results; remaining limits; commit SHA.
