# Learning Methods & AI-Learning-App Market (EN / RU / KZ) — research notes for Amber

Compiled 2026-11-25. Research budget: ~17 web calls. arxiv.org was not reachable from this session (network allowlist), so paper-level numbers from arXiv were taken from search snippets only. Items marked **[background, not re-fetched]** are well-established facts from the literature/product docs that I did not re-verify with a live fetch in this session. The URLs are canonical DOIs or official pages, but the report writer should treat them as lower-confidence than fetched items.

---

## A1. Which learning-science methods have the strongest evidence? (effect sizes)

### Takeaway
The strongest, most replicated techniques are **retrieval practice** (g ≈ 0.5–0.6) and **distributed/spaced practice**. Both are rated "high utility" by Dunlosky et al. (2013). Next come interleaving (g ≈ 0.4, mainly for math and category learning), worked examples for novices, elaborative interrogation and self-explanation (moderate), and mastery learning (≈0.5). Highlighting, rereading and summarizing are low utility. Well-designed AI tutors have now produced large short-term effects: Harvard physics showed 0.63 SD in OLS, with quantile estimates reported around 0.73–1.3; the World Bank Nigeria trial showed ≈0.3 SD in 6 weeks. Unguarded chatbots, by contrast, *reduce* learning (−17% on exams in Bastani et al., PNAS 2025).

### Cited Findings
**Classic meta-analyses**
- Dunlosky et al. (2013) rated 10 techniques. **High utility:** practice testing and distributed practice. **Moderate:** elaborative interrogation, self-explanation, interleaved practice. **Low:** summarization, highlighting, keyword mnemonic, imagery for text, rereading. — [Dunlosky et al. 2013, PSPI](https://doi.org/10.1177/1529100612453266) [background, not re-fetched]
- Retrieval practice meta-analysis: overall g = 0.61 across 272 effects. The effect is larger when feedback is given and holds across formats. — [Adesope, Trevisan & Sundararajan 2017, Review of Educational Research](https://doi.org/10.3102/0034654316689306) [background, not re-fetched]
- Testing effect vs restudy: g = 0.50. — [Rowland 2014, Psychological Bulletin](https://doi.org/10.1037/a0037559) [background, not re-fetched]
- Classroom testing effect meta-analysis (≈50k students): g ≈ 0.50. — [Yang et al. 2021, Psychological Bulletin](https://doi.org/10.1037/bul0000309) [background, not re-fetched]
- Spacing: distributed practice beats massed practice across 254 studies. The optimal gap grows with the retention interval, at roughly 10–20% of the retention interval. — [Cepeda et al. 2006, Psychological Bulletin](https://doi.org/10.1037/0033-2909.132.3.354) [background, not re-fetched]
- Interleaving: overall g = 0.42. The effect is strong for visual categories such as paintings (g ≈ 0.67) and math (g ≈ 0.34), and *negative* for word/vocabulary lists. — [Brunmair & Richter 2019, Psychological Bulletin](https://doi.org/10.1037/bul0000209) [background, not re-fetched]
- Concept mapping: creating or studying concept maps outperforms reading text passages, lists or outlines, with moderate effects (≈0.4–0.6 depending on comparison). — [Nesbit & Adesope 2006, RER](https://doi.org/10.3102/00346543076003413) [background, not re-fetched]
- Mastery learning: average effect ≈ 0.5 SD. — [Kulik, Kulik & Bangert-Drowns 1990, RER](https://doi.org/10.3102/00346543060002265) [background, not re-fetched]
- Bloom's "2-sigma problem": 1:1 tutoring combined with mastery learning gave students about 2 SD over conventional classes. Modern replications find much smaller effects. — [Bloom 1984, Educational Researcher](https://doi.org/10.3102/0013189X013006004) [background, not re-fetched]
- Intelligent tutoring systems: step-based ITS d ≈ 0.76 vs human tutoring d ≈ 0.79, so the gap to human tutors is smaller than the 2-sigma myth implies. — [VanLehn 2011, Educational Psychologist](https://doi.org/10.1080/00461520.2011.611369) [background, not re-fetched]
- Human tutoring RCT meta-analysis (96 RCTs): pooled effect ≈ 0.37 SD. — [Nickow, Oreopoulos & Quan 2020, NBER w27476](https://www.nber.org/papers/w27476) [background, not re-fetched]
- ICAP framework: Interactive > Constructive > Active > Passive engagement. This gives theoretical support for Socratic and Feynman-style "explain it" designs. — [Chi & Wylie 2014](https://doi.org/10.1080/00461520.2014.965823) [background, not re-fetched]
- Dual coding: combining verbal and visual representations improves recall. This is the basis of Mayer's multimedia principles. — [Clark & Paivio 1991](https://doi.org/10.1007/BF01320076) [background, not re-fetched]

**Recent AI-tutor RCTs**
- **Harvard physics (Kestin et al., *Scientific Reports*, 3 Jun 2025):** RCT with 194 undergraduates comparing a custom AI tutor against in-class active learning. OLS effect size was 0.63. The authors say this understates the true effect because of a ceiling effect and report quantile-regression estimates. Median post-test was 4.5 vs 3.5 (pre-test 2.75). The AI group spent ≈49 minutes vs 60 minutes in class. The study covered two topics at one institution and did not test retention. — [PMC full text](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/); [Gadget Review](https://www.gadgetreview.com/harvard-tested-a-custom-ai-physics-tutor-and-learning-gains-doubled-in-49-minutes); a secondary review gives 0.73–1.3 SD for the quantile estimates — [ETC Journal](https://etcjournal.com/2025/11/10/review-of-kestin-et-al-s-june-2025-harvard-study-on-ai-tutoring/) (not verified against the paper). The tutor was built on pedagogical best practices: scaffolding, not revealing answers, and pre-written solution steps to limit hallucination — [Harvard Gazette, Sep 2024](https://news.harvard.edu/gazette/story/2024/09/professor-tailored-ai-tutor-to-physics-course-engagement-doubled/)
- **World Bank Nigeria (De Simone, Tiberti et al., PRWP 11125):** RCT in 9 public secondary schools in Edo State. Students used GPT-4 via Microsoft Copilot in pairs under teacher supervision, in a 6-week after-school program. Effect ≈0.3 SD overall (0.29–0.31 depending on source) and ≈0.23–0.24 SD in English. The Bank frames this as "≈2 years of typical learning in 6 weeks"; that figure is a comparison, not a measured outcome. The 2.23 SD full-year figure is an extrapolation. Teacher involvement was likely key. — [World Bank blog](https://blogs.worldbank.org/en/education/From-chalkboards-to-chatbots-Transforming-learning-in-Nigeria); [Open Knowledge Repository](https://openknowledge.worldbank.org/entities/publication/15e1ff08-15ae-4f7a-b2a8-d146e6c113ee/full); [VoxDev](https://www.voxdev.org/topic/education/how-ai-tutors-improved-learning-nigeria)
- **Bastani et al., PNAS 2025 (vol. 122, issue 26), "Generative AI without guardrails can harm learning":** field experiment with ≈1,000 Turkish high-school math students. During practice, GPT Base improved scores by 48% and GPT Tutor (with guardrails: hints, no answers) by 127%. On the unassisted exam, GPT Base scored **17% worse** than control and GPT Tutor scored the same as control. Logs showed most GPT Base users simply asked for answers. GPT Tutor users *believed* they learned more than they did, an illusion of competence. — [Wharton Knowledge](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/); [IDEAS/RePEc](https://ideas.repec.org/a/nas/journl/v122y2025pe2422633122.html); [SSRN](https://papers.ssrn.com/abstract=4895486); [PsyPost](https://www.psypost.org/unrestricted-generative-ai-harms-high-school-math-learning-by-acting-as-a-crutch/)

**Spaced-repetition algorithms (FSRS vs SM-2)**
- The open-spaced-repetition benchmark covers ≈10k Anki collections with ≈350M reviews. One secondary write-up reports that FSRS-6 (per-user optimized) has a mean log loss of 0.344 and beats SM-2 in 99.6% of collections. Another says FSRS-5 beats "SM-2 trainable" in 97.4% of collections. Caveat: SM-2 does not natively predict recall probability, so the benchmark adds a probability formula to SM-2. — [Expertium benchmark](https://expertium.github.io/Benchmark.html); [LessWrong: history of FSRS](https://www.lesswrong.com/posts/G7fpGCi8r7nCKXsQk/the-history-of-fsrs-for-anki)
- Dissent: SuperMemo argues that log loss and AUC are the wrong metrics for scheduler calibration. SuperMemo is a competitor with a stake in this. — [SuperMemo blog](https://supermemo.com/en/blog/supermemo-is-better-than-fsrs-by-far)
- FSRS originates from the DSR (Difficulty–Stability–Retrievability) memory model in Ye et al., KDD 2022. — [Ye, Su & Cao 2022](https://doi.org/10.1145/3534678.3539081) [background, not re-fetched]. FSRS has been built into Anki since v23.10 (Nov 2023) and is open source, with libraries in many languages including TS, Rust and Python — [Anki manual, FSRS](https://docs.ankiweb.net/deck-options.html) [background, not re-fetched]. A 2026 arXiv paper proposes "interpretable memory models for spaced repetition" — [arXiv 2610.10548](https://arxiv.org/pdf/2610.10548) (contents not fetched).

### Inferences
- The core loop Amber should build on is **retrieval plus spacing plus feedback**. These have the largest and most robust effects, are cheap to implement, and can work offline. Socratic dialogue and Feynman-style explaining are the "interactive" layer (ICAP), but on their own evidence they are weaker and more indirect than retrieval and spacing.
- The Harvard and Nigeria results share three design features: (1) a structured pedagogical prompt with hidden correct solutions, which limits hallucination and answer-leaking; (2) a human or curriculum frame; (3) short, focused sessions. Bastani shows the counterfactual: the same model without guardrails *harms* learning. The method, not the model, is the product.
- Interleaving should be applied to problem types and concepts, **not** to vocabulary lists, where it hurts.
- "Effect size" headlines such as "2 years in 6 weeks" are framing devices. Amber's marketing should not over-claim.

### Gaps
- No direct meta-analytic effect size for the "Feynman technique" as a named method was found. The nearest evidence is learning-by-teaching and the protégé effect, and self-explanation (moderate utility in Dunlosky). Not verified this session.
- Worked-example meta-analysis figures (e.g., Barbieri et al. 2023) and the expertise-reversal effect were not verified this session.
- No long-term retention data exist for the Harvard study.
- Exact KazMMLU tables could not be fetched (arXiv blocked).

---

## A2. How do current AI tutors / learning apps implement these methods?

### Takeaway
Since mid-2025, every major LLM vendor has shipped a "don't just give the answer" mode: ChatGPT Study Mode (Jul 2025), Gemini Guided Learning (Aug 2025), Claude Learning Mode (Apr 2025 for Education, later for all), and Yandex Alice AI "Репетитор"/"Для учёбы" (2026). NotebookLM added source-grounded flashcards, quizzes and a "Learning Guide" chat (Sep 2025). These modes are mostly **prompt-level Socratic behavior inside a chat**. None of them owns the learner's long-term memory model: no persistent FSRS scheduling across all of a user's material, no mastery graph, and the user can toggle the guardrails off. Anki, RemNote and Mochi own spacing but have weak AI tutoring.

### Cited Findings
- All three big modes (ChatGPT Study Mode, Gemini Guided Learning, Claude Learning Mode) use guided questioning instead of direct answers. They differ in how strictly they hold that line. ChatGPT Study Mode can be toggled mid-session. Gemini adds flashcards and structured quizzes. Claude Learning Mode works inside Projects alongside uploaded documents. Anthropic sells mainly to institutions (provosts). Launch dates: ChatGPT Study Mode in July 2025, Gemini Guided Learning in August 2025, Claude for Education in April 2025. ChatGPT Study Mode is free on every plan, and Gemini's free tier includes Guided Learning with limits. — [EdTech Insiders: "Study Modes: the new AI battleground"](https://edtechinsiders.substack.com/p/study-modes-the-new-ai-battleground); [Why Try AI comparison](https://www.whytryai.com/p/ai-study-modes); [Tom's Guide](https://www.tomsguide.com/ai/i-tested-chatgpt-5-study-mode-vs-claude-learning-mode-with-7-prompts-heres-the-winner); [Pearson Feb 2026](https://pearson.com/international-schools/international-schools-blog/2026/02/what-is-gemini_s-guided-learning-and-chatgpts-study-mode-.html); [Fast Company](https://www.fastcompany.com/91439393/ai-tutor-chatgpt-openai)
- **NotebookLM (Sep 2025):** flashcards and quizzes are generated from and fully grounded in the user's sources. Users can set difficulty and topics and share quizzes by link. An "Explain" button explains why an answer was wrong. "Learning Guide" is a chat mode that asks open-ended questions instead of giving the answer, separate from "Study Guide", which is a static document. Education tier limits: Fundamentals (free) allows 10 flashcards and 10 quizzes per day, AI Pro for Education 20/day, Education Plus 100/day. — [Google blog: 6 ways to use NotebookLM](https://blog.google/technology/google-labs/notebooklm-student-features/); [Workspace Updates](https://workspaceupdates.googleblog.com/2025/09/flashcards-quizzes-reports-notebook-lm-google-education.html); [9to5Google](https://9to5google.com/2025/09/08/notebooklm-flashcards-quizzes/); [Google one-pager (limits)](https://services.google.com/fh/files/misc/gemininotebook_gfe_one_pager.pdf)
- **Yandex Alice AI (RU, 2026):** In March 2026 a beta learning mode launched in which math problems get leading questions instead of answers. In April 2026 came the "Репетитор" mode for grades 5–11, built by Yandex Education with teachers and methodologists. In September 2026 the "Для учёбы" module added ЕГЭ prep in math and English: training on ЕГЭ written-part topics, vocabulary with examples, and homework analysis from a photo. It is rolling out gradually. — [Yandex IR press release 17-09-2026](https://ir.yandex.ru/press-releases?year=2026&id=17-09-2026-01); [1sept.ru](https://1sept.ru/news/2026/09/18/73953); [iXBT, Mar 2026](https://www.ixbt.com/news/2026/03/17/personalnyj-repetitor-dlja-shkolnikov-alisa-ai-jandeksa-nauchit-reshat-zadachi-po-matematike-.html); [comss.ru "Репетитор"](https://www.comss.ru/page.php?id=20451)
- **Anki:** FSRS scheduler (opt-in since 23.10), no native AI generation (AI comes via add-ons); free desktop, paid iOS. **RemNote:** notes plus SRS (supports FSRS) plus AI flashcard generation and PDF annotation. **Mochi:** Markdown cards with a simple SRS. **Quizlet:** retired its "Q-Chat" AI tutor in 2025 and pushes "Learn"/AI study tools. **Khanmigo:** GPT-4-based Socratic tutor that refuses to give answers and is integrated with Khan content mastery levels. **Duolingo Max:** GPT-4 features "Explain My Answer", "Roleplay" and "Video Call". **Brilliant:** interactive problem-first lessons. **Speak:** speaking-first language tutor (OpenAI-backed). — [background, not re-fetched]: [Anki manual](https://docs.ankiweb.net/deck-options.html), [Khanmigo](https://www.khanmigo.ai/), [Duolingo Max blog](https://blog.duolingo.com/duolingo-max/), [RemNote](https://www.remnote.com/)

### Inferences
- **Commoditized:** "Socratic chat mode" (free in ChatGPT and Gemini, coming in Alice) and "flashcards from my PDFs" (free in NotebookLM). Amber cannot differentiate on these alone.
- **Not commoditized (white space):**
  1. A **persistent learner model**: an FSRS-scheduled concept graph built from the user's own materials, where every chat turn, quiz and explanation updates per-concept stability and retrievability. No big vendor exposes this.
  2. **Mastery gating**: you cannot "unlock" a downstream concept until prerequisites reach a retrievability threshold. This is Bloom/Kulik mastery learning on a knowledge graph.
  3. **Non-toggleable pedagogy**: guardrails are part of the method, not a switch. Answer reveal happens only after an attempt (generation effect, Bastani).
  4. **Calibration loop against illusion of competence**: ask for a confidence rating before revealing, then show calibration curves. Bastani found GPT Tutor users over-estimated their learning.
  5. **Grounded tutoring with hidden reference solutions**, which is what the Harvard tutor did: generate a key from the source first, then tutor against it.
- One possible named method for Amber combines these: "Retrieve, Explain, Connect, Space". (1) Cold retrieval attempt, (2) Feynman-style explanation graded by AI against source, (3) link to graph neighbors (elaboration / concept map), (4) FSRS schedule per concept node, with interleaving across related nodes for problem-solving domains.

### Gaps
- NotebookLM "Learn Guide" changes in 2026 beyond the Sep 2025 launch were not found.
- Whether Claude Learning Mode or ChatGPT Study Mode keeps any cross-session learner model (beyond generic memory) was not verified.
- Quizlet, Mochi, Brilliant and Speak 2026 feature states were not re-verified.

---

## A3. Known pitfalls of AI learning tools and counter-designs

### Takeaway
The main documented failure is **cognitive offloading**: students ask for answers and do worse once AI is removed (Bastani, −17%). It comes with an **illusion of competence**, where perceived learning exceeds actual learning, and **hallucination**. Counter-designs with evidence behind them: hint-only guardrails, pre-computed reference solutions, attempt-before-reveal, teacher or peer framing (Nigeria pairs), and testing without AI.

### Cited Findings
- Unguarded GPT access led to 17% lower exam scores. Most students simply requested answers. Guardrailed GPT Tutor removed the harm but did not produce net gains on the exam, and its users over-estimated their learning. — [Wharton Knowledge](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/); [PsyPost](https://www.psypost.org/unrestricted-generative-ai-harms-high-school-math-learning-by-acting-as-a-crutch/)
- The Harvard tutor reduced hallucination and answer-leaking by embedding step-by-step solutions written by instructors in the prompt and instructing the model not to give away answers. — [Harvard Gazette](https://news.harvard.edu/gazette/story/2024/09/professor-tailored-ai-tutor-to-physics-course-engagement-doubled/); [PMC paper](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/)
- In Nigeria, pair work with teacher supervision and prompts designed to promote reasoning were part of the treatment, and teacher involvement is cited as likely crucial. — [World Bank blog](https://blogs.worldbank.org/en/education/From-chalkboards-to-chatbots-Transforming-learning-in-Nigeria); [The Decoder](https://the-decoder.com/ai-tutoring-helps-nigerian-students-gain-two-years-of-learning-in-six-weeks/)
- Chat study modes can be toggled off mid-session, so the learner can escape back to answer mode. — [Why Try AI](https://www.whytryai.com/p/ai-study-modes)
- Rereading and highlighting feel effective but have low utility. This is a fluency illusion. — [Dunlosky et al. 2013](https://doi.org/10.1177/1529100612453266) [background, not re-fetched]

### Inferences
- Amber should **measure learning without AI assistance** through periodic closed-book retrieval checks and display that measure, rather than "time spent" or "chats".
- Every AI explanation should carry **source citations to the user's own material**, as NotebookLM does. When no source supports a claim, the model should say so. This matters more in RU and KZ, where model quality is weaker (see B4).
- Use friction deliberately: "show me your attempt first" and confidence ratings. These are desirable difficulties, and they cost engagement metrics. That is a positioning choice: "the app that makes you think".

### Gaps
- No RCT evidence was found on calibration-feedback UIs specifically inside AI tutors.

---

## B1. Market size & growth (AI-in-education, PKM), 2025–2026

### Takeaway
Analyst estimates of global AI-in-education diverge widely: **$6.4–11.4B for 2025–2026**, with roughly 25–30% CAGR. Grand View Research gives $8.3B (2025), $11.4B (2026E) and $57.2B (2033). PKM is a small niche: one vendor report puts it at ≈$1.8B (2025). Obsidian has an estimated 1–1.5M+ users, but there is no official figure. The Russian online-education market (top-100) is **₽154B in 2025, +12% y/y and "stagnating"**, with AI-skills courses the main growth driver.

### Cited Findings
- Grand View Research: $8.3B (2025), $11.4B (2026E), $57.2B by 2033, CAGR 25.9% (2026–2033). — [Grand View press release](https://www.grandviewresearch.com/press-release/global-artificial-intelligence-ai-education-market)
- Other 2026 estimates: Coherent $11.4B, The Business Research Company $10.6B, Research Nester $10.1B, GMI $9.3B; IMARC gives $6.4B for 2025. — [Coherent](https://www.coherentmarketinsights.com/industry-reports/ai-education-market); [TBRC](https://thebusinessresearchcompany.com//report/ai-in-education-global-market-report); [Research Nester](https://www.researchnester.com/reports/ai-in-education-market/8540); [GMI](https://www.gminsights.com/industry-analysis/artificial-intelligence-ai-in-education-market); [IMARC](https://imarcgroup.com/ai-in-education-market)
- PKM software: $1.8B (2025) → $5.2B by 2034 (14.2% CAGR), from a vendor-style report; treat with caution. "AI personal knowledge base" market: $1.65B (2025). — [MarketIntelo](https://marketintelo.com/report/personal-knowledge-management-software-market); [GlobeNewswire / ResearchAndMarkets, Jan 2026](https://rss.globenewswire.com/news-release/2026/01/29/3228466/28124/en/Artificial-Intelligence-AI-Personal-Knowledge-Base-Research-Report-2025-4-74-Bn-Market-Opportunities-Trends-Competitive-Analysis-Strategies-and-Forecasts-2019-2024-2024-2029F-2034F.html)
- Obsidian: no official user count. Estimates range from 1M to 1.5M+ users. — [Fueler (unofficial)](https://fueler.io/blog/obsidian-usage-revenue-valuation-growth-statistics); [Taskade blog (competitor; internally inconsistent figures)](https://www.taskade.com/blog/obsidian-history.md)
- **Russia:** top-100 edtech companies had revenue of ₽154B in 2025 (+12% y/y). Growth has slowed from 32% (2023) to 19% (2024). The Smart Ranking founder calls the market stagnating. Leaders are Skillbox Holding (₽12.9B) and Skyeng (₽12.8B). AI-skills programs grow ≈3× faster than the rest, while the school segment is losing momentum. — [Kommersant](https://www.kommersant.ru/doc/8398823); [Sostav](https://www.sostav.ru/publication/tempy-rosta-vyruchki-krupnejshikh-rossijskikh-edtech-kompaniy-prodolzhayut-zamedlyatsya-81431.html); [Smart-Lab summary](https://smart-lab.ru/blog/news/1260985.php); Q1 2026 top-100 revenue was ₽35.5B — [Kommersant](https://www.kommersant.ru/doc/8636047)

### Inferences
- Market-size reports are not decision-grade, given a 2× spread between publishers. The useful signal is direction: AI-ed is growing 25–30% a year, PKM is a smaller niche, and the RU incumbents are slowing. That leaves room for a lean product but not for a content-heavy online school.

### Gaps
- No HolonIQ figures were found.
- No Kazakhstan-specific edtech market size for 2025–26 was found. The only data point: Daryn.Online had revenue of ₸1.4B in H1 2023 (see B2).

---

## B2. Competitors in Russia/CIS and Kazakhstan; government initiatives

### Takeaway
**Russia:** Yandex is the most aggressive AI-tutor entrant, with Alice AI "Репетитор" and "Для учёбы" covering ЕГЭ math and English in 2026. Incumbent online schools (Skysmart/Skyeng, Фоксфорд, Умскул, Stepik) sell content and teacher-led courses. **Kazakhstan:** the state is pushing AI into schools hard. The country joined OpenAI's Education for Countries programme, with 165k free ChatGPT Edu licenses, a presidential decree on AI in secondary schools effective 1 Sep 2026, and a 2026–2029 roadmap. Daryn.Online is the dominant local platform. Nobody occupies the "personal, own-materials, spaced-repetition, trilingual desktop" niche.

### Cited Findings
- **Kazakhstan × OpenAI:** first Central Asian country in OpenAI's "Education for Countries". 165,000 free annual ChatGPT Edu licenses, about 100,000 of them for teachers in preschool, secondary, technical and vocational education. The aim is to cut teachers' administrative load and personalize learning. — [Times of Central Asia](https://timesca.com/kazakhstan-joins-openais-education-for-countries-initiative/); [Bernama](https://www.bernama.com/en/world/news.php?id=2515437); [Astana Times, Jan 2026](https://astanatimes.com/2026/01/kazakhstan-joins-first-global-cohort-of-openai-edu-initiative/); [Bilim Group](https://bilim.group/article-10/en). A March 2026 pilot lets 200,000 teachers build AI assistants and draft assessment criteria, with the teacher keeping the final grade. The counts conflict with the 165k figure. — [Qazinform](https://qazinform.com/news/200000-kazakh-teachers-to-create-ai-assistants-with-chatgpt-edu-1837c6/amp)
- A presidential decree on AI in secondary education takes effect from 1 Sep 2026. The 2026–2029 roadmap covers personalized learning, teacher training, infrastructure and data security. More than 350,000 teachers have been trained in AI use. — [Yahoo News](https://ca.news.yahoo.com/ai-enter-kazakh-schools-2026-023806657.html); [DKNews](https://dknews.kz/en/articles-in-english/390624-kazakhstan-rolls-out-ai-in-schools-165-000-teachers)
- **ISSAI KazLLM:** ISSAI (Nazarbayev University) built a national Kazakh LLM (Llama-based, 8B and 70B). Its rationale is sovereignty and Kazakh-language quality. — [ISSAI, Feb 2026](https://issai.nu.edu.kz/2026/02/13/issai-explains-kazllm-why-kazakhstan-built-its-own-large-language-model/)
- **Daryn.Online:** about 4.5M users (May 2024). Revenue ₸1.4B in H1 2023 (Smart Ranking). Schools pay for students' access to video lessons for grades 1–11. Retail pricing has been cited as ₸30,000/month (2024–25 enrolment, online-school format) and ≈₸2,000 per single course. There are refund complaints on 2GIS. — [Digital Business](https://digitalbusiness.kz/2024-05-13/pogovorili-s-soosnovatelem-bugin-holding-o-planah-i-novih-produktah/); [e-schools.kz](https://www.e-schools.kz/darynonline); [2GIS reviews](https://2gis.kz/almaty/firm/70000001042989664/tab/reviews)
- KZ edtech monetization benchmarks (marketing blog, unverified): subscriptions from ₸3,000/month, average online-school check ≈₸15,000. — [osn.kz](https://osn.kz/blog/edtech-platforma-razrabotka-kz-2026)
- **Yandex Alice AI** ЕГЭ and tutoring features, March–September 2026: see A2. — [Yandex IR](https://ir.yandex.ru/press-releases?year=2026&id=17-09-2026-01)
- **Kazakh Latin script:** the target was moved from 2025 to **2031** in January 2021. The rollout is phased, and the alphabet was revised to 31 letters in 2021. A 2018 cost estimate was ≈$664M. President Tokayev admitted "many silly mistakes". A 2026 Astana Times piece still describes completion as expected by 2031. — [Wikipedia: Kazakh alphabets](https://en.wikipedia.org/wiki/Kazakh_alphabets); [The Diplomat, Sep 2024](https://thediplomat.com/2024/09/the-latinization-of-kazakhstan-language-modernization-and-geopolitics/); [Astana Times, Apr 2026](https://astanatimes.com/2026/04/how-kazakhstans-writing-system-evolved-through-history/)

### Inferences
- In KZ, the state channel is captured by OpenAI and teacher-facing tools. Amber's opening is **student-side and self-directed**: ЕНТ/UNT prep from one's own materials, IELTS, university courses. It should complement teacher ChatGPT Edu rather than compete with it.
- In RU, Yandex will own "free AI homework help" for schoolchildren. Amber should avoid competing head-on for grades 5–11 and target **university students, self-learners and professionals**: certifications, languages, and med/law exam volumes with heavy memorization, where FSRS plus a knowledge graph shines.
- Kazakh-language UI must handle **both Cyrillic and Latin**, with transliteration of content and search, at least through 2031. This is a concrete, cheap differentiator that global apps ignore.

### Gaps
- Not verified this session: GigaChat education features, Stepik, Фоксфорд, Skysmart and Умскул 2026 AI features, Kundelik and Bilimland 2026 status and pricing, and Alem.ai's role. All searches on these returned nothing usable.
- Russia's state "AI in education" policy for 2026 was not searched.

---

## B3. Payments, distribution, model access (RU sanctions, KZ Kaspi, BYOK)

### Takeaway
From Russia, **OpenAI and Anthropic are inaccessible**. Russia is not on Anthropic's supported-regions list, Anthropic ran Persona ID checks from July 2026 with waves of account bans, ChatGPT is ISP-blocked, and Russian cards cannot pay either. Any Amber build for RU users must therefore default to **YandexGPT / GigaChat APIs or local models (Ollama)**, and must collect payment through RU-legal rails, not Stripe. BYOK-for-OpenAI/Anthropic is effectively unusable for RU users without grey intermediaries. Kazakhstan has normal access to Western AI. Local payments are dominated by Kaspi, but Kaspi integration details were not verified this session.

### Cited Findings
- Russia is not on Anthropic's list of supported countries for Claude.ai or the API. Anthropic introduced Persona identity verification for some users from July 2026. Accounts that bypassed restrictions were closed in waves, most recently after passport checks. — [DTF](https://dtf.ru/chatgpt/5339208-problemy-s-claude-v-rossii); [RB.ru](https://rb.ru/reviews/claude-v-rossii/); [LeanTech, Nov 2026](https://leantech.ai/ai/claude/claude-iz-rossii-bez-vpn-2026)
- ChatGPT access is restricted at the ISP level, though ChatGPT is not formally on the RF banned-sites registry (per one source). Direct payment for OpenAI, Anthropic or xAI subscriptions and APIs with Russian cards is impossible. Workarounds (App Store, foreign virtual cards, rouble aggregators) carry risk, and aggregator interfaces often lack native features. — [Habr (vendor blog)](https://habr.com/ru/companies/tsnis/articles/1063790/); [gptweb.ru](https://gptweb.ru/blog/news/new-ai-access-restrictions-russia-2026); [tochkicamp](https://tochkicamp.ru/guides/kak-oplatit-chatgpt-i-claude-iz-rossii/). Most of these sources are commercial guides from intermediaries.
- In Kazakhstan, the government partners directly with OpenAI (ChatGPT Edu), which implies full availability of OpenAI there. — [Bernama](https://www.bernama.com/en/world/news.php?id=2515437)

### Inferences
- **Architecture implication:** Amber needs a provider-abstraction layer with these targets:
  1. Local (Ollama / llama.cpp with Qwen, Llama-KazLLM, Gemma) for offline and privacy use, and as the RU fallback.
  2. YandexGPT and GigaChat APIs for RU users. These are legal and billable in roubles.
  3. BYOK OpenAI, Anthropic, Gemini and OpenRouter for EN and KZ users.
  4. Possibly ISSAI KazLLM, self-hosted, for Kazakh quality.
- **Core learning features must not depend on the LLM**: FSRS scheduling, the graph, cloze cards and retrieval sessions should work with zero AI. This makes Amber resilient to sanctions and outages and runnable on cheap student laptops.
- **Distribution:** a desktop app sold direct, outside the app stores, avoids App Store problems in RU. A RU-legal entity or payment provider (e.g., ЮKassa, CloudPayments) would be needed to charge RU users. Selling into RU carries sanctions-compliance risk for a non-RU entity, which needs legal review. For KZ, Kaspi Pay or Kaspi QR is the de facto consumer rail. These are inferences: payment providers were not verified this session.
- **Pricing anchors:** in KZ, ₸3,000–15,000/month for edtech (unverified) and ₸30,000/month for a full online school. ChatGPT Study Mode and NotebookLM are free in the West. A personal tool should therefore probably price around $3–8/month regionally, with a generous free local tier. This is an inference.

### Gaps
- Kaspi merchant subscription and recurring-payment capabilities for digital goods were not verified.
- GigaChat API and YandexGPT API 2026 pricing were not found.
- Ollama availability and download from RU, and Hugging Face access from RU, were not verified.
- Legal analysis of a foreign entity selling to RU consumers was not done.

---

## B4. Kazakh-language AI quality

### Takeaway
Kazakh remains a **low-resource language for LLMs**. On KazMMLU (ACL 2025; ≈23k questions, ≈11k in Kazakh and ≈12k in Russian, drawn from real Kazakhstani curricula), "even the best models struggle to achieve competitive performance in Kazakh and Russian". KazLLM-8B scores ≈51% on KazMMLU and shows a clear Kazakh-vs-English gap (54.4 vs 67.6 on aggregated averages). No reliable head-to-head of frontier GPT, Claude or Gemini on Kazakh was found this session.

### Cited Findings
- KazMMLU (Togmanov et al., ACL 2025): ≈23,000 questions across STEM, humanities and social sciences, built from authentic educational materials and validated by native speakers. Evaluated models: Llama-3.1, Qwen-2.5, GPT-4/GPT-4o, BLOOMZ, mT0, DeepSeek V3. Claude was not evaluated. Finding: significant gaps vs high-resource languages. ISSAI's Kazakh LLM had been evaluated mostly on machine-translated datasets. — [ACL Anthology](https://aclanthology.org/2025.acl-long.701); [arXiv 2502.12829](https://arxiv.org/abs/2502.12829v2); dataset: [HF MBZUAI/KazMMLU](https://huggingface.co/datasets/MBZUAI/KazMMLU)
- KazLLM outperformed the base Llama models on ISSAI's aggregated metric. — [ISSAI](https://issai.nu.edu.kz/2026/02/13/issai-explains-kazllm-why-kazakhstan-built-its-own-large-language-model/). A later paper reports KazLLM-8B at 54.39 on a Kazakh average vs 67.64 on English, and 51.32 on KazMMLU. Qolda-AVL (a vision-audio-language model) beats it by more than 23 points on the Kazakh average. — [MDPI BDCC, Qolda-AVL](https://www.mdpi.com/2504-2289/10/6/192)
- For Kazakh text simplification, kazLLM-70B has the best BLEU score (21.52). Domain-tuned models (kazLLM, Sherkala) beat zero-shot general LLMs. — [MDPI Applied Sciences 2025](https://doi.org/10.3390/app15158344)
- Active 2026 research includes adapting Qwen to Kazakh with a byte-level adapter ("KazByte"), Kazakh safety prompts, AI-text detectors on Kazakh, and small Kazakh embedders. — [KazByte arXiv 2603.27859](https://arxiv.org/pdf/2603.27859); [KZ-SafetyPrompts arXiv 2605.26947](https://arxiv.org/pdf/2605.26947); [Kazakh embedder arXiv 2611.16399](https://arxiv.org/pdf/2611.16399)

### Inferences
- For Kazakh, Amber should (a) ground every answer in the user's own sources with citations, (b) let users pick the tutoring language separately from the source language (e.g., Kazakh notes with a Russian explanation, which is common in bilingual KZ), and (c) support a pluggable Kazakh model (KazLLM, or Qwen with an adapter) for the local tier.
- Kazakh-language **embeddings and retrieval** for RAG over notes are weak spots. Testing multilingual embedders (bge-m3, multilingual-e5, Kazakh-tuned Gemma embedders) on Kazakh notes is an engineering task to do early.

### Gaps
- Exact KazMMLU per-model accuracies (Kazakh vs Russian) could not be fetched because arXiv was blocked.
- No 2026 evaluation of GPT-5-class, Claude or Gemini 2.x/3 on Kazakh was found.

---

## B5. Gaps where Amber can win (synthesis)

### Takeaway
The defensible wedge is the overlap of **(1) a learner model, not just a chat**: FSRS plus mastery over a personal knowledge graph; **(2) own materials, local-first and offline**, which is sanctions-proof and private; **(3) trilingual EN/RU/KZ, including Kazakh Cyrillic and Latin**; and **(4) high-stakes exam modes** (ЕНТ/UNT, ЕГЭ, IELTS/SAT) built on retrieval practice rather than answer-giving.

### Cited Findings
- Socratic modes and source-grounded flashcards are already free from OpenAI, Google and Yandex. — [EdTech Insiders](https://edtechinsiders.substack.com/p/study-modes-the-new-ai-battleground); [Google blog](https://blog.google/technology/google-labs/notebooklm-student-features/); [Yandex IR](https://ir.yandex.ru/press-releases?year=2026&id=17-09-2026-01)
- Unguarded AI harms learning, and guardrails plus structure restore or boost it. — [Wharton/PNAS](https://knowledge.wharton.upenn.edu/article/without-guardrails-generative-ai-can-harm-education/); [Kestin et al.](https://pmc.ncbi.nlm.nih.gov/articles/PMC12179260/)
- Western frontier APIs are unavailable and unpayable from RU. — [RB.ru](https://rb.ru/reviews/claude-v-rossii/); [Habr](https://habr.com/ru/companies/tsnis/articles/1063790/)
- Kazakh is low-resource for LLMs, and Kazakh script is dual until at least 2031. — [ACL KazMMLU](https://aclanthology.org/2025.acl-long.701); [Wikipedia](https://en.wikipedia.org/wiki/Kazakh_alphabets)
- The KZ state is focused on teacher-facing ChatGPT Edu. — [Qazinform](https://qazinform.com/news/200000-kazakh-teachers-to-create-ai-assistants-with-chatgpt-edu-1837c6/amp)

### Inferences (concrete differentiation opportunities)
1. **"Memory graph" as the product.** Every note or PDF becomes concept nodes. Each node carries FSRS state (difficulty, stability, retrievability), and the graph visualizes "what you'll forget this week". Neither Obsidian (graph without memory) nor Anki (memory without graph) does this. NotebookLM has neither persistence nor a graph.
2. **Method-enforced tutoring.** Attempt first, then hint ladder, then explanation, then self-explain (Feynman) graded against the source, then schedule. There is no "just answer" toggle in learning sessions; a separate "reference" mode is fine.
3. **Calibration dashboard.** Predicted vs actual recall per topic, which directly attacks the illusion of competence.
4. **Exam packs as graph templates.** Prerequisite graphs for ЕНТ/UNT subjects (including the Kazakh/Russian-medium tracks), ЕГЭ, IELTS and SAT. The user's materials attach to nodes, giving mastery-gated progression and interleaved mixed practice for math and physics.
5. **Provider-agnostic AI** (local Ollama, YandexGPT, GigaChat, BYOK OpenAI/Anthropic/Gemini) with core SRS working fully offline. This is a sanctions-proof selling point in RU and a privacy selling point in the EU/US.
6. **Trilingual by design:** UI in EN/RU/KZ, Kazakh Cyrillic↔Latin transliteration in search and cards, and cross-lingual cards (term in KZ, explanation in RU or EN).
7. **Regional pricing:** free local tier, low-cost regional subscriptions (Kaspi in KZ, a RU payment provider subject to legal review), and a desktop direct download to avoid app-store friction.
8. **Honest outcome metrics:** report retention measured by closed-book checks, not streaks. This differentiates from gamified Duolingo-style metrics.

### Gaps
- No user-research data was found (Reddit/Habr/vc.ru threads were not reached within budget) on what RU and KZ students actually pay for, or on their complaints about Anki, NotebookLM or Daryn.
- No data were found on ЕНТ/UNT candidate counts or exam-prep spend in 2026.
