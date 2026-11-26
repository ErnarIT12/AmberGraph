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
| `import.action` / `import.browser` | Импорттау… / Импорттау жұмыс үстеліндегі қолданбада жұмыс істейді | Import… / Import works in the desktop app | "Жұмыс үстеліндегі қолданба" for "desktop app". |
| `today.empty.body` | Amber оқығаныңызды есте сақтағанға айналдырады: Еске түсіру → Түсіндіру → Байланыстыру → Бекіту. | Amber turns what you read into what you remember: … | The first clause is a free rendering. |
| `today.empty.model` | Немесе баптауларда ЖИ модельді қосыңыз | Or connect an AI model in Settings | "ЖИ" as the abbreviation of "жасанды интеллект". Is it common enough, or spell it out? Also in `settings.sections.ai` and `settings.privacy.local.body`. |
| `today.due.title` | Қайталауға | Due for review | |
| `today.cards_*` | Қайталауға {{count}} карточка | {{count}} card(s) due | Kazakh has no plural suffix after numerals, so one/other are identical. "Карточка" vs "жаттығу картасы". |
| `today.fading.title` | Жақында ұмытылады | Fading soon | |
| `today.continue.progress` | {{done}} / {{total}} ұғым | {{done}} of {{total}} concepts | Slash form to avoid case endings. |
| `library.col.*`, `library.kind.*` | Атауы, Түрі, Қосылған күні, Ұғымдар; PDF құжаты, Қарапайым мәтін | Name, Kind, Added, Concepts; PDF document, Plain text | Finder-style column headers. |
| `library.view.*` | Көрініс, Тізім, Тор | View, As list, As grid | |
| `import.summary.*` | {{count}} импортталды; {{count}} кітапханада бұрыннан бар; {{count}} сәтсіз | {{count}} imported; already in library; failed | Joined with " · ". "Сәтсіз" (unsuccessful) for "failed". |
| `import.importing`, `import.openLibrary`, `import.details` | Импортталуда…; Кітапхананы ашу; Толығырақ | Importing…; Open Library; Details | |
| `import.rejected_*` | {{count}} файл өткізілді: тек PDF, Markdown және мәтіндік файлдарды импорттауға болады | {{count}} file(s) skipped: only PDF, Markdown and text files can be imported | Shown after a drop with unsupported items; "мәтіндік файл" for text file. |
| `library.skipped_*` | {{count}} файл өткізілді | {{count}} file(s) were skipped | "Өткізілді" (skipped) for notes the index could not read. |
| `nav.notebooks`, `notebooks.new` | Дәптерлер, Жаңа дәптер | Notebooks, New notebook | "Дәптер" (notebook) for a subject workspace. |
| `notebooks.chat.tutor`, `notebooks.prefs.summary`, `notebooks.empty.*` | Тьютор, Тьютор сіз туралы не біледі | Tutor, What the tutor knows about you | "Тьютор" is a loanword. Alternatives: "Ұстаз", "Репетитор". |
| `notebooks.exam.in_*` | {{count}} күннен кейін | in {{count}} day(s) | Used as "Емтихан: 12 күннен кейін". |
| `notebooks.sources.*` | Дереккөздер, Дереккөзді … алып тастау | Sources | "Дереккөз" (source) vs "Дерек". |
| `notebooks.search.*` | Ақылды іздеу: өшірулі / қосулы, Индекстеу | Smart search: off / on, Indexing | "Индекстеу" is a loanword. |
| `notebooks.studio.*`, `notebooks.item.*` | Студия, Тест, Карточкалар, Ойлар картасы, Дайындық жоспары, Теория конспектісі; Қайталауға қалдыру, Білемін / Қайта, Қателерді қайталау, Тьюторға бүгінгі күн туралы сұрау, Тізім | Studio, Quiz, Flashcards, Mind map, Study plan, Theory notes; Keep in reviews, Know / Again, Retry wrong ones, Ask the tutor about today, Outline | "Қайталау" matches the Review screen. "Ойлар картасы" for mind map. "Тест" for quiz. `item.plan.askText` is an informal "сен" message to the assistant, like the chat suggestions. |
| `notebooks.chat.suggest.*` | Емтиханға дайындалуға көмектес … | Help me prepare for my exam … | Imperative addressed to the tutor, informal "сен" form on purpose (a message to an assistant). |
| `library.search.*` | Кітапханадан іздеу; Іздеу; Іздеуді тазалау; «{{query}}» бойынша ештеңе табылмады; {{count}} нәтиже | Search library; Search; Clear search; No results for …; N results | |
| `library.note.*` | Кітапханаға қайту; Атаусыз жазба | Back to Library; Untitled note | |
| `library.error.*` | (16 backend codes plus a fallback) | Error messages for every `LibraryError` | Natural wording of technical errors: "тақырып" for the note header, "идентификатор" for ID, "мәтін қабаты" for a PDF text layer, "индекс" for the search index. |
| `settings.library.*` | Кітапхана қалтасы; Өзгерту…; Жұмыс үстеліндегі қолданбада қолжетімді | Library folder; Change…; Available in the desktop app | |
| `review.empty.title` | Бәрі қайталанды | You're all caught up | |
| `review.empty.next` | Әзірге ештеңе жоспарланбаған | Nothing scheduled yet | |
| `review.empty.loop` | …Amber әр ұғымды ұмытып қалар сәтке жоспарлайды. | …Amber schedules each concept for the moment you're about to forget it. | "ұмытып қалар сәтке" is idiomatic? |
| `review.card.*`, `review.rate.*` | Жауапты көрсету, Бос орын; Қайта, Қиын, Жақсы, Оңай | Show answer, Space; Again, Hard, Good, Easy | The four ratings and "Space" (key name). |
| `graph.title` | Жад графы | Memory graph | |
| `graph.legend.fading` | Әлсіреп барады | Fading | Memory scale label. |
| `graph.tooltip.retained` | {{name}}: {{percent}}% есте | {{name}}: {{percent}}% retained | Short form of "есте сақталған". Reads naturally? |
| `graph.zoom.fit` | Көрініске сыйғызу | Fit to view | |
| `graph.node.*` | Шығын функциясы, Кері таралу, Оңтайландырғыш, Шамадан тыс үйрену, Деректер жиыны, Зейін, Эмбеддинг | Loss, Backpropagation, Optimizer, Overfitting, Dataset, Attention, Embedding | ML terms. Common Kazakh forms? |
| `graph.canvas`, `graph.unlinked`, `graph.large` | Жад графы: {{count}} ұғым; Әзірге байланыссыз; Граф үлкен. Тізімді шолу оңайырақ. | Memory graph with n concepts; Not linked yet; This is a large graph. The list view is easier to scan. | "Байланыссыз" for "not linked"; "шолу" (skim, browse) for "scan". |
| `graph.empty.*` | Графыңыз дереккөздеріңізден өседі; Кітапханада дереккөзден ұғымдарды табыңыз — әрқайсысы осында түйінге айналады.; Кітапхананы ашу | Your graph grows from your sources; Find concepts in a source in Library; each one becomes a node here.; Open Library | "Түйін" for a graph node; "Кітапхана" for Library (as in the sidebar). |
| `graph.view.graph`, `graph.error.*` | Жол; Ұғымдарды жүктеу мүмкін болмады.; Жад күйін жүктеу мүмкін болмады.; Қайта байқау | Path; Concepts couldn't be loaded.; Memory state couldn't be loaded.; Try again | "Жол" (road, way) for the learning path view, next to "Тізім"; "Жад күйі" for memory state; "Қайта байқау" (try again), since "Қайталау" already means Review. |
| `graph.list.*` | Негіздер; {{n}}-қадам; Негізі: …; {{percent}}% есте; Оқылмаған | Foundations; Step n; Builds on: …; n% retained; Not studied | "Негізі" for "builds on" (what it rests on) is a free rendering; "Негіздер" for the first layer. |
| `graph.panel.*` | Ұғым туралы; Есте сақтау {{percent}}% · келесі қайталау {{date}}; Негізі; Келесі ұғымдар; Дереккөздер; Үзіндіні ашу | Concept details; Retention n% · next review date; Builds on; Leads to; Sources; Open passage | "Келесі ұғымдар" (next concepts) for "Leads to"; "қайталау уақыты келді" for "due now"; "үзінді" for passage. |
| `settings.sections.*` | Жалпы, Көрініс, ЖИ модельдері, Құпиялылық, Қолданба туралы | General, Appearance, AI models, Privacy, About | Category list like System Settings. "Көрініс" for Appearance. |
| `settings.start.*` | Бастапқы бет / Amber ашылатын бет. | Start with / The screen Amber opens on. | |
| `settings.accent.value` | Янтарь | Amber | "Янтарь" vs "Қылқан ағаш шайыры"; the brand name stays Latin elsewhere. |
| `settings.ai.keychain` | Кілттер жүйенің кілттер сақтауышында сақталады және тек өз провайдеріне жіберіледі. Сұрақтар мен үзінділер әдепкі етіп таңдалған провайдерге барады… | Keys are stored in your system keychain and sent only to the provider they belong to… | "Кілттер сақтауышы" for keychain; "әдепкі" for default. |
| `settings.ai.sections.*`, `settings.ai.status.*` | Негізгі провайдерлер; Басқа провайдерлер; Осы құрылғыда; Қосылмаған; Қосылған · {{count}} модель | Leading providers; More providers; On this device; Not connected; Connected · N models | "Провайдер" as a loanword. No plural suffix after numerals. |
| `settings.ai.default.*`, `settings.ai.tryIt.*` | Әдепкі модель; Тексеру; Сынақ сұрауы; Жіберу; … | Default model; Try it; Test prompt; Send; … | "Тексеру" (check) for "Try it". `tryIt.sample` is the prompt Amber sends: "Бір қысқа сөйлеммен сәлемдес." (informal imperative, as it addresses the model). |
| `settings.ai.sheet.*` | {{name}} API кілті; Тексеру және сақтау; Кілтті жою; Сілтемені көшіру | {{name}} API key; Test & Save; Remove key; Copy link | "Кілт" for key, "API кілті" in full. |
| `settings.ai.hint.gemini`, `settings.ai.keychainUnavailable` | Тегін тариф бар — кілтті Google AI Studio-да жасаңыз; …GNOME Keyring немесе KWallet сияқты Secret Service сақтауышын орнатып, қосыңыз. | Free tier available — create a key in Google AI Studio; …install and enable a Secret Service keyring such as GNOME Keyring or KWallet. | Hyphenated case ending after the Latin "Studio" ("Studio-да"); "тегін тариф" for free tier. Not sure about "сақтауышын орнатып, қосыңыз". |
| `settings.ai.error.*` | (17 backend codes plus a fallback) | Error messages for every `AiError` | Keychain, quota ("квота"), billing ("төлем мәселесі") and "провайдер" wording. |
| `settings.privacy.sends.*`, `settings.privacy.local.deviceBody` | Үзінділерді {{name}} провайдеріне жібереді; …осы құрылғыда жұмыс істейді, сондықтан ештеңе шықпайды | Sends excerpts to {{name}}; … runs on this device, so nothing leaves it | Provider name stays Latin; dative "провайдеріне" is added after it. |
| `settings.privacy.*` | Тек жергілікті; Құрылғыдан не шығады; Бұлттық модельдерге сұраулар | Local only; What leaves the device; Questions to cloud models | |
| `settings.about.copyright` | © 2026 Ernar және Amber қатысушылары | © 2026 Ernar and the Amber contributors | "қатысушылар" for contributors; "үлес қосушылар" is another option. |
| `header.palette.label` | Пәрмендер | Commands | Toolbar button that opens the command palette ("Пәрмендер палитрасы"). Library has its own "Іздеу" field. |
| `theme.system` | Авто | Auto | Third appearance option. |
| `demo.source.*`, `demo.review.*` | Терең оқыту, 3-тарау; Градиентті түсу… | Deep Learning, chapter 3; Gradient descent… | Sample content for `?demo=1` only. |
| `concepts.*` | Ұғымдарды табу; Ұғымдарды тексеру ({{total}}); Осы дереккөздегі ұғымдар:; Ұсынылған ұғымдар; Тастау; {{count}} ұғымды қосу; {{count}} ұғым қосылды | Find concepts; Review concepts (n); Concepts in this source:; Suggested concepts; Discard; Add n concepts; Added n concepts | "Ұғым" for concept (as in `today.continue.progress`). "Дереккөз" for source; "Тастау" (throw away) for Discard; "Ұсыныс" for suggestion; "дәйексөз" for quote. |
| `concepts.consent.*` | Amber «…» мәтінін … провайдеріне (…) жібереді: шамамен 62 сөз, 3 бөлікке бөлінген. | Amber will send the text of “…” to … (…): about 62 words in 3 parts. | The plural pieces are separate keys (`words_*`, `inParts_*`), so the sentence is assembled; "бөлікке бөлінген" (divided into parts) is a free rendering. `noModel` uses "Баптаулар › ЖИ модельдері". |
| `concepts.panel.progress` | Оқылуда: {{part}}-бөлік, барлығы {{parts}}… | Reading part {{part}} of {{parts}}… | Ordinal suffix "-бөлік" directly after the digit; is "барлығы" natural here? |
| `concepts.footer.*` | {{total}} ішінен {{selected}} таңдалды; {{count}} ұсыныс өткізілді: дәйексөзі мәтінде жоқ.; {{list}}-бөлікті оқу мүмкін болмады. | {{selected}} of {{total}} selected; n suggestions skipped: their quote isn't in the text.; Part {{list}} couldn't be read. | With a list ("2, 3") the case suffix attaches only to the last number. |
| `concepts.row.*`, `concepts.error.*` | Қажет: …; Графыңызда; Бұрыннан бар; Модель жауап беруден бас тартты… | Needs: …; In your graph; Already here; The model declined to answer… | "Графыңызда" for "in your graph". |
| `palette.goTo` | Өту: {{screen}} | Go to {{screen}} | Colon form avoids case endings on screen names. |
| `today.session.*` | Қайталауға: {{n}}; Жаңа: {{n}}; Сессияны бастау / жалғастыру; Жауаптарды … тексереді; Модель осы құрылғыда жұмыс істейді; Өзін-өзі тексеру: ЖИ модель таңдалмаған | {{n}} to review; new; Start / Resume session; Answers are checked by …; The model runs on this device; Self-check: no AI model set | "Сессия" for a learning session; colon form to avoid case endings. |
| `review.steps.*`, `review.recall.*` | Еске түсіру, Түсіндіру, Байланыстыру, Бекіту; Өз сөзіңізбен түсіндіріңіз; Дереккөзбен салыстыру; Білмеймін | Recall, Explain, Connect, Retain; Explain it in your own words; Compare with the source; I don't know | Same step names as `today.empty.body`. "Дереккөз" for "source". |
| `review.reveal.title` | Дереккөзбен салыстырып көріңіз | Check against your source | Imperative with «көріңіз» ("have a look"); heading of the reveal step under "Түсіндіру". |
| `review.verdict.*`, `review.feedback.*` | Дұрыс; Ішінара дұрыс; Толық емес; Айтылған; Жетіспейді; Қайталап көру; Дереккөзді көрсету | Correct; Partly there; Not quite; Covered; Missing; Try again; Show the source | "Толық емес" (incomplete) for the calm "Not quite". |
| `review.connect.*`, `review.retain.*`, `review.summary.*` | «{{title}}» мыналардың қайсысына сүйенеді?; Мұны қаншалықты білдіңіз?; Ертеңге дейін қайта оралады: {{count}}; Ашылды: {{list}} | Which of these does X build on?; How well did you know it?; … come back by tomorrow; Unlocked: … | "Сүйенеді" for "builds on"; "Ашылды" for newly unlocked concepts. |

## Notes for the reviewer

- The interface language code is `KZ` in the app (as agreed), while the HTML `lang` value is `kk`.
- Kazakh letters Ә Ғ Қ Ң Ө Ұ Ү Һ І must render in Inter and Literata; JetBrains Mono is only used for keyboard shortcuts.
- Product names (Amber, Ollama, LM Studio, OpenAI, Anthropic, Google Gemini, xAI Grok, DeepSeek, OpenRouter, YandexGPT, GigaChat) stay in Latin script.

## README.kk.md

Unsure Kazakh phrases for a native speaker to check:

- "Жергілікті оқу дәптері" for "local-first study notebook".
- "аралықты қайталау" for "spaced repetition".
- "жад беріктігі" for "memory strength".
- "жаза жоқ" for "carries no penalty".
- "Құқық иесі", "контрибьютор" and "бос бағдарламалық жасақтама" in the licence section.
- "ой картасы" for "mind map".
