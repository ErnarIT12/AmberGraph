# Amber

**Learn it once. Keep it.**
**Учись один раз — помни всегда.**
**Бір рет үйрен — мәңгі есте сақта.**

Amber is a local-first AI learning desktop app. It turns your own materials (notes, textbooks, lectures) into a concept graph. Every concept links back to its source passage and has its own spaced-repetition schedule, so you can see what you know and what to review next.

## Status: pre-alpha

- Done: macOS-native UI shell (Today, Library, Review, Graph, Settings; EN/RU/KZ; light/dark).
- Done: FSRS-6 review scheduler (Rust).
- Done: Library (vault, MD/TXT/PDF import by dialog or drag & drop, SQLite FTS5 search with RU/KZ support, note reader with citation highlight).
- Done: AI models by API key (OpenAI, Anthropic, Google Gemini, xAI Grok, DeepSeek, OpenRouter) and on-device (Ollama, LM Studio); keys stay in the OS keychain.
- Done: concept extraction. The default model suggests concepts from a source, each with a verbatim quote that Amber finds in the text; you review them next to the source, and confirmed concepts become Markdown files in the vault with Obsidian links between them.
- Done: memory graph on real concepts: a learning path from foundations to advanced concepts, coloured by FSRS memory strength, with a panel that opens the source passage and an accessible list view.
- Done: learning sessions (Recall → Explain → Connect → Retain): the default model checks your explanation against your own source and hints without giving the answer away; a self-check works without AI; FSRS schedules each concept, and new concepts unlock once their prerequisites stick.
- Next: see [docs/TASKS.md](docs/TASKS.md).

## Screenshots

![Today, light, Russian](docs/screenshots/today-light-ru.png)
![Today with demo data, dark, English](docs/screenshots/today-demo-dark-en.png)
![Settings, dark, Kazakh](docs/screenshots/settings-general-dark-kk.png)

## How it works: Recall → Explain → Connect → Retain

| Step | RU | KZ | What happens |
|---|---|---|---|
| Recall | Вспомни | Еске түсір | You try first. "I don't know" carries no penalty. |
| Explain | Объясни | Түсіндір | You explain in your own words. The AI checks it against a hidden reference answer taken from your source and hints step by step. |
| Connect | Свяжи | Байланыстыр | You link the concept to its neighbours in the graph. |
| Retain | Закрепи | Бекіт | FSRS schedules the review. New topics unlock once their prerequisites stick. |

The Kazakh step names are drafts and still need a native speaker's review.

Principles: your notes stay plain Markdown on your device; bring your own AI (own API keys, or local Ollama / LM Studio / llama.cpp; keys live in the OS keychain); reviews work offline.

## Tech stack

- Tauri 2 with a Rust core (storage, FSRS, keychain)
- React 19, Vite, TypeScript (strict), Tailwind v4, zustand, i18next
- SQLite with FTS5 (vector search planned)
- Vitest and Playwright for tests

## Getting started

Prerequisites: Node 22+, pnpm 10, Rust 1.96+ and the [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/).

Install dependencies:

```bash
pnpm install
```

Run the desktop app:

```bash
pnpm tauri dev
```

Run the UI in a browser only (add `?demo=1` to the URL for demo data):

```bash
pnpm dev
```

Typecheck, lint and unit tests:

```bash
pnpm check
```

End-to-end tests:

```bash
pnpm test:e2e
```

Rust tests:

```bash
cd src-tauri && cargo test
```

## Project structure

```text
src/          React app (screens, components, store, i18n, locales)
src-tauri/    Rust core (library, concepts, AI providers, scheduler)
e2e/          Playwright tests
docs/         Task board, design system, architecture, research (see docs/README.md)
public/       Static app assets
assets/       Brand assets
.claude/      Claude agents and skills
```

## How we work

Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) is the product owner and merges PRs. Claude is the lead and reviewer. Codex is the implementer. Every change goes through a PR into `main`. See [AGENTS.md](AGENTS.md) and [docs/TASKS.md](docs/TASKS.md).

Amber's ideas draw on [LearnHarness](https://github.com/amosblomqvist/learnharness), [Obsidian](https://obsidian.md) and NotebookLM. No code, prompts or assets are copied from them; see [docs/research](docs/research/reference-analysis.md).

## License

Copyright (C) 2026 Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) and the Amber contributors. See [CONTRIBUTORS.md](CONTRIBUTORS.md).

Amber is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, version 3 or (at your option) any later version. See [LICENSE](LICENSE).

The copyright holder keeps the right to offer Amber under other licenses, for example commercial ones. Outside contributions will require a Contributor License Agreement (CLA) for that reason.
