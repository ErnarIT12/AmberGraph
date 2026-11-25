# Technical Stack for Amber (local-first AI learning desktop app, BYOK + local models, RU/KZ/EN)

Research date: 2026-11-25. Budget-limited pass (15 tool calls). Primary evidence comes from the `package.json` and `Cargo.toml` files of the reference apps (Jan, Cherry Studio), official Tauri and Electron docs, Hugging Face model cards and arXiv. Items marked **[background, unverified this session]** are standard knowledge I did not re-check with a source in this pass. Treat them as hypotheses for the report writer.

---

## 1. Desktop shell: Tauri 2 vs Electron (2026)

### Takeaway
Tauri 2 wins on installer size and idle memory by roughly an order of magnitude. It also has a Rust backend that suits local inference, sidecars and keychain work. Its main cost is three different WebView engines, and Linux WebKitGTK is the weak spot: GPU/DMABUF crashes, plus AppImage size and glibc constraints. Electron ships a known Chromium plus Node, with the most mature AI-app ecosystem (Cherry Studio and most commercial AI desktop apps). For a RU/KZ learning app with heavy Markdown, graph and editor UI, and local models, either works. Tauri 2 fits best if the team accepts Rust and tests on Linux. Electron fits best if time-to-market and copying Cherry Studio's patterns matter more.

### Cited Findings
- **Bundle size:** Tauri hello-world is about 3 MB vs about 85 MB for Electron. A complex six-window app comes to 8.6 MB vs 244 MB — [tech-insider.org](https://tech-insider.org/tauri-vs-electron-2026/); same 8.6 MiB vs 244 MiB in the Hopp benchmark — [dev.to/gethopp](https://dev.to/gethopp/tauri-vs-electron-performance-bundle-size-and-the-real-trade-offs-1el4). The Better Stack July 2026 comparison measured 57 MB (Tauri) vs 323 MB (Electron) for its test app — [betterstack.com](https://betterstack.com/community/guides/scaling-nodejs/tauri-vs-electron-vs-deno-vs-electrobun/).
- **Memory:** Idle memory is about 30–50 MB for Tauri vs 120–400 MB for Electron — [devtoolpicks.com](https://devtoolpicks.com/blog/tauri-vs-electron-indie-hackers-2026). The Hopp measurement under load was about 172 MB (Tauri) vs 409 MB (Electron) — [dev.to/gethopp](https://dev.to/gethopp/tauri-vs-electron-performance-bundle-size-and-the-real-trade-offs-1el4). A summary of these comparisons puts Tauri at roughly 25x smaller bundles and 50–75% less memory, with the caveat that it runs on three different browser engines — [eltexsoft.com](https://eltexsoft.com/blog/cross-platform-desktop-app-development-you-re-arguing-about-the-wrong-number/).
- **Source quality:** Many 2026 "Tauri vs Electron" articles are SEO content that cite stale Electron versions (34.x). Another page lists Electron 44 as current stable in August 2026 — [tech-insider.org](https://tech-insider.org/tauri-vs-electron-desktop-app-framework-2026/). Cherry Studio's `package.json` pins Electron 45.2.2 — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- **Linux WebKitGTK:** The official Tauri docs say NVIDIA setups in particular can produce anything from a blank window to subtle rendering bugs. The workarounds are `WEBKIT_DISABLE_DMABUF_RENDERER=1`, which costs performance, and `__NV_DISABLE_EXPLICIT_SYNC=1` for the Wayland Error 71 crash — [Tauri: Linux Graphics Issues](https://v2.tauri.app/develop/debug/linux-graphics/).
- **2026 production reports:** A Block/Buzz PR from July 2026 adds startup workarounds because the WebKitGTK dmabuf renderer aborts the web process, leaving no window — [github.com/block/buzz PR 3271](https://github.com/block/buzz/pull/3271). VoiceStudio moved CI to Ubuntu 24.04 to bundle a newer WebKitGTK in its AppImage, which raised the minimum to glibc 2.39 — [VoiceStudio PR 1007](https://github.com/debpalash/VoiceStudio/pull/1007).
- **AppImage:** Tauri docs advise building on the oldest distro you support that still has WebKitGTK 4.1. Bundling can grow an AppImage from a few MB to 70 MB or more — [Tauri AppImage docs](https://v2.tauri.app/distribute/appimage/); [HackerNoon "Six months with Tauri"](https://hackernoon.com/six-months-with-tauri-the-benefits-and-the-bill). Bundled GTK libraries caused Wayland crashes in AppImages, and the fix was to exclude them — [dev.to](https://dev.to/fengzeng/fixing-wayland-crashes-in-tauri-appimage-linuxdeploy-gtk-issue-1381).
- **Jan (Tauri reference app):** It uses `tauri` 2.8.5 with plugins `http`, `store`, `updater` 2.14, `shell`, `single-instance`, `deep-link`, `notification`, `os` and `log`. It also ships its own local plugins `tauri-plugin-llamacpp`, `-rag`, `-vector-db`, `-hardware`, `-mlx` (macOS) and `-websearch`, plus `keyring` 3, `rmcp` 3.2.0 (Rust MCP SDK), `genai` 0.7 (multi-provider LLM client in Rust), `sqlx` (sqlite) and `reqwest` — [Jan src-tauri/Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).
- **Cherry Studio (Electron reference app):** Electron 45.2.2, electron-builder 26.15.6 and electron-updater 6.7.0 — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- **Msty:** Sources conflict on its framework. A competitor's page calls it Electron — [purpledoubled.github.io](https://purpledoubled.github.io/locally-uncensored/blog/locally-uncensored-vs-msty.html) — while another site claims "no Electron footprint" — [local-llm.net](https://www.local-llm.net/tools/msty/). Msty Studio Desktop was a separate rewrite, in alpha in June 2025 — [Msty blog](https://msty-studio-site.nuxt.dev/blog/announcing-studio-desktop).

### Inferences
- **[background, unverified this session]** Electron apps: Obsidian, Cursor (VS Code fork), Claude Desktop, LM Studio, AnythingLLM Desktop, Logseq (desktop), AFFiNE (desktop), SiYuan, Cherry Studio and ChatGPT for Windows. Tauri apps: Jan (confirmed above via Cargo.toml) and a growing set of smaller tools. Nearly every major commercial AI desktop app uses Electron, and Jan is the flagship open-source Tauri AI app.
- **[background, unverified this session]** Tauri 2 security model: capability and permission ACLs per window and per command, no Node in the renderer, isolation pattern and CSP. In Electron the defaults are now `contextIsolation` and sandbox, but the team must keep preload and IPC discipline. Tauri 2 ships iOS/Android targets (stable since Oct 2024), but the mobile plugin ecosystem is thinner. For Amber, mobile reach would be a real plus for Tauri, so a later companion app could reuse the React UI.
- **[background, unverified this session]** Auto-update: Tauri uses `tauri-plugin-updater` with mandatory Ed25519-signed update bundles and a static JSON or server endpoint (Jan uses it). Electron uses `electron-updater` with GitHub Releases or S3 (Cherry uses it). Both need OS code signing: Apple Developer ID plus notarization, and on Windows Authenticode (Azure Trusted Signing is the cheapest option). The Microsoft Store and winget lower SmartScreen friction.
- For Amber's target region (KZ/RU users, many on Windows), WebView2 is evergreen Chromium on Windows 10/11, so the Tauri inconsistency risk centers on macOS WKWebView (Safari quirks) and Linux. If Linux is a secondary target, Tauri's main risk is acceptable.
- Jan shows a practical Tauri pattern: put heavy, native AI concerns (llama.cpp, RAG, vector DB, hardware detection) into Rust plugins. That is the strongest argument for Tauri for Amber.

### Gaps
- No primary, reproducible 2026 benchmark of an equivalent AI chat app in both shells. Most numbers come from blogs.
- I did not verify LM Studio's, AnythingLLM's or Claude Desktop's shell from their repos or binaries in this session.
- No check on Tauri 2 mobile maturity in late 2026, or on whether Tauri has shipped a CEF/Chromium backend option (it was discussed for Linux consistency).

---

## 2. Frontend stack: React, UI, state, editors, graph visualization

### Takeaway
The AI-desktop convergence stack in 2026 is React 19 + Vite + TypeScript + Tailwind 4 (+ shadcn/ui). Cherry Studio has moved to React 19.3, Tailwind 4.3 and Tiptap 3. For Markdown notes, Tiptap 3 (or BlockNote on top of it) handles rich editing and CodeMirror 6 handles source mode.

### Cited Findings
- Cherry Studio: React ^19.3.1, tailwindcss ^4.3.3 with `@tailwindcss/vite`, tailwind-merge, Tiptap 3.26.1 (core, react, starter-kit, plus `@tiptap/y-tiptap` for Yjs collaboration), CodeMirror 6 via `@uiw/react-codemirror` 4.25.7, `swr` for data fetching, i18next ^23 + react-i18next ^14 + i18next-cli. No Redux or Zustand at the top level of package.json — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).

### Inferences
- **[background, unverified this session]** Editor options:
  - **Tiptap 3** (ProseMirror) is the most mature, with an MIT core and paid Pro extensions. It has Markdown import/export via an extension and Yjs collaboration.
  - **BlockNote** is a Notion-style block editor on Tiptap/ProseMirror. It is fast to ship, but its Markdown round-trip is lossy.
  - **Lexical** (Meta) is fast, but its Markdown support is thinner.
  - **Milkdown** is Markdown-first, built on ProseMirror and remark, and gives the best fidelity to plain `.md` files.
  - **CodeMirror 6** is the Obsidian-style approach: live-preview Markdown in a code editor, and the best choice if notes are plain `.md` files on disk.

  For Amber, plain Markdown files point to CodeMirror 6 with live preview or to Milkdown, with Tiptap reserved for rich study cards.
- **[background, unverified this session]** Graph visualization options:
  - **Sigma.js + graphology** uses WebGL and handles 10k+ nodes. It is the best choice for an Obsidian-like global graph.
  - **react-force-graph** has 2D/3D variants (canvas/WebGL, d3-force). It is easy to use but heavier at scale.
  - **Cytoscape.js** has rich layouts and graph algorithms and suits concept maps. It uses canvas and is slower beyond about 5k nodes.

  Suggested split: Sigma.js for the vault graph and Cytoscape or React Flow for small, editable concept maps.
- State: Zustand for UI state plus TanStack Query for async/IPC caching is the common lightweight pairing. Cherry uses SWR instead.

### Gaps
- I did not fetch Jan's `web-app/package.json` to confirm its UI stack (reported as React + Tailwind + Zustand), and I did not check AFFiNE (BlockSuite) or SiYuan (custom Lute engine) editor internals.

---

## 3. Storage: SQLite, Markdown files, vectors, full-text search

### Takeaway
Use SQLite as the single local database, with FTS5 for keyword search and sqlite-vec for vectors. Keep user notes as plain Markdown files on disk, with SQLite as a rebuildable index. LanceDB is the alternative if corpora grow beyond about 100k chunks or multimodal data is needed, at the cost of heavier native dependencies. For Kazakh, BM25 with morphological stemming is a strong baseline, so hybrid search is mandatory.

### Cited Findings
- Cherry Studio uses `better-sqlite3` 13.0.3, `drizzle-orm` ^0.44.5 + drizzle-kit, `sqlite-vec` (fork `@aiany/sqlite-vec` 0.1.10-alpha), `@vectorstores/*` readers, `@huggingface/transformers` 4.2.0 and `onnxruntime-node` 1.25.1 for local embeddings — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- Jan uses `sqlx` (sqlite) and custom `tauri-plugin-vector-db` and `tauri-plugin-rag` Rust plugins — [Jan Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).
- **sqlite-vec:** It is a pure C extension with vector virtual tables that runs wherever SQLite runs. It lacks advanced ANN index types and GPU support. One analysis noted its last commit as 2026-05-18, roughly five months of quiet — [pistack.xyz guide 2026-10-13](https://www.pistack.xyz/posts/2026-10-13-embedded-vector-search-lancedb-sqlite-vec-pgvector-guide/); [Marco Bambini, State of Vector Search in SQLite](https://marcobambini.substack.com/p/the-state-of-vector-search-in-sqlite).
- **LanceDB:** It is embedded and offers vector, full-text and SQL queries in one system, but pulls native dependencies. Rule of thumb: sqlite-vec for portable datasets under about 100k vectors (brute force), LanceDB at disk or object-storage scale — [pistack.xyz](https://www.pistack.xyz/posts/2026-10-13-embedded-vector-search-lancedb-sqlite-vec-pgvector-guide/); [LanceDB embedded](https://www.lancedb.com/lp/embedded-oss).
- **Kazakh retrieval:** On an open 300-query Kazakh Wikipedia benchmark (8,370 passages), BM25 plus a morphological stemmer beat two of three multilingual dense models (LaBSE, Granite) — [HF discussion, kaz-rag-search-benchmark](https://huggingface.co/datasets/Tim2190/kaz-rag-search-benchmark/discussions/2).

### Inferences
- **[background, unverified this session]** Library choice by shell:
  - Tauri: `tauri-plugin-sql` (sqlx-based, JS API) is simple, but loading the sqlite-vec extension is easier with `rusqlite` + `sqlite-vec` crate in a custom Rust command.
  - Electron: better-sqlite3 + sqlite-vec + drizzle (exactly Cherry's stack).
  - libSQL/Turso offers native vector columns and optional sync, which fits a future "sync across devices" feature.
  - Tantivy (Rust Lucene-like) beats FTS5 on ranking and analyzers, but has no Kazakh stemmer out of the box.
  - Orama (pure TS, in-memory with persistence) suits small corpora and in-renderer search.
- Because the stock SQLite FTS5 tokenizers (`unicode61`, `porter`) do not stem Russian or Kazakh, Amber should add a custom tokenizer or pre-stem text. Snowball has Russian, and a Kazakh Snowball/morphology stemmer would be needed. Then combine BM25 with dense scores via reciprocal rank fusion (RRF).
- Plain `.md` files plus a SQLite index (Obsidian/Logseq model) give portability, git-friendliness and user trust. That matches the "local-first" positioning.

### Gaps
- No verified 2026 benchmark of sqlite-vec vs LanceDB inside a desktop app, and no check of whether sqlite-vec has had a 1.0 release.
- No verified source for a production-grade open Kazakh stemmer.

---

## 4. LLM provider abstraction, streaming over IPC, MCP

### Takeaway
Vercel AI SDK (v6/v7) is the de facto TypeScript multi-provider layer. Cherry Studio runs ~25 `@ai-sdk/*` providers plus `@ai-sdk/openai-compatible`. In Tauri, run the AI SDK in the WebView with `@tauri-apps/plugin-http`'s `fetch`, which avoids CORS, or run providers in Rust (Jan uses the `genai` crate) and stream tokens to the UI via Tauri Channels/events. For MCP, use `@modelcontextprotocol/sdk` (Node) or `rmcp` (Rust).

### Cited Findings
- Cherry Studio dependencies: `ai` 6.0.185 plus `@ai-sdk/openai`, `anthropic`, `google`, `google-vertex`, `azure`, `amazon-bedrock`, `mistral`, `cohere`, `groq`, `xai`, `togetherai`, `cerebras`, `perplexity`, `huggingface`, `openai-compatible`, `gateway` and `open-responses`. It also uses `@anthropic-ai/sdk`, `@anthropic-ai/claude-agent-sdk` and `@modelcontextprotocol/sdk` 1.32.2 — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- AI SDK 7.x was on npm by late 2026; unpkg lists `ai@7.0.173`. Its UI stream protocol is SSE with JSON data parts, and `useChat` also supports a plain text stream protocol — [AI SDK stream protocol docs (unpkg ai@7.0.173)](https://app.unpkg.com/ai@7.0.173/files/docs/04-ai-sdk-ui/50-stream-protocol.mdx).
- A non-JS backend must emit the exact UI-message SSE format `useChat` expects, or the UI shows nothing — [dev.to](https://dev.to/ethan_5b3022150e2c07a4030/your-custom-ai-sdk-backend-returns-200-ok-and-the-chat-ui-still-shows-nothing-3pfp).
- **Tauri streaming pattern:** reqwest + `futures_util::StreamExt` reads the provider's SSE in Rust and emits each chunk as a Tauri event — [dev.to/hiyoyok](https://dev.to/hiyoyok/gemini-streaming-in-rust-tauri-real-time-ai-responses-without-the-jank-4j4e). Another pattern routes a custom `fetch` through a Tauri `stream_fetch` command, with fallback to `window.fetch` — [HF space stream.ts](https://huggingface.co/spaces/maltose1/work-house/blob/main/app/utils/stream.ts).
- **tauri-plugin-http:** It routes requests through Rust, so browser CORS does not apply, and `res.body` is a ReadableStream — [tauri-plugins-http guide](https://stuffbucket.github.io/skills/catalog/tauri-plugins-http/). The unofficial `tauri-plugin-cors-fetch` says SSE and streaming are not supported, so avoid it for LLM streaming — [docs.rs tauri-plugin-cors-fetch 4.0.0](https://docs.rs/tauri-plugin-cors-fetch/4.0.0).
- Jan uses `genai` 0.7 (Rust multi-provider client), `rmcp` 3.2.0 (Rust MCP) and `agent-client-protocol` — [Jan Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).

### Inferences
- **[background, unverified this session]** LangChain.js is heavier and less ergonomic for UI streaming. Use it only if you need its document loaders, and note Cherry uses `@vectorstores/readers` instead. LiteLLM is a Python proxy, a poor fit for a desktop bundle unless you ship a Python sidecar. OpenRouter is a useful single BYOK option but is a cloud intermediary, not an abstraction library.
- **Recommendation for Amber (Tauri):** call providers via the AI SDK in the renderer with `fetch: tauriFetch`, and keep keys out of JS by having Rust inject the auth header. Alternatively, use a Rust command that pulls the key from the keychain and streams via `tauri::ipc::Channel`. Local runtimes (Ollama, LM Studio, llama-server, vLLM) all expose OpenAI-compatible `/v1/chat/completions`, so `@ai-sdk/openai-compatible` covers them plus DeepSeek, Mistral and others. Use dedicated providers for Anthropic and Gemini to keep caching, thinking and tool features.
- Keeping API keys in Rust and out of the WebView limits exposure if the renderer is compromised (XSS via rendered Markdown or LLM output).

### Gaps
- I did not verify the exact AI SDK v7 API for a custom transport in `useChat` (`DefaultChatTransport` with a custom fetch).
- No verified 2026 status of MCP spec features (remote OAuth, elicitation) in each SDK.

---

## 5. Local models: runtime, multilingual embeddings, small LLMs for Russian and Kazakh

### Takeaway
Bundle llama.cpp (`llama-server` sidecar or Rust bindings, as Jan does) and also detect an existing Ollama or LM Studio. For embeddings, BGE-M3 and multilingual-e5-large(-instruct) are the strongest documented baselines for Kazakh. Qwen3-Embedding has no published Kazakh retrieval numbers. For chat, ISSAI KazLLM 8B (Llama-3.1, non-commercial license) is the Kazakh-specific option. General Qwen and Gemma models are commercially licensed alternatives.

### Cited Findings
- Jan ships a `tauri-plugin-llamacpp` (local plugin) and `tauri-plugin-mlx` (macOS), plus a hardware-detection plugin — [Jan Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).
- Cherry Studio runs local embeddings via `@huggingface/transformers` 4.2.0 + `onnxruntime-node` 1.25.1 — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- **Kazakh Belebele retrieval:** BGE-M3 scores 84.6 recall@1 and multilingual-e5-large-instruct 82.4, vs 78.0 for a Kazakh-tuned EmbeddingGemma-300M. Base EmbeddingGemma-300M scores 60.7 — [arXiv 2611.16399, Saidzoda-Kazakh-EmbeddingGemma-300M](https://arxiv.org/pdf/2611.16399). A Central Asian variant covers Tajik, Kazakh, Uzbek and Kyrgyz — [arXiv 2611.11471](https://arxiv.org/pdf/2611.11471).
- **kazakh-e5-rag-embedding card:** multilingual-e5-large reaches 69.13% Hits@1 on WikiFullCorpus and 86.27% on KazQAD-100 (self-reported) — [HF shyngys879/kazakh-e5-rag-embedding](https://huggingface.co/shyngys879/kazakh-e5-rag-embedding).
- Qwen3-Embedding is evaluated on MMTEB without a Kazakh breakdown — [arXiv 2506.05176](https://arxiv.org/pdf/2506.05176). A vocab-trimmed Kazakh variant of Qwen3-Embedding-0.6B exists, but its card shows no scores — [HF alphaedge-ai/Qwen3-Embedding-kaz-32768](https://huggingface.co/alphaedge-ai/Qwen3-Embedding-kaz-32768).
- **ISSAI KAZ-LLM:** Officially released 10 Dec 2024 in six variants: Llama-3.1-KazLLM-1.0 in 8B and 70B, each with AWQ4 and GGUF4 versions. The license is **CC-BY-NC-4.0 (non-commercial)**. It supports Kazakh, Russian and English, with some Turkish — [ISSAI KAZ-LLM release](https://issai.nu.edu.kz/2024/12/10/official-release-of-the-issai-kaz-llm-open-source-model-is-available/); [HF model card](https://huggingface.co/issai/LLama-3.1-KazLLM-1.0-8B/blob/main/README.md); [HF collection](https://huggingface.co/collections/issai/issai-kazllm-10).
- A national KazLLM effort (Feb 2025, 140+ researchers from 26 institutions building a Kazakh corpus) points to ISSAI's Hugging Face for the open version — [gov.kz](https://www.gov.kz/memleket/entities/sci/press/news/details/937206?lang=ru).

### Inferences
- **Embedding default:** BGE-M3 (568M, 8k context, dense+sparse+multi-vector, MIT) — **[background]** license and features are not re-verified here. It runs via ONNX in Node/Rust (`fastembed-rs`, `ort`) or via Ollama (`bge-m3`). Fallback: multilingual-e5-small or base for low-RAM machines. Offer Qwen3-Embedding-0.6B as an option but A/B it on a RU/KZ eval set first.
- **Chat models [background, unverified this session]:** Qwen3 (4B/8B, and Qwen3.5 if released) and Gemma 3 (4B/12B) are decent at Russian, weaker at Kazakh. KazLLM-8B is better at Kazakh but non-commercial. For a commercial Amber, KazLLM can only be a user-downloaded optional model, never bundled. Check ISSAI's HF for any newer, permissively licensed release (e.g., Gemma- or Qwen-based Kazakh models). Also check AlemLLM or other Kazakh models from Kazakh companies, which I could not verify in this pass.
- **Hardware tiers:** 8 GB RAM fits a 3–4B Q4 model plus a small embedder. 16 GB fits an 8B Q4 model plus BGE-M3.

### Gaps
- Not verified: 2026 ISSAI releases (KazLLM 2.0?), the MTEB multilingual leaderboard ranking for Kazakh/Russian (ruMTEB), jina-embeddings-v3 Kazakh performance (its license is CC-BY-NC, which also limits commercial use **[background]**), and Qwen3-Embedding Kazakh retrieval.

---

## 6. Secure API key storage (BYOK)

### Takeaway
Use the OS keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service). In Tauri, that means the `keyring` crate in a custom command, as Jan does with `keyring` 3, or a community keyring plugin. In Electron, use `safeStorage`, but detect the Linux `basic_text` fallback, which is effectively plaintext. Stronghold is still officially listed but is a heavy, password-based vault.

### Cited Findings
- Jan uses the `keyring` crate v3 — [Jan Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).
- `tauri-plugin-stronghold` is still in the official docs with release v2.3.1 (Oct 27, 2025). I found no deprecation notice — [Tauri Stronghold release](https://v2.tauri.app/release/stronghold/); [Tauri Stronghold plugin](https://v2.tauri.app/plugin/stronghold).
- Community alternatives: `tauri-plugin-keyring-store` ("Stronghold-inspired", backed by the OS credential store via keyring-core, no encrypted snapshot file) — [docs.rs](https://docs.rs/crate/tauri-plugin-keyring-store/latest/source/README.md); `tauri-plugin-secure-storage` (system keyring) — [docs.rs](https://docs.rs/crate/tauri-plugin-secure-storage/1.2.0/features).
- **Electron safeStorage on Linux:** It uses kwallet/kwallet5/kwallet6/gnome-libsecret. If the desktop environment is unrecognized or `--password-store=basic` is set, it falls back to `basic_text` with a hard-coded password, which is effectively unprotected. Detect this with `safeStorage.getSelectedStorageBackend()`. The sync API is deprecated in favor of async variants — [Electron safeStorage docs](https://electronjs.org/docs/latest/api/safe-storage); [Clerk Electron storage](https://clerk.com/docs/reference/electron/storage).

### Inferences
- Amber should store keys in the keychain, never in SQLite, localStorage or settings JSON, and should never return a key to the WebView. Rust (or the Electron main process) attaches the key to outgoing requests. On Linux without a Secret Service, warn the user and offer a passphrase-encrypted fallback (AES-GCM with argon2).

### Gaps
- I did not verify the official Tauri team's 2026 stance on Stronghold vs keyring.

---

## 7. i18n: RU/KZ plural rules, Kazakh scripts, fonts

### Takeaway
Use i18next + react-i18next with the ICU message format (`i18next-icu`) or i18next's built-in `Intl.PluralRules`-based plurals. Russian needs one/few/many/other, while Kazakh needs only one/other. Ship Kazakh Cyrillic (`kk`, the current standard) as the default and treat Latin as a future option: the official 2031 target is uncertain, and one source says the deadlines were removed in September 2026.

### Cited Findings
- Cherry Studio uses i18next ^23, react-i18next ^14, i18next-cli and i18next-resources-to-backend — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).
- **Kazakh Latin timeline:** The 2017 decree targeted 2025. In 2021 the target moved to a phased 2023–2031 plan with a new Latin alphabet — [Astana Times 2021](https://astanatimes.com/2021/02/kazakhstan-presents-new-latin-alphabet-plans-gradual-transition-through-2031/). An April 2026 article still says completion is expected by 2031 — [Astana Times 2026](https://astanatimes.com/2026/04/how-kazakhstans-writing-system-evolved-through-history/). Wikipedia says all target deadlines were removed in September 2026 while spelling rules are refined. That claim is uncorroborated — [Wikipedia: Kazakh alphabets](https://en.wikipedia.org/wiki/Kazakh_alphabets).

### Inferences
- **[background, unverified this session]** CLDR plurals: `ru` uses one (1, 21, 31…), few (2–4, 22–24…), many (0, 5–20, 25–30…) and other (fractions). `kk` uses one and other.
- Use the locale codes `kk-Cyrl`/`kk-KZ` and `kk-Latn`. Latin could be generated by a deterministic transliteration layer, but the 2021 Latin alphabet (with diacritics like ä, ğ, ı, ñ, ö, ş, ū, ü) may still change.
- **Fonts [background]:** Kazakh Cyrillic needs Ә ә, Ғ ғ, Қ қ, Ң ң, Ө ө, Ұ ұ, Ү ү, Һ һ, І і. Inter, Noto Sans, PT Sans, IBM Plex Sans and Roboto cover these. Bundle the font, because system fallback on Linux/WebKitGTK varies.
- LLM prompts should state the script explicitly ("answer in Kazakh, Cyrillic script"), because models drift into Latin or Russian.

### Gaps
- No primary Kazakh government source confirming the September 2026 status of Latinization.

---

## 8. Speech (TTS/STT) for audio-overview features in Russian and Kazakh

### Takeaway
Local TTS: Piper has an official `kk_KZ` "issai" high-quality voice (6 speakers, trained on ISSAI KazakhTTS) and several Russian voices. Local STT: vanilla Whisper is poor on Kazakh (one study reports WER 77%), so offer cloud STT or fine-tuned Kazakh Whisper/ISSAI models. A podcast-style "audio overview" in Kazakh will lean on cloud TTS or a fine-tuned local model.

### Cited Findings
- Piper `kk_KZ/issai/high`: 6 speakers, 22,050 Hz, trained on IS2AI Kazakh_TTS — [rhasspy/piper-voices model card](https://huggingface.co/rhasspy/piper-voices/blob/main/kk/kk_KZ/issai/high/MODEL_CARD). There is also `kk_KZ/raya/x_low` (1 speaker, 16 kHz, CC-BY-4.0 data) — [model card](https://huggingface.co/barisaydin/piper-voices/blob/main/kk/kk_KZ/raya/x_low/MODEL_CARD). Gated community Piper models cover KK and a multilingual KK/RU/EN set — [nur-dev/ait-piper-multilingual](https://huggingface.co/nur-dev/ait-piper-multilingual).
- KazakhTTS dataset: 90+ hours from professional speakers, CC-BY-4.0, with ESPnet recipes — [ISSAI TTS](https://issai.nu.edu.kz/tts); [IS2AI/Kazakh_TTS](https://www.github.com/IS2AI/Kazakh_TTS); [arXiv 2104.08459](https://arxiv.org/abs/2104.08459).
- A 2025 evaluation of Kazakh speech platforms found Soyle best on domain data and Whisper weakest (WER 77.10, BLEU 13.22), needing adaptation for Kazakh — [MDPI Information 16(10):879](https://www.mdpi.com/2078-2489/16/10/879).

### Inferences
- **[background, unverified this session]** Silero has strong Russian TTS and STT models; Kazakh support is unverified. Yandex SpeechKit and Google Cloud TTS/STT support both Russian and Kazakh, which makes them good BYOK cloud options. whisper.cpp (large-v3/turbo) is fine for Russian locally.
- Architecture: an STT/TTS provider interface mirroring the LLM one (local: whisper.cpp, Piper, Silero; cloud: OpenAI, Google, Yandex, ElevenLabs). Run Piper and whisper.cpp as sidecars (Tauri `externalBin` / Electron `extraResources`).

### Gaps
- No search results confirmed Silero Kazakh TTS. I did not verify ISSAI's 2025–2026 STT models (e.g., Kazakh Whisper fine-tunes, "Soyle" availability and licensing) or Yandex SpeechKit's current Kazakh voices.

---

## 9. Recommended reference architecture (synthesis) and reference repos

### Takeaway
**Recommended stack: Tauri 2 + React 19/Vite/TS + Tailwind 4/shadcn + Zustand/TanStack Query.** Notes live as Markdown files, indexed in SQLite (rusqlite) with FTS5 (custom RU/KZ stemming) and sqlite-vec, fused with RRF. LLM calls go through the AI SDK (with `@tauri-apps/plugin-http` fetch, keys injected in Rust) or a Rust `genai` path. A llama.cpp sidecar is bundled alongside Ollama/LM Studio auto-detection. Embeddings use BGE-M3 via ONNX or Ollama. Keys go in the OS keychain via the `keyring` crate. i18n uses i18next with ICU plurals. Updates use `tauri-plugin-updater` with signed bundles, plus OS code signing. Speech uses Piper/whisper.cpp sidecars with cloud fallback. Fallback plan: an Electron 45 + better-sqlite3 + drizzle + sqlite-vec + AI SDK stack (a direct Cherry Studio clone) if Linux or WebView issues or Rust skills block the team.

### Cited Findings
- Jan already proves this Tauri pattern end to end (llamacpp, RAG, vector-db and MCP via rmcp, keyring, updater) — [Jan Cargo.toml](https://raw.githubusercontent.com/janhq/jan/main/src-tauri/Cargo.toml).
- Cherry Studio proves the Electron equivalent (AI SDK v6 multi-provider, MCP SDK, better-sqlite3 + sqlite-vec + drizzle, transformers.js/ONNX embeddings, Tiptap 3, CodeMirror 6, i18next, Tailwind 4, electron-updater) — [cherry-studio package.json](https://raw.githubusercontent.com/CherryHQ/cherry-studio/main/package.json).

### Inferences
- **Where to study code:**
  - **Jan** (`src-tauri/`, `web-app/`): Tauri plugins, llama.cpp lifecycle, model hub, keyring.
  - **Cherry Studio** (`src/main/`, `packages/aiCore`): provider registry, MCP client, knowledge base, i18n.
  - **AnythingLLM:** workspace RAG, document collectors.
  - **Open Notebook:** NotebookLM-style sources, notes and podcast generation (Python).
  - **Logseq and SiYuan:** block and graph data models.
  - **AFFiNE:** BlockSuite editor, Yjs local-first sync.
  - **Obsidian** (closed source): file-vault UX and the plugin API.

  Except for Jan and Cherry, these suggestions are **[background]**; I did not open those repos in this session.
- Hybrid lexical+dense retrieval matters disproportionately for Kazakh, given the BM25-plus-stemmer result above.
- Licensing guardrail: KazLLM (CC-BY-NC) and jina-embeddings-v3 (CC-BY-NC, **[background]**) must not be bundled in a commercial build. Prefer Apache/MIT models (Qwen, BGE-M3, multilingual-e5, Gemma terms permitting).

### Gaps
- I did not inspect the AnythingLLM, Open Notebook, Logseq, AFFiNE or SiYuan repos (budget).
- No hands-on validation of AI SDK streaming through `tauri-plugin-http` in a 2026 Tauri build.
