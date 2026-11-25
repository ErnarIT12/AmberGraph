# Obsidian (obsidian.md) as a design and architecture reference for Amber

> Research date: 2026-11-25. Method note: obsidian.md itself (pricing, about, help, changelog pages) could NOT be fetched directly from this research session (DNS blocked by the sandbox network policy). Facts attributed to obsidian.md URLs below come from search-engine snippets/summaries of those pages, not full-page reads. Items marked "background knowledge, unverified" come from the researcher's prior knowledge and were not re-confirmed with a fetched source in this session; the report writer should treat them as lower-confidence.

## 1. Architecture: local-first vault, indexing, graph/backlinks, Canvas, Bases, Sync, mobile, CLI

### Takeaway
Obsidian is a local-first editor over a folder of plain Markdown files ("vault"); the company layers optional paid cloud services (Sync with E2E encryption, Publish) on top, and keeps adding core "views" over the same files (Canvas as an open JSON format, Bases as YAML-defined database views, and in 2026 an official CLI). The data stays in open files the user owns, which is also the foundation of its AI strategy.

### Cited Findings
- **Sync encryption:** Remote vaults offer two modes. End-to-end encryption is the default ("no one — not even the Obsidian team — can access your notes"), with an alternative "standard encryption" where an Obsidian-managed key protects data in transit and on the server — [Obsidian Help: Sync security](https://obsidian.md/help/sync/security)
- Sync cipher: AES-256-GCM; key derivation: scrypt with salt — [Obsidian Help: Sync security](https://obsidian.md/help/sync/security); Obsidian also published a guide on how users can independently verify Sync encryption — [Obsidian blog: Verify Obsidian Sync encryption](https://obsidian.md/blog/verify-obsidian-sync-encryption/)
- Not all metadata is E2E-encrypted: which device uploaded/deleted a file, upload time, and the mapping between encrypted paths and contents are visible to the server. The local vault is not encrypted by Obsidian. Lost E2E passwords are unrecoverable — [Obsidian Help: Sync security](https://obsidian.md/help/sync/security)
- **Bases** (database-like views over notes/properties) debuted as an early beta in desktop 1.9.0 (2025-05-21), alongside a new file format — [Obsidian changelog 1.9.0](https://obsidian.md/changelog/2025-05-21-desktop-v1.9.0); [Neowin](https://www.neowin.net/news/obsidian-190-launches-with-new-file-format-footnotes-view-plugin-and-more/); press described it as Obsidian "now with database function" — [heise](https://heise.de/-10590574). 1.9.10 (Aug 2025) described as bringing "a new Bases core plugin" — [Neowin 1.9.10](https://www.neowin.net/amp/obsidian-1910-lands-with-a-new-core-plugin-bug-fixes-and-more/)
- Bases kept evolving in 2026: kanban layout (1.14.0 EA, Sep 2026; public in 1.14, Oct 2026), a Group menu (1.14.3), drag-to-reorder filters (1.15.0 EA, Oct 22 2026) — [Obsidian changelog 1.14.0](https://obsidian.md/changelog/2026-09-02-desktop-v1.14.0/); [1.14.3](https://obsidian.md/changelog/2026-09-29-desktop-v1.14.3/); [1.15.0](https://obsidian.md/changelog/2026-10-22-desktop-v1.15.0/)
- **Web viewer** exists as a core feature (history, bookmarked URLs respect modifier keys in 1.9.0; developers can bypass it via `window.open(url, '_external')` in 1.9.10) — [changelog 1.9.0](https://obsidian.md/changelog/2025-05-21-desktop-v1.9.0); [changelog 1.9.10](https://obsidian.md/changelog/2025-08-18-desktop-v1.9.10)
- **Metadata cache API:** plugins read the parsed index via `app.metadataCache.getFileCache` (e.g. the community plugin "Canvas Bases", which materializes Bases into JSON Canvas layouts) — [Obsidian Stats: Canvas Bases](https://www.moritzjung.dev/obsidian-stats/plugins/canvas-bases)
- **Official CLI:** shipped in the 1.12 line; listed as a new feature in 1.12.4 (Feb 2026) as "a terminal interface for scripting, automation, and integration with external tools" — [Obsidian changelog 1.12.4](https://obsidian.md/changelog/2026-02-27-desktop-v1.12.4/). Per a DEV post, it first appeared in early access for Catalyst members in 1.12.0 (Feb 10, 2026), then for everyone in 1.12.4; it acts as a remote control for the running app (launches Obsidian if not running), not a headless tool — [DEV Community](https://dev.to/shimo4228/obsidians-official-cli-is-here-no-more-hacking-your-vault-from-the-back-door-3123). 1.12.5 added shell autocompletion — [changelog 1.12.5](https://obsidian.md/changelog/2026-03-05-desktop-v1.12.5); 1.12.7 bundled a dedicated CLI binary instead of invoking the Electron binary, making it "significantly faster" — [changelog 1.12.7](https://obsidian.md/changelog/2026-03-23-desktop-v1.12.7/). 1.15.0 added URI and CLI commands for inserting content under a heading — [changelog 1.15.0](https://obsidian.md/changelog/2026-10-22-desktop-v1.15.0/)
- The CLI requires enabling under Settings > General and putting the binary on PATH — [skills.sh obsidian-cli](https://skills.sh/site/skills.volces.com/obsidian-cli) (third-party)
- The changelog references to "invoking the Electron binary" confirm the desktop app is Electron-based — [changelog 1.12.7](https://obsidian.md/changelog/2026-03-23-desktop-v1.12.7/)
- Late-2026 file-system integration: open individual Markdown files from outside a vault, set Obsidian as default Markdown app (1.14), macOS Quick Look previews and document icons (1.14.3) — [changelog 1.14 public](https://obsidian.md/changelog/2026-10-05-desktop-v1.14.4/); [1.14.3](https://obsidian.md/changelog/2026-09-29-desktop-v1.14.3/)
- Performance work in 1.15.x: community plugins load faster at startup; large canvases open/pan faster; Mermaid diagrams faster and theme-matched — [changelog 1.15.0](https://obsidian.md/changelog/2026-10-22-desktop-v1.15.0/); [changelog 1.15.1](https://obsidian.md/changelog/2026-11-03-desktop-v1.15.1/)

### Inferences
- Background knowledge, unverified in this session: the metadata cache parses every Markdown file (links, headings, tags, frontmatter/properties, blocks) into an in-memory + IndexedDB-persisted index that powers backlinks, the graph view, Quick Switcher, and search; the graph view is a force-directed rendering of the link graph derived from that cache; JSON Canvas was open-sourced (MIT) in March 2024 with spec at jsoncanvas.org (nodes: text/file/link/group; edges); Bases views are stored as `.base` YAML files (the "new file format" in 1.9.0); mobile apps (iOS/Android) are built on Capacitor wrapping the same web codebase. Report writer should verify before stating as fact.
- Key architectural lesson for Amber: "file over app" — the user's knowledge lives in open, human-readable files; app-specific state (index, cache, views) is derivable and rebuildable. This makes the data trivially AI-readable (kepano argues exactly this, see §7) and eliminates lock-in fear, which is a top reason users trust Obsidian.
- Obsidian keeps adding structured views (Canvas, Bases, kanban) as *views over files* rather than new proprietary data silos. Amber's learning objects (cards, quizzes, progress) could similarly be serialized to open formats (Markdown + frontmatter, JSON Canvas for concept maps) with a rebuildable SQLite/vector index.
- The CLI-as-remote-control pattern (and URI scheme) is a cheap way to expose an app to external AI agents without building agents in-house.

### Gaps
- Could not fetch help.obsidian.md / docs.obsidian.md / jsoncanvas.org to confirm metadata cache internals, graph view implementation, JSON Canvas spec version, or `.base` format details.
- No fetched source confirmed Capacitor for mobile.
- Obsidian Sync storage/file-size limits per tier not confirmed (pricing page unreachable).

## 2. UX and design patterns

### Takeaway
Obsidian's UX is a power-user, keyboard-first IDE-like shell (sidebars, splittable panes/tabs, command palette, ribbon) that is heavily customizable via CSS themes and plugins; 2026 work focused on polish (searchable Settings window, RTL layout, color highlights, relevance search) while the main persistent complaint is onboarding/learning curve.

### Cited Findings
- 1.13 (EA May 28, public late July 2026): Settings redesigned as a searchable, keyboard-navigable panel that opens in its own window; new image viewer; search in Bookmarks — [changelog 1.13.0](https://obsidian.md/changelog/2026-05-28-desktop-v1.13.0/); [changelog 1.13 public](https://obsidian.md/changelog/2026-07-30-desktop-v1.13.4/)
- 1.14.0 (EA Sep 2026): color highlights in the editor and a right-to-left layout that flips the sidebars — [changelog 1.14.0](https://obsidian.md/changelog/2026-09-02-desktop-v1.14.0/)
- 1.15.1 (EA Nov 3 2026): "Relevance" sort for search and accent-insensitive search in Backlinks/Bookmarks — [changelog 1.15.1](https://obsidian.md/changelog/2026-11-03-desktop-v1.15.1/)
- Interface language is selectable in Settings → General or on vault creation — [obsidian-translations / Help language settings mirror](https://huggingface.co/spaces/anpigon/obsidian-qa-bot/raw/main/docs/obsidian-help/User%20interface/Language%20settings.md)
- Review aggregators (Capterra, Sept 2026 summary) list the steep learning curve, plugin complexity, and paid sync as key downsides, plus "limited detailed tutorials from the company itself" — [Capterra](https://www.capterra.com/p/236468/Obsidian/reviews/)
- G2 reviewers (Nov 2026): setting up a workspace, learning Markdown, and choosing plugins takes time; too many plugins make the app overcomplicated and slower to start — [G2](https://www.g2.com/products/obsidian)
- A 2026 review: "excellent for power users but overwhelming for beginners", learning curve is the biggest weakness — [DEV Community review](https://dev.to/onsen/obsidian-review-2026-honest-opinion-after-3-years-1pif)
- Forum post diagnosing "beginner failure patterns": beginners add structure too early (folders, tags, plugins) and get lost copying polished tutorial vaults; proposes a "minimal mode" onboarding — [Obsidian Forum](https://forum.obsidian.md/t/observed-beginner-failure-patterns-proposal-minimal-mode-onboarding/111825)
- Users report plugin-choice overwhelm: "There are 8,255 plugins as of 2026-09-30. Feeling sad and overwhelmed" — [Obsidian Forum](https://forum.obsidian.md/t/there-are-8-255-plugins-as-of-2026-09-30-feeling-sad-and-overwhelmed/118891)

### Inferences
- Background knowledge, unverified here: layout = left sidebar (file explorer, search, bookmarks), right sidebar (backlinks, outgoing links, outline, tags), central workspace with tabs and recursive split panes, vertical ribbon of icon shortcuts, status bar; command palette (Ctrl/Cmd+P) and Quick Switcher (Ctrl/Cmd+O) are the primary navigation; themes are pure CSS using a documented set of CSS variables, plus "CSS snippets"; default design is minimalist, dark-mode-first, purple accent.
- For Amber (learners, RU/KZ students): borrow the command palette, split panes, backlinks panel and CSS-variable theming, but invert Obsidian's default — ship opinionated, working defaults ("study mode out of the box") and progressive disclosure instead of an empty vault + plugin store. Obsidian's own community is asking for a "minimal mode".
- The searchable-settings and relevance-search work shows even Obsidian is paying down discoverability debt; Amber should design discoverability in from day one.

### Gaps
- No fetched official source on the design system / CSS variable list or default theme specifics (docs.obsidian.md unreachable).
- No quantitative onboarding/retention data from Obsidian found.

## 3. Plugin ecosystem and learning/AI plugins (BYOK, Ollama)

### Takeaway
The community ecosystem is enormous (~8,000+ plugins/themes, 120M+ plugin downloads by Oct 2026) and is where all of Obsidian's study and AI functionality lives: Spaced Repetition (FSRS/SM-2), Anki sync plugins, Excalidraw, Smart Connections (embeddings), and Copilot (now agentic, BYOK + local models). Copilot was the #1 weekly-downloaded plugin in late Sept 2026.

### Cited Findings
- Obsidian's October 2026 update: plugins and themes "more than doubled to over 8,000 projects" since the new Obsidian Community directory launched in May 2026; plugins passed 120 million total downloads — [Obsidian blog, Oct 2026 (RO mirror)](https://obsidian.md/ro/blog/2026-obsidian-october/) (via search snippet)
- Forum count: 8,255 plugins as of 2026-09-30 — [Obsidian Forum](https://forum.obsidian.md/t/there-are-8-255-plugins-as-of-2026-09-30-feeling-sad-and-overwhelmed/118891)
- New directory lives at community.obsidian.md (plugin pages like /plugins/copilot) — [community.obsidian.md/plugins/copilot](https://community.obsidian.md/plugins/copilot)
- All-time most downloaded (per official stats file, Oct 2026): Excalidraw 8,763,578; top-10 range 2.79M–8.76M; Calendar 3.23M despite last release April 2021 — [Lilach Bullock](https://www.lilachbullock.com/best-obsidian-plugins/) (blog with paid partnerships; caution)
- Weekly top 5 (Sep 20–26, 2026): Copilot, TaskNotes, Excalidraw, Linter, Templater; Copilot had 146,106 downloads that week — [Obsidian Stats weekly](https://www.obsidianstats.com/posts/2026-09-27-weekly-updates)
- **Copilot for Obsidian (logancyang):** ~8.0k GitHub stars; now agentic — Copilot Chat can read notes, use tools, create files across turns "with permissions you control"; integrates external agents: OpenCode (recommended, installed by Copilot), Claude Code (existing install), Codex (via ACP adapter); Projects, Skills, Commands; Quick Ask on selection; multi-tab chat; local on-device search index "Miyo" — [GitHub logancyang/obsidian-copilot](https://github.com/logancyang/obsidian-copilot)
- Copilot BYOK: cloud, local, or OpenAI-compatible providers; keys stored in the device's Obsidian Keychain; free features work without a license using own key/local model; paid license adds Copilot-hosted models and cloud tools; agents are desktop-only (local processes), Quick Chat/Ask work on mobile — [GitHub](https://github.com/logancyang/obsidian-copilot); listing confirms LM Studio and Ollama support for local models — [community.obsidian.md Copilot](https://community.obsidian.md/plugins/copilot)
- Copilot privacy: in free use, prompts/context go only to the configured provider; Brevilabs hosted requests not retained/used for training per policy; warns free OpenCode Zen models may log/train — [GitHub](https://github.com/logancyang/obsidian-copilot)
- **Smart Connections** (brianpetro): embeds every note for semantic search/"related notes"; guides recommend Ollama `nomic-embed-text` for embeddings and `llama3.2` for chat — [Asian Efficiency guide](https://www.asianefficiency.com/technology/obsidian-ai-plugins-setup/); [GitHub](https://www.github.com/brianpetro/obsidian-smart-connections)
- Other local-AI plugins: Local GPT (local embedding model, no API key) — [listing](https://community.obsidian.md/plugins/local-gpt); VaultLlama (sidebar chat to Ollama at 127.0.0.1:11434) — [listing](https://community.obsidian.md/plugins/vault-llama); Local Connections (uses `ollama pull bge-m3`) — [listing](https://community.obsidian.md/plugins/local-connections); Smart Second Brain — [listing](https://community.obsidian.md/plugins/smart-second-brain)
- **Spaced Repetition** (st3v3nmw): flashcards and whole-note review, FSRS or SM-2, decks via tags — [community listing](https://community.obsidian.md/plugins/obsidian-spaced-repetition); [GitHub](https://github.com/st3v3nmw/obsidian-spaced-repetition)
- Newer study plugins: Retain (`Question::Answer` lines, FSRS) — [listing](https://community.obsidian.md/plugins/retain); Qard (imports Anki .apkg, migrates from Spaced Repetition) — [listing](https://community.obsidian.md/plugins/qard); Decks, Better Recall, Learnie, Learning System — [Decks](https://community.obsidian.md/plugins/decks), [Better Recall](https://community.obsidian.md/plugins/better-recall), [Learnie](https://community.obsidian.md/plugins/learnie), [Learning System](https://community.obsidian.md/plugins/learning-system)
- Kepano's MIT-licensed `kepano/obsidian-skills` repo: Agent Skills teaching coding agents (Claude Code, Codex CLI, OpenCode; agentskills.io spec) to read/write Obsidian formats; installable via `/plugin marketplace add kepano/obsidian-skills` — [saify.me](https://www.saify.me/blog/kepano-obsidian-skills-agent-vault); [Medium](https://kurtis-redux.medium.com/obsidians-official-skills-are-here-it-s-time-to-let-ai-plug-into-your-local-vault-6c149aae84f6)

### Inferences
- The fragmentation is the opportunity: a learner in Obsidian must assemble ~3–5 plugins (Copilot/Smart Connections for AI, Spaced Repetition or Anki sync for review, Excalidraw for diagrams, Templater/Dataview for structure) with separate settings and data formats. Amber can ship this as one integrated loop (ingest → AI explain → generate cards → FSRS review → concept graph).
- The AI-plugin norm in this community is BYOK + OpenAI-compatible endpoint + Ollama/LM Studio for local, with keys in an OS keychain and explicit "where your data goes" disclosures. Privacy-sensitive users will expect the same from Amber.
- The jump of Copilot to #1 weekly and its pivot to "agent host" (OpenCode/Claude Code/Codex) shows demand for agentic AI over personal notes; FSRS is the de facto standard for SRS.
- Background knowledge, unverified here: plugin API is TypeScript (`obsidian` npm package, `Plugin` class with `onload`, `registerView`, `addCommand`, `registerMarkdownPostProcessor`, Vault/MetadataCache/Workspace APIs); plugins run with full Node/Electron access on desktop (no sandbox), a known security concern; Obsidian_to_Anki (Pseudonium) syncs via AnkiConnect; Text Generator is an older BYOK writing plugin.

### Gaps
- No exact current download/star numbers for Smart Connections, Text Generator, Obsidian_to_Anki, Excalidraw GitHub.
- Copilot license pricing not found (README links to pricing page only).
- Could not confirm whether the new community directory added plugin security review/sandboxing (Obsidian "future of plugins" blog post exists — [obsidian.md/blog/future-of-plugins](https://obsidian.md/pl/blog/future-of-plugins/) — but contents not retrieved).

## 4. Business model, pricing, team, users

### Takeaway
Bootstrapped, user-funded, tiny team (~9 people); the app is free for everyone including commercial use since Feb 2025; revenue comes from Sync ($4/mo annual), Publish ($8/site/mo annual), optional Catalyst ($25 one-time) and optional Commercial license (~$50/user/yr). User base commonly cited at ~1M+, with unverified estimates of 1.5M MAU and ~$25M ARR.

### Cited Findings
- Since 2025-02-20, Obsidian is free for commercial use; the Commercial license is no longer required but remains an optional way for organizations to support — [Obsidian blog: Free for work](https://obsidian.md/blog/free-for-work/); license page: free for personal, commercial and non-profit use — [Obsidian license](https://obsidian.md/de/license)
- Pricing (from pricing-page snippets): Sync $4/user/month billed annually (sync, E2E encryption, version history); Publish $8/site/month billed annually; Catalyst one-time $25 (early access/insider builds, community badges); Commercial license optional, ~$50/user/year (figure seen on RU/RO/DE pricing pages, not confirmed on EN snippet); 40% discount on Sync/Publish for students, faculty, nonprofit staff; Sync/Publish refundable within 7 days — [Obsidian pricing](https://obsidian.md/pricing); [RU pricing](https://obsidian.md/ru/pricing)
- Catalyst members get early access to features such as the CLI (1.12.0 EA) — [DEV Community](https://dev.to/shimo4228/obsidians-official-cli-is-here-no-more-hacking-your-vault-from-the-back-door-3123)
- Company says it is "100% supported by our users, not investors" and "a small team focused on helping you think better" — [Obsidian About](https://obsidian.md/about) (via search snippet)
- Team: 5 full-time in kepano's 2021 spotlight; a 2026 note reports 9 employees (incl. office cat Sandy), 3 engineers — [Substack note](https://substack.com/@signalhub/note/c-239041361) (secondary)
- Founders Shida Li and Erica Xu built Obsidian as a side project from Dynalist; Steph Ango (kepano) joined full-time as CEO in 2023 — [Forum: "I'm joining Obsidian full-time as CEO"](https://forum.obsidian.md/t/im-joining-obsidian-full-time-as-ceo/53919); [Taskade history](https://www.taskade.com/blog/obsidian-history)
- Users: ~1 million estimate based on app-bundle downloads (older interview); 1.5M MAU and +22% YoY claimed by Taskade (Mar 2026) without primary source; ~$25M ARR in secondary sources — [Fueler stats](https://fueler.io/blog/obsidian-usage-revenue-valuation-growth-statistics); [Taskade](https://www.taskade.com/blog/obsidian-history) — all unverified
- Third-party summary: commercial use free, paid extras (sync) cited as a downside — [Capterra](https://www.capterra.com/p/236468/Obsidian/reviews/); [Lark pricing explainer](https://www.larksuite.com/blog/obsidian-pricing)

### Inferences
- Model to borrow: free, fully functional local app + paid convenience services that cost real money to run (sync, hosting). For Amber, the analog is free local app (BYOK/local models) + paid hosted AI credits / sync, with a student discount (Obsidian uses 40%).
- No telemetry/VC dependence is part of the brand promise; Amber's AI costs make pure "no-investor, tiny team" harder, but transparency about where data goes is replicable.
- Background knowledge, unverified here: Sync has Standard (~1 GB, 1 vault, 5 MB file) and Plus (~10 GB+, 10 vaults, 200 MB files) tiers; prices historically $4/$8–10 per month.

### Gaps
- Exact current Sync tiers/storage and whether prices changed in 2026 (pricing page not fetchable).
- No primary 2025–2026 official user count or revenue figure found.

## 5. Localization: Russian and Kazakh; RU/CIS community

### Takeaway
Russian is fully supported (app, website and help docs); Kazakh is not in Obsidian's translation list at all, while related Central Asian languages are present (Uzbek complete; Kyrgyz and Tatar in progress). This is a concrete gap Amber can fill for KZ users.

### Cited Findings
- Official translations repo lists 73 language entries: 51 app translations complete (✅), 22 in progress (🚧) — [GitHub obsidianmd/obsidian-translations](https://www.github.com/obsidianmd/obsidian-translations)
- Russian (ru): App ✅, Website ✅, Help ✅ — [obsidian-translations](https://www.github.com/obsidianmd/obsidian-translations)
- Kazakh (kk) is absent from the table; Uzbek (uz) App ✅; Kyrgyz (ky) 🚧; Tatar (tt) 🚧; Azerbaijani 🚧; Ukrainian ✅ (app+help); Belarusian ✅; Georgian ✅ — [obsidian-translations](https://www.github.com/obsidianmd/obsidian-translations)
- Translations are volunteer-driven via PRs to the translations repo — [Obsidian Help: translations](https://obsidian.md/help/translations); [forum volunteer megathread](https://forum.obsidian.md/t/app-interface-and-documentation-translation-volunteer-megathread/3628)
- RU translation quality issues reported (bug in Russian mobile tab-menu string; UI reverting to Russian when switching to English) — [Forum: Bug with Russian translation](https://forum.obsidian.md/t/bug-with-russian-translation/104059); [Forum: reverts to Russian](https://forum.obsidian.md/t/cannot-switch-obsidian-ui-language-to-english-reverts-to-russian/111023)
- Community plugins are mostly English-only; a community plugin "Trans Hub Localizer" exists for multilingual plugin UI localization — [Forum](https://forum.obsidian.md/t/trans-hub-localizer-community-plugin-for-multilingual-ui-localization/116356)

### Inferences
- Core app in Russian, but the plugins that provide learning/AI features are largely English-only, so a Russian-speaking student gets a mixed-language experience. A natively RU/KZ/EN Amber has a real differentiation.
- Background knowledge, unverified here: active Russian-language Obsidian communities exist on Telegram and Habr; payments for Sync from Russia are complicated by sanctions-related card restrictions.

### Gaps
- No sourced data on size of RU/CIS or Kazakhstan Obsidian user base, Telegram communities, or payment availability in RU/KZ.

## 6. Weaknesses relevant to learners

### Takeaway
For learners, Obsidian's main weaknesses are a steep, DIY learning curve; no built-in study/review mode (spaced repetition, quizzes) — all via third-party plugins; no built-in AI by deliberate choice; plugin overload; and English-centric ecosystem and tutorials.

### Cited Findings
- Steep learning curve, plugin complexity, limited official tutorials/onboarding are top complaints — [Capterra](https://www.capterra.com/p/236468/Obsidian/reviews/); [G2](https://www.g2.com/products/obsidian); [DEV review 2026](https://dev.to/onsen/obsidian-review-2026-honest-opinion-after-3-years-1pif); [Productive Matters: Obsidian is too complicated](https://productivematters.substack.com/p/obsidian-is-too-complicated)
- Plugin overload: users overwhelmed by 8,255 plugins — [Obsidian Forum](https://forum.obsidian.md/t/there-are-8-255-plugins-as-of-2026-09-30-feeling-sad-and-overwhelmed/118891); many popular plugins unmaintained (Calendar last release 2021) — [Lilach Bullock](https://www.lilachbullock.com/best-obsidian-plugins/)
- Spaced repetition exists only as community plugins (Spaced Repetition, Retain, Qard etc.) — [community listing](https://community.obsidian.md/plugins/obsidian-spaced-repetition)
- No built-in agents/AI: Obsidian said in Sept 2025 it is not adding agents ("we don't have to. We'll let the AI labs focus on that") — [kepano on X](https://x.com/kepano/status/1969035924152738238); [Boris Mann summary](https://blog.bmannconsulting.com/3lxsrmot7ec2c)
- Beginners over-structure early and imitate tutorial vaults — [Obsidian Forum](https://forum.obsidian.md/t/observed-beginner-failure-patterns-proposal-minimal-mode-onboarding/111825)
- Local vault not encrypted; E2E Sync is paid — [Obsidian Help: Sync security](https://obsidian.md/help/sync/security)

### Inferences
- The gap Amber targets: a learner wants "turn my material into understanding + retention" — Obsidian gives a blank canvas and makes them become a system-builder first. Amber should provide the system (guided study flows, auto-generated cards, mastery tracking) while keeping Obsidian's data ownership.
- Avoid: requiring Markdown literacy, empty-state vaults, configuration-before-value, and plugin-store dependency for core learning features.

### Gaps
- No quantitative studies of student use of Obsidian or churn data.

## 7. Recent developments 2025–2026 and official AI stance; what makes Obsidian beloved

### Takeaway
Obsidian's 2025–26 strategy is "be the best AI-agnostic substrate, not an AI app": no built-in AI, but open formats, an official CLI (Feb 2026), official Agent Skills from the CEO, and a new community directory. Meanwhile core features keep maturing (Bases, Web viewer, kanban, RTL, Settings redesign). Love for Obsidian rests on ownership, privacy, speed, extensibility, and a values-driven, user-funded company.

### Cited Findings
- Kepano (Sept 2025): "AI agents built into cloud apps will always be sub-par compared to state of the art agents that you can use with Obsidian... your Obsidian data is in your control, in plain text formats that are ideal for LLMs to process"; users can bring Claude, Gemini, Codex or local models, or none, and "enjoy not seeing sparkly AI buttons everywhere" — [kepano on X](https://x.com/kepano/status/1969035924152738238)
- Kepano (Jan 2026): "As hyped as Claude Code + Obsidian is, I have no desire to upload my personal unencrypted vault data to Anthropic or anyone else"; endorses private inference/confidential computing — [kepano on X](https://x.com/kepano/status/2011114444051394801)
- AI decisions must fit the privacy manifesto; productivity tools "need community more than AI" — [Boris Mann blog](https://blog.bmannconsulting.com/3lxsrmot7ec2c)
- Official Agent Skills (kepano/obsidian-skills) instead of an "Ask AI" button — [saify.me](https://www.saify.me/blog/kepano-obsidian-skills-agent-vault)
- Counter-view in the community: "Keep AI out of your (Obsidian) vault" — [ssp.sh](https://www.ssp.sh/brain/using-obsidian-with-ai/)
- 2026 release timeline: CLI (1.12, Feb–Mar); Settings window, image viewer (1.13, May–Jul); color highlights, Bases kanban, RTL, open external .md files, default Markdown app, Quick Look (1.14, Sep–Oct); relevance search, faster Mermaid/plugins/canvas, Bases filter reorder, CLI heading insertion (1.15 EA, Oct–Nov) — [changelog 1.12.4](https://obsidian.md/changelog/2026-02-27-desktop-v1.12.4/); [1.13](https://obsidian.md/changelog/2026-07-30-desktop-v1.13.4/); [1.14](https://obsidian.md/changelog/2026-10-05-desktop-v1.14.4/); [1.15.0](https://obsidian.md/changelog/2026-10-22-desktop-v1.15.0/); [1.15.1](https://obsidian.md/changelog/2026-11-03-desktop-v1.15.1/)
- Publish 2026.10.27: emoji-marker colored highlights, Mermaid rendered with "Pele" (zoom/pan, site colors) — [Publish changelog](https://obsidian.md/changelog/2026-10-27-publish/)
- New Obsidian Community directory launched May 2026; ecosystem >8,000 projects — [Obsidian Oct 2026 blog (RO)](https://obsidian.md/ro/blog/2026-obsidian-october/)
- Why it's popular: MacStories analysis — [MacStories](https://www.macstories.net/news/obsidians-popularity-explained/); founder interview on note-making — [Ness Labs](https://nesslabs.com/?p=11676); kepano profile — [TfT Hacker](https://tfthacker.substack.com/p/getting-to-know-the-ceo-of-obsidian)

### Inferences
- Beloved because: (1) data ownership / "file over app" (kepano's essay of that name, background knowledge); (2) privacy, no telemetry, E2E Sync; (3) speed and offline; (4) infinite customization; (5) indie, user-funded, principled company with transparent CEO; (6) generous free tier, now free for work.
- For Amber, the strategic tension: Obsidian deliberately leaves AI to the user, which creates exactly the gap of an integrated AI learning app — but Obsidian's audience has strong privacy expectations. Amber should (a) offer local-model/BYOK paths (Ollama-compatible), (b) keep learner data in open, exportable formats (Markdown, JSON Canvas), (c) be explicit about what leaves the device, (d) consider exposing CLI/URI/MCP hooks so external agents can operate on Amber data, mirroring Obsidian's CLI + Skills approach.
- Avoid: "sparkly AI buttons everywhere", hidden cloud upload of notes, proprietary lock-in formats, and a plugin-dependent core experience.

### Gaps
- No official Obsidian blog post with a formal AI policy was retrieved (only CEO posts on X and secondary summaries).
- Could not verify whether Obsidian ships any MCP server officially (only CLI + Skills found).
