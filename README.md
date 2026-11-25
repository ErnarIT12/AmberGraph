# Amber

**Learn it once. Keep it.** · **Учись один раз — помни всегда.** · **Бір рет үйрен — мәңгі есте сақта.**

Amber is a local-first AI learning app for the desktop. It turns your own materials (notes, textbooks, lectures, exam syllabi) into a knowledge graph. Every concept in the graph links back to the passage it came from and has its own review schedule. You can always see what you know, what is starting to fade and what to review next.

> **Status:** research and design phase. No app code yet. See the [reference analysis](reports/Анализ%20референсов%20для%20Amber.md).

## Learning method: Recall → Explain → Connect → Retain

| Step | RU | KZ | What happens |
|---|---|---|---|
| Recall | Вспомни | Еске түсір | You try first. "I don't know" carries no penalty. |
| Explain | Объясни | Түсіндір | You explain in your own words. The AI checks it against a hidden reference answer taken from your source and hints step by step. |
| Connect | Свяжи | Байланыстыр | You link the concept to its neighbours in the graph. |
| Retain | Закрепи | Бекіт | FSRS schedules the review. New topics unlock once their prerequisites stick. |

The Kazakh step names are drafts and still need a native speaker's review.

## Principles

- **Your files, your device.** Notes are stored as plain Markdown. The index can be rebuilt from them at any time.
- **Bring your own AI.** Use your own API keys for OpenAI, Anthropic, Gemini, OpenRouter, YandexGPT or GigaChat, or run models locally with Ollama, LM Studio or llama.cpp. Keys are kept in the OS keychain.
- **Works offline.** Reviews, the graph and quizzes work without any AI model.
- **Trilingual from day one:** English, Russian and Kazakh.

## Planned stack

Tauri 2, React 19, Vite, TypeScript, Tailwind and shadcn/ui, with a Rust core. Data lives in SQLite with FTS5 full-text search and sqlite-vec vector search. Reviews are scheduled with FSRS, and the interface is translated with i18next.

## References

Amber's product ideas draw on [LearnHarness](https://github.com/amosblomqvist/learnharness), [Obsidian](https://obsidian.md) and NotebookLM (now Gemini Notebook). **No code, prompts or assets are copied from these projects.** LearnHarness is AGPL-3.0, and anything in Amber that resembles it has to be written from scratch.

## License

Copyright (C) 2026 Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) and the Amber contributors. See [CONTRIBUTORS.md](CONTRIBUTORS.md).

Amber is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, version 3 or (at your option) any later version. See [LICENSE](LICENSE).

The copyright holder keeps the right to offer Amber under other licenses, for example commercial ones. Outside contributions will require a Contributor License Agreement (CLA) for that reason.
