# ENT practice tests (design)

Status: proposal for Phase 4 of the ENT-RAG roadmap (#44). Nothing here is built yet. The decisions in "Open questions" need Ernar's answer before implementation starts.

## Goal
A student practises the ENT (ҰБТ / ЕНТ) inside Amber with questions generated from their own sources, in the format of the real exam, in Russian or Kazakh, and sees which topics to work on. Every question cites the passage it comes from, so the student can check it, and nothing is shown that the sources do not support.

## The ENT format (2026)
Confirmed by official and press sources:
- 120 tasks, 140 points at most, 4 hours (240 minutes).
- Three compulsory subjects: History of Kazakhstan (20 tasks), Reading literacy (10), Mathematical literacy (10). Two profile subjects of the student's choice, 40 tasks each.
- Passing: at least 50 points overall, 65 for national universities.

Reported by several secondary sources; to be checked against the НЦТ specification before P4.1 is merged (the old specification links on testcenter.kz no longer resolve):
- A profile subject has 40 tasks for 50 points: 25 single-choice tasks and 5 context tasks (one text, table or figure) at 1 point each, plus 5 matching tasks and 5 tasks with one or more correct answers at up to 2 points each. Threshold: 5 points per profile subject.
- The mathematics specification spreads tasks over three difficulty levels: A (basic) 50%, B (intermediate) 30%, C (advanced) 20%.

Not confirmed yet, so kept configurable: the number of options per task type, the partial-credit rule for 2-point tasks (assumed: all correct 2, one mistake 1, otherwise 0), the task types of the compulsory subjects, and the per-subject thresholds of the compulsory subjects.

Sources: [gov.kz, ENT-2026](https://www.gov.kz/memleket/entities/sci/press/news/details/1217215?lang=ru), [gov.kz, results](https://www.gov.kz/memleket/entities/sci/press/news/details/1257149?lang=kk), [inbusiness.kz](https://inbusiness.kz/ru/last/osnovnoe-ent-2026-startovalo-10-maya-120-zadanij-140-ballov-i-strogie-pravila), [elordainfo.kz, thresholds](https://www.ru.elordainfo.kz/obrazovaniye/ozvucheny-porogovye-bally-ent-2026), [entlab.kz, format](https://entlab.kz/ru/ent/format), [bilim-plus.kz](https://bilim-plus.kz/ent/matematika-geografiya).

## What exists today
Studio quizzes (`src-tauri/src/tutor/studio/`, `src/screens/notebooks/studio/`) generate up to 30 questions from a notebook's sources in a background job, with `[n]` citations. A question is either single choice with exactly 4 options or a short answer checked by the model. Items are Markdown files in `<notebook>/studio/` with an `amber-json` block. Progress keeps only the last `{score, total}`; per-question results, time and attempts are not stored, and quiz mistakes do not reach FSRS. Citations may be empty, and without a topic the retrieval queries are file names (#38).

ENT tests build on that machinery (jobs, storage, citations, KaTeX rendering) but need a richer item model, a test blueprint, an exam runner and attempt history.

## Modes
1. **Subject drill** (first release): one notebook = one ENT subject. A test follows that subject's blueprint (a profile subject: 25 single + 5 context + 5 matching + 5 multiple, 50 points) with a timer. No feedback until the student submits.
2. **Topic practice**: a few tasks of chosen types on one topic, untimed, with the answer, explanation and source passage right after each task.
3. **Full mock ENT** (later): five notebooks mapped to the five subjects, 120 tasks, 240 minutes, 140 points, per-subject thresholds.

## Item model
A new Studio kind `ent`, so existing quiz files keep working. Every item carries a schema version.

| Type | Content | Answer | Points |
|---|---|---|---|
| `single` | stem, 4-5 options | one index | 1 |
| `context` | one stimulus (text, table, figure description) shared by several questions | one index per question | 1 per question |
| `matching` | left items, right options (more right options than left items) | a right option per left item | up to 2 |
| `multiple` | stem, 6-8 options | a non-empty set of indexes | up to 2 |

Every item also has: `topic` (from the notebook's topics), `difficulty` (A, B, C), `lang` (`ru` or `kk`), `explanation`, and `cites`, which must be non-empty and point to passages that support the keyed answer. Stems, options and explanations are Markdown with KaTeX, rendered by the existing Markdown and maths components.

## Generation
1. **Blueprint**: the subject's slots (type × topic × difficulty), with topics spread across the notebook's sources and difficulty mixed 50/30/20.
2. **Retrieval** per topic with the improved hybrid search (#36, #37) and real source titles (#38).
3. **Drafting** in small batches (about 5 items per call) as JSON with a fixed schema, using JSON mode where the provider has it (Phase 6) and the existing JSON repair otherwise.
4. **Deterministic checks**: schema, option counts, unique options, answer key in range, non-empty and valid citations, the answer not given away in the stem, maths that KaTeX can parse, the notebook's language.
5. **Verification** by a second call per batch that sees only each item's cited passages: is the keyed answer correct and the only correct one, and is every distractor wrong? Items that fail are fixed or regenerated, at most twice, then dropped.
6. **Item bank**: accepted items are stored in `<notebook>/ent/bank/` and reused, so a test is assembled from the bank without waiting, and an attempt avoids items seen recently.

Before a long generation the student sees the model, the number of calls and what leaves the device (passages go to a cloud model; nothing leaves with a local one). Generation runs as a background job with progress and cancel, like Studio jobs today.

## Exam runner
- Countdown timer with gentle warnings at 15 and 5 minutes (screen readers hear the warnings, not every second) and automatic submit at zero.
- A task grid shows answered, flagged and unanswered tasks; the student moves freely, flags tasks and changes answers until submitting.
- Keyboard: digits pick options, arrows move between tasks, F flags. Reduced motion respected.
- The attempt is saved as it goes, so closing the app or a crash does not lose it; reopening resumes with the remaining time (pausing a timed drill is an open question below).

## Results and review
- Score and maximum, pass or fail against the thresholds, points per task type and per topic, time per task.
- Each task can be reviewed with the student's answer, the key, the explanation and the cited passage (opens in the reader).
- "Practise my mistakes" starts a topic practice on the missed items; a missed item can be kept as a flashcard and so enter FSRS.
- Attempts are Markdown files in `<notebook>/ent/attempts/` (frontmatter: subject, mode, score, maximum, started, finished; an `amber-json` block with item ids, answers, results and times), so the history stays in the vault and the index can be rebuilt from it. Phase 5 builds weak topics on these attempts.

## Out of scope
Official question banks or shipped ENT content (licensing), proctoring, adaptive testing, and ranking against other students.

## Open questions (Ernar)
1. Entry point: a new Studio kind inside a notebook first (recommended), with a full mock ENT screen later?
2. Subject mapping: an optional "ENT subject" field on a notebook (recommended), or subject tags on sources?
3. Timing of a subject drill: the share of 240 minutes for its tasks (40 tasks: 80 minutes; recommended) or no timer?
4. May a timed drill be paused? (Recommended: no, as in the real exam; topic practice has no timer.)
5. Should missed items become FSRS cards automatically, or only when the student keeps them (recommended)?

## Implementation (issues after confirmation)
- P4.1 Item model, scoring rules (configurable partial credit), blueprints and storage, Rust and TS types, unit tests.
- P4.2 Generation, deterministic checks, verification and item bank as a background job (after #36, #37, #38).
- P4.3 Exam runner and topic practice UI (screenshots in light/dark, EN/RU/KZ; design confirmed by Ernar).
- P4.4 Results, review, attempt history, missed items to flashcards.
- P4.5 Full mock ENT across notebooks.
