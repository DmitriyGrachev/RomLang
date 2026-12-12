# Stage 2 fix F3b — re-review #5 exam findings P1-2 and P1-3 (RomLang)

Read `AGENTS.md` first and follow it; then the common constraints of
`C:\Users\dimag\AppData\Local\Temp\claude\62725b02b0b2ad25\71f4c833-57b7-4b74-961a-be435574531e\scratchpad\stage2-brief.md` (W3 = exam source and novelty).
Repo `C:\Users\dimag\RomLang`; your worktree starts at `89fb75f` (branch `stage2/progress-integrity`). Windows: `npm.cmd`/`npx.cmd` from `site/`. Report in Russian.
A parallel fixer handles practice drafts and listening statistics (`DeepCourse.tsx`, `practice-draft.ts`, `StudyStudio.tsx`, `view-data/progress.ts`, study validation) — do not touch those files.

Findings with journals and scripts: `C:\Users\dimag\AppData\Local\Temp\review-89fb75f-832147710\review.md` (P1-2, P1-3; scenario `cases5.mjs` «parallel» and «late» next to it).

Decision (coordinator): **exam eligibility is derived from the full chronology of exposure to the paper, not from flags fixed at acceptance time.**
1. An attempt of paper P counts as an independent (eligible) attempt only if no exposure of P happened before or during it: any earlier opening of P in any format (timed, learn, sample of the same material), and any key/explanation reveal of P (in any session, incl. a finished repeat's key screen) at a time before that attempt's completion. Determine this at reduce/view time from all known events, so both delivery orders give the same result. Ties: define a stable rule (reveal/open counts first, then id) and test it.
2. Never change stored grades, snapshots, `novel` flags or teacher reviews; never raise `novel=false` to true. Attempts completed before a reveal stay eligible.
3. Before revealing keys in ExamLab, warn that it makes overlapping unfinished attempts of the same paper non-independent; a client-side button block alone is not enough (two devices) — rule 1 is the guarantee.
4. Apply the same eligibility to the met indicator, the pending list and the «first opening» caption.
If a policy boundary/version stamp is needed for compatibility (old journals must not change their already shown eligibility unexpectedly — check), stamp it on new exam events the same way `schedulePolicy`/`rules` are stamped (optional field, missing = old behaviour), and document it.

Tests: the review's «parallel» journal (met must be false; eligible excludes timed-1) and «late» journal in both delivery orders through `postEventsV2`/`getStateV2` with `MemoryLearningStore` (identical results, timed-1 excluded); tie case; reveal after completion keeps the completed attempt eligible; existing exam tests green.
Keep all other guarantees green. No GRADING_RULES/DEEP_VERSION change, no content edits, no new exam variants (owner decision pending).
Run `npm.cmd test`, `npx.cmd --no-install tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:local`, `check:bundles`. Commit with trailer `Co-Authored-By: Codex <noreply@openai.com>`. No push/PR/merge.
Report (Russian): cause, fix, tests, changed expectations with justification, check results, limits, commit SHA.
