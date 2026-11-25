@AGENTS.md

# Claude orchestration

## Roles
| Model | Role | Effort |
|---|---|---|
| Opus | Orchestrator/architect: plans, design decisions, splits work, final review. Never reads big files itself; delegates. | high |
| Sonnet | Implementation, tests, docs | low: mechanical edits/docs · medium: default · high: complex UI or algorithms (FSRS, state machines, RAG) |
| Haiku | Search, reading/inspecting files, running checks and summarising, i18n parity, license/font checks | low |

## Rules
- Parallelise independent tasks in one message.
- Subagent prompts are self-contained: exact file paths + acceptance criteria.
- Ask subagents for reports of ≤250 words.
- One writer per file set at a time.
- Subagents never commit; the orchestrator commits after verification.
- Verify with `amber-tester` before claiming done.
- View UI screenshots before approving UI work.

## Custom agents (`.claude/agents/`)
`amber-scout` (search) · `amber-coder` (implement) · `amber-tester` (run checks) · `amber-reviewer` (diff review) · `amber-i18n` (translations)

## Skills (`.claude/skills/`)
`amber-workflow` · `amber-design-system` · `amber-i18n` · `amber-testing`

Vendored (advisory; Amber's rules win, see `.claude/skills/THIRD_PARTY.md`):
- `impeccable`: critique, audit and polish of a screen before a UI PR; run `critique` or `audit` on new screens and act on findings that fit the design system.
- `ui-ux-pro-max`: look up UX, accessibility and stack rules (`--domain ux`, `--stack react`).
- `ponytail` / `ponytail-review`: keep changes small; an extra reviewer lens next to `amber-reviewer`.
