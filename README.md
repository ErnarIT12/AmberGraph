<div align="center">

<img src="assets/brand/amber-icon-1024.png" alt="Amber logo" width="96" height="96">

# Amber

**Learn it once. Keep it.**

A local-first study notebook: your materials, an AI tutor that cites them, and spaced repetition that keeps what you learned.

English · [Русский](README.ru.md) · [Қазақша](README.kk.md)

[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)
![Platforms](https://img.shields.io/badge/platforms-Windows%20%7C%20macOS%20%7C%20Linux-lightgrey)
![Status: pre-alpha](https://img.shields.io/badge/status-pre--alpha-orange)
![Built with Tauri 2](https://img.shields.io/badge/built%20with-Tauri%202-24C8DB)

<img src="docs/screenshots/graph-dark-en.png" alt="Memory graph coloured by memory strength" width="880">

</div>

<table>
  <tr>
    <td><img src="docs/screenshots/concepts-review-light-ru.png" alt="Reviewing concepts next to the source"></td>
    <td><img src="docs/screenshots/session-retain-dark-en.png" alt="Learning session, Retain step"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/today-demo-dark-en.png" alt="Today screen"></td>
    <td><img src="docs/screenshots/settings-ai-light-en.png" alt="Settings, AI models"></td>
  </tr>
</table>

## What Amber does

- **Library.** Import Markdown, TXT, PDF, Word (.docx) and PowerPoint (.pptx) files by dialog or drag and drop, or add a web link. Full-text search works in English, Russian and Kazakh.
- **Concepts with verified quotes.** The model suggests concepts from a source. Each comes with a verbatim quote that Amber finds in the text. You review them next to the source, and confirmed concepts become Markdown files linked for Obsidian.
- **Memory graph.** A learning path from foundations to advanced concepts, coloured by memory strength. Click a concept to open its source passage.
- **Learning sessions.** Recall, Explain, Connect, Retain. The model checks your explanation against your own source and hints without giving the answer away. FSRS schedules every concept.
- **Your own model.** Use API keys (OpenAI, Anthropic, Google Gemini, xAI Grok, DeepSeek, OpenRouter) or run locally with Ollama or LM Studio. Without a model, sessions still work as self-check.
- **EN, RU, KZ.** The whole interface, light and dark.
- **Private by design.** See [Privacy](#privacy).

### Coming next

- Notebooks: one per subject, with a tutor chat that cites your sources.
- Studio: quiz, flashcards, mind map and study plan generated from a notebook.

Roadmap and open work: [GitHub Issues](https://github.com/ErnarIT12/AmberGraph/issues).

## How learning works

| Step    | RU      | KZ          | What happens                                                                                                              |
| ------- | ------- | ----------- | ------------------------------------------------------------------------------------------------------------------------- |
| Recall  | Вспомни | Еске түсір  | You try first. "I don't know" carries no penalty.                                                                         |
| Explain | Объясни | Түсіндір    | You explain in your own words. The AI checks it against a hidden reference answer from your source and hints step by step. |
| Connect | Свяжи   | Байланыстыр | You link the concept to its neighbours in the graph.                                                                      |
| Retain  | Закрепи | Бекіт       | FSRS schedules the review. New topics unlock once their prerequisites stick.                                              |

## Privacy

- Your notes stay plain Markdown files on your device. The search index can be rebuilt at any time.
- API keys are stored in the OS keychain, never in files.
- Only the passages needed for an answer go to the model you choose. With a local model, nothing leaves your device.

## Get started

There are no installers yet; run Amber from source.

Prerequisites:

- Node 22+
- pnpm: `npm install -g pnpm`
- [Rust](https://www.rust-lang.org/tools/install)
- [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/) (on Windows this includes the Microsoft C++ Build Tools)

Clone the repository:

```bash
git clone https://github.com/ErnarIT12/AmberGraph.git
cd AmberGraph
```

Install dependencies:

```bash
pnpm install
```

Run the desktop app:

```bash
pnpm tauri dev
```

Then add a model in **Settings › AI models** (a free Gemini key works).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright (C) 2026 Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) and the Amber contributors. See [CONTRIBUTORS.md](CONTRIBUTORS.md).

Amber is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, version 3 or (at your option) any later version. See [LICENSE](LICENSE).

The copyright holder keeps the right to offer Amber under other licenses, for example commercial ones. Outside contributions will require a Contributor License Agreement (CLA) for that reason.

Made by Ernar and Claude. Amber's ideas draw on [LearnHarness](https://github.com/amosblomqvist/learnharness), [Obsidian](https://obsidian.md) and NotebookLM. No code, prompts or assets are copied from them.
