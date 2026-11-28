# Course language support and integration audit

## Scope

The change addresses the learner’s request to review exercise fairness, prepare unfamiliar vocabulary, teach grammatical prerequisites before checking them, and explain the general system of Romanian conjugation and tenses. The semantic review covers the main A0–B2 route: 120 chapters and 3,185 exercises. The detailed findings are in the three adjacent foundations, intermediate, and advanced audit reports. Legacy lessons, readings, life situations, and dialogues receive the shared word-help integration; their entire exercise inventory is not claimed as a second full semantic audit in this change.

Base source: `8cf076cf787a4f4f7887586071b1133ca9a8ba82`.

## Shared behavior

- Every main-route chapter has an authored vocabulary preparation block. The 5,965 records include repeated words, explicit forms, and phrases in different chapters; they are not a count of distinct lemmas learned.
- The generated language index combines authored bilingual pairs from existing course material with these chapter records. It does not infer a word’s meaning from a whole sentence, invent inflections, or consume hidden answer keys. The resulting index contains 3,697 distinct written word forms and 7,299 distinct phrase strings, with additional chapter-specific records for context.
- Exact curated entries retain priority. Contextual chapter entries precede generic fallback meanings. Dictionary forms copied from explicit authored paradigms are labeled as the meaning of a lemma when a precise inflected Russian gloss is unavailable.
- Visible phrase translations remain separate from the translation of an individual word. Unknown spellings, malformed stimuli, identifiers, letter gaps, and affix notation are not silently repaired into a correct answer.
- Exercise word/phrase help is built only from the visible prompt, context, options, and visible reading passage. Opening it records assistance. It neither selects an option nor fills or submits an answer.
- The general grammar guide separates conjugation, declension, and agreement; explains participant, person/number, verified models, stem changes and auxiliaries; provides an interactive four-model comparison and a linked map of tenses and moods.
- A2.12 now precedes A2.11 so the fuller explanation of conjunctive forms comes before future constructions using them. All chapter and exercise IDs, exercise objectives, family IDs, modes and kinds remain stable.

The new optional `exercise.translation` field is supported, but no such fields were populated by this audit. Existing Russian task contexts, translated examples and chapter vocabulary provide the current language support. This is not a claim of a complete sentence translation for every task.

## Verification

On the frozen implementation:

- Full Node suite: 195 passing tests, zero failures.
- Deep content validator: 120 chapters, 3,185 exercises, zero errors and warnings.
- Vocabulary and prerequisite validator: every chapter prepared, zero errors.
- Theory-visual validator: 120 visuals and 224 frames, zero errors.
- Legacy content and teaching validators pass, including all 1,140 authored dialogue phrase occurrences.
- TypeScript check and whitespace validation pass.
- Official Sites build helper completes successfully. The existing large-chunk build warning remains; there is no new package dependency.

Browser checks covered the model/person selector and its lesson link, A0 vocabulary preparation, separate word and phrase meanings, help tracking with an unchanged empty answer, and A2.10 → A2.12 → A2.11 navigation. The final stable preview check showed no new application console errors. During editing, temporary development-server JSON parse messages occurred while source files were being rewritten; final source parsing and the production build pass.

The application’s authentication, database schema and learning-event format were not changed. QA used the unauthenticated local preview; it did not submit exercise answers to the learner’s production account.

## Practical limits

Structural checks cannot prove that every natural paraphrase is accepted by a finite answer key. Open explanations and independently produced writing still need meaningful human assessment. The source review and vocabulary support improve the course; they do not establish an external B2 exam result.

## Primary language references

- DOOM 3: https://doom.lingv.ro/indrumari
- DOOM spelling/pronunciation: https://doom.lingv.ro/studiu_introductiv/reguli_scriere_pronuntare
- DOOM morphological observations: https://doom.lingv.ro/studiu_introductiv/observatii_recomandari
- Duke University, Romanian Verbs: https://slaviccenters.duke.edu/sites/slaviccenters.duke.edu/files/site-images/2016_romanian_verbs_conjugated.pdf
- UBB minimum description of Romanian A1–B2: https://video.elearning.ubbcluj.ro/wp-content/uploads/2016/09/Descrierea-minimala-a-limbii-romane-12-IULIE-2016.pdf
