# Kazakh copy for native-speaker review

Kazakh strings are written in Cyrillic and have not been checked by a native speaker yet.
Keys live in `src/locales/kk/common.json`. Please correct the file directly (keep the
`{{placeholders}}`) and delete the row here once a string is confirmed.

Register used: polite plural "сіз" form (`-ыңыз`, `-іңіз`), calm and direct.

## Unsure: wording or terminology

| Key | Current Kazakh | English source | Doubt |
|---|---|---|---|
| `app.tagline` | Жергілікті жасанды интеллектпен оқу | Local-first AI learning | "Local-first" has no short Kazakh equivalent. Is "жергілікті" clear, or is something like "құрылғыда сақталатын" better? |
| `nav.review` | Қайталау | Review | "Қайталау" (repeat) vs "Пысықтау" (revise, drill). Which fits spaced repetition better? |
| `nav.graph` | Граф | Graph | Loanword. Alternatives: "Желі", "Байланыстар картасы". |
| `sidebar.status.provider` | ЖИ қосылмаған | No AI connected | "ЖИ" as the abbreviation of "жасанды интеллект". Is it common enough, or spell it out? Also in `home.start.model.title` and `settings.providers.title`. |
| `home.stats.retention` | Есте сақтау | Retention | Label for the average memory retention percentage. |
| `home.start.session.hint` | Еске түсіріңіз, түсіндіріңіз, байланыстырыңыз. Қайталауды Amber жоспарлайды. | Recall, explain and connect. Amber schedules the review. | Imperative chain reads a bit stiff. |
| `home.cards_*` | Бүгінге {{count}} карточка | {{count}} card(s) due today | Kazakh has no plural suffix after numerals, so one/other are identical. Is "карточка" fine, or use "жаттығу картасы"? |
| `review.empty.title` | Қайталайтын ештеңе жоқ | Nothing due | Natural, but long for a heading. |
| `review.empty.body` | Ертең қайта кіріңіз. Amber әр ұғымды ұмытып қалар сәтке жоспарлайды. | Come back tomorrow. Amber schedules each concept for the moment you are about to forget it. | "ұмытып қалар сәтке" is idiomatic? |
| `review.loop.recall.title` | Еске түсіру | Recall | Step 1 of Recall, Explain, Connect, Retain. |
| `review.loop.connect.title` | Байланыстыру | Connect | Step 3. Alternative: "Жалғау". |
| `review.loop.retain.title` | Бекіту | Retain | Step 4. Alternative: "Жадта сақтау". |
| `graph.title` | Жад графы | Memory graph | |
| `graph.description` | Ұғымдар картасының алдын ала көрінісі. Янтарь неғұрлым жарық болса, жады соғұрлым мықты. | A preview of your concept map. The brighter the amber, the stronger the memory. | "Янтарь" vs "Қылқан ағаш шайыры" (resin). The brand word "Amber" is kept in Latin elsewhere. Is "янтарь" understood? |
| `graph.legend.fading` | Әлсіреп барады | Fading | Memory scale label. |
| `graph.legend.title` | Жад беріктігі | Memory strength | |
| `graph.tooltip.retained` | {{name}}: {{percent}}% есте | {{name}}: {{percent}}% retained | Short form of "есте сақталған". Reads naturally? |
| `graph.node.loss` | Шығын функциясы | Loss (function) | ML term. Common Kazakh form? |
| `graph.node.backprop` | Кері таралу | Backpropagation | ML term, "қатенің кері таралуы" is the long form. |
| `graph.node.optimizer` | Оңтайландырғыш | Optimizer | |
| `graph.node.overfitting` | Шамадан тыс үйрену | Overfitting | |
| `graph.node.dataset` | Деректер жиыны | Dataset | |
| `graph.node.attention` | Зейін | Attention | ML sense. Maybe "Назар аудару механизмі". |
| `graph.node.embedding` | Эмбеддинг | Embedding | Transliteration. |
| `settings.providers.intro` | …Amber-де кірістірілген кілт жоқ, оның қажеті де жоқ. | …Amber has no built-in key and works without one. | Hyphenated case ending after a Latin word ("Amber-де"). Check the convention. |
| `settings.providers.keychain` | …операциялық жүйенің кілттер сақтауышында… | …operating system keychain… | "Кілттер сақтауышы" for keychain. |
| `settings.providers.local.name` | Жергілікті — Ollama / LM Studio | Local — Ollama / LM Studio | |
| `settings.providers.gigachat.desc` | Сбербанктің GigaChat моделі, өз тіркелгі деректеріңізбен. | GigaChat from Sber with your own credentials. | |
| `settings.privacy.device.body` | …қарапайым Markdown файлдары мен жергілікті деректер түрінде… | …plain Markdown and local files… | |
| `settings.privacy.cloud.title` | Бұлттық модельдер тек сіздің сұранысыңызды көреді | Cloud models see only what you ask | |
| `settings.privacy.keys.title` | Кілттер қорғалған сақтауышта тұрады | Keys are kept in the keychain | |
| `settings.about.copyright` | © 2026 Ernar және Amber қатысушылары | © 2026 Ernar and the Amber contributors | "қатысушылар" for contributors; "үлес қосушылар" is another option. |
| `header.palette.label` | Іздеу | Search | Label of the toolbar search / command button (was "Пәрмендер"). Command palette: "Пәрмендер палитрасы". |
| `sidebar.section.learn` / `.materials` | Оқу / Материалдар | Learn / Materials | Sidebar section headers. "Оқу" (learn, study) vs "Үйрену". |
| `theme.system` | Авто | Auto | Third appearance option (was "Жүйелік"). |
| `settings.theme.label` | Көрініс | Appearance | System Settings style label. Alternative: "Безендіру". |
| `settings.theme.hint` | Авто операциялық жүйе баптауына сәйкес келеді. | Auto follows your operating system. | |
| `settings.providers.title` | ЖИ модельдері | AI models | |
| `settings.providers.connect` | Қосу… | Connect… | Button that opens a setup dialog. "Қосу" (add/turn on) vs "Байланыстыру". |
| `settings.providers.cost` | Сессия құны | Session cost | Moved from the old status bar. |
| `settings.about.version` / `.license` | Нұсқа / Лицензия | Version / License | Row labels, the value sits on the right. |
| `settings.privacy.cloud.body` | …Бүйір тақта деректердің қайда кетіп жатқанын әрдайым көрсетеді… | …The sidebar always shows where your data goes… | |
| `palette.goTo` | Өту: {{screen}} | Go to {{screen}} | Colon form avoids case endings on screen names. |

## Notes for the reviewer

- The interface language code is `KZ` in the app (as agreed), while the HTML `lang` value is `kk`.
- Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І must render in Inter and Literata; JetBrains Mono is only used for keyboard shortcuts.
- Product names (Amber, Ollama, LM Studio, OpenAI, Anthropic, Google Gemini, OpenRouter, YandexGPT, GigaChat) stay in Latin script.
