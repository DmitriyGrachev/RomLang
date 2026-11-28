# Learning loop implementation plan

**Design:** `docs/superpowers/specs/2026-11-06-learning-loop.md`

**Execution:** inline implementation with disjoint ownership and independent review. The official Sites workflow opened an existing clean checkout at `3c9b0ce40d0e945632aebb8e7bbe0885f92600d5`; only the root agent packages and publishes it. Do not create or push unrelated git branches.

## Ownership and sequence

1. Research official product behavior and audit the existing engine. Record concrete transferable patterns and their limits. **Done.**
2. Implement bounded practice sessions in new `lib/course/study-session.ts`, `app/components/LearningSession.tsx`, dedicated CSS and tests. Existing grading and event validation remain authoritative. **Session implementer.**
3. Implement personal cards from contextual word lookup and card discovery in `RomanianText.tsx`, `CardsView.tsx`, card helpers/CSS and tests. Coordinate the provider callback contract with root. **Cards implementer.**
4. Implement Today/activity computations in new dashboard files, plus the optional preference validator/type and tests. **Dashboard implementer.**
5. Implement full textbook/contents/search, life-context entry, account-scope exposure, router/navigation integration and CSS imports. **Root.**
6. Review each part, run focused tests for new scheduling, persistence, duplicate handling and calendar rules. Run the complete regression suite, content gates as relevant, TypeScript and production build once integration is ready. Fix concrete failures.
7. Start the managed preview, check the actual learning flow and narrow layout. Request an independent integration review. Record results and limitations.
8. Package the verified commit through the official Sites helper, save a new version and deploy it on the existing public URL. Verify native deployment success and inspect the public page if available. Report actual changes and where to find them.

## Integration contracts

- `TodayView({learning,navigate})`; route `today`.
- `LearningSession({id,learning,navigate})`; route `session`, id `chapterId~5|10|15` for chapter practice and `mistakes~5|10|15` for the error queue. Default round length 10.
- `learning.accountScope` is exposed by root for safe transient storage keys.
- Root owns `CourseApp.tsx`, `useLearning.ts`, `DeepCourse.tsx`, `layout.tsx` and the new textbook/context integration files. Agents must not edit these shared files without coordination.
- Dashboard owner alone may modify the optional `Snapshot.preferences.dailyTarget` type and `preference` event validator. Cards owner coordinates any schema change before editing shared files.
- No agent commits, packages, deploys or changes existing source history independently.

## Progress ledger

- Source retrieval: complete; original Site v12, repository clone pinned.
- Research: official sources inspected; proprietary implementation not available.
- Implementation: complete across Today, bounded sessions, contextual cards, textbook/search and context navigation.
- Independent review: complete. Fixed current-version view recording, diagnostic-only continuation, and explicit card-route checkpoint filtering.
- Validation: all 251 tests pass; TypeScript passes; whitespace/diff validation passes. Managed-preview browser checks completed for Today, full theory, translated word lookup/save, a five-item session with one repair, card self-review, and search navigation to an exact textbook anchor.
- Browser limitations: the managed preview has no signed-in identity. Guest changes were explicitly temporary; no production learner history was modified. Authenticated persistence and a real narrow viewport were not manually exercised in this run; scoped persistence and calendar logic have regression coverage.
- Production build/publication: performed next by the official Sites workflow, with the saved version and deployment recorded by Sites. Preserve the existing public audience and URL.
