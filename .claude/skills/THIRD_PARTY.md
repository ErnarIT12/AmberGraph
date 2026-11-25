# Third-party skills

These skills are vendored copies of open-source projects. Each folder keeps its upstream licence. Amber's own rules (AGENTS.md, `docs/design-system.md`, the `amber-*` skills) win on any conflict; every vendored `SKILL.md` starts with an "Amber adaptation" note that says so.

| Skill folder | Upstream | Commit | Licence | What was taken | Amber changes |
|---|---|---|---|---|---|
| `ui-ux-pro-max/` | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | `8db3633` | MIT | `SKILL.md`, `references/`, `scripts/*.py`, `data/` | Adaptation note prepended; `scripts/tests/` and fixtures left out. |
| `impeccable/` | [pbakaus/impeccable](https://github.com/pbakaus/impeccable) | `9e460a8` (skill 4.11.0) | Apache-2.0 (`LICENSE`, `NOTICE.md`) | 18 files from `reference/`: critique, critique-rubric, audit, polish, typeset, harden, layout, clarify, quieter, distill, operate, mode-operate, mode-read, adapt, craft-floor, animate, colorize, shape | `SKILL.md` rewritten for Amber: no engine launcher, no hooks, no doctor, live mode, login or project files (PRODUCT.md, DESIGN.md, `.impeccable/`); Persuade/Experience modes and their commands removed. `scripts/` (a launcher that downloads and runs a binary, browser-injected scripts) is not vendored. |
| `ponytail/`, `ponytail-review/`, `ponytail-audit/`, `ponytail-debt/` | [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail) | `ebd8654` | MIT | the four `SKILL.md` files | Adaptation note prepended. The plugin's hooks, status band, `ponytail-help` and `ponytail-gain` are not vendored. |

## Rules for vendored skills

- Read every file before vendoring it, and record it here with the upstream commit.
- Do not vendor executables, binaries, minified bundles, or anything that downloads code, writes hooks or settings, or sends data off the device.
- To update one, diff the new upstream version against the commit above, re-apply the Amber changes, and update this table.
