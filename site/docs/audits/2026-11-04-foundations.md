# Foundation pedagogy audit — A0/A1

Status: complete. Content changes are handed off for independent release review. No build, commit, or publication was performed by this audit agent.

## Scope and measured coverage

The semantic exercise review covered every object in the `exercises` arrays of `content/deep/A0.json` and `content/deep/A1.json`: instructions, Romanian stimulus/context, options where present, accepted answers, feedback, and the knowledge needed to complete the task. Chapter explanations, tables, examples, prerequisites, and vocabulary were revised to address the findings. Existing listening material was not expanded; listening questions are not included in the exercise counts below.

| Measure | A0 | A1 | Total |
| --- | ---: | ---: | ---: |
| Chapters | 8 | 24 | 32 |
| Practice exercises reviewed | 131 | 374 | 505 |
| Control exercises reviewed | 48 | 144 | 192 |
| Retention exercises reviewed | 24 | 72 | 96 |
| All exercises reviewed | 203 | 590 | 793 |
| Exercise objects changed | 6 | 40 | 46 |
| Chapter vocabulary entries | 339 | 2,037 | 2,376 |
| Grammar tables after revision | 9 | 46 | 55 |

A1 gained 21 grammar tables. All exercise IDs, objective IDs, family IDs, and modes were preserved against the pre-audit snapshots. No exercises were deleted or added. Accepted-answer lists changed in exactly eight A1 exercises to admit already valid alternatives; other exercise edits clarify instructions or correct explanations.

Owned files changed:

- `content/deep/A0.json`
- `content/deep/A1.json`
- `content/visuals/A0.json` — matching correction to V.A0.06 only
- This report

The corresponding A1 visual explanations were inspected for the relevant form and tense claims; `content/visuals/A1.json` did not require changes. Shared UI, types, glossary index, and application logic belong to the integrating agent and were not edited here.

## Substantive findings and fixes

### Pronunciation and genuinely wrong versus merely different forms

G.A0.06 previously described final `-ii` in `copii` too loosely as a fully pronounced final vowel. Theory, examples, feedback, and V.A0.06 now distinguish `copii` («дети»), [ko-pij], two syllables with final [ij], from careful normative `copiii` («эти / определённые дети»), [ko-pi-i], three syllables. This follows DOOM3's separate treatment of final `-ii` and `-iii` [1].

G.A0.03.practice.10 now states the intended meaning «в» when asking for `în`; `an` is itself a valid word («год»), so a bare instruction to correct it was insufficient. G.A0.03.control.05 specifies the required sound in `România`. Phonetic or stress notation such as `BU-nă` and `Ro-mâ-ni-a` is retained only as teaching notation, not indexed as a dictionary word; vocabulary uses canonical `bună` and `România` with notation in notes.

### Answers exposed by instructions

Removed answer disclosure from G.A0.05.control.05 and G.A0.08.control.03/04. G.A1.22.control.05 now asks for the target meaning without supplying the required `îmi place` expression in the instruction. Practice models remain available for teaching; control instructions describe the task without stating its solution.

### Valid answers and underspecified tasks

Accepted both `e` and `este` in G.A1.01.practice.03/08, G.A1.03.practice.08, and G.A1.13.practice.07/08/10. DOOM3 recognizes `e` as a valid form; a general beginner exercise should not reject it merely because its key used `este` [2].

Accepted the contextually possible `în` / `la` alternatives in G.A1.13.practice.04 and G.A1.14.practice.04, with explanatory distinctions. The rest of the answer keys were preserved.

Other representative corrections:

- G.A1.06.practice.16 retains its original `nouă` sentence and makes the intended known, definite noun explicit, avoiding an unrelated change of target.
- G.A1.09.practice.03/04 identifies the requested possessive series instead of assuming only one possessive expression can fit.
- G.A1.10.retention.02 explicitly asks for two nonadjacent habitual markers, omitting the intervening verb and joining the extracted markers with a space.
- G.A1.11.practice.12 and the matching pitfall specify that `voi` means «вы» and that present tense is required. `Voi merge la curs` is otherwise valid future, «Я пойду на занятия», with omitted `eu`.
- G.A1.12.practice.12 and its pitfall specify the intended self-naming meaning of `se numește`; G.A1.12.control.02/06 now ask clearly for the relevant reflexive item and meaning.
- G.A1.13.control.04/05/06 distinguishes the semantic role, required ordering, and nearest container in nested location descriptions.
- G.A1.14.practice.16 specifies the first destination noun; retention.01 identifies the speaker and required sentence; retention.02 no longer treats `la` as proof that arrival occurred. `Am ajuns la gară` is introduced separately as an arrival statement.
- G.A1.16.practice.12/16 specifies habitual wording and the exact date fragment to extract.
- G.A1.17.practice.09/12/15 and control.04 clarify the intended question and whether a complete sentence or an optional pronoun is expected. Control.06 and the theory distinguish a request for the hour of the lesson from a broader question about when it begins.
- G.A1.23.practice.01/02/05/06/14 and control.05 distinguish a contracted form, an uncontracted form, and the single requested new sentence.
- G.A1.24.practice.07 fixes the referent; practice.10 and the matching pitfall explicitly request a real past event. `Am mers` is past perfect compus, whereas `am merge` is a conditional form, so the latter is not universally an erroneous string.

## Systematic teaching added

G.A1.01 now separates person and number, which select the finite verb form, from gender, which affects noun/adjective agreement. It explicitly covers polite `dumneavoastră`, omitted subject pronouns, dictionary infinitives, and the irregular present of `a fi`.

G.A1.10 now provides a construction procedure: identify the dictionary verb, choose participant and tense, find a verified conjugation model, establish the relevant stem, apply that model's form, and check special changes. The traditional infinitive families are explained as useful classifications that do not uniquely predict every form. Full-person models include `a cânta`, `a lucra`, `a cere`, `a citi`, `a dormi`, `a hotărî`, `a coborî`, and `a vorbi`, alongside existing models. The `citi → citești` explanation belongs to a transferable verified pattern, with the limits of that transfer stated. Inflectional pieces use hyphens (`-i`, `-ești`) so the glossary does not mistake an ending for the independent word `ești`.

G.A1.11 extends common stem-changing and irregular forms, including `a lua`, `a veni`, `a vedea`, and `a bea`. G.A1.12 adds complete reflexive models with both the reflexive pronoun and personal verb form. G.A1.18–19 explain full `pot`, `vreau`, impersonal `trebuie`, and the dependent forms required after them; the third-person subjunctive is taught with verified models rather than an unrestricted ending rule.

G.A1.20–21 provide complete person tables for future constructions and perfect compus, explain auxiliary versus lexical verb, introduce participles and irregular participles, and state that the active perfect-compus participle does not agree with the speaker's gender. The lessons distinguish Romanian tense formation from Russian aspect and link to later tense study. No future-tense content was removed. The integrating agent's general grammar guide and its model/tenses claims were checked for consistency with these expansions; no concrete discrepancy remained to report.

Earlier prerequisites were supplied where exercises had outrun instruction: adjective `alb/albă/albi/albe`, habitual day names, reflexive `spăla`, dependent verb forms after modal expressions, numbers and their gender, and experience constructions. G.A1.15–16 now teach the number/day vocabulary systematically; G.A1.22–23 provide complete experiencer-pronoun patterns. Prerequisite links were revised where needed and validated to point backwards in chapter order.

A0 self-explanation questions now address the actual pronunciation feature of their chapter. Speaking instructions across the two levels ask for an oral response; early A0 tasks allow a translated model before guided recall rather than unexpectedly demanding unprepared production.

## Language support

Every chapter has its own context-specific vocabulary, including useful phrases and explicit inflected forms. For example, `citești` translates immediately as «ты читаешь», and `citește` as «он / она читает»; grammatical classification belongs in `note`. Ninety-two previously generic form descriptions were changed to direct translations across 53 distinct forms. The exact form `vreau` is translated as «я хочу», while `vor` is the plural present form of `a vrea` or a future auxiliary according to context.

The vocabulary pass used the integrating agent's per-chapter missing-token reports. Intentionally malformed distractors, syllable fragments, and suffix notation were not promoted to genuine dictionary entries. `trebuiesc` is a real form in personal uses of `a trebui`, so its entry explains why it does not fit the chapter's impersonal `trebuie să…` construction.

No `exercise.translation` fields were added in this scope. Support is supplied by translated teaching examples, clarified prompts, and chapter vocabulary. This is a deliberate description of what exists, not a claim that every task has a sentence-level translation. The glossary index must be regenerated from the final source data by the integrating agent.

## Verification

Fresh checks after the final content edits:

- `node scripts/validate-deep.mjs`: 120 chapters, 3,185 exercises, 3 exam papers, 270 exam items; **0 errors, 0 warnings**.
- `node scripts/validate-language-support.mjs`: 120 chapters, 5,965 vocabulary pairs, 0 task-translation fields; **0 errors**. These are whole-repository totals at check time, including other agents' work.
- `git diff --check -- content/deep/A0.json content/deep/A1.json content/visuals/A0.json content/visuals/A1.json docs/audits/2026-11-04-foundations.md`: clean.
- Snapshot comparison confirms all 793 exercise identities and objective/family/mode fields are preserved. Changed answer lists are limited to the eight valid-alternative fixes described above.

The automated checks verify structure and consistency; the semantic judgments come from the exercise review. No remaining concrete blocker is known in this scoped content pass. Final application tests, glossary regeneration, and independent release review remain with the integrating agent.

## Primary references

[1] Institutul de Lingvistică „Iorgu Iordan – Alexandru Rosetti”, DOOM3, introductory rules for spelling and pronunciation: https://doom.lingv.ro/studiu_introductiv/reguli_scriere_pronuntare . Specific support: final `-i/-ii/-iii`, the diphthong in `copii`, and the recommended syllabification of `copiii`; spelling and pronunciation of infinitive/future final `-i`.

[2] DOOM3, morphological observations and recommendations: https://doom.lingv.ro/studiu_introductiv/observatii_recomandari . Specific support: §6.9.3 future variants and register; §6.9.7 `e` as a valid form of `a fi`; §6.9.1 regional and narrative uses of perfect simplu for the later-tense roadmap.

[3] Universitatea Babeș-Bolyai, *Descrierea minimală a limbii române* (level progression reference): https://video.elearning.ubbcluj.ro/wp-content/uploads/2016/09/Descrierea-minimala-a-limbii-romane-12-IULIE-2016.pdf . Used to check the placement of foundational communicative and grammatical material, not as text to copy.

All added explanations and examples are original teaching prose. No source passage was reproduced wholesale.
