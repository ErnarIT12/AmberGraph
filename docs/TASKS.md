# Task board

Lightweight board until GitHub Issues are used. Claim format:
`- [ ] task — owner: claude|codex|ernar — branch`
One owner per file area. Move items between sections as they progress, and tick an item when its PR is merged.

## Now
- [ ] Library core polish (taken over from Codex, whose limit ran out) — owner: claude — claude/elegant-wright-r80rdz
  1. Exclude a UTF-8 BOM from UTF-16 offsets.
  2. Persist skipped notes with their reason (index-v2) and add `list_skipped`.
  3. Narrow the `Unknown` → `CorruptIndex` mapping.
  4. On a duplicate id outside `Sources/`, prefer the original over the copy.
  5. An unreadable vault root returns `permission_denied` instead of recording `""` as a skipped path.
  6. Add `read_note(document_id)` for citations.
- [ ] Wire the Library UI (file dialog, drag & drop, list, search, open note at a citation, skipped-notes banner, vault folder) to the Rust commands in `src/lib/api/library.ts` — owner: claude — next PR after the polish

## Next
- [ ] Native window material (macOS vibrancy, Windows Mica) in the Tauri shell — owner: claude —
- [ ] Provider settings + OS keychain — owner: — —
- [ ] Learning session state machine (Recall → Explain → Connect → Retain) — owner: — —

## Later
- [ ] Memory graph view on real data
- [ ] Exam packs (ЕНТ/ЕГЭ/IELTS)
- [ ] Sync
- [ ] Mobile

## Done
- [x] Repository tidy-up: docs layout, README, CI runs once per change and lints tests — claude (#5)
- [x] Library core review fixes (skip bad notes, lazy Documents dir, corrupt index rebuild, UTF-16 offsets, safe vault scope) — codex (#4)
- [x] Full UI/UX redesign, macOS-native — claude (#3)
- [x] Library core: vault, MD/TXT/PDF import, SQLite/FTS5 index and search — codex (#2)
- [x] FSRS-6 scheduler in the Rust core — codex (#1)
- [x] Research and reference analysis — claude
- [x] App skeleton, tests and CI — claude
