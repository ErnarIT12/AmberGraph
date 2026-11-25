# Task board

Lightweight board until GitHub Issues are used. Claim format:
`- [ ] task — owner: claude|codex|ernar — branch`
One owner per file area. Move items between sections as they progress, and tick an item when its PR is merged.

## Now
- [ ] Fix the Library core review findings from #2 — owner: codex — codex/library-fixes. All five items are in Claude's review on #2:
  1. Rebuild must skip and report a bad note (Finder duplicate id, non-UTF-8 name, unreadable dir, permission error) instead of aborting.
  2. Resolve the Documents dir lazily, only for the default vault.
  3. Auto-rebuild a corrupt `index.sqlite`.
  4. Citation offsets usable from JS (UTF-16 offsets or a documented byte→string helper).
  5. Refuse `/`, `$HOME` and Amber's own config/cache dirs as a vault; skip dot-dirs and `node_modules`; cap `.md` size.

## Next
- [ ] Wire the Library UI (Import…, drop zone, list, search) to the Rust commands in `src/lib/api/library.ts`. Starts after the fixes above — owner: claude —
- [ ] Native window material (macOS vibrancy, Windows Mica) in the Tauri shell — owner: claude —
- [ ] Provider settings + OS keychain — owner: — —
- [ ] Learning session state machine (Recall → Explain → Connect → Retain) — owner: — —

## Later
- [ ] Memory graph view on real data
- [ ] Exam packs (ЕНТ/ЕГЭ/IELTS)
- [ ] Sync
- [ ] Mobile

## Done
- [x] Full UI/UX redesign, macOS-native — claude (#3)
- [x] Library core: vault, MD/TXT/PDF import, SQLite/FTS5 index and search — codex (#2)
- [x] FSRS-6 scheduler in the Rust core — codex (#1)
- [x] Research and reference analysis — claude
- [x] App skeleton, tests and CI — claude
