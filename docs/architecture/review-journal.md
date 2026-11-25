# Review journals

Amber stores scheduling history in its OS app-local data directory under
`reviews-v1/<card UUID>.jsonl`. This keeps device-local review progress separate
from Markdown notes. Include this directory alongside the vault when backing up
or moving both notes and scheduling history. Close the app before copying it.

The directory name identifies the event format and scheduling policy. Existing
v1 events contain a review UUID, a rating and UTC Unix seconds. The newline
commits the event. Replay preserves and skips invalid complete records. Both
scheduler commands return `{ state, warning }`. An unseen card has null state.
A recovery warning has the form
`{"kind":"skipped_invalid_records","count":1}`. Surface it to the user even
when a card still has a usable state. A retry with the same review UUID and
rating returns the latest state without recording the review twice.

Version 1 uses FSRS-6 defaults and 90% desired retention. Elapsed time is
measured in whole 24-hour periods. Intervals are rounded to 1–36,500 days.
Again and Hard can both schedule the first repeat one day later, with different
memory states. Intra-day learning steps are outside this policy. Changes to
retention or learning steps must preserve replay of existing v1 events.

## Batch memory for the Graph

`concept_memory(conceptIds)` (max 5,000 ids) returns one
`{ id, retrievability, due, reviews }` per unique id, in request order. Concept
ids are card ids. Retrievability is computed at call time from the replayed
state; a card with no reviews or an unreadable journal gets `null`, `null`, `0`.
