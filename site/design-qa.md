# Română redesign — design and interaction QA

Date: 2026-11-24. Scope: the approved Today, Course, Theory, Practice and mobile designs, plus the connected progress and vocabulary flows.

## Findings

No actionable P0/P1/P2 findings remain in the reviewed flows. Earlier layout and continuation defects were fixed and checked again. The implementation follows the approved visual direction while displaying the existing full curriculum and actual saved state; the sample chapter names, counters and abbreviated lesson text in Figma are not substituted for course data.

### Comparison history and fixes

| Severity | Earlier finding and impact | Implemented fix | Post-fix evidence |
| --- | --- | --- | --- |
| P1 | An old `.lesson-workspace` grid compressed the new lesson into nested columns and broke the intended reading proportions. | Scope the outer lesson to a block; only `.lesson-reading-layout` owns the three-column layout. | `docs/redesign/lesson-comparison.jpg`, `lesson-desktop.jpg`, `lesson-word-panel.jpg`; 1440 px desktop and 320 px mobile checked. |
| P1 | Entering practice from the course, progress or practice hub could replace a saved 5/15-question round with the default size. | `resumeSessionDestination` preserves the exact unfinished source/size for the same account and content version. Full-rule return also preserves the mistakes queue and draft. | Browser round `G.A1.10~5`: rule → practice and Practice hub → continue retained the route and answer. Account, version and completed-round boundaries covered by `tests/study-navigation.test.ts`. |
| P2 | The new progress summary inherited an unrelated legacy grid selector. | Rename the summary class to `study-progress-overview`. | `docs/redesign/progress-desktop.jpg`; four distinct metrics and topic rows are legible. |
| P2 | The guest read-and-continue action could wait on an unavailable saved read event; a failed save could obscure the continuation state. | Guests use a clearly labelled practice action. Signed-in read completion advances only after acknowledgment; failures remain on the lesson with retry. | Browser fault injection: failed read stayed in theory; retry after restoring the local test transport opened the intended practice. |
| P2 | Completing the final task could leave the result scrolled below its heading. | Focus the result heading and scroll to the result section; task/feedback transitions scroll only when necessary. | `docs/redesign/practice-result.jpg`; after the actual final answer, result heading was at 233 CSS px and next action was visible. |
| P2 | An explicit infinitive in a task instruction could show the personal-form dictionary interpretation. | Use an authored infinitive entry only when the visible context explicitly says `a dormi`; retain the contextual personal form in `Tu dormi`. | Browser lookup showed `a dormi`, `спать`, and the infinitive explanation. No grader or curriculum data was changed. |
| P2 | Legacy mobile practice controls could overlap the new bottom navigation. | Reserve the bottom navigation and safe-area height in the existing action bar. | Mobile layout review and scoped CSS inspection; the new practice form and navigation have separate space. |

## Source visual truth

Approved editable Figma file: https://www.figma.com/design/W5ppddNgyxAOt6B31Yte7X

| Screen | Figma node | Preserved source PNG | Source size |
| --- | --- | --- | --- |
| Today desktop | `3:185` | `docs/redesign/source/screen-1.png` | 1440 × 1000 px |
| Course desktop | `3:243` | `docs/redesign/source/screen-2.png` | 1440 × 1000 px |
| Theory desktop | `3:322` | `docs/redesign/source/screen-3.png` | 1440 × 1000 px |
| Practice desktop | `3:414` | `docs/redesign/source/screen-4.png` | 1440 × 1000 px |
| Today mobile | `3:475` | `docs/redesign/source/screen-5.png` | 390 × 844 px |
| Practice mobile | `3:511` | `docs/redesign/source/screen-6.png` | 390 × 844 px |

Figma MCP extraction was unavailable because the connected account had reached its Starter-plan tool limit. The source of this comparison is the exact approved PNG export retained from creation of those frames. No fresh Figma extraction or edit is claimed. The source PNGs are review evidence, never rendered as application UI.

## Implementation and capture method

- Managed browser preview: `http://127.0.0.1:4173/`.
- Real application components were rendered with the existing catalog and a temporary in-memory/session-storage learning transport. Test learning events were isolated from the production account and database.
- Desktop: inner CSS viewport 1440 × 1000. The browser screenshot viewport was 1363 × 936; a temporary wrapper scaled the inner viewport to fit. Its 1348 × 936 content crop was normalized to 1440 × 1000 before paired comparisons. The classic browser scrollbar occupies 15 inner CSS px; this is not a missing layout column.
- Mobile: inner CSS viewport 390 × 844 at scale 1; screenshots were cropped to exactly 390 × 844. The source and implementation therefore have equal image dimensions. A 320 px viewport was also checked for long theory tables and page overflow.
- No device bezel, browser chrome, generated app screenshot or rasterized UI was included in the compared application regions.
- Temporary `app/qa/page.tsx` and `public/qa-responsive.html` were removed before the production build. Authentication and server persistence were not replaced.

### Full-view paired comparisons

Each file places the source and rendered implementation in the same image input. All six were opened and inspected.

| Screen/state | Paired evidence | Actual implementation |
| --- | --- | --- |
| Today, ongoing A1 round | `docs/redesign/today-comparison.jpg` | `docs/redesign/today-desktop.jpg` |
| Course, A1 selected | `docs/redesign/course-comparison.jpg` | `docs/redesign/course-desktop.jpg` |
| Theory, top of full chapter | `docs/redesign/lesson-comparison.jpg` | `docs/redesign/lesson-desktop.jpg` |
| Practice, short missing-form input | `docs/redesign/practice-comparison.jpg` | `docs/redesign/practice-desktop.jpg` |
| Today mobile, ongoing round | `docs/redesign/today-mobile-comparison.jpg` | `docs/redesign/today-mobile.jpg` |
| Practice mobile, resumed missing-form task | `docs/redesign/practice-mobile-comparison.jpg` | `docs/redesign/practice-mobile.jpg` |

Desktop pair boards are 1440 × 542 px: two equally scaled 720 × 500 views plus labels. Mobile pair boards are 800 × 886 px: two unscaled 390 × 844 views plus labels and a gap.

State differences are intentional and visible: the mock uses sample progress and an abbreviated theory example; the live components use the full authored chapter, actual review queue, and an unfinished five-question round. The real course contains more rows than the four-row illustration in the mock. The resumed-state notice and longer authored task instructions increase vertical height on mobile; the form remains reachable by normal scrolling and is not clipped by fixed navigation.

### Focused evidence

- `docs/redesign/today-focus-comparison.jpg`: equally scaled crops of the headline, stage controls, Romanian example and primary action. This checks the actual typefaces, optical weight, spacing, button treatment and copy without relying on a reduced desktop overview. The region is deliberately cropped; the full view confirms that the longer real chapter title fits its container.
- Both mobile comparison files remain at 1:1 and expose navigation labels, input borders, diacritic controls, tap targets and wrapping at readable scale.
- `docs/redesign/lesson-word-panel.jpg`: actual authored Romanian example with the contextual translation/form panel and saved-word confirmation.
- `docs/redesign/practice-result.jpg`: actual completed round, first-answer distinctions and a truthful next action.
- `docs/redesign/progress-desktop.jpg`: actual read/practice/check/retention summary. Its small practice description was subsequently clarified to say that the whole topic series must be completed; layout did not change.

## Required fidelity surfaces

| Surface | Review and result |
| --- | --- |
| Fonts and typography | Merriweather-derived reading type and Noto Sans-derived UI type are locally hosted with Romanian and Cyrillic glyphs. Modified font family names are `Romana Reading` and `Romana UI`, with OFL notices retained. Headings, prose, examples, controls and metadata keep distinct roles. Long real titles wrap without truncation. Desktop full-view and focused pairs and unscaled mobile pairs were inspected. |
| Spacing and layout rhythm | Quiet paper surface, limited card borders, consistent alignment, one main next action, three-column desktop reading and a central practice workspace follow the source. The fixed lesson-grid collision was re-captured. Mobile becomes a single reading column with a collapsed contents list and separate bottom navigation. No horizontal document overflow at 390 or 320 px. |
| Colors and tokens | Forest green marks primary actions and active stages, pale sage marks supporting content and positive feedback, and muted neutral text is reserved for secondary information. Error feedback has an explicit message and separate surface. Color is not the sole progress indicator. No new gradients or decoration were introduced. |
| Image and asset fidelity | The approved design is typographic and contains no photography or illustration to reproduce. The actual app renders native text, tables, forms and the existing Lucide icon family. No source screenshot is embedded as UI; no placeholder image, hand-drawn logo or CSS illustration replaces a required asset. |
| Copy and content | Five navigation labels and the theory/practice/check sequence are consistent. Material remains authored and complete. Read, practiced, independently checked and retained are separate states. Five finished questions are not presented as completion of the 23-question chapter or as mastery. Unknown words show authored context rather than fabricated example sentences. |

## Primary interactions tested in the browser

- Course: A1 filter, real title/full-text search, section navigation and access to the complete course and legacy materials.
- Theory: desktop contents and word rail, mobile contents, full text and existing depth options; explicit read confirmation; save failure and successful retry; guest continuation.
- Vocabulary: open `citești` from `Tu citești un mesaj.`, display lemma/form/translation, save the real sentence, receive saved confirmation, close with Escape and restore focus. Mobile dialog was checked with keyboard focus and close behavior.
- Practice: complete real five-question rounds; choose an option, answer a gap, enter comma-separated forms and a full sentence; receive explanations; distinguish correct with and without help.
- Continuation: move to the full rule and back; move through the Practice hub and back; preserve the exact round and draft. The 5-question route was not replaced by a 10-question default.
- Input: diacritics insert at the caret; Enter submits a short input; Enter creates a textarea newline; Ctrl/Command + Enter submits a full-sentence answer.
- Result: all five answers acknowledged, correct assisted/unassisted totals, no false chapter mastery, visible heading after completion, and a next action for the remaining chapter exercises.
- Progress: an explicitly read chapter is counted separately; 5/23 exercises do not mark practice complete; no independent or retention credit is invented.
- Final preview console: no application errors or warnings in the inspected error/warning log. Browser-extension metadata transport messages were excluded from application diagnostics.

## Automated validation

- Full test suite: **321 tests passed; 0 failed, cancelled, skipped or todo**.
- TypeScript: `tsc --noEmit`, exit 0, no diagnostics.
- `git diff --check`: exit 0.
- Production build via the Sites build helper: exit 0; only `/`, `/api/learning` and `/api/recordings` are present in the application route output. The temporary QA route is absent. The build reports a large-client-chunk warning; no loading-performance improvement is claimed by this interface update.
- Legacy content validator: 192 lessons, 2304 exercises, 882 vocabulary entries, 48 modules, 48 checkpoints and 96 mission variants; passed.
- Deep-course validator: 120 A0–B2 chapters, 3322 exercises, 3 exam variants and 270 exam tasks; passed with 0 corpus errors/warnings.
- Theory visualization validator: 120 visualizations, 227 frames, all 120 chapters covered; passed.
- Existing content version remains `3.0.0`; no progress-reset migration, dependency upgrade or data-schema change was introduced.

## Open questions and residual test gaps

No design decision blocks publication. The approved source has no separate tablet, empty-progress or failed-save frame; these states use the same tokens and explicit existing semantics. Browser flows used an isolated test transport, so they do not claim a new end-to-end production sign-in or database-write test. Production authorization and persistence are preserved and remain covered by the existing automated suite. Native screen-reader combinations, every mobile virtual keyboard and every one of the 120 chapters were not manually exercised.

## Implementation checklist

- [x] Capture and compare approved visual references with browser-rendered screens.
- [x] Inspect type, spacing, colors, assets and standalone app copy.
- [x] Fix and recheck all observed P0/P1/P2 issues.
- [x] Verify real learning, vocabulary, continuation, error and result flows.
- [x] Verify mobile layout and keyboard interactions.
- [x] Run type, regression and curriculum checks.
- [x] Remove temporary QA entry points before the production build.

Follow-up polish: none required for this handoff. Additional usability testing with learners can inform future changes without blocking this update.

final result: passed
