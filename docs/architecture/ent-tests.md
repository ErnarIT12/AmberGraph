# ENT practice tests (design)

Status: proposal for Phase 4 of the ENT-RAG roadmap (#44). Nothing here is built yet. The decisions in "Open questions" need Ernar's answer before implementation starts.

## Goal
A student practises the ENT (ҰБТ / ЕНТ) inside Amber with questions generated from their own sources, in the format of the real exam, in Russian or Kazakh, and sees which topics to work on. Every question cites the passage it comes from, so the student can check it, and nothing is shown that the sources do not support.

## The ENT format (2026)
From the rules (Order No. 204) and the НЦТ format page:
- 120 tasks, 140 points at most, 240 minutes.
- Compulsory subjects: History of Kazakhstan 20 tasks (20 points), Reading literacy 10 (10), Mathematical literacy 10 (10).
- Each of two profile subjects: 40 tasks, 50 points: 25 single-choice tasks with four options and 5 context tasks at 1 point each, 5 matching tasks and 5 tasks with one or more correct answers at up to 2 points each.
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

The "all three with one wrong" row comes from the review of PR #50 and is not yet confirmed against the order's text; the scoring tests will quote the order.

From the 2026 subject specifications on testcenter.kz, as read in the review of PR #50 (to confirm before P4.1 is merged): History has 10 single-choice tasks and 2 context blocks of 5 questions; Reading literacy has 3 texts with 2, 3 and 5 questions; Mathematical literacy has 10 single-choice tasks; every subject mixes difficulty A (basic) 50%, B 30%, C 20%; a multiple-answer task has 6 options with 1 to 3 correct; a matching task has 2 items on the left and 4 shared options on the right, with 2 correct pairs. The format page says compulsory subjects use five options while the sample tests show four, so the option count is set per subject. The rules also give breaks of 2, 3 and 3 minutes after 60, 120 and 180 minutes, and 40 extra minutes for students with special educational needs (point 79, not yet read verbatim). Creative programmes have a different format and are out of scope.

Sources: [Order No. 204](https://old.adilet.zan.kz/rus/docs/V1700015173), [НЦТ: ENT format](https://testcenter.kz/?page_id=15074&lang=ru), [НЦТ: 2026 specifications](https://testcenter.kz/?page_id=15094&lang=ru), [gov.kz: ENT-2026](https://www.gov.kz/memleket/entities/sci/press/news/details/1217215?lang=ru), [gov.kz: thresholds](https://www.gov.kz/org/astana/press/news/details/1170266?lang=ru).

## What exists today
Studio quizzes (`src-tauri/src/tutor/studio/`, `src/screens/notebooks/studio/`) generate up to 30 questions from a notebook's sources in a background job, with `[n]` citations. A question is either single choice with exactly 4 options or a short answer checked by the model. Items are Markdown files in `<notebook>/studio/` with an `amber-json` block. Progress keeps only the last `{score, total}`; per-question results, time and attempts are not stored, and quiz mistakes do not reach FSRS. Citations may be empty, and without a topic the retrieval queries are file names (#38).

ENT tests reuse that machinery (background jobs, citations, Markdown and KaTeX rendering) in a separate `ent` module, since they need a richer item model, blueprints, an exam runner and attempt history.

## Modes
1. **Subject drill** (first release): one notebook = one ENT subject. A test follows that subject's blueprint with a timer and no feedback until the student submits. Its result is judged against the subject threshold (5 or 3 points).
2. **Topic practice**: a few tasks of chosen types on one topic, untimed, with the answer, explanation and source passage right after each task.
3. **Full mock ENT** (later): five notebooks mapped to the five subjects, 120 tasks, 240 minutes with the official breaks, 140 points, overall and subject thresholds.

## Item model
Every item carries a schema version.

| Type | Content | Answer | Points |
|---|---|---|---|
| `single` | stem and the subject's number of options (4, or 5 if confirmed for compulsory subjects) | one index | 1 |
| `context` | one block: a stimulus (text or table) and 2 to 5 questions with 4 options each; shown and moved through as one unit, each question with its own id, flag and time | one index per question | 1 per question |
| `matching` | 2 items on the left, 4 shared options on the right | one option per left item (2 correct pairs) | 0-2, point 18 |
| `multiple` | stem and 6 options | a set of 1 to 3 indexes | 0-2, point 18 |

Every item also has: `topic`, `difficulty` (A, B, C), `lang` (`ru` or `kk`), `explanation`, `cites` (non-empty; the passages must support the keyed answer) and the hash of each cited source. Stems, options and explanations are Markdown with KaTeX and GFM tables. Items that need a picture, map or graph are not generated until the renderer supports images.

## Generation
1. **Blueprint**: the subject's slots (type × topic × difficulty), with difficulty mixed 50/30/20 and topics from the subject's topic list (see open questions), limited to topics the sources cover.
2. **Retrieval** per topic with the improved hybrid search (#36, #37) and real source titles (#38).
3. **Drafting** in small batches (about 5 items per call) as JSON with a fixed schema, using JSON mode where the provider has it (Phase 6) and the existing JSON repair otherwise.
4. **Deterministic checks**: schema and the ENT shapes above, unique options, answer key in range, non-empty and valid citations, the answer not given away in the stem, the notebook's language, and a light Rust check of the maths (balanced delimiters and braces, known commands); the UI also renders each item with KaTeX once before it enters a test and drops items that fail.
5. **Blind verification**: a second call sees each item without its key, only with the cited passages, and answers it. The item is kept when that answer equals the key exactly; otherwise it is fixed or regenerated at most twice, then dropped. Solving instead of approving avoids a verifier that agrees with whatever it is shown.
6. **Item bank**: accepted items go to `<notebook>/ent/bank/` batch by batch, with progress after each batch. Near-duplicates are dropped by embedding similarity (e5; threshold tuned on real items). Items whose cited source changed or was removed are marked stale and not used.

Cost and time: 40 items take about 16 to 36 model calls, which can mean 10 to 25 minutes or more with a small local model. Before generating, the student sees the model, an estimate, and what leaves the device (passages go to a cloud model; nothing leaves with a local one), with a warning when a small local model or Kazakh makes failures likely.

## Exam runner
- The timer counts down to a stored deadline, so closing the app or a crash does not stop the clock; the attempt is saved as it goes and reopening resumes it. Warnings at 15 and 5 minutes reach screen readers (not every second); at zero the attempt is submitted.
- A task grid shows answered, flagged and unanswered tasks; the student moves freely, flags tasks and changes answers until submitting.
- Keyboard: arrow keys stay inside an option group as usual; J and K (or Alt+arrows) move between tasks, digits pick options, F flags. Reduced motion respected.
- Time per task is the sum of the intervals it was on screen.

## Results and review
- Score and maximum, pass or fail against the threshold, points per task type and per topic, time per task.
- Each task can be reviewed with the student's answer, the key, the explanation and the cited passage (opens in the reader).
- "Practise my mistakes" starts a topic practice on the missed items; a missed item can be kept as a flashcard (through `concepts::store::save`, as Studio flashcards do) and so enter FSRS.
- Attempts are Markdown files in `<notebook>/ent/attempts/` (frontmatter: subject, mode, score, maximum, started, finished; an `amber-json` block with a snapshot of the items, the answers, results and times), so later changes to the bank never rewrite history. The notebook's `updated_at` and delete cover `ent/`. Phase 5 builds weak topics on these attempts.

## Out of scope
Official question banks or shipped ENT content (licensing), picture-based items for now, creative programmes, proctoring, adaptive testing, and ranking against other students.

## Open questions (Ernar)
1. Entry point: a new kind inside a notebook's Studio first (recommended), with a full mock ENT screen later?
2. Subject mapping: an optional "ENT subject" field on a notebook (recommended), or subject tags on sources?
3. Timing of a subject drill: the official pace of 2 minutes per task (40 tasks: 80 minutes; recommended) or no timer?
4. May a timed drill be paused? (Recommended: no, as in the real exam; topic practice has no timer.)
5. Should missed items become FSRS cards automatically, or only when the student keeps them (recommended)?
6. Topics: ship the official НЦТ 2026 topic list per subject, so blueprints and weak topics follow the real programme (recommended), or use topics found in the student's sources?
7. When the sources cover only part of a subject: build a shorter test and say which topics are missing (recommended), or fill all 40 tasks from the covered topics?
8. Programme thresholds (70, 75), the 40 extra minutes and creative programmes: later (recommended) or in the first release?
9. Reference tools such as a periodic table or a solubility table: offer what the real exam offers, once checked, or nothing?
10. Small local models: allow a clearly labelled mode without verification, or require a model that passes verification?

## Implementation (issues after confirmation)
- P4.1 Item model, ENT shapes, point-18 scoring with a test per table row, blueprints per subject, storage in an `ent` module, Rust and TS types.
- P4.2 Generation, deterministic checks, blind verification and item bank as a background job with batch progress (after #36, #37, #38).
- P4.3 Exam runner and topic practice UI (screenshots in light/dark, EN/RU/KZ; design confirmed by Ernar).
- P4.4 Results, review, attempt history, missed items to flashcards.
- P4.5 Full mock ENT across notebooks.
