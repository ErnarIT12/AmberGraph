# Kazakh copy for native-speaker review

Kazakh strings are written in Cyrillic and have not been checked by a native speaker yet.
Keys live in `src/locales/kk/common.json`. Please correct the file directly (keep the
`{{placeholders}}`) and delete the row here once a string is confirmed.

Register used: polite plural "сіз" form (`-ыңыз`, `-іңіз`), calm and direct.

## Unsure: wording or terminology

| Key | Current Kazakh | English source | Doubt |
|---|---|---|---|
| `app.tagline` | Жергілікті жасанды интеллектпен оқу | Local-first AI learning | "Local-first" has no short Kazakh equivalent. Is "жергілікті" clear, or is something like "құрылғыда сақталатын" better? |
| `nav.today` | Бүгін | Today | Sidebar and page title. |
| `nav.review` | Қайталау | Review | "Қайталау" (repeat) vs "Пысықтау" (revise, drill). Which fits spaced repetition better? |
| `nav.graph` | Граф | Graph | Loanword. Alternatives: "Желі", "Байланыстар картасы". |
| `import.drop` | PDF, жазбалар немесе мәтін файлдарын осында сүйреңіз | Drop PDFs, notes or text files here | "Сүйреңіз" (drag) for "drop". |
| `import.action` / `import.soon` | Импорттау… / Импорттау келесі жаңартуда қосылады | Import… / Import arrives in the next update | |
| `today.empty.body` | Amber оқығаныңызды есте сақтағанға айналдырады: Еске түсіру → Түсіндіру → Байланыстыру → Бекіту. | Amber turns what you read into what you remember: … | The first clause is a free rendering. |
| `today.empty.model` | Немесе баптауларда ЖИ модельді қосыңыз | Or connect an AI model in Settings | "ЖИ" as the abbreviation of "жасанды интеллект". Is it common enough, or spell it out? Also in `settings.sections.ai` and `settings.privacy.local.body`. |
| `today.due.title` | Қайталауға | Due for review | |
| `today.cards_*` | Қайталауға {{count}} карточка | {{count}} card(s) due | Kazakh has no plural suffix after numerals, so one/other are identical. "Карточка" vs "жаттығу картасы". |
| `today.fading.title` | Жақында ұмытылады | Fading soon | |
| `today.continue.progress` | {{done}} / {{total}} ұғым | {{done}} of {{total}} concepts | Slash form to avoid case endings. |
| `library.col.*`, `library.kind.*` | Атауы, Түрі, Қосылған күні, Ұғымдар; PDF құжаты, Қарапайым мәтін | Name, Kind, Added, Concepts; PDF document, Plain text | Finder-style column headers. |
| `library.view.*` | Көрініс, Тізім, Тор | View, As list, As grid | |
| `review.empty.title` | Бәрі қайталанды | You're all caught up | |
| `review.empty.next` | Әзірге ештеңе жоспарланбаған | Nothing scheduled yet | |
| `review.empty.loop` | …Amber әр ұғымды ұмытып қалар сәтке жоспарлайды. | …Amber schedules each concept for the moment you're about to forget it. | "ұмытып қалар сәтке" is idiomatic? |
| `review.card.*`, `review.rate.*` | Жауапты көрсету, Бос орын; Қайта, Қиын, Жақсы, Оңай | Show answer, Space; Again, Hard, Good, Easy | The four ratings and "Space" (key name). |
| `graph.title` | Жад графы | Memory graph | |
| `graph.legend.fading` | Әлсіреп барады | Fading | Memory scale label. |
| `graph.tooltip.retained` | {{name}}: {{percent}}% есте | {{name}}: {{percent}}% retained | Short form of "есте сақталған". Reads naturally? |
| `graph.zoom.fit` | Көрініске сыйғызу | Fit to view | |
| `graph.node.*` | Шығын функциясы, Кері таралу, Оңтайландырғыш, Шамадан тыс үйрену, Деректер жиыны, Зейін, Эмбеддинг | Loss, Backpropagation, Optimizer, Overfitting, Dataset, Attention, Embedding | ML terms. Common Kazakh forms? |
| `settings.sections.*` | Жалпы, Көрініс, ЖИ модельдері, Құпиялылық, Қолданба туралы | General, Appearance, AI models, Privacy, About | Category list like System Settings. "Көрініс" for Appearance. |
| `settings.start.*` | Бастапқы бет / Amber ашылатын бет. | Start with / The screen Amber opens on. | |
| `settings.accent.value` | Янтарь | Amber | "Янтарь" vs "Қылқан ағаш шайыры"; the brand name stays Latin elsewhere. |
| `settings.ai.empty.body` | …Amber-де кірістірілген кілт жоқ, оның қажеті де жоқ. | …Amber has no built-in key and works without one. | Hyphenated case ending after a Latin word ("Amber-де"). Check the convention. |
| `settings.ai.keychain` | Кілттер жүйенің кілттер сақтауышында сақталады. | Keys are stored in your system keychain. | "Кілттер сақтауышы" for keychain. |
| `settings.ai.sheet.*` | Amber жауаптарды қайдан алатынын таңдаңыз. | Choose where Amber gets its answers from. | |
| `settings.ai.local.name` | Жергілікті — Ollama / LM Studio | Local — Ollama / LM Studio | |
| `settings.ai.gigachat.desc` | Сбербанктің GigaChat моделі, өз тіркелгі деректеріңізбен. | GigaChat from Sber with your own credentials. | |
| `settings.privacy.*` | Тек жергілікті; Құрылғыдан не шығады; Бұлттық модельдерге сұраулар | Local only; What leaves the device; Questions to cloud models | |
| `settings.about.copyright` | © 2026 Ernar және Amber қатысушылары | © 2026 Ernar and the Amber contributors | "қатысушылар" for contributors; "үлес қосушылар" is another option. |
| `header.palette.label` | Іздеу | Search | Toolbar search / command button. Command palette: "Пәрмендер палитрасы". |
| `theme.system` | Авто | Auto | Third appearance option. |
| `demo.source.*`, `demo.review.*` | Терең оқыту, 3-тарау; Градиентті түсу… | Deep Learning, chapter 3; Gradient descent… | Sample content for `?demo=1` only. |
| `palette.goTo` | Өту: {{screen}} | Go to {{screen}} | Colon form avoids case endings on screen names. |

## Notes for the reviewer

- The interface language code is `KZ` in the app (as agreed), while the HTML `lang` value is `kk`.
- Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І must render in Inter and Literata; JetBrains Mono is only used for keyboard shortcuts.
- Product names (Amber, Ollama, LM Studio, OpenAI, Anthropic, Google Gemini, OpenRouter, YandexGPT, GigaChat) stay in Latin script.
