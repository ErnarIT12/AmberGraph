# Google NotebookLM (now "Gemini Notebook") — product, learning-method and design reference for Amber

> Research date: 2026-11-25. Method: web search only. WebFetch could not reach support.google.com, en.wikipedia.org or felloai.com from this sandbox (DNS blocked), so the facts below come from search-result summaries of the cited pages. Many 2026 details come from third-party guides; primary Google sources (blog.google, workspaceupdates.googleblog.com) are marked where available. Dates that sources disagree on are flagged.

**Important naming fact:** Google renamed NotebookLM to **Gemini Notebook on July 16, 2026** — [Google Blog](https://blog.google/innovation-and-ai/products/gemini-notebook/notebooklm-gemini-notebook/); [Workspace Updates](https://workspaceupdates.googleblog.com/2026/07/notebooklm-now-gemini-notebook.html); [TechCrunch](https://techcrunch.com/2026/07/16/google-continues-its-renaming-streak-by-turning-notebooklm-to-gemini-notebook/); [NC State OIT](https://oit.ncsu.edu/2026/07/17/notebooklm-changes-name-to-gemini-notebook/). The rest of this file says "NotebookLM" for both names.

---

## 1. Core concept: source-grounded notebooks, citations, source types, limits

### Takeaway
NotebookLM is a "bring your own sources" RAG workspace. Each notebook is a closed corpus of up to 50 sources on the free tier (300 or more on paid tiers), each capped at 500k words or 200 MB. Every chat answer and Studio artifact is grounded in that corpus and carries passage-level numbered citations. Source types grew from Docs/PDF/URL in 2023 to nearly every common format by 2026.

### Cited Findings
- Answers carry small numbered inline citations. Hovering shows the quoted passage, and clicking opens the source at that spot. Citations point to passages (chunks), not whole documents, so one PDF can sit behind several citation numbers in one answer — [Learn With Darin field guide](https://learn.techwithdarin.com/guides/notebooklm/); [DEV: "A NotebookLM citation is a button, not a reference"](https://dev.to/anuis258/a-notebooklm-citation-is-a-button-not-a-reference-4he1)
- When you export or copy an answer, citations behave as UI buttons rather than portable references, so they are hard to keep outside the app — [DEV Community](https://dev.to/anuis258/a-notebooklm-citation-is-a-button-not-a-reference-4he1)
- Google's FAQ for the free tier: 100 notebooks, up to 50 sources per notebook, each source up to 500,000 words or 200 MB for local uploads — [NotebookLM Help FAQ](https://support.google.com/notebooklm/answer/16269187?hl=en); [UW-Madison KB](https://kb.wisc.edu/149230)
- The per-source cap of 500k words / 200 MB is the same on every plan. Sources per notebook are reported as 50 (Free), 100 (Plus), 300 (Pro), and 500–600 (Ultra). Google's own upgrade page only says paid tiers get "5x or more" sources — [Elephas](https://elephas.app/blog/notebooklm-source-limits); [fast.io](https://fast.io/resources/notebooklm-limits/); [Google Upgrade page](https://support.google.com/notebooklm/answer/16213268)
- Supported sources, per a Google Labs post (Nov 2025): Google Sheets, Drive URLs, images, PDFs from Drive and .docx were added alongside Deep Research — [blog.google: Deep Research + more source types](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-deep-research-file-types/)
- A current third-party list of supported formats: PDF, .docx, TXT, Markdown, CSV, .pptx, EPUB, images, MP3/WAV audio, Google Docs/Slides/Sheets via the picker or Drive URL, web URLs, pasted text, and YouTube — [gemini-notebook-hub](https://gemini-notebook-hub.online/guides/notebooklm-sources-guide); [omidsaffari](https://omidsaffari.com/blog/how-to-use-notebooklm)
- EPUB upload opened to all users on March 20, 2026 — [Workspace Updates, Mar 2026](https://workspaceupdates.googleblog.com/2026/03/new-ways-to-customize-and-interact-with-your-content-in-NotebookLM.html)
- Ingestion caveats: Slides imports are capped at 100 slides and Sheets at 100k tokens. Audio is transcribed. YouTube works only for public videos with captions, and only the transcript is imported. Web URL imports skip images, embedded video and nested pages, and paywalled pages fail — [Mintlify mirror of source docs](https://google-40.mintlify.app/sources/supported-formats); [New School KB](https://services.newschool.edu/TDClient/32/Portal/KB/PrintArticle?ID=1371)
- In late Oct 2025 the full 1M-token Gemini context window was enabled in chat on all plans (about 8x the previous limit), multi-turn memory grew more than 6x, and chat history began to persist (in shared notebooks it is private to each user) — [blog.google: Chat goals + engine upgrade](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-custom-personas-engine-upgrade/); [Neowin](https://www.neowin.net/news/google-notebooklm-gets-conversation-memory-and-other-useful-features/); [TechRadar](https://www.techradar.com/ai-platforms-assistants/gemini/notebooklm-just-got-a-major-chat-upgrade-with-8x-more-context-better-memory-and-smarter-responses)
- Custom chat "Goals" (set a role, voice or objective through a config icon in chat) shipped to all users in the same Oct 2025 update — [Chrome Unboxed](https://chromeunboxed.com/notebooklms-chat-just-got-a-massive-power-boost-and-custom-goals-feature/); [alternativeto](https://alternativeto.net/news/2025/10/notebooklm-adds-larger-gemini-context-window-chat-auto-save-and-customizable-goal-setting)
- July 2026, with the rename: each notebook became a "secure cloud computer" container where code can run to make outputs interactive and analyse data. Ultra and Workspace AI Ultra got it first, with Pro to follow "in coming weeks" — [blog.google](https://blog.google/innovation-and-ai/products/gemini-notebook/notebooklm-gemini-notebook/); [TechCrunch](https://techcrunch.com/2026/07/16/google-continues-its-renaming-streak-by-turning-notebooklm-to-gemini-notebook/)

### Inferences
- Amber should copy the core contract: answers come only from the user's corpus, and every claim has a clickable passage-level citation that opens the original at the exact location. Users trust NotebookLM because of this.
- Differentiation: make citations durable and portable. They should survive export to Markdown/Obsidian as real links or anchors, which NotebookLM's citations do not.
- The 50-source / 500k-word caps exist because each notebook is a silo. A local desktop app can lift these caps and index across notebooks.

### Gaps
- Could not open Google's help center directly to confirm the current per-tier source counts. The 300/500/600 figures are third-party.
- No public technical description of NotebookLM's retrieval pipeline (chunking, reranking, or whether it uses long context instead of RAG after the 1M-token upgrade).

---

## 2. Study and learning features (launch dates)

### Takeaway
NotebookLM grew from Q&A plus "notebook guide" (2023) to a full study suite. Milestones: Audio Overviews (Sep 2024), Mind Maps (Mar 2025), Discover Sources (Apr 2025), Video Overviews (mid-2025), Flashcards/Quizzes/Learning Guide/Reports (Sep 2025), Deep Research (Nov 2025), Cinematic Video Overviews (Mar 2026), saved study progress (Mar 2026), and in Sep–Nov 2026 voice tutoring, interactive learning overviews, new quiz formats, a lecture recorder, study reminders and "make me a site".

### Cited Findings — dated timeline
- **Sep 2024 — Audio Overviews** (two-host podcast-style "deep dive" built from your sources) — [Medium timeline 2023–2026](https://medium.com/@jimmisound/the-cognitive-engine-a-comprehensive-analysis-of-notebooklms-evolution-2023-2026-90b7a7c2df36); [notebooklm-guide changelog](https://notebooklm-guide.com/notebooklm-updates/)
- **Mar 2025 — Mind Maps** (interactive concept map generated from sources) — [Medium timeline](https://medium.com/@jimmisound/the-cognitive-engine-a-comprehensive-analysis-of-notebooklms-evolution-2023-2026-90b7a7c2df36); [beginnersinai](https://beginnersinai.org/notebooklm-guide/)
- **Apr 2025 — Discover Sources** (searches the web and suggests sources to add to the notebook) — [notebooklm-guide changelog](https://notebooklm-guide.com/notebooklm-updates/)
- **Apr 29, 2025 — Audio Overviews in 50+ languages** — [9to5Google](https://9to5google.com/2025/04/29/notebooklm-audio-overviews-languages/); [Forbes](https://www.forbes.com/sites/rogerdooley/2025/04/29/googles-notebooklm-now-speaks-50-languages-enabling-global-content/)
- **Mid-2025 — Video Overviews** (narrated slides). Dates conflict: shown at I/O (May 2025), with general rollout reported July 29, 2025. They expanded to 80+ languages on Aug 25, 2025 — [ppc.land](https://ppc.land/google-launches-video-overviews-feature-for-notebooklm-research-assistant/); [TechCrunch Aug 2025](https://techcrunch.com/2025/08/25/notebooklms-video-overview-feature-now-supports-80-languages); [Reworked](https://www.reworked.co/digital-workplace/notebooklm-expands-video-overviews-to-80-languages/)
- **Sep 8, 2025 — Flashcards, Quizzes, Reports and the "Learning Guide" chat mode.** Flashcards and quizzes are generated in the Studio panel, grounded only in the user's sources, with adjustable difficulty and topic, and quizzes can be shared by link. An "Explain" button gives a cited explanation of a card or of why a quiz answer was wrong. Learning Guide is a tutor-style chat that asks open-ended probing questions and breaks problems into steps instead of handing over answers. It is a different thing from the "Study Guide" report — [blog.google: 6 ways to master any subject](https://blog.google/technology/google-labs/notebooklm-student-features/); [9to5Google](https://9to5google.com/2025/09/08/notebooklm-flashcards-quizzes/); [Android Authority](https://www.androidauthority.com/notebooklm-update-flashcards-quizzes-personal-tutor-3596019); [Workspace Updates Sep 2025](https://workspaceupdates.googleblog.com/2025/09/flashcards-quizzes-reports-notebook-lm-google-education.html?m=1)
- **Sep 2025 — Audio Overview format customization.** New formats alongside the Deep Dive were reported in the same September wave — [alternativeto Sep 2025](https://alternativeto.net/news/2025/9/google-notebooklm-adds-flashcards-quizzes-and-new-formats-for-audio-overviews)
- **Late Oct 2025 — 1M-token chat, saved chat history, custom Goals** (see section 1) — [blog.google](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-custom-personas-engine-upgrade/)
- **Nov 13, 2025 — Deep Research.** It builds a research plan, browses hundreds of sites, and returns a source-grounded report that can be imported into the notebook. Sheets, images, .docx and Drive URLs were added as source types at the same time — [blog.google](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-deep-research-file-types/); [notebooklm-guide](https://notebooklm-guide.com/notebooklm-updates/)
- **Mar 4, 2026 — Cinematic Video Overviews**, built with Gemini 3, Nano Banana Pro and Veo 3 (third-party timeline) — [notebooklm-guide changelog](https://notebooklm-guide.com/notebooklm-updates/)
- **Mar 20, 2026 — Slide revisions, infographic styles, saved study progress, EPUB.** Slides can be revised per slide on desktop and mobile and regenerate as a new deck. There are 10 selectable infographic styles. Flashcard and quiz progress is saved across sessions. EPUB is a new source type — [Workspace Updates Mar 2026](https://workspaceupdates.googleblog.com/2026/03/new-ways-to-customize-and-interact-with-your-content-in-NotebookLM.html); [softprom summary](https://softprom.com/new-ways-to-customize-and-interact-with-content-in-notebooklm)
- **Jun 8, 2026 — Chat-driven source discovery and exports.** You can describe a project in chat and NotebookLM suggests sources to build the knowledge base. Gemini 3.5 became the default model, and export to PPTX/Excel-type formats was added — [TechCrunch Jun 8, 2026](https://techcrunch.com/2026/06/08/notebooklms-new-update-will-help-you-build-source-repository-from-chat/) (summary only; I could not open the article)
- **Jul 16, 2026 — Rename to Gemini Notebook, per-notebook code execution, notebooks visible inside the Gemini app**, with AI Mode in Search announced as coming — [blog.google](https://blog.google/innovation-and-ai/products/gemini-notebook/notebooklm-gemini-notebook/)
- **Sep 15, 2026 — Back-to-school study update** ([blog.google](https://blog.google/innovation-and-ai/products/gemini-notebook/new-study-tools-september-2026/); [Workspace Updates Sep 2026](https://workspaceupdates.googleblog.com/2026/09/new-back-to-school-features-and-learning-tools-available-in-Gemini-Notebook.html); [Android Authority](https://www.androidauthority.com/gemini-notebook-new-features-september-2026-3711726/); [Digital Trends](https://www.digitaltrends.com/computing/gemini-notebooks-latest-update-makes-it-a-better-study-companion/)):
  - real-time voice conversations with a notebook in nearly 100 languages (rolled out to Ultra first, with Pro to follow per secondary reports);
  - a mobile audio recorder for lectures;
  - "interactive learning overviews" under Reports, which combine a summary with quizzes, flashcards and mind maps;
  - new quiz formats (short answer, multiple choice, fill-in-the-blank), editable questions, and a chat about how you did on your most recent quiz or flashcard set;
  - short Video Overviews of about 60 seconds in 80+ languages. One timeline dates these to June 30 for Ultra/Pro, so the date is uncertain.
- **Sep 23 / Oct 23, 2026 (third-party only)** — Google Docs integration (ground a draft in a notebook and get inline citations), Gemini Notebook as a Connected App inside Gemini chat, guided co-creation for slides and video, and a free textbook catalog — [Glasp 2026 guide](https://glasp.co/articles/notebooklm-2026)
- **Nov 16, 2026 — "Make me a site"**: turn a notebook into an interactive website from chat — [Yahoo Tech](https://tech.yahoo.com/ai/gemini/articles/gemini-notebook-now-turn-notes-062734249.html)
- **Nov 20, 2026 recap** — flashcards now include images from source material, a built-in stopwatch, and mobile study reminders — reported in search summaries of the [Workspace Updates blog](https://workspaceupdates.googleblog.com/)
- The Reports menu includes Study Guide, Briefing Doc, FAQ and Timeline-style formats, plus auto-suggested formats (Reports launched Sep 2025) — [Workspace Updates Sep 2025](https://workspaceupdates.googleblog.com/2025/09/flashcards-quizzes-reports-notebook-lm-google-education.html?m=1); [Learn With Darin](https://learn.techwithdarin.com/guides/notebooklm/)

### Inferences
- From prior knowledge, not re-verified this session: NotebookLM began as "Project Tailwind" (Google I/O, May 2023) and launched in the US in July 2023 on Gemini/PaLM-era models. Audio Overview launched Sep 11, 2024. **Interactive Audio Overviews** (you can "join" the podcast by voice and interrupt the hosts) arrived in Dec 2024 alongside NotebookLM Plus and a redesigned three-panel UI. Audio formats "Brief", "Critique" and "Debate" joined "Deep Dive" in Sep 2025. Native Android/iOS apps launched around May 19–20, 2025. Check these against blog.google before quoting.
- The direction is clear: NotebookLM is turning from a Q&A tool into a full **study loop** (ingest, then overview in audio/video/mind map, then active recall with flashcards/quiz, then tutor dialogue, then progress). Until Mar 2026 it had no saved progress, and as of Nov 2026 I found no evidence of a real spaced-repetition scheduler (SM-2/FSRS) or long-term mastery model. Amber can differentiate there.
- Ideas worth borrowing: the "Explain why I got this wrong, with citation" button; chat about my last quiz; interactive learning overviews that bundle summary, quiz, cards and map; the lecture recorder as a source; voice tutor mode.

### Gaps
- No primary Google source found for the exact launch date of Interactive Audio Overviews or the Audio formats (Brief/Critique/Debate) in this session.
- The Cinematic Video Overviews date (Mar 4, 2026) and the 60-second video date are from third-party timelines only.
- I found no evidence that flashcards use any spaced-repetition algorithm. The study reminders (Nov 2026) may be simple notifications.

---

## 3. UX and design

### Takeaway
A stable three-panel layout: **Sources** on the left (checkboxes to include or exclude sources), **Chat** in the centre (cited answers, suggested questions, save-to-note), and **Studio** on the right (one-click generators for Audio/Video Overviews, Mind Map, Reports, Flashcards, Quiz, Infographic, Slides, with generated artifacts stacked as cards). Mobile apps exist but have historically lagged the web.

### Cited Findings
- Everything happens in three panels: Sources on the left, Chat in the middle, Studio on the right. Studio generates Audio Overviews, mind maps, reports, flashcards and quizzes — [Learn With Darin](https://learn.techwithdarin.com/guides/notebooklm/); [NotebookLM Learning Lab](https://notebooklm-learning-lab.vercel.app/fundamentals); [AI-Toolbox guide](https://www.ai-toolbox.co/gemini-management-and-productivity/how-to-use-notebooklm-gemini-notebook-2026)
- An April 2026 explainer describes a "Studio factory" and a 3-column layout redesign, plus Classroom integration — [aitodo](https://aitodo.co/features/notebooklm-2026-update-explained)
- Citation interaction: hovering a number previews the passage, and clicking jumps into the source viewer at that passage — [Learn With Darin](https://learn.techwithdarin.com/guides/notebooklm/)
- Mobile app: available on Android/iOS (App Store listing now "Gemini Notebook"). The web version has more options than mobile — [PopSci](https://www.popsci.com/technology/how-to-use-notebooklm-google/); [App Store KZ](https://apps.apple.com/kz/app/gemini-notebook/id6737527615)
- Slides and infographics can be regenerated with per-slide feedback, producing a new deck in Studio (an iterate-on-artifact pattern) — [Workspace Updates Mar 2026](https://workspaceupdates.googleblog.com/2026/03/new-ways-to-customize-and-interact-with-your-content-in-NotebookLM.html)
- Output language is a single global setting ("Output Language" in Settings), defaulting to the Google account language — [nlmtools language guide](https://www.nlmtools.com/blog/notebooklm-language-switcher-guide); [alternativeto](https://alternativeto.net/news/2025/4/google-notebooklm-expands-audio-overviews-to-50-languages-enhancing-multilingual-support/)
- Users and press praise the "refuses to guess" grounding and the Audio Overviews — [AIwithKay review 2026](https://aiwithkay.com/blog/notebooklm-review-2026)

### Inferences
- Patterns worth borrowing: (1) the three-panel mental model maps cleanly to inputs, dialogue and outputs; (2) the source include/exclude checkboxes scope the RAG context visibly; (3) Studio cards are one-click with an optional "customize" prompt (focus, audience, length, difficulty); (4) chat answers can be "saved to note"; (5) generated artifacts are kept as reusable objects.
- Gap Amber can fill: NotebookLM has no "notes" as a first-class editor (users complain it is a folder of docs, see section 7) and no graph view across notebooks. Amber can add an Obsidian-style editor plus a knowledge graph to the three-panel model.

### Gaps
- No primary design documentation or screenshots were reviewed (fetch blocked). The exact current panel naming after the 2026 redesign is not confirmed.

---

## 4. Language support (Russian, Kazakh)

### Takeaway
Russian is supported for chat, Audio Overviews and Video Overviews (in Google's language lists since Apr 2025). **Kazakh is not confirmed.** It is absent from every official language list found, and Kazakh App Store users ask for it. Expect Kazakh sources to be readable (Gemini can read Kazakh) but no official Kazakh output language or voices.

### Cited Findings
- Audio Overviews expanded to 50+ languages on Apr 29, 2025. Russian is in Google's list — [9to5Google](https://9to5google.com/2025/04/29/notebooklm-audio-overviews-languages/); [Dataconomy](https://dataconomy.com/2025/04/30/notebooklm-now-makes-ai-podcasts-in-dozens-of-new-languages/); [HN thread](https://news.ycombinator.com/item?id=43848325)
- The current (Gemini Notebook) help page says Audio Overviews can be generated in 80+ languages, and Russian is listed — [Gemini Notebook Help: Audio Overview](https://support.google.com/notebooklm/answer/16212820?hl=en) (search snippet); [C# Corner: 76 languages added](https://www.c-sharpcorner.com/news/google-adds-76-languages-to-notebooklm-audio-overviews)
- Video Overviews reached 80+ languages on Aug 25, 2025 — [TechCrunch](https://techcrunch.com/2025/08/25/notebooklms-video-overview-feature-now-supports-80-languages); [Times of AI](https://www.timesofai.com/news/google-notebooklm-video-overview-80-languages/)
- Real-time voice conversations work in "nearly 100 languages" (Sep 2026) — [blog.google Sep 2026](https://blog.google/innovation-and-ai/products/gemini-notebook/new-study-tools-september-2026/)
- Kazakh: Kazakh-locale App Store reviews of the Gemini Notebook app note there is no Kazakh language, so users have to pick another — [App Store KZ](https://apps.apple.com/kz/app/gemini-notebook/id6737527615)
- A third-party site lists Kazakh as supported for *audio input sources* (transcription), but Google does not confirm this — [notebooklm.in](https://notebooklm.in/notebooklm-supported-languages-for-audio-input-sources/)
- NotebookLM expanded to 200+ countries in June 2024. Availability in Kazakhstan is implied by the KZ App Store listing — [TechCrunch Jun 2024](https://techcrunch.com/2024/06/06/googles-ai-powered-notebooklm-expands-to-india-uk-and-over-200-other-countries/); [App Store KZ](https://apps.apple.com/kz/app/gemini-notebook/id6737527615)
- Output language is one global setting per account, not per notebook or per artifact — [nlmtools](https://www.nlmtools.com/blog/notebooklm-language-switcher-guide)

### Inferences
- **Clear differentiation for Amber:** first-class Kazakh (UI, chat, flashcards, TTS) plus code-switching between RU and KZ. NotebookLM serves Russian well but Kazakh poorly or not at all.
- A per-notebook or per-artifact output language would also beat NotebookLM's single global setting. Example: Kazakh flashcards from Russian sources.

### Gaps
- I found no published quality evaluations of Russian Audio Overviews (voice naturalness, stress errors). I could not open the full official language list to rule Kazakh in or out.

---

## 5. Pricing, tiers and usage limits

### Takeaway
There is a free core tier. Higher limits are not sold standalone. They come bundled in Google AI Plus (~$4.99–7.99/mo), Google AI Pro ($19.99/mo) and Google AI Ultra (~$99.99–249.99/mo), plus Workspace and Education editions. Limits scale roughly 1x / 2x / 5–10x / 50–100x.

### Cited Findings
- Reported daily Audio Overview limits: 3 (Standard/free), 6 (Plus), 20 (Pro), 100 (Ultra 20 TB), 200 (Ultra 30 TB). Daily chat limits: 50 / 200 / 500 / 2,500 / 5,000. Sources per notebook: 50 / 100 / 300 / 500–600 — [notebooklm-guide limits](https://notebooklm-guide.com/notebooklm-system-limits-benchmarks/); [Superlore pricing](https://superlore.ai/blog/notebooklm-pricing); [Elephas](https://elephas.app/blog/notebooklm-source-limits)
- Deep Research is metered separately: about 10 reports per month free, 3/day Plus, 20/day Pro, more on Ultra (third-party) — [Superlore limits](https://superlore.ai/blog/notebooklm-limits-workarounds)
- Pricing: Google AI Pro $19.99/mo. Google AI Plus reportedly cut from $7.99 to $4.99/mo in June 2026. Ultra is quoted at $99.99 (20 TB) and $199.99 or $249.99 for the top tier, and sources disagree — [Medium plan comparison 2026](https://medium.com/@mubashirburfat4/notebooklm-free-vs-plus-vs-pro-vs-ultra-which-plan-is-actually-worth-it-in-2026-4b4c4adfe829); [valueaddvc review ($7.99–$200)](https://valueaddvc.com/blog/notebooklm-2026-how-googles-ai-research-tool-is-replacing-traditional-note-taking); [googally](https://www.googally.com/blog/notebooklm-pricing)
- One secondary summary claims that since Sep 2, 2026, consumer plans have **no daily quotas**. This conflicts with the per-day limit tables above and is unverified — [search summary of 2026 guides incl. glasp.co](https://glasp.co/articles/notebooklm-2026)
- New code-execution and voice features roll out Ultra-first, then Pro (2026 pattern) — [blog.google Jul 2026](https://blog.google/innovation-and-ai/products/gemini-notebook/notebooklm-gemini-notebook/)
- Workspace for Education: available to edu customers. Under the org agreement, human review of conversations is not allowed — [BYU-Idaho](https://www.byui.edu/ai/products/notebooklm); [Workspace Updates Sep 2025](https://workspaceupdates.googleblog.com/2025/09/flashcards-quizzes-reports-notebook-lm-google-education.html?m=1)

### Inferences
- From prior knowledge, not re-verified: NotebookLM Plus launched Dec 2024 for Workspace and in Feb 2025 as part of Google One AI Premium. It was later folded into Google AI Pro/Ultra (May 2025). In 2025 Google ran free Google AI Pro promotions for students in several countries.
- Amber's price anchor: the free tier is generous (50 chats/day, 3 audio/day), so a paid local app must justify itself with privacy, offline use, no caps, cross-notebook knowledge, SRS and KZ support, not just with "more usage".

### Gaps
- Could not confirm against the official limits table. Whether the Sep 2026 "no daily quotas" change is real is unresolved. Kazakhstan-specific pricing was not researched.

---

## 6. Models, privacy, deployment model

### Takeaway
NotebookLM is cloud-only and Google-hosted, runs on Gemini (Gemini 3.5 by default since June 2026; Gemini 3 / Nano Banana Pro / Veo 3 for media), and has no model choice, no BYOK, no local or offline mode. Google states it does not train on user uploads unless the user submits feedback.

### Cited Findings
- Gemini 3.5 became the default model in the June 2026 update — [TechCrunch Jun 8, 2026](https://techcrunch.com/2026/06/08/notebooklms-new-update-will-help-you-build-source-repository-from-chat/)
- Cinematic Video Overviews use Gemini 3 + Nano Banana Pro + Veo 3 — [notebooklm-guide](https://notebooklm-guide.com/notebooklm-updates/)
- The 1M-token Gemini context window is available in chat on all plans (Oct 2025) — [TestingCatalog](https://www.testingcatalog.com/google-upgrades-notebooklm-with-gemini-1m-token-window/); [blog.google](https://blog.google/innovation-and-ai/models-and-research/google-labs/notebooklm-custom-personas-engine-upgrade/)
- Privacy: data is "not used to train NotebookLM unless you provide feedback". Thumbs up/down feedback may be reviewed by humans. Workspace and Edu accounts are shielded from human review — [Devoteam security guide](https://www.devoteam.com/expert-view/a-guide-to-notebooklm-data-security/); [growwithaiguide](https://growwithaiguide.substack.com/p/is-notebooklm-really-safe-for-sensitive); [urtech 2026](https://www.urtech.ca/2026/04/solved-how-safe-is-notebooklm-google-com-with-your-very-private-data/)
- Caveat raised by commentators: "not used for training" does not mean confidential, and sharing a notebook exposes its contents — [Michelle Kassorla](https://michellekassorla.substack.com/p/is-your-ai-research-assistant-breaking); [readray](https://readray.ai/en/notes/notebooklm-20251021/keep-data-private-notebooklm)
- Workspace admins have an export tool for NotebookLM data (uploaded content, notes, audio overviews) — [Google Workspace Admin: Export NotebookLM data](https://knowledge.workspace.google.com/admin/migrate/export-notebooklm-data?hl=fr)
- Notebooks are being pulled deeper into the Google ecosystem: visible in the Gemini app, AI Mode in Search announced, and a Connected App in Gemini (Oct 2026, third-party) — [blog.google Jul 2026](https://blog.google/innovation-and-ai/products/gemini-notebook/notebooklm-gemini-notebook/); [Glasp](https://glasp.co/articles/notebooklm-2026)

### Inferences
- No BYOK, no local models, no offline mode, no local-file sync. Sources are uploaded copies; a local folder is not watched. This is the structural opening for a desktop-first Amber (local vault, optional local LLM via Ollama/LM Studio, BYOK for Claude/GPT/Gemini).
- The 2026 move into the Gemini app and Search increases ecosystem lock-in, which strengthens the "your files, your machine" message.

### Gaps
- No official statement found on data residency, or on whether a desktop/offline client is planned (I found no sign of one).

---

## 7. Weaknesses and common complaints

### Takeaway
The main complaints: notebooks are siloed (no cross-notebook querying or knowledge graph), source caps, weak note-taking or editing, limited export and citation portability, cloud and Google lock-in, occasional hallucination in Audio Overviews, and a study toolset that until 2026 lacked persistence. As of Nov 2026 it still shows no evidence of spaced repetition or long-term mastery tracking.

### Cited Findings
- Audio Overview hosts sometimes state things not in the sources, especially on historical topics (r/notebooklm roundup) — [aitooldiscovery Reddit review 2026](https://www.aitooldiscovery.com/guides/notebooklm-reddit)
- Users cite the 50-source cap and **no cross-notebook querying** as recurring frustrations — [aitooldiscovery](https://www.aitooldiscovery.com/guides/notebooklm-reddit); [Yahoo: source-limit tricks](https://tech.yahoo.com/apps/articles/notebooklm-source-limit-tricks-helped-111313111.html)
- A Yahoo article says there is "no built-in export feature". Google's admin export exists but is aimed at Workspace admins. Bloggers ask for better note export — [Yahoo](https://tech.yahoo.com/apps/articles/notebooklm-source-limit-tricks-helped-111313111.html); [Google Workspace Admin export](https://knowledge.workspace.google.com/admin/migrate/export-notebooklm-data?hl=fr); [pjordan substack](https://pjordan.substack.com/p/notebooklm-hits-and-a-short-wish)
- "You can't actually create notes in NotebookLM; it just uses 'notebook' to mean a folder of large docs." Users are also wary of lock-in because of past experience with Evernote — [Dan Taylor-Watt comments](https://dantaylorwatt.substack.com/p/the-9-ai-tools-i-use-most-often/comments)
- Citations are hard to keep when exporting answers (they behave as UI buttons) — [DEV Community](https://dev.to/anuis258/a-notebooklm-citation-is-a-button-not-a-reference-4he1)
- Researchers note it "stops" at the corpus. It is good for synthesis but not a full research or knowledge-management system — [proofreaderpro](https://proofreaderpro.ai/blog/notebooklm-for-researchers)
- Flashcard and quiz progress was not saved until Mar 20, 2026, so earlier study sessions were throwaway — [Workspace Updates Mar 2026](https://workspaceupdates.googleblog.com/2026/03/new-ways-to-customize-and-interact-with-your-content-in-NotebookLM.html)
- Mobile has fewer features than web — [PopSci](https://www.popsci.com/technology/how-to-use-notebooklm-google/)
- Kazakh is missing — [App Store KZ](https://apps.apple.com/kz/app/gemini-notebook/id6737527615)

### Inferences
- Many older complaints have been partly addressed (no web search was fixed by Discover / Deep Research; no export was partly fixed by the June 2026 PPTX/Excel exports; no saved chat by Oct 2025; no saved study progress by Mar 2026). Amber should not pitch against these outdated weaknesses.
- Durable weaknesses Amber can attack: (1) siloed notebooks with no cross-notebook graph; (2) no scheduled spaced repetition or mastery model; (3) cloud-only, no BYOK, no local or offline use; (4) notes are second-class and there is no Markdown vault interop; (5) a single global output language and no Kazakh; (6) citations that cannot be ported.

### Gaps
- No direct reading of r/notebooklm threads (fetch blocked). The complaints come through aggregators. No quantitative data on how often hallucinations happen.

---

## 8. Usage and adoption (especially students)

### Takeaway
Google publishes no official MAU figure. Third-party sources repeat roughly 17M MAU (late 2025 to 2026) and ~26M monthly visits. Student-share figures (e.g. "43%") are unverified. Google's own heavy back-to-school marketing (Sep 2025, Sep 2026) shows students are a priority segment.

### Cited Findings
- About 17M monthly active users (2026 review; "17M by late 2025" elsewhere). Third-party figures, not from Google — [valueaddvc](https://valueaddvc.com/blog/notebooklm-2026-how-googles-ai-research-tool-is-replacing-traditional-note-taking); [zipdo stats](https://zipdo.co/notebooklm-statistics/)
- Over 26M monthly visits (a traffic measure, not users) — [best-ai.org](https://best-ai.org/tool/notebook-llm)
- Students "43% of the user base" (unnamed usage breakdowns); other aggregator student figures (800k students in 2024, 200-university partnership) are unverified and likely low quality — [valueaddvc](https://valueaddvc.com/blog/notebooklm-2026-how-googles-ai-research-tool-is-replacing-traditional-note-taking); [gitnux](https://gitnux.org/notebooklm-statistics/); [worldmetrics](https://worldmetrics.org/notebooklm-statistics/)
- Google's study-focused launches are framed for students ("6 ways to master any subject", Sep 2025; "Sharpen your study routine", Sep 2026) and reach Workspace for Education — [blog.google 2025](https://blog.google/technology/google-labs/notebooklm-student-features/); [blog.google 2026](https://blog.google/innovation-and-ai/products/gemini-notebook/new-study-tools-september-2026/)
- Teachers use it heavily (2026 teacher-focused coverage, Classroom integration) — [TeacherCast](https://teachercast.net/news/gemini-notebook-updates/); [TeacherCast Apr 2026](https://teachercast.net/edtech/google-notebook-lm-updates-april-2026/)

### Inferences
- Treat ~17M MAU as an order of magnitude only. Students are clearly the core growth segment Google targets, which validates Amber's learning focus but means competing with a free Google product on study features alone is hard.

### Gaps
- No official Google user numbers, and no adoption data for Kazakhstan or Russia.

---

## 9. Open-source clones and their architecture

### Takeaway
The leading open-source clone is **lfnovo/open-notebook** (MIT). Its stack is Python/FastAPI + Next.js/React + SurrealDB, where SurrealDB serves as document, graph, full-text and vector store in one engine. It is multi-provider (BYOK, local models) with multi-speaker podcast generation and is deployed with Docker Compose. It shows a viable architecture for Amber's local-first RAG.

### Cited Findings
- Open Notebook is a privacy-focused, self-hosted, MIT-licensed open-source alternative to NotebookLM — [GitHub lfnovo/open-notebook](https://github.com/lfnovo/open-notebook); [opentechhub](https://www.opentechhub.io/open-notebook/)
- Stack: Python, FastAPI, Next.js, React, SurrealDB (README). One older review mentions a Streamlit UI from earlier versions — [GitHub](https://github.com/lfnovo/open-notebook); [DEV review](https://dev.to/andrew-ooo/open-notebook-review-self-hosted-notebooklm-alternative-1210)
- SurrealDB handles relational, document, graph, full-text and vector search in one engine and stores documents, chunks, vectors, FTS indexes and graph relations, so there is no separate vector DB (Chroma/Qdrant) — [x-cmd](https://www.x-cmd.com/install/open-notebook/); [dashen-tech](https://dashen-tech.com/en/ai-tech/open-notebook-guide/)
- Deployment: Docker Compose with two services: `surrealdb/surrealdb:v2` (port 8000) and `lfnovo/open_notebook:v1-latest` (UI 8502, API 5055, background worker). Idle RAM is about 0.5 GB combined — [pinggy self-host guide](https://pinggy.io/blog/self_host_open_notebook_notebooklm_alternative/); [Railway template](https://railway.com/deploy/open-notebook-open-source-notebooklm-alternative--open-notebook-notebooklm)
- Features: RAG knowledge base plus multi-speaker podcast generation. Users switched to it "because it does what Google won't" (model choice, local control) — [x-cmd](https://www.x-cmd.com/install/open-notebook/); [XDA](https://www.xda-developers.com/switched-from-notebooklm-to-open-source-tool-open-notebook/); [ghtrends](https://ghtrends.dev/lfnovo/open-notebook/)

### Inferences
- From prior knowledge, not verified this session: Open Notebook uses the Esperanto library for multi-provider LLM, embedding and TTS abstraction (OpenAI, Anthropic, Gemini, Ollama, etc.) and the "podcast-creator" package for 1–4 speaker episodes. Other OSS projects in this space include Meta's NotebookLlama recipe, SurfSense, Kotaemon and khoj. Amber's team should evaluate these directly.
- For a desktop Amber, an embedded SurrealDB (or SQLite + sqlite-vec + a graph layer) would deliver Open Notebook's one-DB-for-docs-vectors-graph pattern without Docker, and suits a cross-notebook knowledge graph, which NotebookLM lacks.
- Open Notebook copies NotebookLM's feature set but not its study loop (flashcards, quizzes, tutor) as far as I found. Combining OSS-style local RAG with a strong SRS/tutor loop and KZ/RU localisation is a gap no one seems to fill.

### Gaps
- Could not read the README directly to confirm the current version, star count, the exact provider list, or whether it has flashcards/quizzes.
