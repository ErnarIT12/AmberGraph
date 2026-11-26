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
- `e2e/` Playwright tests · `public/` static app assets (icon)
- `docs/` index in `docs/README.md`: `TASKS.md`, `design-system.md`, `i18n-review.md`, `architecture/` (library core, review journal), `screenshots/`
- `.claude/` Claude agents and skills (own `amber-*` skills, plus vendored third-party skills listed in `.claude/skills/THIRD_PARTY.md`) · `assets/` brand

## Commands (pnpm)
`dev` · `build` · `preview` · `tauri` · `typecheck` · `lint` · `format` · `test` (vitest) · `test:e2e` (playwright, always `--trace off`) · `check` (typecheck+lint+test)
Rust: `cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings`

## Code conventions
- TypeScript strict, no `any`. Functional React components and hooks only.
- Styling: tokens from `docs/design-system.md` via the Tailwind theme. No hard-coded colours.
- Every user-visible string goes through i18n, added to all 3 locales in the same change.
- Guard Tauri `invoke` (detect Tauri runtime) so the frontend runs in a plain browser.
- Mono font (JetBrains Mono) for code only; it lacks Kazakh letters.
- Keep files small and focused; no dead code or speculative abstractions.

## Third-party skills
- `impeccable` (design critique, audit, polish), `ui-ux-pro-max` (UX and accessibility reference), and `ponytail` (+ `-review`, `-audit`, `-debt`: smallest complete change) are vendored in `.claude/skills/`.
- They are advisory. On any conflict, AGENTS.md and `docs/design-system.md` win: never create PRODUCT.md, DESIGN.md or other design sources of truth, never add fonts or styles from them, never run anything that downloads code or writes hooks or settings.

## Testing
- New logic needs unit tests (vitest). UI flows get Playwright tests. Rust logic gets `cargo test`.
- The i18n parity test must pass.
- Playwright: Chromium is pre-installed in the cloud container. Never run `playwright install`; fallback `executablePath: /opt/pw-browsers/chromium`.

## Roles
- **Ernar (@ErnarIT12): product owner.** Sets tasks and gives design feedback. His word is final.
- **Claude: lead.** Plans the work and splits it into tasks in `docs/TASKS.md`. Reviews every Codex PR and implements its own tasks through PRs.
- **Codex: implementer.** Takes tasks with `owner: codex` from `docs/TASKS.md` and opens a PR into `main` for each. Fixes whatever Claude's review asks for. If a task is unclear, ask in the PR or task instead of guessing.

## Git and PRs
- `main` is the default, release-ready branch. Never push to it directly; every change goes through a PR.
- Branches are `claude/<topic>` and `codex/<topic>`, one task per branch and PR.
- The PR description follows `.github/pull_request_template.md`. UI PRs include screenshots in light and dark themes and in EN, RU and KZ.
- Merging (Ernar's decision, 2026-11-26): Claude merges its own PRs into `main` once CI is green on the latest commit and its review findings are fixed, then tells Ernar what landed. Codex PRs: Claude reviews, Codex fixes, Claude merges after green CI. Ernar can stop or revert any merge.
- Small, focused PRs. Rebase on the latest `main` before opening a PR.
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
