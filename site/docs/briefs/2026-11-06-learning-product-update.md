# Learning product update

## Scope

Implement original learning interactions informed by the publicly documented behavior of Duolingo, Memrise and DuoCards. Preserve the existing Romanian course, detailed theory, translations, route, account-scoped event history and distinction between practice and independent evidence.

The user-requested `AIshihzong/awesome-reverse-engineer-anything` repository was cloned in the working environment at `164294495ff6940845d729f3303e85b61e56d5b8`. It is a CC0 resource catalog, not an executable reverse-engineering tool. Its documentation was inspected; no third-party code from it was installed or run. No proprietary product source or internal algorithm was recovered or represented as recovered.

## Product decisions and sources

- Duolingo: use a clear next activity, bounded practice and a dedicated mistake queue. Keep answer explanations available. Sources: https://blog.duolingo.com/guide-to-duolingo-practice-hub/ and https://blog.duolingo.com/explain-my-answer-now-free/ . Product availability varies by platform and language; these pages do not establish Romanian availability.
- Memrise: connect vocabulary and practice to meaningful situations, with a clear path from learning words to using them. Sources: https://explore.memrise.com/new-experience and https://memrisebeta.zendesk.com/hc/en-us/articles/35854655370385-What-are-Lessons . Rollout announcements are not evidence that every account has the same interface.
- DuoCards: save words while reading, preserve authored translations/context, keep recognition and written recall distinct, and support importing and exporting personal material. Sources: https://duocards.com/en/ , https://www.duocards.com/en/faqs/ and https://app.duocards.com/library/s/how-to-make-language-learning-with-flashcards-as-effective-as-possible . Personal folders were not added in this release.

## Implemented experience

### Today and continuity

Today is the default entry point. It offers the next meaningful chapter activity, daily goals of 5/10/15 distinct learning items, a Bucharest-date calendar, mistakes, due words, chapter review and links to the complete course map and textbook. A diagnostic attempt on an advanced chapter does not move a beginner's continuation there. Reviewing an old topic does not move the route backwards.

### Bounded practice

Chapter sessions use existing authored practice items. A preparation screen introduces objectives, translated vocabulary and a safe example before practice. A round contains 5/10/15 items; wrong or spelling answers receive at most one repair attempt. The result distinguishes unaided first answers, assisted answers, repaired mistakes, deferred difficulties and explanations requiring self-check. Familiar practice and repairs never become independent mastery evidence.

The mistake queue uses unresolved practice errors. Session checkpoints are account scoped and validated against accepted event history, content, expiry and the selected chapter. Anonymous preview practice is explicitly temporary; it cannot promise account persistence. Existing authentication and server-side validation are unchanged.

### Words in context

The translation popup can save the actual surface form and its authored translation to personal/saved cards. It preserves a real sentence when available; an isolated word is not mislabelled as a sentence. Canonical lemma-only meanings are labelled. Exact form/meaning duplicates reuse existing cards without overwriting their history or example. Exposure is recorded as help.

Personal CSV/TSV/semicolon import provides a preview with row errors, duplicates and limits before adding cards. Export covers active personal cards, escapes formula-like spreadsheet cells and leaves the stored learning text unchanged. Card review keeps recognition self-assessment and checked written recall separate. Its summary reports first answers, help and repairs honestly. Existing review intervals remain unchanged.

### Full textbook

The existing 120 chapters and their authored depth sections remain intact. The complete textbook is the default view; shorter support and a depth-only view are explicit alternatives. Contents links expose the structure of each chapter. Formation tables follow form explanations, translated examples follow usage, and comparisons, boundaries, interference, depth and self-explanation retain their place.

Textbook search covers body text, tables, Russian translations, vocabulary, examples and comparisons. A result can open the exact relevant anchor. Accent-insensitive search does not change answer grading. The general guide to conjugation, declension and tense remains prominent. This release reorganizes and makes existing detailed content accessible; it does not claim to have rewritten every chapter or independently certified B2 coverage.

### Situations

A searchable context library presents the existing 17 authored life situations, including the gym, with translated phrase previews, word lookup/save and links to relevant theory and complete practice. No new audio or speaking functionality was added.

## Verification

- Full regression suite: 251 tests passed, zero failures.
- TypeScript: `tsc --noEmit --incremental false` passed.
- `git diff --check` passed.
- Independent review resolved diagnostic continuation, explicit due-card checkpoint selection and current-content-version view tracking.
- Managed-preview browser: Today, full textbook and contents, translation popup, save-to-cards, card review/report, full-text search and precise anchor navigation verified.
- A five-question session was completed in the browser with four correct first answers and one wrong answer repaired once. Its report showed five distinct tasks and six attempts, with no promotion to independent evidence.
- The preview was unauthenticated. Account persistence was not manually exercised against production, and a real narrow viewport was not available in this browser run. Account/content isolation, accepted-event recovery, bounded retries, daily counting and import safety have automated coverage.
- The official packaging workflow runs the production build before committing, pushing and saving the deployment archive. Native Sites records supply the final version and publication status.

## Preservation

No database migration, authentication change, destructive history update or `DEEP_VERSION` bump. The existing independent-control and retention criteria remain authoritative. The existing public audience and domain are preserved.
