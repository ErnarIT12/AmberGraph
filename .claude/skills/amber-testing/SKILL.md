---
name: amber-testing
description: Which test to write and how to run it in Amber (vitest, Playwright, cargo, screenshots, CI). Use when adding tests or verifying work.
---
# Testing in Amber

| Change | Test |
|---|---|
| Pure TS logic, stores, utils | vitest unit (`*.test.ts` next to the code) |
| React component behaviour | vitest + Testing Library |
| User flow / layout / visual | Playwright in `e2e/` |
| i18n keys | existing parity test must pass |
| Rust (FSRS, storage, IPC) | `cargo test` in `src-tauri/` |

## Commands
- `pnpm check` = typecheck + lint + vitest. Run before every commit.
- `pnpm test:e2e --trace off` (always `--trace off`).
- `cd src-tauri && cargo test && cargo clippy --all-targets -- -D warnings`

## Playwright in the cloud container
- Chromium is pre-installed. Never run `playwright install`.
- If launch fails, set `executablePath: '/opt/pw-browsers/chromium'`.
- The app must run in a plain browser (Tauri `invoke` guarded), so e2e hits the Vite dev server.

## Screenshot recipe
1. Start `pnpm dev` (background) and wait for the port.
2. Playwright script: `chromium.launch()`, context `{ viewport: {width:1280,height:800}, deviceScaleFactor: 1 }`, `page.goto(url)`, set `data-theme`/locale if needed, `page.screenshot({ path })`.
3. Save outside the repo (scratchpad), then view the PNG before approving UI work. Check dark + light and en/ru/kk when layout is text-sensitive.

## CI
`.github/workflows/ci.yml`: runs `pnpm check`, e2e, and Rust tests. CI must be green before merge.
