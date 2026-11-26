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

## Commands and shapes

Implemented in `src-tauri/src/tutor/`. Fields are snake_case as serialised; command arguments are camelCase (Tauri). Errors reject with a plain code string: a library code, an AI code (`no_model`, `rate_limited`, ...) or a tutor code (`not_found`, `invalid_input`, `has_chats`, `cancelled`).

```ts
type Notebook = {
  id: string; title: string; goal: string;
  exam_date: string | null;        // YYYY-MM-DD
  sources: string[];               // library document ids, at most 500
  preferences: string[];           // at most 20, 300 characters each
  notes: string;                   // body of notebook.md
  path: string;                    // "Notebooks/<folder>"
};
type NotebookPatch = {             // absent = unchanged; exam_date: null clears
  title?: string; goal?: string; exam_date?: string | null;
  sources?: string[]; preferences?: string[]; notes?: string;
};
type Source = {                    // a passage a tutor answer cites as [n]
  n: number; document_id: string; title: string; quote: string;  // quote <= 300 chars
  start_utf16: number; end_utf16: number;                        // offsets in read_note text
};
type Turn = { role: "user" | "tutor"; text: string; sources: Source[] };
type ChatSummary = { id: string; title: string; created: string };  // id: 8 hex digits; created: ISO UTC
type Chat = ChatSummary & { turns: Turn[] };
type TutorEvent =
  | { type: "sources"; items: Source[] }          // first, all retrieved passages
  | { type: "delta"; text: string }               // answer text, preference lines removed
  | { type: "done"; stop_reason: "end_turn" | "max_tokens" | "refused" | "cancelled" | "other" }
  | { type: "error"; error: string };             // the command rejects with the same code
```

```ts
invoke<Notebook[]>("list_notebooks")
invoke<Notebook>("create_notebook", { title })
invoke<Notebook>("update_notebook", { id, patch })       // a new title renames the folder
invoke<void>("delete_notebook", { id, force? })          // has_chats unless force
invoke<ChatSummary[]>("list_chats", { notebookId })      // newest first
invoke<Chat>("load_chat", { notebookId, chatId })
invoke<void>("delete_chat", { notebookId, chatId })
invoke<ChatSummary>("tutor_send", { notebookId, chatId: string | null, message, requestId, onEvent })
invoke<void>("cancel_chat", { requestId })               // existing AI command
```

- `tutor_send` creates the chat when `chatId` is null. It searches the notebook's sources (the message plus the previous student message, 10 passages), sends `teacher.md`, a context message (date, goal, exam date, preferences, numbered passages) and the last 12 turns, and streams the answer. A turn longer than 4,000 characters is cut; a message is at most 8,000 characters.
- `<preference>…</preference>` is removed from the stream and the saved answer; new preferences are added to the notebook (deduped, at most 20).
- The saved tutor turn keeps only the sources its text cites. After `cancel_chat` the partial answer is saved and `done` has `stop_reason: "cancelled"`; a cancel before the first word saves nothing and the command rejects with `cancelled`.
- A failure after streaming has begun sends `error` and rejects with the same code; failures before that (bad input, unknown notebook or chat) only reject.
- Chat file: frontmatter `id`, `created`, `title`; `## You` / `## Tutor` sections; each tutor turn may end with `## Sources`, one line per source: `- <!--{json of Source}--> [n] title: quote`. Heading-like lines inside messages get a leading backslash. The library scan skips the top-level `Notebooks` folder, like `Concepts`.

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
