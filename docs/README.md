# Amber docs

| File | Purpose |
|---|---|
| [design-system.md](design-system.md) | Design tokens, components, accessibility rules. Read before any UI work. |
| [architecture/library-core.md](architecture/library-core.md) | Vault, document import, SQLite FTS5 search. |
| [architecture/rag-eval.md](architecture/rag-eval.md) | Retrieval quality on Russian and Kazakh ENT-like material: gold set, how to run it, baseline. |
| [architecture/ai-providers.md](architecture/ai-providers.md) | Model providers, key storage, streaming chat commands. |
| [architecture/concepts.md](architecture/concepts.md) | Concept files, extraction with the default model, review before saving. |
| [architecture/learning-session.md](architecture/learning-session.md) | The Recall → Explain → Connect → Retain session, queue, AI check and ratings. |
| [architecture/notebooks.md](architecture/notebooks.md) | Notebooks, tutor and studio. |
| [architecture/ent-tests.md](architecture/ent-tests.md) | ENT practice tests: format, item model, generation, exam runner (design, Phase 4). |
| [architecture/review-journal.md](architecture/review-journal.md) | How review history is stored on disk. |
| [release.md](release.md) | Cutting a release, unsigned-build warnings, signing later. |
| [screenshots/](screenshots/) | README screenshots in EN, RU and KZ. Regenerate with `pnpm screenshots` (needs Node 22.18+, built-in TypeScript stripping; set `SCREENSHOT_CHANNEL=chrome` or `msedge` to use an installed browser). |

Rules for agents and contributors live in [../AGENTS.md](../AGENTS.md).
