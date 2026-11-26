# Contributing to Amber

Thanks for helping. Read [AGENTS.md](AGENTS.md) first: it holds the conventions for humans and AI agents alike.

## Set up

Prerequisites: Node 22+, pnpm 10, Rust 1.96+ and the [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/).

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

## Checks

Typecheck, lint and unit tests:

```bash
pnpm check
```

End-to-end tests (always without traces):

```bash
pnpm test:e2e --trace off
```

Rust tests and lints:

```bash
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

## Project structure

```text
src/          React app (screens, components, store, i18n, locales)
src-tauri/    Rust core (library, concepts, AI providers, scheduler)
e2e/          Playwright tests
docs/         Task board, design system, architecture (see docs/README.md)
public/       Static app assets
assets/       Brand assets
.claude/      Claude agents and skills
```

Stack: Tauri 2 with a Rust core, React 19, Vite, TypeScript (strict), Tailwind v4, zustand, i18next, SQLite with FTS5, Vitest and Playwright.

## How we work

- Ernar ([@ErnarIT12](https://github.com/ErnarIT12)) is the product owner and merges PRs. Claude leads and reviews. Codex implements.
- Every change goes through a PR into `main`, one task per branch. Tasks are on [docs/TASKS.md](docs/TASKS.md).
- UI work follows [docs/design-system.md](docs/design-system.md). UI PRs include screenshots in light and dark themes and in EN, RU and KZ.
- Every user-visible string goes into all three locales (EN, RU, KZ) in the same change. The i18n parity test must pass.
- New logic needs tests. Run the checks above before opening a PR.
- Never commit secrets or API keys.

## License and CLA

Amber is licensed under [AGPL-3.0](LICENSE). Ernar keeps the right to also offer Amber under other licenses, so outside contributors will be asked to sign a Contributor License Agreement (CLA) before their first pull request is merged. The CLA text will be added before outside contributions are accepted. See [CONTRIBUTORS.md](CONTRIBUTORS.md).
