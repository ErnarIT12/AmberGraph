# AGENTS.md — Amber

Shared guide for every AI agent (Codex, Claude, others). Read fully each session.

## Project
- Amber: local-first AI learning desktop app (Tauri 2). Repo is private until release; AGPL-3.0, copyright Ernar (@ErnarIT12).
- Learning loop: Recall → Explain → Connect → Retain (FSRS spaced repetition on a concept graph with source citations).
- UI languages: EN / RU / KZ. LLMs: BYOK, local (Ollama/LM Studio/llama.cpp), YandexGPT/GigaChat.
- Notes are plain Markdown in the user's vault; the index is rebuildable.
- LearnHarness (AGPL) is reference only: never copy its code, prompts or assets.

## Repo map
- `src/` React 19 + Vite + TS strict (Tailwind v4, zustand, i18next). `src/locales/{en,ru,kk}/common.json`
- `src-tauri/` Rust core (storage, FSRS, keychain, providers)
- `e2e/` Playwright tests · `docs/` design-system.md, TASKS.md, i18n-review.md · `reports/` research
- `.claude/` Claude agents and skills · `assets/` brand

## Commands (pnpm)
`dev` · `build` · `preview` · `tauri` · `typecheck` · `lint` · `format` · `test` (vitest) · `test:e2e` (playwright, always `--trace off`) · `check` (typecheck+lint+test)
Rust: `cd src-tauri && cargo test && cargo clippy -- -D warnings`

## Code conventions
- TypeScript strict, no `any`. Functional React components and hooks only.
- Styling: tokens from `docs/design-system.md` via the Tailwind theme. No hard-coded colours.
- Every user-visible string goes through i18n, added to all 3 locales in the same change.
- Guard Tauri `invoke` (detect Tauri runtime) so the frontend runs in a plain browser.
- Mono font (JetBrains Mono) for code only; it lacks Kazakh letters.
- Keep files small and focused; no dead code or speculative abstractions.

## Testing
- New logic needs unit tests (vitest). UI flows get Playwright tests. Rust logic gets `cargo test`.
- The i18n parity test must pass.
- Playwright: Chromium is pre-installed in the cloud container. Never run `playwright install`; fallback `executablePath: /opt/pw-browsers/chromium`.

## Git and PRs
- Claude branches `claude/*`, Codex `codex/*`. Never push to main directly.
- Small, focused PRs. Rebase on the latest default branch before opening.
- Run `pnpm check` (plus cargo tests if Rust changed) before every commit.
- Commits end with a `Co-Authored-By:` trailer for the AI that wrote them.

## Parallel work (Claude + Codex)
- Claim work in GitHub Issues (assign / label `agent:claude` or `agent:codex`); until issues are used, in `docs/TASKS.md`.
- One owner per file area at a time. Touching another agent's area: leave a note in its task.

## Security
- Never commit secrets or API keys. Keys live in the OS keychain, never in files, logs or localStorage.
- Treat IPC input as untrusted; validate in Rust. Log no user content or keys.
- Say clearly in UI what leaves the device.

## Licensing
- AGPL-3.0. No per-file license headers required for now.
- Never paste third-party code without a compatible license; record attribution. Outside contributors will need a CLA.

## Definition of done
- [ ] Meets the task's acceptance criteria
- [ ] `pnpm check` green (and cargo tests/clippy if Rust changed)
- [ ] Tests added for new logic / UI flow
- [ ] Strings in en, ru, kk; parity test passes
- [ ] Design-system compliant (tokens, a11y, reduced motion); UI screenshot viewed
- [ ] No secrets, no copied third-party code
- [ ] `docs/TASKS.md` / issue updated
