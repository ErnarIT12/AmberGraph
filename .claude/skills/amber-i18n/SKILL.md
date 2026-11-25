---
name: amber-i18n
description: Adding or changing user-visible strings in Amber. Use whenever UI text, labels, errors, or tooltips are added or edited.
---
# i18n in Amber

- Files: `src/locales/{en,ru,kk}/common.json`; setup in `src/i18n/`.
- Every string goes in all 3 locales in the same change. The parity test (`src/locales/locales.test.ts`) fails otherwise.
- Keys: `area.component.purpose`, e.g. `review.card.showAnswer`. Lowercase area, camelCase tail.
- Use `t('key')` / `useTranslation`. Never hard-code or concatenate; use interpolation `{{count}}`, `{{name}}`.
- Plurals via `count`:
  - en: `_one`, `_other`
  - ru: `_one`, `_few`, `_many`, `_other`
  - kk: `_one`, `_other`
- Kazakh: Cyrillic, natural (not literal). Any string you are unsure about: add a row to `docs/i18n-review.md` (key, EN, KK, doubt) for native review.
- Set `<html lang>` from the active locale (`en`, `ru`, `kk`).
- Dates/numbers: use `Intl` with the active locale.
- Delegate bulk translation to `amber-i18n` (sonnet, medium).
- Verify: `pnpm test`.
