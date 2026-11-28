# Romanian learning loop with a full textbook

## User goal and authorization

The user requests downloading `AIshihzong/awesome-reverse-engineer-anything`, examining Duolingo, Memrise and DuoCards, and implementing useful learning mechanics on the existing public Romanian Site. The course must continue to explain grammar in textbook depth. Implementation and publication on the existing Site are authorized by the current request and earlier project instructions. Preserve the user's progress and the visible A0–B2 roadmap.

## Evidence and boundaries

- The requested repository is a CC0 curated resource list, not the REA executable. A shallow copy was downloaded at commit `164294495ff6940845d729f3303e85b61e56d5b8` to the adjacent `awesome-reverse-engineer-anything` checkout.
- Duolingo documents short guided exercises, practice for mistakes and words, and answer explanations. Sources: https://blog.duolingo.com/guide-to-duolingo-practice-hub/ and https://blog.duolingo.com/explain-my-answer-now-free/ . Platform, language and rollout limitations apply to their features.
- Memrise documents goal-based Wordlists, a personal word collection, next-activity recommendations and separate activity measures. Source: https://explore.memrise.com/new-experience . The page describes a gradual rollout, not universal account availability.
- DuoCards documents selecting words from context, personal flashcards and short review rounds. Source: https://duocards.com/en/ .
- Reimplement observable educational patterns using this project's original content and code. Do not claim access to proprietary source, private adaptive algorithms or a full product clone. Do not expand audio, TTS or speaking functionality in this task.

## Product design

1. **Today:** a daily study hub with a clear continuation action, a small configurable goal, real activity history, due reviews and direct links to the roadmap, textbook, words and everyday situations.
2. **Short practice:** finite rounds of 5, 10 or 15 existing practice items, scoped to the selected/read topic. Show answer explanations, translations and a direct route back to the full theory. Wrong answers return once in a repair round; repeated difficulty ends with a useful next step. Distinguish first answers, repair, assisted answers and tasks requiring self-explanation. Resume a round after reload using account-scoped transient storage and existing server history. Keep independent control and delayed retention checks separate.
3. **Words from context:** an explicit save-to-cards action from word lookup, retaining the Russian meaning and available sentence context. Avoid duplicate cards and preserve existing review state. Improve chapter/context collection discovery and keep recognition distinct from typed recall.
4. **Textbook:** make the full explanation, including advanced depth, the default chapter view. Add a usable contents list and clear anchors for meaning, formation, usage, comparisons, limits, interference, depth, tables, examples, typical mistakes and self-explanation. Preserve the quick-reference alternative and all existing content, diagrams and prerequisites. Make the textbook index easy to search by actual content.
5. **Life context:** expose the existing authored practical situations, including the gym, as a clear bridge from rules to phrase/dialogue practice with translated vocabulary.

## Data and compatibility

- Keep the same Site ID, database bindings, account-scoped event synchronization, exercise IDs and `DEEP_VERSION`.
- Use existing validated `study`, `customCard`, `word` and `wordReview` events. Add only an optional validated daily-goal preference if needed; old history must replay unchanged.
- Do not award mastery for viewing theory, repeating a known answer or using help. Short practice is practice, not an independent exam or CEFR certification.
- Daily dates use Europe/Bucharest, including daylight saving changes. Count useful unique work rather than repeated clicks.
- Persist round cursors only in account-scoped browser storage. Persist accepted learning evidence through the existing server events.
- No new third-party services or credentials are needed.

## Acceptance

- A learner can open Today, continue a known chapter, read its complete theory, do a short practice round, repair an error, and return to the same theory without losing the round.
- A word's translation popup can save a contextual personal flashcard once and disclose duplicate/limit errors clearly.
- A0 beginners are not sent to unseen advanced grammar by the short-session selector.
- The roadmap and existing full practice/control/retention paths remain directly accessible.
- Small-screen layouts, keyboard controls and feedback are usable; focus is not trapped behind a completed round or modal.
- Meaningful engine tests, TypeScript, build and browser verification pass before publication.
