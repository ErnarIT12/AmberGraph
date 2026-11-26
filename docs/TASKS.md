# Task board

Lightweight board until GitHub Issues are used. Claim format:
`- [ ] task — owner: claude|codex|ernar — branch`
One owner per file area. Move items between sections as they progress, and tick an item when its PR is merged.

## Now

## Next
- [ ] Library follow-ups: FTS snippets get an ellipsis (`…`) when a match starts mid-sentence (Rust `snippet()`); Markdown rendering in the note reader; the reader as its own route — owner: claude —
- [ ] Native window material (macOS vibrancy, Windows Mica) in the Tauri shell — owner: claude —

## Later
- [ ] Manual concepts from a text selection (works without AI)
- [ ] Exam packs (ЕНТ/ЕГЭ/IELTS)
- [ ] Sync
- [ ] Mobile

## Done
- [x] More formats: Word (.docx), PowerPoint (.pptx) and web links become library sources (Add link in Library and notebook sources) — claude (#18)
- [x] Studio: quiz, flashcards (kept cards join reviews), mind map, study plan, theory notes from a notebook's sources — claude (#17)
- [x] Notebooks and the AI tutor chat: sources per subject, answers grounded in them with [n] citations, chats saved as Markdown, learned study preferences — claude (#14)
- [x] Hybrid search: local multilingual embeddings (e5-small, candle) fused with FTS5 — claude (#14)
- [x] Learning sessions (Recall → Explain → Connect → Retain): AI check against the source with a hint ladder, self-check without AI, connect questions from the graph, FSRS ratings with intervals, Today and the due badge on real data — claude (#11)
- [x] Memory graph on real concepts: learning-path layout, FSRS colours, detail panel with Open passage, list view — claude (#10)
- [x] Vendored skills: impeccable (trimmed, no engine), ui-ux-pro-max, ponytail — claude (#9)
- [x] Concept extraction: suggestions from the default model with verified quotes, review next to the source, concepts as Markdown files with Obsidian links — claude (#8)
- [x] AI providers by API key: OpenAI, Anthropic, Google Gemini (free tier hint), xAI, DeepSeek, OpenRouter, Ollama, LM Studio; keys in the OS keychain; live model lists; streaming "Try it". Subscriptions decided against for policy reasons (see docs/architecture/ai-providers.md) — claude (#7)
- [x] Library UI wired to the Rust core: file dialog, drag & drop, document list, search with highlighted snippets, note reader with citation highlight, skipped-files banner, library folder in Settings — claude (#6)
- [x] Library core polish: BOM-safe offsets, persisted skipped notes (`list_skipped`), narrower corrupt-index detection, original wins over a copy, `read_note` for citations — claude (#6), taken over from Codex
- [x] Repository tidy-up: docs layout, README, CI runs once per change and lints tests — claude (#5)
- [x] Library core review fixes (skip bad notes, lazy Documents dir, corrupt index rebuild, UTF-16 offsets, safe vault scope) — codex (#4)
- [x] Full UI/UX redesign, macOS-native — claude (#3)
- [x] Library core: vault, MD/TXT/PDF import, SQLite/FTS5 index and search — codex (#2)
- [x] FSRS-6 scheduler in the Rust core — codex (#1)
- [x] Research and reference analysis — claude
- [x] App skeleton, tests and CI — claude
