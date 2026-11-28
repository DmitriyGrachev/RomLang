# A0 learning flow repair

> **For agentic workers:** Use the existing Sites workflow and bounded parallel implementation. Each task is independently reviewed before publication.

**Goal:** Let a beginner continue beyond the first chapter, find the visual roadmap, understand unfamiliar Romanian words, and practise exactly what the first theory chapter teaches.

**Architecture:** Keep the existing React course and append-only learning history. Derive navigation from chapter order and existing evidence, provide a reusable local word glossary, and correct first-chapter teaching without reinterpreting historical answers.

**Tech stack:** Existing React/Vinext/TypeScript; no new dependencies; existing D1/R2 bindings.

**Spec:** The user's November 3 report: first A0 chapter completed but next topic is unclear/inaccessible; roadmap lost; unsuitable checking tasks; tap words for translation; explain when conjugation is taught.

## Global constraints

- Preserve Site identity, public audience, authentication, schema and existing records.
- Every chapter remains available; delayed retention checks do not lock the next chapter.
- Reading a word explanation during a check is assistance, not evidence of independent mastery.
- Preserve Romanian punctuation and diacritics; do not invent unknown-word translations.
- Do not turn the first chapter into an unintroduced conjugation test.

## Tasks

- [x] Navigation: reproduce the completed-first-chapter recommendation; test chronological continuation, cross-level neighbours and final chapter; implement pure helpers in `lib/course/deep-navigation.ts`; expose roadmap in `CourseApp.tsx`; integrate next chapter and restart controls in `DeepCourse.tsx`.
- [x] Roadmap: make the A0–B2 route explicit with numbered linked chapters, evidence-based states and a map/list toggle; keep legacy course accessible.
- [x] Translation: implement `RomanianText.tsx`, `romanian-glossary.ts` and scoped CSS; test exact inflections, mixed text, punctuation, missing words and diacritics; integrate theory and separate exercise-word lookup without nested interactive answers.
- [x] A0 pedagogy: revise G.A0.01 theory vocabulary and task instructions; align checks to stated objectives; preserve historical exercise meanings or version changed items explicitly; link the later pronoun and conjugation chapters.
- [x] Verify: 181 tests, TypeScript, deep-content/visual validators and production build passed; browser checks exercised six A0 controls, completion to A0.02, fresh exercise index, roadmap recommendation, reopened chapter notice, word assistance, Escape and focus return. Independent review found no remaining important blocker. Publish through the existing Site workflow.

## Review focus

- A user who already completed G.A0.01 must see a forward path after the update.
- Reopening a completed practice must not require replaying all tasks just to reach the next chapter.
- A translation click must not submit an answer or disclose an unseen answer key.
- New content must not change the interpretation of old saved answers.
- Mobile map, word popup, keyboard focus and last-chapter navigation must remain usable.
