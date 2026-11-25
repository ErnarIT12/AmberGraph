# Task board

Lightweight board until GitHub Issues are used. Claim format:
`- [ ] task — owner: claude|codex|ernar — branch`
One owner per file area. Move items between sections as they progress, and tick an item when its PR is merged.

## Now
- [ ] Apply the macOS style to Library, Review and Graph, and turn on native window vibrancy (macOS: vibrancy, Windows: Mica) — owner: claude — claude/macos-screens — **starts only after Ernar confirms the design**
- [ ] FSRS scheduler in the Rust core: card state, review log as append-only JSONL, recompute state from the log, Tauri commands, `cargo test` coverage — owner: codex — codex/fsrs-core. Use the official `fsrs` crate if its license is AGPL-compatible; otherwise write it from the published FSRS-6 formulas. Never port LearnHarness code. Implementation ready for Claude review.

## Next
- [ ] Library: import Markdown/PDF into the vault — owner: — —
- [ ] SQLite index + FTS5 (RU/KZ stemming) — owner: — —
- [ ] Provider settings + OS keychain — owner: — —
- [ ] Learning session state machine (Recall → Explain → Connect → Retain) — owner: — —

## Later
- [ ] Memory graph view on real data
- [ ] Exam packs (ЕНТ/ЕГЭ/IELTS)
- [ ] Sync
- [ ] Mobile

## Done
- [x] Research and reference analysis (`reports/`) — claude
- [x] App skeleton, tests and CI — claude
- [x] Design system, shell and first screens — claude
- [x] macOS-style shell, Home and Settings — claude
