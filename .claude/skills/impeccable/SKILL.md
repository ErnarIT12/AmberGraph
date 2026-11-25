---
name: impeccable
description: "Design review and refinement for Amber's UI: critique, audit, polish, typeset, layout, harden (i18n, overflow, errors), clarify copy, quieter, distill, adapt, animate, colorize, shape. Use when reviewing or refining a screen or component. Amber's own design system always wins."
version: 4.11.0-amber.1
user-invocable: true
argument-hint: "[critique|audit|polish|typeset|layout|harden|clarify|quieter|distill|adapt|animate|colorize|shape] [target]"
license: Apache 2.0
---

> **Amber adaptation.** Trimmed from Impeccable 4.11.0 by Paul Bakaus (Apache-2.0, see `LICENSE` and `NOTICE.md`; changes listed in `.claude/skills/THIRD_PARTY.md`). In this repository:
>
> - **`docs/design-system.md` and the `amber-design-system` skill are the design authority.** They replace PRODUCT.md and DESIGN.md. Never create PRODUCT.md, DESIGN.md, surface briefs or a `.impeccable/` folder. Where a reference conflicts with Amber's tokens, type scale, grid or tone (calm, native macOS, amber used sparingly, no gradients), Amber wins.
> - **Amber is an Operate surface** (app UI) with Read surfaces (note reader). Use the restrained Operate/Read guidance. Persuade-style ambition ("bold", "out-of-distribution", "one authored moment") does not apply.
> - **No engine.** The `scripts/` launcher is not vendored. Skip every step that runs `.claude/skills/impeccable/scripts/impeccable …` (`context`, `detect`, `shot`, `critique-storage`, `audit-storage`, `live-server`, `pin`), `npx impeccable`, hooks, doctor, login or live mode. Look at the UI with Playwright screenshots instead (see the `amber-testing` skill and `e2e/fakeTauri.ts`), and report findings in the reply rather than to files.
> - **Never** write hooks or settings, install packages, or download binaries on this skill's behalf. AGENTS.md rules (i18n in en/ru/kk, tokens only, tests) always apply.

Work as an experienced product design director would: production-grade code, a clear point of view, a deep grasp of what the user needs, and exceptional craft.

Core principles:
- Finish the job. The deliverable is complete, except assets the user must provide.
- On Operate and Read surfaces, ambition shows as precision and restraint, and patterns the user already knows earn their place.
- Verify by looking at the rendered result at the sizes it ships at, in light and dark and in EN, RU and KZ, and batch the checks: fix what one look shows before looking again.

## Setup

1. Read `docs/design-system.md` (and AGENTS.md if not already loaded). It is the project context.
2. Load the request's playbook from the Commands table below. For a critique, also read [reference/critique-rubric.md](reference/critique-rubric.md).
3. Read [reference/craft-floor.md](reference/craft-floor.md) immediately before any UI edit, including small refinements; where it conflicts with Amber's design system, Amber wins.

## How to design

- **The brief wins.** Amber's design system is the brief: honour its tokens, fonts, palette and tone.
- **Refinement preserves.** Keep the existing identity, behaviour, copy and everything outside scope. Ask before replacing factual copy.

## Modes

- **Operate:** the user completes a task (Today, Library, Review, Graph, Settings). Scanability, consistency, native expectations and the real usage scene outrank expression. See [reference/operate.md](reference/operate.md) and [reference/mode-operate.md](reference/mode-operate.md).
- **Read:** the user understands something (the note reader). Structure for comprehension, then make reading worth staying in. See [reference/mode-read.md](reference/mode-read.md).

## Commands

| Command | Category | Description | Reference |
|---|---|---|---|
| `shape [feature]` | Build | Plan UX/UI before writing code | [reference/shape.md](reference/shape.md) |
| `critique [target]` | Evaluate | UX design review with heuristic scoring | [reference/critique.md](reference/critique.md) |
| `audit [target]` | Evaluate | Technical quality checks (a11y, perf, responsive) | [reference/audit.md](reference/audit.md) |
| `polish [target]` | Refine | Final quality pass before shipping | [reference/polish.md](reference/polish.md) |
| `quieter [target]` | Refine | Tone down aggressive or overstimulating designs | [reference/quieter.md](reference/quieter.md) |
| `distill [target]` | Refine | Strip to essence, remove complexity | [reference/distill.md](reference/distill.md) |
| `harden [target]` | Refine | Production-ready: errors, i18n, edge cases | [reference/harden.md](reference/harden.md) |
| `animate [target]` | Enhance | Purposeful motion (respect reduced motion) | [reference/animate.md](reference/animate.md) |
| `colorize [target]` | Enhance | Strategic colour within Amber's tokens | [reference/colorize.md](reference/colorize.md) |
| `typeset [target]` | Enhance | Typography hierarchy within Amber's type scale | [reference/typeset.md](reference/typeset.md) |
| `layout [target]` | Enhance | Spacing, rhythm, visual hierarchy | [reference/layout.md](reference/layout.md) |
| `clarify [target]` | Fix | UX copy, labels, error messages | [reference/clarify.md](reference/clarify.md) |
| `adapt [target]` | Fix | Window sizes and input methods | [reference/adapt.md](reference/adapt.md) |

Routing:

- **No argument:** list the commands above and ask which one; never auto-run a command.
- **Explicit or clearly implied command:** load its reference and follow it, minus the engine steps (see the adaptation note). Ask once if two commands fit.
- **Otherwise:** treat the request as a refinement of the existing UI under Amber's design system.
