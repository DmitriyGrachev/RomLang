# A0 learning flow and word explanations

## User-visible changes

- Course map is a primary navigation destination with A0–B2 stages, connected chapter cards, a list view and a recommended next chapter.
- Finishing practice or independently checking all objectives advances the resume recommendation. Explicit previous/next chapter controls remain available without a waiting-period gate.
- Completed exercise series offer the next chapter; reopening an independently checked chapter offers a forward path without replaying it.
- Romanian words with a curated entry open a keyboard-accessible translation dialog. The 181-entry introductory pack explains exact inflections and common ambiguous uses, and links to the corresponding grammar lesson. Unknown tokens remain plain.
- Word lookup before an exercise answer records assistance. It does not submit or select an answer, and it does not reveal the separate grammar hint.
- G.A0.01 introduces its vocabulary before assessing it, begins with three structural recognition exercises, and scaffolds the original tasks. G.A1.10 includes the complete present paradigm of a citi.

## Compatibility

All 25 original G.A0.01 exercise identities, objectives, families, accepted answers and grading flags remain unchanged. The six controls and three delayed checks preserve their meaning. The existing learner evidence and global study version are retained. All unrelated A0/A1 chapter objects and the A1.10 exercise list are unchanged. Existing authentication, D1/R2 configuration, schema and dependency lockfile are unchanged.

The word dialog provider retains the application subtree during navigation, so existing mounted training rounds keep their state. It resets only its ephemeral dialog.

## Validation

- 181 automated tests passed, including 13 navigation and 17 glossary regressions.
- TypeScript, deep-content and theory-visual validation, whitespace checks and production build passed.
- Browser preview: all six A0 controls accepted correct answers; the completion action opened G.A0.02; its practice started at 1/16. The map then recommended G.A0.02 and preserved G.A0.01 independent evidence.
- Browser preview: reopening G.A0.01 exposed the forward action; tapping a word marked the exercise assisted without submitting it. Noi/citești dialogs, Escape and focus restoration were checked.
- Content scope: 120 chapters, 3185 exercises, 120 visuals / 224 frames.

Preview checks used temporary local learning state. Production account persistence is covered by the unchanged synchronization path and its existing regression tests; the preview run did not submit answers into the user's production account.
