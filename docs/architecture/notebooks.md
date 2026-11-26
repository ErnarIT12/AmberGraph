# Notebooks, tutor and studio

Amber is a study notebook in the spirit of NotebookLM, built for exam preparation and running on the user's device. A **notebook** holds one subject: its sources, a chat with an AI tutor grounded in those sources, and a studio that turns them into study material. Concepts, the graph and FSRS sessions from earlier work become parts of it.

## Goals

- Talk to a tutor that knows *your* materials: every claim about them carries a citation `[n]` that opens the passage.
- Set a goal ("end-term on 15 Dec, here is the syllabus"); get a plan, the list of topics to know, theory written for you, and practice.
- Generate study material in one click: quiz, flashcards, mind map, study plan, theory notes.
- Works with any common file: PDF, Markdown, TXT, DOCX, PPTX, web links. No cloud drives.
- Private by default: search runs locally; only the passages needed for an answer go to the chosen model (or nothing, with a local model).

Non-goals now: Google Drive or other cloud imports, audio overviews, collaboration, sync.

## Notebook on disk

`<vault>/Notebooks/<title>/`:

- `notebook.md`: frontmatter `id`, `title`, `goal` (free text), `exam_date` (optional), `sources` (library document ids), `preferences` (what the tutor learned about how the user likes to study, written by the tutor and editable); body = notes.
- `chats/<date>-<id>.md`: one chat per file, turns as `## You` / `## Tutor` sections with citations kept as `[n]` plus a sources list at the end.
- `studio/<kind>-<date>.md`: generated items (quiz, cards, mind map as a Markdown outline, plan, theory). Flashcards and quiz items that the user keeps become concepts (FSRS cards), so the existing review session schedules them.

All plain Markdown, readable in Obsidian. The library index (SQLite) stays disposable.

## Retrieval (hybrid search)

- Chunks: the library already splits notes into chunks with UTF-16 citation offsets.
- **Lexical:** existing FTS5 (Russian stemming, Kazakh prefix).
- **Semantic:** a local multilingual embedding model (multilingual-e5-small class, covers RU/KK/EN) run in Rust; vectors stored in the index; cosine search in Rust (no server). The model downloads on first use with a progress indicator; until then, search is lexical only.
- **Fusion:** reciprocal rank fusion of both lists, restricted to the notebook's sources; top 8–12 chunks go to the tutor.

## Tutor chat

System instructions live in `src-tauri/src/tutor/teacher.md` (compiled in, readable and editable in the repo). They make the model act as a patient teacher:

- Ground answers in the retrieved passages and cite them `[n]`; say plainly when something is not in the materials and mark such explanations as general knowledge.
- Teach, don't just answer: check what the student already knows, explain with associations and examples, end with a short question that checks understanding.
- On a goal (exam, date, syllabus): list the topics the materials and requirements imply, propose a plan by days to the date, and offer to create it in the studio.
- Learn how the student likes to study (pace, session length, examples vs theory, language) by asking briefly, and remember it in `preferences`.
- Answer in the student's language (EN/RU/KK).

The chat streams through the existing AI engine with the user's default model; the UI shows which provider receives the passages.

## Studio

Each generator takes the notebook's sources (via retrieval over topics, not the whole book) and the goal:

- **Quiz:** multiple-choice and short-answer questions with explanations and citations; answers checked locally (MCQ) or by the model (short answer).
- **Flashcards:** front/back cards with citations; kept cards become concepts.
- **Mind map:** a hierarchical outline of topics rendered as a map; shares the graph's look.
- **Study plan:** days to the exam date with topics and practice; ticks off as sessions happen.
- **Theory notes:** a structured explanation of one topic, written for the student, with citations.

## Order of work

1. Hybrid search with local embeddings.
2. Notebooks and the tutor chat.
3. Studio generators.
4. More formats: DOCX, PPTX, web links.
