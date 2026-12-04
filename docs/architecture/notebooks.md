# Notebooks, tutor and studio

Amber is a study notebook built for exam preparation and running on the user's device. A **notebook** holds one subject: its sources, a chat with an AI tutor grounded in those sources, and a studio that turns them into study material. Concepts, the graph and FSRS sessions from earlier work become parts of it.

## Goals

- Talk to a tutor that knows *your* materials: every claim about them carries a citation `[n]` that opens the passage.
- Set a goal ("end-term on 15 Dec, here is the syllabus"); get a plan, the list of topics to know, theory written for you, and practice.
- Generate study material in one click: quiz, flashcards, mind map, study plan, theory notes.
- Works with any common file: PDF, Markdown, TXT, DOCX, PPTX, web links. No cloud drives.
- Private by default: search runs locally; only the passages needed for an answer go to the chosen model (or nothing, with a local model).

Non-goals now: Google Drive or other cloud imports, audio overviews, collaboration, sync.

## Notebook on disk

`<vault>/Notebooks/<title>/`:

- `notebook.md`: frontmatter `id`, `title`, `goal` (free text), `exam_date` (optional), `sources` (library document ids), `excluded_sources` (sources the tutor and studio skip by default; a subset of `sources`), `preferences` (what the tutor learned about how the user likes to study, written by the tutor and editable); body = notes.
- `chats/<date>-<id>.md`: one chat per file (frontmatter `mode`: `tutor` or `reference`), turns as `## You` / `## Tutor` sections with citations kept as `[n]` plus a sources list at the end.
- `studio/<kind>-<YYYY-MM-DD>-<8 hex>.md`: generated items (quiz, flashcards, mind map as a Markdown outline, plan, theory). Cards the user keeps become concepts (FSRS cards), so the existing review session schedules them.

All plain Markdown, readable in Obsidian. The library index (SQLite) stays disposable.

## Retrieval (hybrid search)

- Chunks: the library already splits notes into chunks with UTF-16 citation offsets.
- **Lexical:** FTS5 with Russian and Kazakh stems per word and stop words left out of queries (see [rag-eval.md](rag-eval.md)).
- **Semantic:** a local multilingual embedding model (multilingual-e5-small class, covers RU/KK/EN) run in Rust; vectors stored in the index; cosine search in Rust (no server). The model downloads on first use with a progress indicator; until then, search is lexical only.
- **Fusion:** reciprocal rank fusion of both lists, restricted to the notebook's sources; top 8–12 chunks go to the tutor.

## Tutor chat

System instructions are compiled in from `src-tauri/src/tutor/`: `grounding.md` (shared: what the tutor knows, citations, the `<progress>` block, preference lines, language) followed by the mode's file. **Tutor mode** (`teacher.md`, default) makes the model act as a patient teacher:

- Ground answers in the retrieved passages and cite them `[n]`; say plainly when something is not in the materials and mark such explanations as general knowledge.
- Teach, don't just answer: check what the student already knows, explain with associations and examples, end with a short question that checks understanding.
- On a goal (exam, date, syllabus): list the topics the materials and requirements imply, propose a plan by days to the date, and offer to create it in the studio.
- Learn how the student likes to study (pace, session length, examples vs theory, language) by asking briefly, and remember it in `preferences`.
- Answer in the student's language (EN/RU/KK).
- Use the `<progress>` block: skip re-teaching solid concepts, weave in shaky ones, check new prerequisites first.

**Reference mode** (`reference.md`) answers directly: the answer first, structured for scanning (lists, tables, steps), every claim cited `[n]`, differing sources shown side by side, no check questions. The mode is chosen per message and stored in the chat; a message without one keeps the chat's mode (`tutor` for a new or old chat).

The chat streams through the existing AI engine with the user's default model; the UI shows which provider receives the passages.

## Commands and shapes

Implemented in `src-tauri/src/tutor/`. Fields are snake_case as serialised; command arguments are camelCase (Tauri). Errors reject with a plain code string: a library code, an AI code (`no_model`, `rate_limited`, ...) or a tutor code (`not_found`, `invalid_input`, `has_chats`, `cancelled`, `unreadable_answer`, `refused`, `no_passages`, `busy`).

```ts
type Notebook = {
  id: string; title: string; goal: string;
  exam_date: string | null;        // YYYY-MM-DD
  sources: string[];               // library document ids, at most 500
  excluded_sources: string[];      // subset of sources skipped by default; default []
  preferences: string[];           // at most 20, 300 characters each
  notes: string;                   // body of notebook.md
  path: string;                    // "Notebooks/<folder>"
};
type NotebookPatch = {             // absent = unchanged; exam_date: null clears
  title?: string; goal?: string; exam_date?: string | null;
  sources?: string[]; excluded_sources?: string[]; preferences?: string[]; notes?: string;
};
// excluded_sources must all be in sources (invalid_input); changing sources drops the excluded ids it no longer has.
type Mode = "tutor" | "reference";
type Source = {                    // a passage a tutor answer cites as [n]
  n: number; document_id: string; title: string; quote: string;  // quote <= 300 chars
  start_utf16: number; end_utf16: number;                        // offsets in read_note text
  page?: number; page_end?: number;                              // pages of a book; absent in older files
};
type Turn = { role: "user" | "tutor"; text: string; sources: Source[] };
type ChatSummary = { id: string; title: string; created: string; mode: Mode };  // id: 8 hex digits; created: ISO UTC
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
invoke<ChatSummary>("tutor_send", { notebookId, chatId: string | null, message,
  sourceIds: string[] | null, mode: Mode | null, requestId, onEvent })
invoke<void>("cancel_chat", { requestId })               // existing AI command
```

- `tutor_send` creates the chat when `chatId` is null. `sourceIds` null searches the notebook's sources minus `excluded_sources`; a list must be a subset of the notebook's sources (`invalid_input`), and an empty set skips retrieval. `mode` null keeps the chat's mode, else `tutor`; the mode used is saved in the chat. It searches with a query of the message, the previous student message (500 bytes) and the tutor's last answer (600 bytes) so that "explain the second point" finds what the answer mentioned (10 passages), sends the system prompt of the mode, the last 12 turns, cut to start with a student turn and to end with an answer, then one final user message: the line that names the message's tag code, `<context>` (date, goal, exam date, preferences, the `<progress>` block, numbered passages) followed by `<student_message>` with the student's text, so the passages sit next to it; both tags and those inside carry the [code](ai-providers.md#data-tags-in-prompts). Until the 12-turn window starts to shift, the history is the same bytes from one turn to the next, so servers that cache the prefix automatically (OpenAI-compatible, local) can reuse it; the Anthropic adapter sends no `cache_control`, so nothing is cached there. It streams the answer. A turn longer than 4,000 characters is cut; a message is at most 8,000 characters.
- `<progress>` lists up to 40 concepts (2,000 characters) anchored in the active sources with the student's memory of each, from FSRS: `solid` (retrievability >= 0.85), `shaky` (reviewed and either < 0.70 or due), `learning`, `new`. Order: concepts anchored in the retrieved chunks, then in the retrieved documents, then their prerequisites (`new (prerequisite of X)`), then shaky ones, then the rest. The block is omitted when there are no concepts or the scheduler cannot be read.
- `<preference>…</preference>` is removed from the stream and the saved answer; new preferences are added to the notebook (deduped, at most 20). A block longer than 512 characters, a block still open when the answer ends, or an opener followed by a second `<preference>` is shown as answer text; when the answer is cancelled or hits the token limit, an open block is dropped. Saving a preference never fails a send that is already saved.
- Text the app did not write (the current message, passages, source titles, the goal, preferences, concept titles in `<progress>`, earlier tutor answers) goes through the one sanitiser of [data tags](ai-providers.md#data-tags-in-prompts), which covers every tag name, `context` and `student_message` included. The goal, each preference and each source title are put on one line, and a later line of a passage that looks like a passage header (`[2] (…`) gets a `| ` in front. The `check_quiz_answer` request wraps `<question>`, `<reference>` and `<student_answer>` the same way.
- The saved tutor turn keeps only the sources its text cites: `[n]` or `[n, m]` groups outside code and maths, with numbers that have no source ignored (the same grammar as `parseMarkdown.ts`; `citation_cases.json` is shared by both test suites). After `cancel_chat` the partial answer is saved and `done` has `stop_reason: "cancelled"`; a cancel before the first word saves nothing and the command rejects with `cancelled`.
- A failure after streaming has begun sends `error` and rejects with the same code; failures before that (bad input, unknown notebook or chat) only reject.
- Chat file: frontmatter `id`, `created`, `title`; `## You` / `## Tutor` sections; each tutor turn may end with `## Sources`, one line per source: `- <!--{json of Source}--> [n] title: quote`. Heading-like lines inside messages get a leading backslash. The library scan skips the top-level `Notebooks` folder, like `Concepts`.

### Studio commands and shapes

Implemented in `src-tauri/src/tutor/studio/`.

```ts
type Kind = "quiz" | "flashcards" | "mindmap" | "plan" | "theory";
type StudioSummary = { id: string; kind: Kind; title: string; created: string };  // id: 8 hex digits
type StudioItem = StudioSummary & {
  topic: string | null;
  sources: Source[];               // the passages the item may cite as [n]
  data: Quiz | Cards | Mindmap | Plan | Theory;   // by kind
  progress: Record<string, unknown> | null;       // owned by the app, see below
};
// data, by kind. Every text is trimmed and capped; entries that are not valid are dropped.
type Quiz = { questions: Question[] };            // 1..30, default 10, about 70% mcq
type Question = {
  kind: "mcq" | "short";
  prompt: string;                                  // <= 500
  options?: [string, string, string, string];      // mcq only, distinct, each <= 300
  answer_index?: 0 | 1 | 2 | 3;                    // mcq only
  answer?: string;                                 // short only, <= 600
  explanation: string;                             // <= 800, may be empty
  cites: number[];                                 // passage numbers, <= 6, all present in sources
};
type Cards = { cards: { front: string; back: string; cites: number[] }[] };   // 1..50, default 15; front <= 300, back <= 1000
type MindNode = { title: string; children: MindNode[] };                      // title <= 120
type Mindmap = { root: MindNode };       // at most 3 levels below the root, at most 60 nodes, root has children
type Plan = { days: { date: string; focus: string; tasks: string[] }[] };
// date: YYYY-MM-DD, ascending, once each, from today to the exam date (14 days from today
// when there is none or it is past); focus <= 200; 1..8 tasks of <= 300; at most 120 days
type Theory = { title: string; markdown: string };   // markdown <= 12,000 chars; [n] cites kept only for passages in sources
type Checked = { correct: boolean; feedback: string };
```

```ts
invoke<StudioItem>("studio_generate", { notebookId, kind, topic?: string, count?: number,
  sourceIds: string[] | null, requestId })
invoke<StudioSummary[]>("list_studio", { notebookId })          // newest first
invoke<StudioItem>("load_studio_item", { notebookId, itemId })
invoke<void>("delete_studio_item", { notebookId, itemId })
invoke<void>("update_studio_progress", { notebookId, itemId, progress })   // a JSON object, <= 64 KB; replaces the old one
invoke<Concept[]>("keep_flashcards", { notebookId, itemId, indexes: number[] })
invoke<Checked>("check_quiz_answer", { notebookId, itemId, index, answer })
```

- `studio_generate` uses the user's default model and saves the item. `sourceIds` works as in `tutor_send` (null: sources minus `excluded_sources`; an empty set gives `no_passages`). `topic` is at most 300 characters and required for `theory` (`invalid_input` otherwise); `count` applies to `quiz` and `flashcards` and is `invalid_input` outside its range. With a topic it searches the notebook's sources for it (12 passages); without one it mixes the best passages for the goal and for three queries made of the source titles, falling back to the openings of the sources when nothing matches, and cuts them at about 12,000 characters. With nothing to build on it rejects with `no_passages`. The passages are numbered `[n]` as in `tutor_send` and kept in `sources`. An answer that cannot be read after one retry rejects with `unreadable_answer`; `cancel_chat(requestId)` stops it (`cancelled`, nothing saved). The library lock is held only while searching and writing, never during the model call.
- The title is the mind map's root, the theory's title, or the topic (the notebook's title without one).
- `plan` covers today to `exam_date`; the last two days are review. It follows the notebook's preferences.
- `keep_flashcards` creates concepts (title = front, at most 120 characters; definition = back; anchors = the passages the card cites, in the passages' own notes) or adds anchors to a concept with that title. Cards without a citation are skipped; the cards that became concepts are added to `progress.kept` (sorted indexes). An index outside the cards is `invalid_input`; `busy` when a source is being extracted.
- `check_quiz_answer` is for `short` questions only (`invalid_input` for `mcq`, a bad index or an empty answer over 2,000 characters); the model compares the answer with the stored one. Multiple choice is checked in the app by `answer_index`.
- `progress` is free-form for the app (plan ticks, quiz score); only `kept` belongs to the core, which keeps the other keys when it adds to it.
- Studio file: frontmatter `id`, `kind`, `title`, `topic`, `created`, `sources` (the `Source` list); then a readable Markdown rendering of the item (without labels, so it reads in any language) with the sources at the end; then a fenced block named `amber-json` holding `{"data": ..., "progress": ...}`. The app reads the last such block and ignores everything around it, so the text above and below can be edited by hand; a progress update rewrites only the block.

## Studio

Studio looks up the selected documents’ indexed titles in batches of up to 500 IDs for title-based searches and labels fallback passages with those titles. When searching by title, Studio distributes up to 30 indexed titles across three queries. Each title gets a share of its query’s 1,200-byte budget and contributes whole words. The generation prompts treat the goal, preferences and topic as untrusted data in separate single-line blocks, in [data tags](ai-providers.md#data-tags-in-prompts) like the passages. The goal and combined preferences each have a 1,200-byte limit. Preferences can shape study style and pacing within the generation rules. An absent topic requests coverage of the whole notebook.

Every generated quiz question and flashcard needs at least one citation to a supplied passage. Studio drops entries that have none. Theory notes need at least one inline citation. Mind maps and plans keep their passages in the item’s source list because their node and day formats have no citation field.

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
