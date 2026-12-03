<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/amber-icon-dark.svg">
  <img src="assets/brand/amber-icon-light.svg" alt="Amber logo" width="112" height="112">
</picture>

# Amber

**Learn it once. Keep it.**

An AI tutor that answers from your own textbooks, shows the exact passage,<br>
and brings everything back before you forget it. On your computer, in English, Russian and Kazakh.

[Features](#features) · [How it works](#how-it-works) · [Quick start](#quick-start) · [Privacy](#privacy) · [Roadmap](#roadmap)

**English** · [Русский](README.ru.md) · [Қазақша](README.kk.md)

[![CI](https://github.com/ErnarIT12/AmberGraph/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ErnarIT12/AmberGraph/actions/workflows/ci.yml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-EAB308)](LICENSE)
![Platforms: Windows, macOS, Linux](https://img.shields.io/badge/Windows%20%7C%20macOS%20%7C%20Linux-3f3f46)
[![Tauri 2](https://img.shields.io/badge/Tauri%202-24C8DB?logo=tauri&logoColor=white)](https://tauri.app)
![Rust](https://img.shields.io/badge/Rust-B7410E?logo=rust&logoColor=white)
![React 19](https://img.shields.io/badge/React%2019-20232A?logo=react&logoColor=61DAFB)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/hero-dark-en.png">
  <img src="docs/screenshots/hero-light-en.png" alt="An algebra notebook: the tutor solves a step with numbered citations and asks the student for the next one" width="920">
</picture>

</div>

> [!NOTE]
> Amber is in early development (pre-alpha). There are no installers yet: [run it from source](#quick-start).

## Why Amber

- **Answers you can check.** The tutor cites your sources. Click a number and the book opens at that passage.
- **You do the thinking.** It asks, hints and checks your explanation instead of handing you the solution.
- **It stays with you.** Every concept gets its own review date from [FSRS](https://github.com/open-spaced-repetition), a modern spaced repetition algorithm.
- **It is yours.** Notes are plain Markdown files on your disk. Use your own API key or a model that runs on your computer.

## Features

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/quiz-en.png" alt="A quiz question with the right answer, an explanation and its source">
      <h3>Quizzes with sources</h3>
      Questions come from your own materials, and each explanation links to the passage behind it. Flashcards and theory notes work the same way.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/explain-en.png" alt="A review session: the explanation is partly right, with what is missing and a hint">
      <h3>Explain it in your own words</h3>
      Amber compares your explanation with your source, names what is missing and gives a hint, not the answer.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/graph-en.png" alt="The memory graph, coloured by how well each concept is remembered">
      <h3>A map of what you know</h3>
      Concepts link from the basics to the hard parts. Turn on colour by memory: bright yellow is solid, dark yellow is fading, grey is almost gone.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/plan-en.png" alt="A study plan with today's tasks highlighted">
      <h3>A plan up to the exam</h3>
      Set the exam date and get a day-by-day plan. Ask the tutor about today's topic with one click.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/mindmap-en.png" alt="A mind map of calculus">
      <h3>Mind maps</h3>
      See how a chapter fits together, fold the branches you know and walk the rest with the arrow keys.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/models-en.png" alt="Settings: cloud providers with an API key and local models">
      <h3>Your choice of model</h3>
      Six cloud providers with your own key, or a local model. Without a model, review sessions work as a self-check.
    </td>
  </tr>
</table>

| | |
|---|---|
| **Import** | PDF, EPUB, Word (.docx), PowerPoint (.pptx), OpenDocument (.odt, .odp), RTF, Excel (.xlsx), CSV, HTML, Markdown, TXT, TeX and code files; web pages and YouTube transcripts. Scanned books without a text layer are not supported yet. |
| **Cloud models** | OpenAI, Anthropic, Google Gemini, xAI Grok, DeepSeek, OpenRouter |
| **Local models** | Ollama, LM Studio |
| **Formulas** | LaTeX, tables and code in the chat, theory and notebook notes; formulas in quizzes and flashcards |
| **Languages** | The whole interface in English, Russian and Kazakh, in light and dark themes |

### Built for the ENT

Amber is being built for students in Kazakhstan who prepare for the ENT (ЕНТ, ҰБТ), the national university entrance exam.

- **Ready in the core:** subjects, task types and points of the 2026 format, the official topic lists, questions written only from your textbooks and solved a second time without the key, a timed test with pause and autosave.
- **In progress:** the test and results screens ([#68](https://github.com/ErnarIT12/AmberGraph/issues/68), [#69](https://github.com/ErnarIT12/AmberGraph/issues/69)).

Amber is an independent project. It is not affiliated with the National Testing Centre and contains no official test questions.

## How it works

```mermaid
flowchart LR
  files["Your textbooks, notes and<br/>web pages as Markdown"] --> words["Search by words<br/>SQLite FTS5"]
  files --> meaning["Search by meaning<br/>e5, on your device"]
  words --> best["Best passages"]
  meaning --> best
  best --> answer["Your model answers<br/>and cites them"]
  answer --> review["Concepts and<br/>FSRS reviews"]
  classDef amber fill:#FACC15,stroke:#B45309,color:#18181B
  class best,answer amber
```

### The learning loop

| Step | What happens |
|---|---|
| **1.&nbsp;Recall** | You try first. "I don't know" opens the source, without a penalty. |
| **2.&nbsp;Explain** | You explain it in your own words. The model checks it against your source and hints step by step. |
| **3.&nbsp;Connect** | A quick question from the graph: what does this concept build on, or what builds on it? |
| **4.&nbsp;Retain** | FSRS picks the next review. New topics open once their basics are solid. |

### Search, measured

Russian and Kazakh words change their endings, and textbooks mix both languages. Amber handles this word by word, and every change to search is tested on the same questions. How often the answering passage is among the first five:

| Questions | By words | By words and meaning |
|---|:-:|:-:|
| 25 in Russian | 84% | **100%** |
| 25 in Kazakh | 100% | **100%** |

This is a small set written for Amber (233 short passages), not a public benchmark. Data, method and weak spots: [rag-eval.md](docs/architecture/rag-eval.md).

## Privacy

- Notes, chats and test results are files on your computer. The search index can be rebuilt from your notes at any time.
- API keys are kept in the system keychain, never in files.
- A chat sends the provider you chose the passages it needs, the conversation, and your goal and progress. Finding concepts sends the whole source, after you confirm it. The screen names the provider. With a local model all of this stays on your device.
- Search by meaning runs on your computer. It is off until you download its model (488 MB).

Found a vulnerability? See [SECURITY.md](SECURITY.md).

## Quick start

You need [Node 22+](https://nodejs.org), pnpm (`npm install -g pnpm`), [Rust 1.96+](https://www.rust-lang.org/tools/install) and the [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/) (on Windows this includes the Microsoft C++ Build Tools).

```bash
git clone https://github.com/ErnarIT12/AmberGraph.git
cd AmberGraph
pnpm install
pnpm tauri dev
```

Then:

1. Open **Settings › AI models** and add a key (Google Gemini has a free tier) or connect Ollama.
2. Create a notebook for a subject and add your textbook.
3. Ask a question, or make a quiz in Studio.

<details>
<summary><b>Development</b></summary>

```bash
pnpm dev          # the interface in a browser; add ?demo=1 for sample data
pnpm check        # types, lint, unit tests
pnpm test:e2e     # Playwright
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

| Folder | Contents |
|---|---|
| `src/` | Interface: React 19, TypeScript, Tailwind CSS 4 |
| `src-tauri/` | Core in Rust: import, search, models, reviews, ENT tests |
| `e2e/` | Browser tests |
| `docs/` | [Architecture notes](docs/README.md) and the [design system](docs/design-system.md) |

</details>

## Roadmap

- [x] Notebooks with a tutor that cites sources, Studio, memory graph, reviews
- [x] Search by words and meaning in Russian and Kazakh
- [x] ENT core: format, topics, question generation, timed tests
- [ ] ENT test and results screens, mistakes turned into reviews
- [ ] Page numbers in citations, official textbooks in one click
- [ ] Scanned textbooks
- [ ] Weak topics per subject, then the full five-subject mock exam
- [ ] YandexGPT, GigaChat, llama.cpp
- [ ] Signed installers for Windows and macOS

Details and progress: [the ENT roadmap](https://github.com/ErnarIT12/AmberGraph/issues/44) and [all issues](https://github.com/ErnarIT12/AmberGraph/issues).

## Contributing

Bug reports and ideas are welcome in [Issues](https://github.com/ErnarIT12/AmberGraph/issues). Corrections of Kazakh texts help a lot. Before writing code, read [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0](LICENSE) or later. Copyright (C) 2026 Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) and the [contributors](CONTRIBUTORS.md).

The copyright holder keeps the right to offer Amber under other licenses, for example commercial ones. Outside contributions will require a Contributor License Agreement (CLA) for that reason.

<div align="center">
<br>
Made by Ernar and Claude. Amber's ideas draw on <a href="https://obsidian.md">Obsidian</a>; no third-party code, prompts or assets are copied.
</div>
