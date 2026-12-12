# Stage 2 fix F1e — re-review #5 findings P1-1 and P2-4 (RomLang)

Read `AGENTS.md` first and follow it; then the common constraints of
`C:\Users\dimag\AppData\Local\Temp\claude\62725b02b0b2ad25\71f4c833-57b7-4b74-961a-be435574531e\scratchpad\stage2-brief.md`
and the binding decisions of previous fixes (same folder): `stage2-f1b.md`, `stage2-f1c.md`, `stage2-f1d.md`.
Repo `C:\Users\dimag\RomLang`; your worktree starts at `89fb75f` (branch `stage2/progress-integrity`). Windows: `npm.cmd`/`npx.cmd` from `site/`. Report in Russian.
A parallel fixer handles the exam findings P1-2/P1-3 (`exam-engine.ts`, `exams.ts`, `ExamLab.tsx`) — do not touch those files.

Findings with journals and scripts: `C:\Users\dimag\AppData\Local\Temp\review-89fb75f-832147710\review.md` (component scenario `draft5.test.ts`, `cases5.mjs` next to it).

1. **P1-1 — a restored assisted draft never shows its text/hint without a fresh recorded help, before or after due.** Whenever a draft with help (or with text typed after a hint) is restored, show the choice (resume with help / clean start / leave) regardless of availability. «Resume with help» first records a new `help` for that exercise (failure → do not reveal), so the 21-day clock restarts from that reveal. Leaving reveals nothing and does not move access. After due, a clean start remains possible if nothing was revealed since the last help. Regression test: the review's 4-step journal through PracticeRun with real input and sessionStorage — at 22.01 10:01 the answer must not give independent credit if 09:55 revealed; and a variant where 09:55 leaves without revealing → clean start at 10:01 gives credit.
2. **P2-4 — listening statistics by full chronology.** For new listening events store the explicit assistance of the current attempt (incl. «played without audio»/transcript opened within this attempt) separately from the derived influence of a transcript help, mirroring `explicitHelp` in study attempts (optional field, strict validation on live submit, replay keeps stored values). In progress views (`view-data/progress.ts`) count an attempt as assisted if it was explicitly assisted or a help for the same script target precedes it in the full journal chronology (ties: help first, then id — same rule as F1b). Old events without the new field: keep stored `assisted`, no guessing. Scores never recomputed. Test all four rows of the review's table: same result in both delivery orders (10:00 answer → first independent 3/4; 12:00 answer → assisted 3/4).

Keep all existing guarantees green (policy-1 harness vs 9fd259e, F1b permutations, 360-objective sweeps, F1c/F1d tests). No GRADING_RULES/DEEP_VERSION change, no content edits.
Run `npm.cmd test`, `npx.cmd --no-install tsc --noEmit`, `npm.cmd run lint`, `npm.cmd run build`, `npm.cmd run test:local`, `check:deep`, `check:bundles`. Commit with trailer `Co-Authored-By: Codex <noreply@openai.com>`. No push/PR/merge.
Report (Russian): each finding → cause, fix, test; changed test expectations with justification; check results; limits; commit SHA.
