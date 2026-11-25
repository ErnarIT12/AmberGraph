# LearnHarness: teardown as a reference for Amber

Research snapshot as of 2026-11-25. I cloned the repository at commit `069a6a11` (2026-11-21, tag `v0.7.0`, branch `main`) and read it locally. I did not run any of its scripts or install dependencies. In the citations, `R/` stands for `https://github.com/amosblomqvist/learnharness/blob/main/`. Repo stats came from the GitHub web page. learnharness.ai, alphasignal.ai, explainx.ai and brycewatson.com could not be reached from this session (DNS blocked), so third-party coverage is thin.

## 1. Core value proposition, target user, positioning

### Takeaway
LearnHarness calls itself "an agent harness for learning". It is a free, AGPL, local-first desktop app where multi-agent LLM pipelines measure what you understand, plan a minimal dependency path to your goal, teach it one reasoning step at a time with a check after each step, run separate practice sessions, and accumulate a persistent proposition/reasoning-chain knowledge graph. You bring your own keys or models. The target user is a self-directed learner working on hard, conceptual material (math, ML, CS, philosophy). This is not a course marketplace or a kids' app.

### Cited Findings
- README tagline: "An agent harness for learning." The GitHub description is "Agent harness for learning difficult things." ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md); [repo page](https://github.com/amosblomqvist/learnharness))
- From the README: "LearnHarness uses AI agents to plan and teach lessons from your current understanding to your goal. It builds a detailed picture of what you understand and how you reason. That picture is updated as you learn." ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- The README describes a four-step loop: **Measure → Plan → Teach → Practice**. A "persistent knowledge graph carries it across sessions." ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- package.json description: "An agent harness for learning: adaptive teaching, practice, and a persistent knowledge graph." Version 0.7.0, license `AGPL-3.0-only`, author Amos Blomqvist. ([package.json](https://github.com/amosblomqvist/learnharness/blob/main/package.json))
- Business model, per the README: "No LearnHarness subscription or markup". "The app is free and open forever. If we ever charge for anything, it will be for convenience — managed keys, hosting — never for features you can run locally." ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- The system prompt states the philosophy: "Your job is to install understanding and knowledge in the user's brain… The goal is never 'he can recite the fact.' The goal is understanding… Memorized facts rot. Understood facts don't." ([src/agent/system-prompt.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/system-prompt.md))
- The topics in the sessions sidebar of the README screenshot suggest the intended audience: "Gradient descent", "Neural networks", "Deflationary theories of truth", "Relational model", "Data structures and algorithms", "Thermodynamic computing", "Lean", "Hume", "Bayesian knowledge tracing", "Lacan", "Transformers". ([docs/assets/teaching-session.png](https://github.com/amosblomqvist/learnharness/blob/main/docs/assets/teaching-session.png))
- A search summary describes it as "an open-source desktop app for studying hard subjects with AI". The same summary says one write-up reports users "praise the live learning graph but report being tested before being taught on new concepts", and that no published learning-outcome study was found. I could not open these pages myself. ([AlphaSignal article, via search snippet](https://alphasignal.ai/news/open-source-learnharness-turns-ai-agent-loops-into-a-smart-tutor); [explainx.ai guide, via search snippet](https://explainx.ai/blog/learnharness-open-source-agent-harness-for-learning-knowledge-graph-2026); [Bryce Watson write-up, via search snippet](https://brycewatson.com/research/learning-harness/))

### Inferences
- The positioning is "deep understanding per unit of effort" for intellectually ambitious adults. It deliberately does not compete with Duolingo-style gamified apps or course platforms. There are no gamification, streak or social features in the codebase.
- The core product promise rests on BYOK, local data, open prompts and zero markup. Amber would need a clear answer on cost and ease of setup. "Bring your own key" is a known onboarding hurdle for non-technical users.

### Gaps
- I could not access learnharness.ai, so marketing copy, download counts and any pricing changes are unknown.
- There are no published learning-outcome studies or evals. A "headless eval for teaching sessions" exists only as an open issue proposal (#419, see Section 9).

## 2. Learning method / pedagogy and step-by-step user flow

### Takeaway
The pedagogy is the owner's own explicit theory. Learning means "the goal feels obviously true". Knowledge is a graph of propositions. Teaching is "asserting facts in an order, one reasoning step at a time", starting from unconditional truths (Principle i) and then giving motivated derivations ("How could I have discovered this?", 3Blue1Brown-style; Principle ii). Every step goes through a predict → teach → check cycle with confidence ratings and a free-text "thinking" channel. Probing works like a binary search for the learner's "edge". Practice is a separate mode focused on retrieval and transfer. FSRS-6 spaced repetition exists only as an optional "Flashcards" core plugin.

### Cited Findings
**Theory** ([docs/teaching-methodology.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/teaching-methodology.md), "Owner theory, formulated 2026-09-24… the system prompts are a compression of it"):
- §1: Two knowledge states define a session. "Current understanding" is the set of propositions the learner holds, and "goal understanding" is the target. The probing phase defines both.
- §2: "The terminal condition of a session is not recall, not being able to answer questions, not coverage — it is that the goal understanding feels obviously true to the learner."
- §3: "The click": loose facts "collapse into a structure generated by a few base facts."
- §4: "Understanding is a graph: propositions as nodes, connections as edges."
- §5: "move one reasoning step at a time". Errors surface immediately and get repaired before anything builds on them.
- §6: Foundations are "unconditionally true" nodes that may be motivated but cannot be derived.
- §7a: The system absorbs all logistics (research, planning, fact-checking) so the learner's effort goes into the material. §7b: Plan "the minimal tree", the smallest dependency graph from current to goal, with nothing re-taught and nothing off-path.
- §9: "Every reasoning step ends with a check" ("Locked decision, 2026-09-24: one check per reasoning step").

**Prompts that implement it:**
- Teacher method: "Principle i — Unconditional truths first" and "Principle ii — 'How could I have discovered this?'" The prompt cites "3Blue1Brown (Grant Sanderson) is the master reference". ([src/agent/prompts/teacher/05-method.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/teacher/05-method.md))
- Probe doctrine: "Use the logic of binary search: find what the learner can reliably reason from (the floor) and where their reasoning runs out (the ceiling). Start near the high end…". It uses `list_sessions` and `list_propositions` to avoid re-probing strands that are already solid, and ends with `probe_done`. ([src/agent/prompts/prober/10-probe-doctrine.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/prober/10-probe-doctrine.md))
- Planning: "the highest-leverage step; don't rush it". The plan is a Mermaid `graph TD` written with `plan_init`. "a map, not a syllabus". `-->` edges are "requires" edges. The map is a hypothesis that gets re-planned as teaching reveals more ("Rewriting is a normal, common event"). Every quiz call carries a `nodeId` and a `type` (`predict`/`check`), and that is what moves the live map. ([src/agent/prompts/teacher/10-planning.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/teacher/10-planning.md))
- The teaching unit: "Every teaching unit is a predict → teach → check cycle". A prediction is posed before a step as motivation, and a check after the step as data. ([src/agent/prompts/teacher/28-predictions.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/teacher/28-predictions.md))
- Question craft: distractors must be "a real, BELIEVABLE error… under a specific wrong model". Options are shuffled. Free-recall answers are graded strictly against a committed answer. The learner's "thinking" fields are "often TRANSCRIBED SPEECH". There is a separate `thinkingWhileReading` channel. ([src/agent/prompts/shared/20-question-tools.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/shared/20-question-tools.md))
- Confidence: each graded choice carries a 0–100 confidence slider that the agent interprets ("Confidence at or below chance on a picked answer means he believes his pick is wrong"). There is also an explicit "I don't know" option (`dontKnow: true`). ([src/agent/prompts/shared/25-confidence.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/shared/25-confidence.md))
- Practice doctrine: "Knowing a proposition and having it come to mind in the right situation are different states." Practice is "Not an exam… Not a teaching session… Not search training". The trained operations are "retrieve, run, check". There is a hint ladder. The metric is "decision points per minute at the edge of the learner's ability". ([src/agent/prompts/practice/10-doctrine.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/practice/10-doctrine.md))
- Practice mechanics: `problem` commits a hidden model solution before posing. `conclude` reveals it. Only one problem may be active at a time. After a conclusion the session pauses until the learner clicks "Next problem". ([src/agent/prompts/practice/00-base.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/practice/00-base.md); [src/agent/tools/practice.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/tools/practice.ts))
- Spaced repetition: the Flashcards core plugin uses "FSRS-6", with a scheduler "Selectively adapted from ts-fsrs 5.2.3". Cards are generated from graph propositions ("Deck → Proposition → Cue/card"). Learners rate cards Again/Hard/Good/Easy. The default is 20 new cards per deck per day. Review makes no model calls, and the README states "No Anki integration". ([plugins/flashcards/README.md](https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/README.md); [plugins/flashcards/src/scheduler.cjs](https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/src/scheduler.cjs); [docs/flashcards-vision.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/flashcards-vision.md))
- The graph "stores the ideas and their connections, not ratings of your ability", with "not mastery scores". Practice outcomes are "session evidence, not graph mastery". ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md); [docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md); [docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))

**User flow, step by step** (from [docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md), [docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md) and the screenshots):
1. First run: pick a provider and assign **Strong / Cheap / Vision** model slots. There are "no factory model selections".
2. Home screen: the knowledge-graph canvas with a "What do you want to learn?" composer, a **Teach | Practice** toggle, a Dictate button, and model and reasoning-effort pills.
3. Teach: the **Prober** agent clarifies the goal with `ask_user_question` and measures understanding with `probe`/`recall` questions. Each question includes a confidence slider and a "Your thinking" field. The prober calls `probe_done` to hand off to the **Teacher**.
4. The Teacher plans with `plan_init` (a Mermaid DAG shown as a live plan window beside the lesson) and explains the approach in prose. The learner accepts or revises in natural language.
5. Teaching: the Teacher alternates `quiz` (multiple choice) or `explain` (free recall) questions tagged predict/check with prose explanations. It can dispatch background jobs (research, PDF reading, interactive demos, visuals, annotated images). Side questions ("Ask" on selected text) open a separate floating chat that is not a main turn.
6. In the background, an Extractor → Identity auditor → deterministic merge pipeline turns the teacher's prose into graph propositions and chains.
7. Practice: start from graph propositions picked in the graph or from a free-form topic. The Practitioner poses problems through `problem`, gives hints, and calls `conclude`. The learner clicks "Next problem" to continue.
8. Optional: Flashcards plugin review with FSRS.

### Inferences
- The method is strongly opinionated and close to a mastery-learning, Socratic and derivational blend. It is excellent for STEM and philosophy and probably less well suited to rote domains such as vocabulary or law statutes. Users have already asked for a language-learning plugin (#700).
- The "tested before being taught" complaint, if accurate, follows directly from the probe-first design. Amber could offer a lighter or optional probe, or "teach me first" modes.

### Gaps
- Retention outcomes are unvalidated. The doc itself says the one-check-per-step rhythm should be revisited "if the rhythm proves unpleasant in practice".

## 3. Tech stack, architecture and code structure

### Takeaway
LearnHarness is a **Next.js 16 + React 19 + TypeScript** app wrapped in **Electron 44**, not Tauri. A private standalone Next server runs on loopback as an Electron child process. That server owns agent runs and filesystem persistence. The browser renderer only projects records into the UI. The agent layer uses the "Pi" libraries (`@earendil-works/pi-ai`, `@earendil-works/pi-agent-core`). The UI uses Tailwind v4 with shadcn (new-york) and Radix. Storage is plain JSON/JSONL files with no database.

### Cited Findings
- From the architecture doc: "LearnHarness is a Next.js application with an Electron desktop host. The server owns agent runs, conversation records, background work, and filesystem persistence; the browser projects those records into a lesson/practice UI and knowledge graph." ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- "Packaged Electron launches a private standalone Next child on loopback, sets data/auth paths, and loads a sandboxed renderer." ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Dependencies ([package.json](https://github.com/amosblomqvist/learnharness/blob/main/package.json)):
  - Framework and UI: `next ^16.4.6`, `react ^19.2.8`, `electron ^44.9.3`, `electron-builder 26.16.1`, `electron-updater`, `tailwindcss ^4.3.3`, `radix-ui`, `lucide-react`, `cmdk`, `motion`, `next-themes`.
  - Rendering and diagrams: `streamdown` with math, code, mermaid and CJK plugins, `katex`, `mermaid`, `@xyflow/react`, `d3-force`/`d3-zoom`, `dagre-d3-es`.
  - Documents: `pdfjs-dist`, `@resvg/resvg-js`, `puppeteer-core`, `@mozilla/readability`, `turndown`.
  - Agent and protocol: `@modelcontextprotocol/sdk`, `@earendil-works/pi-ai 1.5.2`, `@earendil-works/pi-agent-core 1.5.2`.
  - Validation and auth: `zod`, `typebox`, `jose`.
  - Other: `@rive-app/react-webgl2`.
- shadcn config: style "new-york", baseColor "neutral", iconLibrary "lucide". `components/ui/` holds a small set of primitives (button, input, textarea, tooltip, separator and similar). `components/ai-elements/` holds conversation, message, reasoning and shimmer. ([components.json](https://github.com/amosblomqvist/learnharness/blob/main/components.json))
- Code boundaries ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md)):

  | Area | Contents |
  | --- | --- |
  | `app/` | Pages and HTTP routes (`api/chat/route.ts`, `api/chats/`) |
  | `components/` | Browser state and UI (`session-core.ts`, `chat.tsx`, `graph-view.tsx`) |
  | `src/server/` | Composition, liveness, jobs (`chat-handler.ts`, `jobs.ts`) |
  | `src/agent/` | Agents, tools, provider streams, subagents (`teacher-agent.ts`, `models.ts`, `tools.ts`) |
  | `src/core/` | Contracts and domain algorithms (`native-messages.ts`, `view.ts`, `graph.ts`) |
  | `src/store/` | Filesystem adapters |
  | `electron/` | Desktop shell, credential transport, updater |

  ESLint enforces the layering.
- Runtime model: a turn constructs "a fresh native Pi Agent from saved history" (`POST /api/chat`). Replay and live events stream over `GET /api/chats/:id/stream`. A competing turn gets HTTP 409. Disconnecting the browser detaches a view without stopping the agent. ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- The Electron main process lives in `electron/` (main.cjs, preload.cjs, desktop-api.cjs, chatgpt.cjs, subscriptions.cjs, attachment-picker.cjs and others). ([electron/](https://github.com/amosblomqvist/learnharness/tree/main/electron))
- Platforms: a signed and notarized macOS Apple Silicon DMG, an **unsigned** Windows x64 installer, and Linux AppImage and .deb packages. All three update in-app. ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- Plugin system ("Trusted local plugins API v1"): plugins are "trusted like other local programs: no sandbox". Four core plugins ship: flashcards, coding-questions, drawing-pad and rich-code-blocks. Plugins can add question and problem types, renderers, workers, UI surfaces and model calls. ([core-plugins.json](https://github.com/amosblomqvist/learnharness/blob/main/core-plugins.json); [docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md); [docs/plugin-authoring.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/plugin-authoring.md))
- Scale, from my local count: about 87k lines of TS/TSX/CJS in `app/ components/ src/ lib/ electron/`, 447 entries in `tests/` (Node `tsx --test` with fake providers), and about 300 KB of docs in `docs/`. ([tests/](https://github.com/amosblomqvist/learnharness/tree/main/tests); [docs/](https://github.com/amosblomqvist/learnharness/tree/main/docs))
- AGENTS.md governs AI-assisted development with a "No guessing" rule: "All design authority belongs to the human… STOP and ask". ([AGENTS.md](https://github.com/amosblomqvist/learnharness/blob/main/AGENTS.md))

### Inferences
- Running a full Next server inside Electron gives the same codebase a dev web mode (`npm run dev`, localhost:3000), but it costs a heavier binary and a Node process. A Tauri-based Amber could undercut it on footprint, but would lose direct reuse of a Node agent runtime unless it ships a sidecar.
- The architecture is very robustness-heavy (recovery, liveness, admission gates). That shows real-world pain with long-running agent turns, which Amber should plan for from day one.

### Gaps
- Final binary sizes and memory use are not documented.

## 4. AI/LLM integration: providers, BYOK, local models, agent harness, prompts, MCP

### Takeaway
Provider coverage is very broad, through the pi-ai catalog: 33+ API-key providers, plus subscription sign-ins (ChatGPT, GitHub Copilot, Grok), the Claude Code CLI as a provider, and **one** custom OpenAI-compatible endpoint (Ollama, LM Studio, vLLM and similar) for local models. Keys are stored in a **plaintext** `auth.json` with restrictive file permissions. The harness runs three main agents (Prober, Teacher, Practitioner) plus background subagents (researcher, PDF reader, demo builder, visual maker, extractor, identity auditor) and a side-chat helper. Prompts are modular markdown fragments that users can edit in Settings. MCP is used only internally, to bridge tools into the Claude Code CLI.

### Cited Findings
- From the README: "You can use provider API keys, supported subscription connections in the desktop app, an installed Claude Code CLI, or a custom OpenAI-compatible endpoint, including a local model server." ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- `AUTH_PROVIDER_KEYS` lists the key-based providers: Ant Ling, Anthropic, Baseten, Cerebras, DeepSeek, Fireworks, Google (`GEMINI_API_KEY`), Groq, Hugging Face, Kimi For Coding, Meta, MiniMax (and CN), Mistral, Moonshot (and CN), NVIDIA, OpenAI, OpenCode Zen/Go, OpenRouter, Qwen Token Plan variants, Radius, Together, TypeSafe, Vercel AI Gateway, xAI, Xiaomi variants, Z.AI. The list is "derived from pi-ai's own provider→env-var table" and pinned by a test. GitHub Copilot (OAuth), Bedrock, Vertex, Azure and Cloudflare are excluded from plain-key entry. ([src/core/auth-keys.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/core/auth-keys.ts))
- Key validation: the comment says "SHAPE-ONLY validation, no live pings — a revoked key looks fine until a real call fails". ([src/core/auth-keys.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/core/auth-keys.ts))
- Subscriptions: "ChatGPT, GitHub Copilot, and Grok use their respective sign-in flows… They do not silently fall back to API-key billing." ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md); [src/agent/subscription-connections.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/subscription-connections.ts))
- Model slots: Strong, Cheap and Vision. New sessions start with Strong, and background roles use their assigned slot. A session-level model choice does not change the background roles. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- Custom and local models ([docs/custom-providers.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/custom-providers.md)):
  - Exactly "**one custom OpenAI-compatible endpoint with multiple models**". The user enters a base URL (for example `http://localhost:11434/v1`) and chooses Keyless or API key.
  - Discovery uses `GET <base>/models`. The fallback context budget is 8192 and the fallback max output is 4096; both can be pinned per model.
  - "There is no model-name inference, Ollama preset, thinking-map/compatibility editor, or nonstandard-header editor".
  - "LearnHarness does not install or download models." Prices for custom models are "unknown/unpriced, not $0".
- Claude Code CLI as a provider ([docs/claude-code.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/claude-code.md); [src/agent/claude-code/tool-bridge.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/claude-code/tool-bridge.ts)):
  - Off by default. Minimum CLI version 2.1.259. Model aliases are `opus`, `sonnet`, `haiku` and `fable`.
  - The CLI's built-in tools, hooks and CLAUDE.md files are disabled.
  - LearnHarness tools are exposed "through a token-protected loopback MCP bridge" built on `@modelcontextprotocol/sdk` StreamableHTTP.
- Key storage: "API-key files sit beside `data`, not inside it. They are plaintext with restrictive file permissions, not an encrypted vault." Environment variables override saved keys. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md); [docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Agent and tool matrix ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md); [src/agent/tools.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/tools.ts)):

  | Agent | Interaction tools | Other tools |
  | --- | --- | --- |
  | Prober | `probe`/`recall`, `ask_user_question`, `probe_done` | Read-only files, research/PDF, gated graph readers |
  | Teacher | `quiz`/`explain`, `ask_user_question`, `plan_init` | Files, research/PDF/demo/visual dispatch, `show_image` |
  | Practitioner | `problem`, `conclude` | Files, research/PDF, graph readers |

  Other tools across the registry: `read`, `ls`, `find`, `grep`, `web_search`, `web_fetch`, `pdf_info`/`pdf_extract`/`pdf_search`, `list_sessions`/`list_propositions`/`find_candidates`, `research`/`demo`/`visual`/`pdf`, and `send_to_user` for Claude-family models.
- Background subagents: researcher, demo-builder, visual-maker, pdf-reader, extraction and submit-agent, all in [src/agent/subagents/](https://github.com/amosblomqvist/learnharness/tree/main/src/agent/subagents). They share a global FIFO concurrency gate, default 8 "Concurrent worker requests". ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Prompt composition: `system-prompt.md` + agent-specific fragments + shared fragments, joined with `---`. User overrides live in `data/prompts/` and are toggled per segment in settings. The README says: "System prompts are visible and editable." ([src/agent/prompts/README.md](https://github.com/amosblomqvist/learnharness/blob/main/src/agent/prompts/README.md); [README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- Web search: Tavily, Brave, Exa, Firecrawl or hosted Ollama search, each with its own key. Page fetching needs no key. Dictation uses Deepgram, streaming audio from the browser with a short-lived token. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md); [src/core/auth-keys.ts](https://github.com/amosblomqvist/learnharness/blob/main/src/core/auth-keys.ts))
- Cost transparency: a live context and cost meter (for example "83.7k / 1M · $0.1716" in the screenshot), session stats, cache-hit rate, and a per-slot prompt-cache retention setting. Costs are estimated only for known API pricing. ([docs/compaction-accounting.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/compaction-accounting.md); [docs/assets/teaching-session.png](https://github.com/amosblomqvist/learnharness/blob/main/docs/assets/teaching-session.png))
- File access: the agent's read-only file tools default to the user's whole home directory, with a "sensitive-path guard" that blocks known credential locations. Docs describe this as "not a content scanner, sandbox, or allowed-folders setting". Attachments are passed as local paths, not uploads. ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md); [docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))

### Inferences
- Pi-ai gives LearnHarness huge provider breadth almost for free. For Amber, a similar abstraction (pi-ai, the Vercel AI SDK, or LiteLLM-style routing) is the fastest route to BYOK breadth.
- Local-model support is minimal: one endpoint, no presets, no model download. A first-class local experience would be a clear differentiator for Amber: Ollama detection, model download, sensible context defaults, and multiple endpoints.
- Plaintext key storage is an easy security differentiator. Use the OS keychain (Keychain, Credential Manager, libsecret).

### Gaps
- I did not verify how well smaller local models follow the complex tool protocols (`probe_done`, `plan_init`, strict slugs). No docs claim local-model quality.

## 5. Data model and storage

### Takeaway
LearnHarness is local-first with plain files. Chats are JSON. Graph ledgers are JSONL (nodes, chains, sessions, coverage). Settings, themes and prompt overrides are separate files, and keys sit in a separate `auth.json`. There is no database and no sync. The graph holds objective propositions and jointly-entailing reasoning chains with source provenance, not mastery levels.

### Cited Findings
Storage layout ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md)):

| Data | Files |
| --- | --- |
| Conversations, plans, usage, image snapshots, side questions | `chats/*.json` |
| Background jobs | `jobs/*.json` |
| Graph | `graph/{nodes,chains,sessions,coverage}.jsonl` plus JSON maps |
| Preferences and prompt overrides | `settings.json`, `prompts/` |
| Plugin data | `core-plugin-data/<id>/` and `plugins/<id>/` |
| Keys | `auth.json` |

- "Adapters use synchronous filesystem operations… not database transactions… Use one server owner per data/auth profile." ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Data paths: macOS `~/Library/Application Support/LearnHarness/data`, Windows `%APPDATA%\LearnHarness\data`, Linux `~/.config/LearnHarness/data`. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- Graph construction is "post-hoc and independent of the lesson plan": Teacher prose or imported notes → Extractor → Identity auditor → deterministic merge and simplification → ledgers → canvas and chains view. Automatic extraction triggers after 4096 uncovered tokens. Clusters derive from birth-source provenance, "not embeddings, Louvain, or LLM naming". ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Notes import (`POST /api/graph/import`) accepts .txt, .md, .markdown, .rst, .org, .adoc, .tex and .pdf, up to 25 MiB each. PDF conversion runs locally without OCR. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- Images that are shown or annotated are stored as SHA-256-deduplicated snapshots inside `ChatRecord.imageSnapshots`. ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Privacy disclaimer: "Local storage does not mean local-only processing." ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))

### Inferences
- There is no sync, no multi-device support and no export to Obsidian-style markdown vaults (imports only). This is an opportunity for Amber: a markdown/Obsidian-compatible vault, or optional sync.
- There are no embeddings or vector search. Graph context reaches the agent through explicit selection or the `list_propositions`/`find_candidates` tools, "not automatic semantic top-K injection".

### Gaps
- I did not inspect the exact JSON schemas of propositions and chains (the files exist in `src/core/graph.ts`, `src/store/graph-format.ts`).

## 6. UI/UX and design language

### Takeaway
The look is dark, minimalist and "terminal-scholarly". UI chrome uses the **JetBrains Mono** monospace font with uppercase small labels. Lesson prose uses **Source Sans 3**, with a bundled Computer Modern (CMU) serif for titles and heavy KaTeX math. The layout has a left sidebar (sessions, background agents with live cost, settings), a lesson column with an inline question dock, and a floating Mermaid plan map. The home screen is a force-directed knowledge-graph "galaxy" with soft colored cluster glows and a central "What do you want to learn?" composer. There are 11 theme presets plus importable JSON themes.

### Cited Findings
- Fonts: `JetBrains_Mono` (UI and code), `Source_Sans_3` (prose), and a bundled `lh-cmu` serif (Computer Modern). ([app/layout.tsx](https://github.com/amosblomqvist/learnharness/blob/main/app/layout.tsx); [app/globals.css](https://github.com/amosblomqvist/learnharness/blob/main/app/globals.css))
- Teaching-session screenshot ([docs/assets/teaching-session.png](https://github.com/amosblomqvist/learnharness/blob/main/docs/assets/teaching-session.png)):
  - macOS frameless window. Left sidebar with "+ TEACHING", "PRACTICE", session search, and TEACHING/PRACTICE/ALL tabs.
  - Each session row shows a status such as "Waiting for your answer · 1d ago".
  - A "BACKGROUND AGENTS $0.0000" panel lists jobs (for example "Neural networks — Extraction 18s").
  - Main pane: a large serif title ("Gradient descent"), PLAN and TEACHING status pills, and KaTeX-heavy prose with a boxed definition callout.
  - A "PREDICTION" question card with radio options, a dashed "I don't know" option, a yellow CONFIDENCE slider, a "YOUR THINKING" textarea ("Why this answer? Whatever comes to mind."), and "Submit answer".
  - A minimap-style plan DAG at the bottom right with the current node highlighted in amber.
  - Footer: token/cost meter, "Stop" dictation with waveform, model pill ("gpt-6.1-sol") and effort pill ("max").
- Knowledge-graph screenshot ([docs/assets/knowledge-graph.png](https://github.com/amosblomqvist/learnharness/blob/main/docs/assets/knowledge-graph.png)):
  - Dark canvas with hundreds of small labeled nodes and thin edges, grouped in clusters with purple, teal, olive and amber radial glows.
  - Top bar: "Search nodes…", "Chains", "Import notes…" and settings. A total cost of "$0.49" at the top right.
  - Bottom composer: "What do you want to learn?", a TEACH/PRACTICE toggle, Dictate, and model and effort pickers.
- Themes: eleven presets (Default dark, Catppuccin Latte/Frappé/Macchiato/Mocha, Rosé Pine and Dawn, Gruvbox Dark, Ivory, Pastel, NvChad Onedark). Each theme is a JSON file with 12 color tokens (background, surface, border, text, textMuted, accent, bold, italic, code, error, success, warning). Users can override per color and import or export themes. ([docs/themes.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/themes.md))
- Side questions open in a floating panel that is resizable on all edges, with "50% opaque with 18px backdrop blur", and can be pinned to a dock. ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Keyboard-first design: there is a dedicated shortcut doc, Mod+D for dictation, and Enter to submit. ([docs/keyboard.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/keyboard.md))
- The archived vision says "It is not a chat — the presentation principle". The session is meant to be a lesson, not a generic chat. ([docs/archive/vision.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/archive/vision.md))

### Inferences
- The design reads as built for power users: monospace uppercase labels, visible cost meters and model/effort pills. A warmer, more approachable design (the "Amber" brand) aimed at broader audiences is a clear opening.
- The graph canvas is visually striking but dense. The tiny labels in the screenshot are unreadable at that zoom level. Amber could invest in graph legibility, semantic zoom and topic maps.

### Gaps
- I saw no light-mode screenshot. Light presets exist (Latte, Dawn, Ivory, Pastel).

## 7. License, repo activity, maturity

### Takeaway
LearnHarness is a young but explosively popular project. The first commit was 2026-08-21, the first public tag v0.3.0 came on 2026-10-17, and v0.7.0 shipped on 2026-11-21. The repo shows about 12.3k stars and 1.6k forks. Development is dominated by a single maintainer, with very high velocity and a large open backlog. The license is AGPL-3.0, which is copyleft and matters for any code reuse.

### Cited Findings
- License: GNU AGPL v3 (`AGPL-3.0-only`). ([LICENSE](https://github.com/amosblomqvist/learnharness/blob/main/LICENSE); [package.json](https://github.com/amosblomqvist/learnharness/blob/main/package.json))
- From the GitHub page: 12.3k stars, 1.6k forks, 35 watchers, 354 open issues, 291 open PRs. ([repo page](https://github.com/amosblomqvist/learnharness); [issues](https://github.com/amosblomqvist/learnharness/issues))
- From the local clone ([commits](https://github.com/amosblomqvist/learnharness/commits/main)):
  - 1,319 commits. Earliest commit 2026-08-21, latest 2026-11-21.
  - About 48 distinct author identities. "amosblomqvist" accounts for roughly 1,063 commits, plus about 70 more under "Amos" aliases. The next contributors have about 33, 32 and 29 commits.
- Release tags from the local clone: v0.3.0 (2026-10-17) through v0.3.9 (2026-10-27), v0.4.0 (10-29), v0.4.1 (10-31), v0.5.0 (11-04), v0.6.0 (11-11), v0.6.1 (11-12), v0.7.0 (11-21). ([releases](https://github.com/amosblomqvist/learnharness/releases))
- Community: a Discord server is linked from the README. ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))

### Inferences
- Pre-1.0 with weekly releases, many robustness caveats in the docs, and a bus factor of about 1. The 291 open PRs suggest maintainer bandwidth is a bottleneck.
- AGPL means Amber cannot copy code into a proprietary product. Ideas and pedagogy are fair to learn from, but code reuse forces AGPL on Amber.

### Gaps
- The exact closed-issue count, download numbers and the size of the Discord community were not available.

## 8. Localization / i18n

### Takeaway
There is no UI internationalization. The UI is English-only (`<html lang="en">`) with no i18n library. Teaching content can be in other languages because the LLM follows the user, but there are open bugs with RTL/BiDi (Arabic, Persian, Hebrew), CJK sizing, and the prober or graph extraction switching back to English. Users have requested per-session language selection and UI i18n.

### Cited Findings
- `app/layout.tsx` hard-codes `lang="en"`. I found no i18n library (next-intl, i18next) in package.json. A sidebar comment says "A user-locale setting can come later". ([app/layout.tsx](https://github.com/amosblomqvist/learnharness/blob/main/app/layout.tsx); [package.json](https://github.com/amosblomqvist/learnharness/blob/main/package.json); [components/sidebar.tsx](https://github.com/amosblomqvist/learnharness/blob/main/components/sidebar.tsx))
- Open issues ([language/i18n issue search](https://github.com/amosblomqvist/learnharness/issues?q=is%3Aissue+language+OR+localization+OR+translation+OR+i18n)):
  - #407 "Proposal: UI internationalization (i18n) support, starting with Spanish"
  - #707 "Add global and per-session language selection for teaching, practice, flashcards, and knowledge graph"
  - #415 "Prober's closing message after `probe_done` can come out in English in a non-English session"
  - #510 "Inconsistent proposition language across Knowledge Graph extractions"
  - #600, #714, #758, #927, #929 on RTL/BiDi for Arabic, Persian and Hebrew
  - #710 "Chinese text appears disproportionately large in the UI"
  - #672, a community member sharing an unofficial Chinese fork
- Dictation (Deepgram) does support a language choice, including "Multilingual". ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- The Google fonts are loaded with `subsets: ["latin"]` only. ([app/layout.tsx](https://github.com/amosblomqvist/learnharness/blob/main/app/layout.tsx))

### Inferences
- For Amber, which targets EN, RU and KZ markets, first-class localization is a major differentiator. That means localized UI, a per-learner content language that is consistent across agents and graph extraction, and Cyrillic and Kazakh-glyph font coverage. The Latin-only font subsets in LearnHarness would at minimum need extension for Cyrillic.

### Gaps
- I did not test actual Russian or Kazakh output quality.

## 9. Weaknesses, gaps, open issues: opportunities for differentiation

### Takeaway
The main weak points are:
- complex setup (BYOK, three model slots, separate keys for search and dictation);
- minimal local-model UX;
- plaintext keys;
- no i18n or RTL support;
- no sync, mobile app or web version;
- no structured courses or curricula and no time management;
- a heavy probe-first flow;
- unvalidated pedagogy;
- single-maintainer velocity with a large backlog;
- broad file-system access by agents;
- an unsigned Windows build.

### Cited Findings
- Setup complexity: there are no factory model defaults ("There are no factory model selections"), separate keys for search engines and Deepgram, and the Claude Code CLI is off by default. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- Local models: one custom endpoint only, "no… Ollama preset", no model downloads, and fallback context limits of 8192/4096. Open issues #933 (max reasoning effort for custom endpoints) and #491 (choose the API protocol for custom endpoints). ([docs/custom-providers.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/custom-providers.md); [issues](https://github.com/amosblomqvist/learnharness/issues))
- Security: keys in plaintext. Agent file tools can read the whole home directory with only a path-based guard. ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md); [docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Data robustness: no database transactions; "one server owner per data/auth profile". ([docs/architecture.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/architecture.md))
- Requested features signal unmet needs ([issues](https://github.com/amosblomqvist/learnharness/issues)):
  - #931 "Time awareness, directed study blocks"
  - #923 "learning breaks in teaching lessons"
  - #924 "course files that bind teaching and practice (scripts, lecture notes, past exams)"
  - #640 per-mode configuration plus study reminders
  - #930 a loading indicator during question generation
  - #903 images in questions
  - #479 more answer formats (numbers, ordering, code, sketches)
  - #477 local offline dictation (Parakeet / sherpa-onnx)
  - #466 audio-clip uploads
  - #419 headless evals with a simulated learner
- Bugs at v0.7.0 ([issues](https://github.com/amosblomqvist/learnharness/issues)):
  - #897: the packaged Windows server is missing `@shikijs/core`, so "GET / returns 500"
  - #892: the AppImage disappears from the Linux menu after a self-update
  - #934: session extraction not working
  - #912: compaction can hold a Claude Code session for minutes
  - #461: the prober repeats its closing summary 2–4 times
  - #312: quiz explanations cite option letters that don't match the shuffled order
- Windows installer is unsigned and triggers SmartScreen warnings. ([README](https://github.com/amosblomqvist/learnharness/blob/main/README.md))
- No offline guarantee: "Local storage does not mean local-only processing." ([docs/getting-started.md](https://github.com/amosblomqvist/learnharness/blob/main/docs/getting-started.md))
- No graph export to Obsidian or markdown (imports only). Flashcards have "No Anki integration". ([plugins/flashcards/README.md](https://github.com/amosblomqvist/learnharness/blob/main/plugins/flashcards/README.md))

### Inferences
Possible differentiation for Amber:
1. **Zero-config onboarding.** Managed or default models, presets, and an optional bundled local model.
2. **First-class local AI.** Ollama/LM Studio auto-detection, multiple endpoints, model download, and per-model tool-calling compatibility profiles.
3. **Localization.** RU, KZ and EN UI, a content language locked per learner across all agents, and Cyrillic fonts.
4. **Secure key storage** in the OS keychain.
5. **Interoperability.** An Obsidian-compatible markdown vault, Anki import/export, and optional sync.
6. **Structure and time.** Courses and curricula built from syllabi or past exams, study plans, reminders, streaks, and session time-boxing.
7. **Gentler entry modes**, for example "teach first, test later", with optional probing.
8. **Progress visibility.** LearnHarness deliberately has no mastery scores. Amber could add an explicit, user-visible mastery or retention layer, for example FSRS-backed per-proposition state, as a product choice.
9. **Lighter footprint**, for example Tauri plus a sidecar.
10. **Measured outcomes** through built-in evals.

### Gaps
- I could not read user sentiment from Discord or HN/Reddit threads directly; the network blocked those sites. Reception data comes only from search-result snippets.
