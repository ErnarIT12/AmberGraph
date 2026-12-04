# ENT practice tests (design)

Status: Phase 4 of the ENT-RAG roadmap (#44). Built: the item model, scoring, blueprints and storage (#59), the official topic lists (#63), generation (#64) and the exam engine (#67), in `src-tauri/src/ent/`; the exam runner (#68), mistakes as review cards (#74) and the results with the attempt history (#69). Next: the full mock ENT. Ernar's decisions of 2026-12-02 are in "Decisions".

## Goal
A student practises the ENT (ҰБТ / ЕНТ) inside Amber with questions generated from their own sources, in the format of the real exam, in Russian or Kazakh, and sees which topics to work on. Every question cites the passage it comes from, so the student can check it, and nothing is shown that the sources do not support.

Two references set by Ernar: the exam flow follows the official НЦТ trial test (https://prob-ent.testcenter.kz/), and the questions come from the school textbooks of grades 7 to 11, which the student adds as sources (#57, #58). Amber ships neither textbook content nor official questions, and does not copy the НЦТ interface or branding.

## The ENT format (2026)
From the rules (Order No. 204) and the НЦТ format page:
- 120 tasks, 140 points at most, 240 minutes.
- Compulsory subjects: History of Kazakhstan 20 tasks (20 points), Reading literacy 10 (10), Mathematical literacy 10 (10).
- Each of two profile subjects: 40 tasks, 50 points: 25 single-choice tasks and 5 context tasks at 1 point each, 5 matching tasks and 5 tasks with one or more correct answers at up to 2 points each.
- Thresholds: 50 points overall, 65 for national universities, 70 for healthcare and 75 for education and law programmes; at least 5 points in History and in each profile subject, 3 in each literacy.

Scoring (Order No. 204, point 18):

| Task | Answer chosen | Points |
|---|---|---|
| single, context | the correct option | 1 |
| | any wrong option | 0 |
| matching, multiple: 1 correct answer | the correct one | 2 |
| | the correct one and one wrong | 1 |
| | two or more wrong | 0 |
| matching, multiple: 2 correct answers | both | 2 |
| | one of them, with or without one wrong; both with one wrong | 1 |
| | two or more wrong | 0 |
| multiple: 3 correct answers | all three | 2 |
| | two of them, with or without one wrong; all three with one wrong | 1 |
| | otherwise | 0 |

Each row has a test against the order's text (`src-tauri/src/ent/scoring/tests.rs`).

Shapes, from the 2026 subject specifications, the НЦТ sample tests and the order:
- Every single-choice and context question has four options, in compulsory and profile subjects alike (point 45(6) and the sample tests; the format page still says five for compulsory subjects).
- History of Kazakhstan: 10 single-choice tasks and 2 context blocks of 5 questions. Reading literacy: 3 texts with 2, 3 and 5 questions. Mathematical literacy: 10 single-choice tasks. A profile subject: one context block of 5 questions.
- A multiple-answer task has 6 options with 1 to 3 correct. A matching task has 2 items on the left and 4 shared options on the right, with 2 correct pairs.
- Difficulty A (basic) 50%, B 30%, C 20% in every subject.
- There are 15 profile subjects; the foreign language is one of English, German and French. Kazakh and Russian language and literature have a second topic list for schools taught in the other language.

The rules also give breaks of 2, 3 and 3 minutes after 60, 120 and 180 minutes, and 40 extra minutes for students with special educational needs (point 79, not yet read verbatim). Creative programmes have a different format and are out of scope.

Sources: [Order No. 204](https://old.adilet.zan.kz/rus/docs/V1700015173), [НЦТ: ENT format](https://testcenter.kz/?page_id=15074&lang=ru), [НЦТ: 2026 specifications](https://testcenter.kz/?page_id=15094&lang=ru), [gov.kz: ENT-2026](https://www.gov.kz/memleket/entities/sci/press/news/details/1217215?lang=ru), [gov.kz: thresholds](https://www.gov.kz/org/astana/press/news/details/1170266?lang=ru).

## What exists today
Studio quizzes (`src-tauri/src/tutor/studio/`, `src/screens/notebooks/studio/`) generate up to 30 questions from a notebook's sources in a background job, with `[n]` citations. A question is either single choice with exactly 4 options or a short answer checked by the model. Items are Markdown files in `<notebook>/studio/` with an `amber-json` block. Progress keeps only the last `{score, total}`; per-question results, time and attempts are not stored, and quiz mistakes do not reach FSRS. Citations may be empty, and without a topic the retrieval queries are file names (#38).

ENT tests reuse that machinery (background jobs, citations, Markdown and KaTeX rendering) in a separate `ent` module, since they need a richer item model, blueprints, an exam runner and attempt history.

## Modes
1. **Subject drill** (first release): one notebook = one ENT subject. It starts from the notebook's Studio. A notebook without an ENT subject asks for one first and saves it. A test follows that subject's blueprint at the official pace of 2 minutes per task (40 tasks: 80 minutes, a shorter test proportionally less), or without a timer when the student turns it off, and gives no feedback until the student submits. Its result is judged against the subject threshold (5 or 3 points).
2. **Topic practice**: a few tasks of chosen types on one topic, untimed, with the answer, explanation and source passage right after each task.
3. **Full mock ENT** (later): five notebooks mapped to the five subjects, 120 tasks, 240 minutes with the official breaks, 140 points, overall and subject thresholds.

## Item model
Every item carries a schema version.

| Type | Content | Answer | Points |
|---|---|---|---|
| `single` | stem and 4 options | one index | 1 |
| `context` | one block: a stimulus (text or table) and 5 questions with 4 options each (2, 3 or 5 in Reading literacy); shown and moved through as one unit, each question with its own id, flag and time | one index per question | 1 per question |
| `matching` | 2 items on the left, 4 shared options on the right | one option per left item (2 correct pairs) | 0-2, point 18 |
| `multiple` | stem and 6 options | a set of 1 to 3 indexes | 0-2, point 18 |

Every item also has: `topic`, `difficulty` (A, B, C), `lang` (`ru` or `kk`), `explanation`, `cites` (non-empty; the passages must support the keyed answer) and the hash of each cited source. Stems, options and explanations are Markdown with KaTeX and GFM tables. Items that need a picture, map or graph are not generated until the renderer supports images.

## Generation
1. **Blueprint**: the subject's slots (type × topic × difficulty), with difficulty mixed 50/30/20 and topics from the subject's official list (`src-tauri/src/ent/topics/`, with headings as the НЦТ specification prints them), limited to topics the sources cover.
2. **Retrieval** per topic with the improved hybrid search (#36, #37) and real source titles (#38).
3. **Drafting** in small batches (about 5 items per call) as JSON with a fixed schema, using JSON mode where the provider has it (#56) and the existing JSON repair otherwise. Facts, terms, laws and formulas come from the passages; only the values of a calculation, a short program to trace and the example sentences of a language task are made up, as in the exam. Of the constants, g and rounded atomic masses need no passage. The wording follows the official sample tests (see below).
4. **Deterministic checks**: schema and the ENT shapes above, bounded texts, unique options, answer key in range, citations taken only from the passages listed for the item's topic, the answer not given away in the stem, explanations that read as the chosen language, and a light Rust check of the maths (formulas close as they open and their braces balance). Command names are not checked in Rust: the UI renders each item with KaTeX once before it enters a test and drops items that fail.
5. **Blind verification**: a second call sees each item without its key, only with the cited passages, and answers it. It is also given the official topic title the item was written for and says whether the item belongs to that topic: retrieval finds something for every topic, and e5 scores do not separate answers from noise (#36), so there is no similarity floor. The item is kept when it is on topic and the answer equals the key exactly; otherwise it is fixed or regenerated at most twice, then dropped. An unreadable answer of the verifier is asked for once more; after that, or after a refusal, the item is dropped as unchecked, without being rewritten. Solving instead of approving avoids a verifier that agrees with whatever it is shown. A student with a small local model may turn this step off: the checks of step 4 still apply (the topic check does not), the items are marked unverified in Rust (never by the model), and every place that shows them, the results included, carries a visible "not verified, double-check the answer" badge.
6. **Item bank**: accepted items go to `<notebook>/ent/bank/` batch by batch, with progress after each batch. Near-duplicates (the same numbers, operators and formula commands, and the same words or a close e5 vector; threshold still to be tuned on real items) are dropped, except that a verified item replaces the unverified one it repeats. Items whose cited source changed or was removed are marked stale and not used.
7. **Partial coverage**: when the sources cover only part of the subject, the test is shorter, its time scales with it, and the official topics that are missing are listed: those without any passage, and those the model called unsupported or only wrote off-topic items for. Topics a run did not reach are not judged. Nothing is filled in from outside the sources.

**Wording of the official sample tests** (НЦТ, 22 sample tests in Russian and Kazakh, read on 2026-12-04; no task is copied). A single-choice stem is the start of a sentence that the option ends, or a short description of what to name. Nine of 525 have a question mark. The median stem has 36 to 114 characters, depending on the subject, and options are mostly a few words, a number with its unit or a formula. Mathematics has instructions ("Вычислите"), language subjects name the form to find. A matching stem names both sides. Multiple-answer stems read like single-choice ones. Most physics tasks and many in mathematics and chemistry are calculations with values of their own. Some need a drawing, graph or map, which Amber does not make yet.

Cost and time: a full profile test (40 tasks in 36 items) takes about 44 model calls with verification and about 8 without, up to three times as many when items are sent back, which can mean tens of minutes with a small local model. Before generating, the student sees the model, an estimate, and what leaves the device (passages go to a cloud model; nothing leaves with a local one), with a warning when a small local model or Kazakh makes failures likely. The job keeps that provider and model even if the default changes.

## Exam runner
The runner follows the flow of the official trial test in Amber's own design system. Seen in Ernar's screenshots of the trial test (single and multiple-answer tasks, 2026-12-02):
- One task at a time, with a numbered strip of the subject's tasks (1-20 in History, 1-40 in a profile subject) and previous and next buttons for tasks and for subjects. Finishing the test is offered in the last subject.
- Options are lettered A-D, and A-F in multiple-answer tasks, which carry a note: one or several correct answers, no more than three. Task 39 of Mathematics and task 40 of Informatics are of this type, so they come last.
- A side panel with the list of subjects, an answer map, a calculator, the periodic table and a solubility table, the same in every subject, History included.
- A language selector stays on the task screen; whether it also switches the task text is not known. Amber's items exist in one language, so a drill keeps the language it was generated in.

Not seen yet: matching and context tasks, the countdown, the finish confirmation and the results. For those the points below are Amber's own plan.

Where Amber differs on purpose: the strip wraps instead of scrolling, is grouped by task type and shows answered and flagged tasks, so it also serves as the answer map; the whole context block is one screen; the number of options a student may tick is not limited, because point 18 scores a wrong extra choice.

- The timer counts down to a stored deadline, so closing the app or a crash does not stop the clock; only Pause does. While a drill is paused the task is hidden (Rust does not hand it out), the remaining time is kept, and the attempt records how often and how long it was paused, which the history shows; the attempt is saved as it goes and reopening resumes it. Warnings at 15 and 5 minutes reach screen readers (not every second); at zero the attempt is submitted.
- A task grid shows answered, flagged and unanswered tasks; the student moves freely, flags tasks and changes answers until submitting.
- Keyboard: arrow keys stay inside an option group as usual; J and K (or Alt+arrows) move between tasks, digits pick options, F flags. Reduced motion respected.
- Time per task is the sum of the intervals it was on screen, without pauses.
- Reference tools open as light drawers inside a test, beside or below the task: a basic calculator in Mathematics, Mathematical literacy, Physics, Chemistry, Biology, Informatics and Geography; the periodic table and the solubility table in Chemistry. The trial test shows all three in every subject. Amber draws its own tables (`ent/tools/`); the values come from the sources named under "Reference data" below.

As built (#68), in `src/screens/notebooks/ent/` with the stores `src/store/ent.ts` and `entJobs.ts`:
- The test opens from a Studio tile in place of the chat, one session per notebook. Something that opens by itself meanwhile (a Studio item that finishes generating) waits behind it.
- While a test is open, paused too, it takes the whole width: Sources, Studio and the Chat | Studio switch are hidden, not unmounted, so they come back as they were. The start and end screens keep them. The back button leaves a running test; opening a Studio job from the top bar does the same.
- The start screen takes the official topics and the size of the full test from `ent_subject_info`, and what the bank can give from `ent_preview_test`. When the bank is short, composing shows the estimate first; the student can start with fewer tasks instead. The count of ready tasks leaves out unchecked ones while the second check is on.
- Composing makes only what is missing. A practice request takes its types in turn, so a short drill asks for as many of each missing type as the worst-off one lacks, while that is less than the blueprint, in items and in tasks; else, and for missing context blocks of reading literacy (their sizes differ and a request cannot choose one), it asks for the full test.
- A running composition shows in the top bar beside Studio jobs. The missing topics it reports are shown only for the subject, language, topic list and kind of test it ran for; the subject cannot be changed while it runs, and a change of the notebook's sources reloads the preview.
- A drill saves each choice at once; one that fails stays on screen, marked, with a retry. Finishing first waits for the answers on their way, then retries the failed ones, before it offers to go on without them. In topic practice a choice stays on the device until "Check", for every task type.
- Shortcuts act only while the focus is in the test or on the page body.
- Screen time counts only while the task is visible; a gap longer than two report intervals is the computer asleep. Time warnings are given only while time is left.
- The calculator works like a pocket one: left to right; √, x², 1/x and % apply to the number shown, and after + or − a percent is that share of the left side; ± right after an operator starts a negative number. Digits are read by their physical key, so they work on the Kazakh layout.
- A finished test opens its results (see "Results and review").

Reference data:
- The periodic table's masses and mass numbers, the solubility table (20 cations, 14 anions) and the activity series of metals are those of the National Testing Centre's trial exam (https://prob-ent.testcenter.kz/, the tools that open inside the test), read on 2026-12-03. Only the values are taken: the tables are Amber's own, and the masses take the decimal mark of the interface language.
- The calculator has the keys of the exam's calculator.

## Results and review
- Score and maximum, the percent rounded down (100 means every point), time used, pauses, "Time is up" when the deadline ended the test, and points per task type and per topic; the topics that lost points come first, as "What to repeat". The time used of a timed drill runs from start to end without the pauses; of an untimed one it is the sum of the time per task.
- Pass or fail only for a full drill, against the subject's own threshold (`passed` is null otherwise). A shorter drill or a practice stays in neutral colours, with one line that the threshold is for the full test.
- Each task below its maximum counts as missed, including partial credit and each skipped context question. A blank selection is skipped. A task is slow when it took at least one minute and at least twice the average recorded time per task across an attempt of five or more tasks.
- The task list filters "Only mistakes / All" and opens on mistakes. A row has the task's number in the test, one line of its question (the words before a block of code or a table, else the words after, else the first line of the code), points, time and the badges "Skipped", "Slow", "Partly right" and "Not verified". "Review" opens the task in place: the whole task (a context text once), the student's answer and the key, the explanation, and each source with its title, page, quote and a way into the reader. A review is rendered only while it is open.
- `ent_get_attempt` returns `{attempt, results, review}`. The `review` map contains the current state by missed task id. Verified mistakes in state `can_add` start ticked. Unverified mistakes are not ticked and say to check them against the textbook first. `in_review` and `no_source` have no checkbox and say why. Nothing is added without "Add to review".
- "Practise my mistakes" starts a practice of `results.missed` (item ids, at most 60) in the attempt's language, with unchecked items allowed when the attempt had them. `ent_preview_test` first says how many of them the bank still has; with none the button is off. It is also off, without asking, when the notebook's subject is no longer the attempt's. A refused start is shown in the results only.
- With no mistakes there is no filter, no ticks and neither button, only one line that there is nothing to repeat.
- A source deleted since keeps its saved title and quote, with a note in place of "Open in the reader".
- The start screen lists past tests, newest first, five until "Show all", and marks those without a time limit, with pauses or with unchecked tasks. While a session is open, results cannot be opened.
- The open results live in `src/store/entResults.ts`, per notebook: filter, open reviews, ticks and scroll position come back after the reader, focus returns once to the citation chip or source card that opened it, and the review states are read again. Leaving through Back drops them.
- `ent_add_to_review(notebookId, attempt, taskIds)` validates the entire nonempty selection and returns the refreshed map. It writes one atomic Markdown file per selected, eligible task under `Concepts/`, preserving any existing card with that id. Every usable citation becomes an anchor. A passage over 300 characters is saved cut, ending in `…`, while its offsets cover all of it: in an unchanged source whose text at those offsets still starts with the saved words, the anchor keeps that range. Otherwise the saved words (if need be without the `…`, or with the line endings the file has now) must stand in exactly one place of the note's body, its frontmatter and page markers left out, and the anchor covers the words found. Its quote stays as saved. With no usable citation the task stays `no_source`. Opening an attempt still works when `Concepts/` cannot be read (no card counts as existing); adding then fails.
- Attempts are Markdown files in `<notebook>/ent/attempts/` (frontmatter: subject, mode, score, maximum, started, finished; an `amber-json` block with a snapshot of the items, the answers, results and times), so later changes to the bank never rewrite history. The notebook's `updated_at` and delete cover `ent/`. Phase 5 builds weak topics on these attempts.

## Out of scope
Official question banks or shipped ENT content (licensing), picture-based items for now, creative programmes, proctoring, adaptive testing, and ranking against other students.

## Decisions (Ernar, 2026-12-02)
1. Entry point: a new kind inside a notebook's Studio; the full five-subject mock ENT screen comes later.
2. Subject: the optional `ent_subject` field of a notebook; when it is unset, starting a drill asks for it and saves it.
3. Timing: 2 minutes per task scaled to the actual number of tasks, with a switch to an untimed drill; topic practice is untimed by default.
4. Pause: allowed in a timed drill; the task is hidden while paused and the attempt is marked as paused in the history.
5. Missed items reach FSRS only when the student confirms: only verified, eligible mistakes start selected on the results screen. The student can select unverified mistakes before adding.
6. Topics: the official НЦТ 2026 list per subject.
7. Partial coverage: a shorter drill strictly from the notebook's sources, with the uncovered official topics listed.
8. Programme thresholds (70, 75), the 40 extra minutes and creative programmes wait for the full mock ENT; a drill shows only the subject's threshold.
9. Reference tools: a basic calculator in STEM subjects and Geography, the periodic and solubility tables in Chemistry, as drawers in the drill.
10. Small local models: a clearly labelled unverified mode with a warning badge instead of a block; the JSON schema is still enforced.

## Implementation
- P4.1 Item model, shapes, point-18 scoring, blueprints, storage in the `ent` module, Rust and TS types: done (#59). Official topic lists: done (#63).
- P4.2 Generation, deterministic checks, blind verification and item bank as a background job with batch progress: #64, on top of #36, #37, #38 and #56.
- P4.3 Exam engine without UI: #67. Exam runner and topic practice UI (screenshots in light/dark, EN/RU/KZ; design confirmed by Ernar): #68.
- P4.4 Mistakes as review cards, review eligibility API and formulas in review: implemented (#74). Results screen and attempt history: done (#69).
- P4.5 Full mock ENT across notebooks.

Textbooks as sources: text cleanup and size limits (#57 stage 1) and page numbers in citations (#57 stage 2; an item's sources carry `page` and `page_end`, see [library-core.md](library-core.md#page-numbers)) are done; layout-aware PDF, OCR for scans and formulas follow in #57, and one-click import of official textbooks in #58.
