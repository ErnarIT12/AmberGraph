# Task board

Lightweight board until GitHub Issues are used. Claim format:
`- [ ] task — owner: claude|codex|ernar — branch`
One owner per file area. Move items between sections as they progress, and tick an item when its PR is merged.

## Now
- [ ] Wire the Library UI (Import…, drop zone, list, search) to the Rust commands in `src/lib/api/library.ts`; use `start_utf16`/`end_utf16` for citations — owner: claude —

## Next
- [ ] Library core polish: the five low-severity items from Claude's review on #4 — owner: codex — codex/library-polish
  1. Exclude a UTF-8 BOM from UTF-16 offsets (or document it).
  2. Return the skipped-notes list from automatic rebuilds too (import, corrupt cache), not only from `rebuild_index`.
  3. Narrow the `Unknown` → `CorruptIndex` mapping.
  4. On a duplicate id outside `Sources/`, prefer the original over the copy, not the first path in sort order.
  5. An unreadable vault root must not record `""` as a skipped path.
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
