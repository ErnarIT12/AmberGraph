# Contributing to Amber

Thanks for helping. AI coding agents: see [AGENTS.md](AGENTS.md).

## Set up

Prerequisites: Node 22+, pnpm 10, Rust 1.96+ and the [Tauri 2 system dependencies](https://tauri.app/start/prerequisites/).

```bash
pnpm install
pnpm tauri dev   # desktop app
pnpm dev         # UI in a browser only (add ?demo=1 for demo data)
```

## Before opening a PR

```bash
pnpm check                     # typecheck, lint, unit tests
pnpm test:e2e --trace off      # end-to-end tests
cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings
```

## Guidelines

- Open a PR into `main` from a topic branch. Keep PRs small and focused; fill in the PR template.
- Every user-visible string goes into all three locales (`src/locales/{en,ru,kk}/common.json`) in the same change. The i18n parity test must pass. Flag Kazakh strings you are unsure about in the PR.
- UI work follows the [design system](docs/design-system.md). UI PRs include screenshots in light and dark themes and in EN, RU and KZ.
- New logic needs tests.
- Never commit secrets or API keys.
- Architecture notes are in [docs/README.md](docs/README.md).

## License and CLA

Amber is licensed under [AGPL-3.0](LICENSE). The maintainer keeps the right to also offer Amber under other licenses, so outside contributors will need to agree to a Contributor License Agreement (CLA) before their first pull request is merged. The CLA text will be added before outside contributions are accepted. See [CONTRIBUTORS.md](CONTRIBUTORS.md).
