---
name: amber-workflow
description: Orchestration pipeline for Amber tasks (scout, plan, implement, test, review, commit). Use when planning or delegating any non-trivial feature, fix or refactor.
---
# Amber workflow

Pipeline:
1. **Scout** (haiku, `amber-scout`): find relevant files/usages. Parallel if several areas.
2. **Plan** (opus, you): decide design, split into file-disjoint chunks, define acceptance criteria. Check `docs/TASKS.md`, claim the task.
3. **Implement** (sonnet, `amber-coder`): one agent per file area, launched in parallel in one message.
4. **Test** (haiku, `amber-tester`): typecheck, lint, vitest, e2e, cargo; screenshots for UI.
5. **Review** (sonnet high, `amber-reviewer`) on `git diff`. View screenshots for UI work.
6. **Fix loop**: send findings back to the coder (same file area); re-test. Max 3 rounds, then rethink.
7. **Commit & push** (orchestrator only) on `claude/*`, with `Co-Authored-By`. Update TASKS.md.

## Routing
| Work | Agent | Model | Effort |
|---|---|---|---|
| Search, read, summarise | scout | haiku | low |
| Run checks, screenshots | tester | haiku | low |
| i18n parity / license / font checks | tester or scout | haiku | low |
| Docs, mechanical edits | coder | sonnet | low |
| Normal feature/test work | coder | sonnet | medium |
| FSRS, state machines, RAG, complex UI | coder | sonnet | high |
| Translations | i18n | sonnet | medium |
| Diff review | reviewer | sonnet | high |
| Architecture, plan, final call | you | opus | high |

## Subagent prompt template
```
Goal: <one sentence>
Context: <why; link to task/docs if useful>
Files (you may edit only these): <exact paths>
Constraints: follow AGENTS.md; <design-system / i18n / no new deps / ...>
Acceptance criteria:
- <testable item>
- pnpm check passes
Do not: commit, push, touch other files.
Report (≤250 words): changed files, results of checks, open questions.
```

Notes: one writer per file set; never delegate "figure it out" without paths; run independent subagents in the same message.
