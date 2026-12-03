# RAG eval: Russian and Kazakh

A repeatable measurement of retrieval quality on ENT-like material, so that retrieval changes (fusion and similarity floor #36, Kazakh stemming #37) are judged by numbers. It only measures: it calls the retrieval code and changes none of it. Harness and data: `src-tauri/src/library/rag_eval/`.

## What is measured

**Corpus.** 49 gold passages (25 Russian, 24 Kazakh) answer the questions. 184 distractors answer nothing and compete with them: 152 short passages on how sources are read (maps, coins, tables, fractions; 19 per language and subject) and 32 fact passages (other khans, other deserts, the Pythagorean theorem, the golden eagle) close to the gold topics. All cover the history of Kazakhstan, geography, mathematical literacy and reading literacy: 233 passages, more than the 50 candidates each ranking contributes. The 74 questions are 15 `direct` (reuse the passage's key words), 19 `paraphrase`, 16 `word_form` (same words in other forms or case endings) and 24 `absent`. Each of the 50 answerable questions has exactly one answering passage, in its own language. The 24 `absent` are 6 in `questions.json` and 18 near misses in `absent.json` (9 per language): a topic the corpus discusses and a fact it does not state, such as the area of Balkhash or the height of the Yasawi mausoleum. A distractor must not answer any question; look at the first results of each question when you add one. `heldout.json` is a second, small set of questions on exact terms, used to check retrieval on names, dates, numbers and formulas.

The report tracks two groups that exposed errors in the original chunk-level language detection. Six questions refer to five Russian passages containing Kazakh names. Four questions refer to three Kazakh passages written entirely with letters shared by both languages.

Each passage is imported with `import_text`. Main-set passages occupy one chunk each. In held-out notes with headings, each section has its own gold label, such as `kk-held-note-parks#Баянауыл`. FTS, vectors and hybrid earn credit only for retrieving the section containing the answer.

**Modes.**

| Mode | Code | What it stands for |
|---|---|---|
| fts | `hybrid::retrieve` with no vectors in the index | What the tutor gets until the model is downloaded and the notes embedded: any query word may match, bm25 order. |
| vectors | `vectors::nearest` | The e5 model alone (not a product mode). |
| hybrid | `hybrid::hybrid` with e5 | What `retrieve` ranks once vectors exist: RRF of the two lists above, 50 candidates each. |

**Metrics**, over the answerable questions: Recall@k is the share of a question's answering passages in the top k (one per question today, so a hit rate). MRR@10 is the mean of 1/rank of the first answering passage, 0 beyond rank 10. The tutor takes the top 10. For `absent` questions the report counts how many get any passage. The e5 run also prints the cosines a similarity floor would see.

The eval uses single questions. The tutor can also include previous turns, and the library search command requires every non-stop word to match. The held-out set covers two questions on multi-chunk notes.

## Running

The FTS part runs in every `cargo test` and fails when Recall@1, @5, @10 or MRR@10 of either language drops below `FTS_FLOORS` in `mod.rs` (0.005 under the baseline; losing one answer is 0.04). To see the table:

```sh
cd src-tauri
cargo test rag_eval::fts -- --nocapture
```

The e5 part is `#[ignore]`. Like the ignored test in `library/model.rs`, it reads `config.json`, `tokenizer.json` and `model.safetensors` (about 488 MB, revision and SHA-256 pinned there) from the folder in `AMBER_E5_DIR`. The app downloads them to `<app local data>/models/multilingual-e5-small`. The test only reads them; the passages go into a temporary vault. It prints all three modes and asserts that hybrid fills its list with vectors (not silently FTS) and is at least as good as vectors alone on R@10 and MRR@10. It also prints the held-out set and the fusion grid for both sets. Use `--release`, because candle is far slower unoptimised (first build about 8.5 minutes on 12 logical CPUs, then the test takes about 12 s).

```powershell
cd src-tauri
$env:AMBER_E5_DIR = "$env:LOCALAPPDATA\kz.amber.app\models\multilingual-e5-small"
cargo test --release rag_eval::e5 -- --ignored --nocapture
```

```sh
cd src-tauri
AMBER_E5_DIR=/path/to/multilingual-e5-small cargo test --release rag_eval::e5 -- --ignored --nocapture
```

## Adding questions

1. Add answering passages to `passages.json` and topic-matched negatives to `distractors.json` (the gold passages average 270 characters; keep distractors of similar length too). Each has an `id`, `subject` (`history`, `geography`, `math`, `reading`), `lang` (`ru`, `kk`), and `text`. Keep each under 800 characters so it stays one chunk. Write them yourself, check every fact, and avoid facts that change (laws in force, office holders, records). No textbook or web text.
2. Questions are in `questions.json` (the near-miss `absent` ones in `absent.json`): `id`, `lang`, `kind` (`direct`, `paraphrase`, `word_form`, `absent`), `question`, `answers`. List every passage that answers it, all in the question's language; `absent` has `[]`. Check the whole set for a second answer.
3. Write the question before you see how it ranks, and do not reword it to move a number.
4. Run `cargo test rag_eval`. If the numbers move, update `FTS_FLOORS` and the baseline below, and rerun the e5 part. The gold-set test checks ids, languages, balance, the share of `absent` and coverage of both traps.
5. List new Kazakh wording you are unsure of for native review.
6. Do not tune a setting on `heldout.json` and report it there: write new questions for that.

## Keyword search in mixed notes (issue #37)

**How a word is read.** The language is decided per word, and notes and queries are read the same way. A Cyrillic word with a Kazakh letter (`ә ғ қ ң ө ұ ү һ і`) is Kazakh. A Cyrillic word without one can be either, so it gets both readings: its Russian Snowball stem and its Kazakh forms, kept apart by a prefix so that a Russian stem never matches a Kazakh one. ё is folded into е before anything else, since books print both; because Snowball takes a final «-ем» for an ending, such a word is also kept whole, so «объем» still finds «объёма». A stem spelt like a common word is left out, since it would match every note with that word («приём» would give «при», «қайда» «қай»); a Russian word that loses its stem this way is kept whole. In «Қазақстан … законов» the query «законы» meets «законов» through the Russian reading, and «жайлау» meets «жайлауда» through the Kazakh one. Numbers, formulas and Latin words stay literal.

**Kazakh forms.** `library/kazakh.rs` removes at most one ending per layer, from the end of the word inwards (case, possessive, plural, derivation), longest first, and keeps at least three letters. An ending is removed only after a sound it can follow:

- an ending in «т», «қ», «к» or «п» needs a voiceless consonant, and one in «д», «ғ», «г» or «б» cannot follow one;
- the case endings, plural and derivation in «-ды», «-дар», «-дық» cannot follow a vowel;
- «-сы» and «-ны» follow a vowel only, and «-н», «-нда» follow the possessive «ы/і».

That also keeps most Russian words whole («карты» gives «карт», not «кар»). The whole word and the form after each removed ending are indexed, so «Қарағандыда» still meets «Қарағанды», whose own tail looks like an ending. Two steps can be read two ways and give both forms: «құрылысы» is «құрылы» + «сы» or «құрылыс» + «ы» (likewise «-ны»: «ауданы»), and a final «қ», «к» or «п» is voiced before a possessive vowel («аумағы» gives «аумақ», «мектебі» gives «мектеп»). «-сыз» is not removed, because it turns a word into its opposite («теңсіздік», «тең»), and neither are the singular possessives «-ым», «-ың», which textbooks hardly use and which cut words such as «қысым» and «ғылым» (removing them changed no number). The code was written for Amber; the endings and consonant harmony were taken from Z. Dotton and J. D. Wagner, [*A Grammar of Kazakh*](https://slaviccenters.duke.edu/sites/slaviccenters.duke.edu/files/file-attachments/kazakh-grammar.pdf), sections 2.4.3, 3.1.1, 3.4 and 3.6.

**Limits.** It is a light stemmer without a lexicon. Two-letter roots («ел», «су») are never reached from their forms. «алтын» and «алты», «барлық» and «бар», «бірлік» and «бір» share a form; «қаладағылар» and «осьтің» do not reach «қала» and «ось». A word with several readings has several index terms, and BM25 is not evened out for that.

**Prefixes, stop words and hyphens.** A word of five letters or more also matches as a prefix of a whole word: in library search (every word must match) any word, so «photo» finds «photosynthesis»; in retrieval (any word may match) only words with a Kazakh letter, which covers endings the stemmer does not know, such as a Russian one on a Kazakh name («Жәнібек», «Жәнібека»). The reverse, a query with the Russian ending, does not match. A number is never completed. In a query, a Kazakh ending hyphened to a word or number is dropped («ЮНЕСКО-ның», «КСР-і», «100-ге»); written by itself, as in «-лар жалғауы», it is searched for. Common Russian and Kazakh words are left out of queries too; a library search made only of them still searches for them, which is why they stay in the index.

**Index.** The schema version is 3. Opening an older index rebuilds it from the vault and keeps the vectors of unchanged chunks (`v2_cache_rebuilds_mixed_terms_and_carries_matching_vectors`, `v1_cache_without_vectors_rebuilds`). The copy takes 0.2 s for a book of 3,000 chunks (32 s when SQLite walked the document's chunks for every vector). A busy or locked database or a full disk fails the rebuild, so the previous index and its vectors are there for the next try.

### Before and after

Release build, e5 revision `614241f6`, Windows 11 on x86-64, 2026-12-03. "Before" is the retrieval code of `main` at `d93fa6b` run on the same gold data as "after", including the section labels and the corrected held-out texts (one passage that no question asks about was reworded afterwards). Each cell is R@1 / R@5 / R@10 / MRR@10.

| Set | Mode | Before | After |
|---|---|---|---|
| main, 50 answerable | FTS | .580 / .780 / .800 / .669 | **.760 / .920 / .940 / .826** |
| main, 25 Russian | FTS | .560 / .760 / .760 / .650 | .720 / .840 / .880 / .775 |
| main, 25 Kazakh | FTS | .600 / .800 / .840 / .688 | .800 / 1.000 / 1.000 / .877 |
| ru, answer has Kazakh letters (6) | FTS | .500 / .500 / .500 / .500 | .833 / 1.000 / 1.000 / .875 |
| kk, answer has no Kazakh letters (4) | FTS | .000 / .500 / .500 / .175 | .750 / 1.000 / 1.000 / .833 |
| main | vectors | .800 / .920 / .960 / .839 | unchanged |
| main | hybrid | .780 / .960 / .980 / .855 | **.800 / 1.000 / 1.000 / .878** |
| main, 25 Russian | hybrid | .880 / 1.000 / 1.000 / .933 | .920 / 1.000 / 1.000 / .960 |
| main, 25 Kazakh | hybrid | .680 / .920 / .960 / .776 | .680 / 1.000 / 1.000 / .797 |
| held-out, 19 | FTS | 1.000 / 1.000 / 1.000 / 1.000 | unchanged |
| held-out, 19 | vectors | .947 / 1.000 / 1.000 / .974 | unchanged |
| held-out, 19 | hybrid | .947 / 1.000 / 1.000 / .974 | unchanged |

All 24 `absent` questions get passages before and after. FTS still misses the top 5 on `ru-02`, `ru-04` and `ru-08` (no query word reaches the answer once «в» is dropped) and on `ru-06`, which was in the top 5 before and is now 8th (cause not tested). Hybrid has every answer in the top 5.

What each part is worth, FTS on the main set with one part changed (measured with a temporary switch that is not in the code):

| Variant | R@1 / R@5 / R@10 / MRR@10 |
|---|---|
| kept | .760 / .920 / .940 / .826 |
| words without a Kazakh letter read as Russian only | .620 / .880 / .900 / .732 |
| no Kazakh stemmer (whole words and prefixes only) | .660 / .820 / .880 / .725 |
| only the final stem, no form in between | .760 / .920 / .940 / .827 |
| voiced endings allowed after voiceless consonants | .740 / .920 / .940 / .816 |
| no voiced-consonant reading before a possessive | .760 / .920 / .940 / .823 |
| without the «-лығы», «-дігі», «-тығы» endings | .760 / .920 / .940 / .823 |
| no stop words | .760 / .900 / .920 / .820 |
| stop words removed from the index too | .780 / .920 / .940 / .836 |
| no prefix in retrieval | .760 / .900 / .940 / .819 |
| prefix in retrieval for every long word | .760 / .920 / .940 / .826 |

The numbers did not move when the singular possessives or «-сыз» were stripped as well, when «-сы» and «-ны» were allowed after consonants or gave one form only, or when ё was kept apart from е: the questions do not exercise them, and unit tests do. Removing stop words from the index would gain one Kazakh question at R@1, at the price of library searches made only of such words.

The fusion settings of #36 were not retuned. On the main set the grid at k = 1 now reads .80 / 1.00 / 1.00 / .866 (keyword weight 0.3), .80 / 1.00 / 1.00 / .878 (0.5, kept), .82 / 1.00 / 1.00 / .893 (0.7) and .74 / 1.00 / 1.00 / .853 (1.0). Better keywords may deserve a larger vote; deciding that needs questions written for it.

## Corpus with distractors (issue #36)

Measured on the 233-passage corpus above and its 74 questions, release build, e5 revision `614241f6`, Windows 11 on x86-64, 2026-12-02. Each cell is R@1 / R@5 / R@10 / MRR@10 over the 50 answerable questions. The last column counts the `absent` questions that still get at least one passage.

| Step | FTS | Vectors | Hybrid | Absent with passages |
|---|---|---|---|---|
| 49 passages, original RRF (previous section) | .760 / .820 / .840 / .790 | .960 / 1.000 / 1.000 / .974 | .820 / .960 / .980 / .870 | 6 of 6 |
| 233 passages, original RRF (k = 60, equal weights) | .580 / .780 / .800 / .669 | .800 / .920 / .960 / .839 | .660 / .920 / .980 / .773 | 24 of 24 |
| + fusion k = 1, keyword weight 0.5 (kept) | unchanged | unchanged | **.780 / .960 / .980 / .855** | 24 of 24 |
| + cosine floor (tried, not kept) | | | .780 / .940 / .960 / .848 | 23 of 24 |

By language, the kept fusion gives .880 / 1.000 / 1.000 / .933 for Russian and .680 / .920 / .960 / .776 for Kazakh; plain vectors give .920 / 1.000 / 1.000 / .950 and .680 / .840 / .920 / .728. On the 49 passages alone the kept fusion gives .940 / 1.000 / 1.000 / .964, against .820 / .960 / .980 / .870 before and .960 / 1.000 / 1.000 / .974 for vectors, so a small notebook is no worse off. These FTS and hybrid numbers predate #37; the FTS gates in `mod.rs` now follow the table above. The distractors legitimately lower FTS, because the same query words match more competitors. The floor row was measured before the wording of 15 distractors was corrected (the best cosines moved by at most .005).

### Fusion

Hybrid trailed vectors in MRR (.773 against .839) although it found more answers in the top 10 (.980 against .960). The cause is the one in "Where it fails" (5): with k = 60 and equal weights, being on both lists beats any rank. The settings were first picked on the main set, which is also where they are reported, so a second set was written afterwards to check them (next section). The whole grid, R@1 / R@5 / R@10 / MRR@10 on the main set:

| k \ keyword weight | 0.3 | 0.5 | 0.7 | 1.0 |
|---|---|---|---|---|
| 1 | .80 / .96 / .98 / .856 | **.78 / .96 / .98 / .855** | .78 / .96 / .98 / .858 | .70 / .94 / .98 / .819 |
| 5 | .78 / .94 / .98 / .850 | .78 / .98 / .98 / .854 | .76 / .98 / .98 / .852 | .68 / .94 / .98 / .800 |
| 10 | .78 / .96 / .98 / .849 | .72 / .98 / .98 / .830 | .72 / .98 / .98 / .823 | .66 / .94 / .98 / .778 |
| 60 | .70 / .94 / .98 / .798 | .72 / .94 / .98 / .809 | .70 / .92 / .98 / .798 | .66 / .92 / .98 / .773 |

and on the held-out set (19 questions, 266 passages):

| k \ keyword weight | 0.3 | 0.5 | 0.7 | 1.0 |
|---|---|---|---|---|
| 1, 5, 10 or 60 | .95 / 1.00 / 1.00 / .974 | .95 / 1.00 / 1.00 / .974 | .95 / 1.00 / 1.00 / .974 | 1.00 / 1.00 / 1.00 / 1.000 |

A steep decay matters more than the weight on the main set: with k = 1 only the first few ranks of each list carry weight, so a keyword hit on a common word no longer outvotes a clear semantic match. At weight 0.5 a first keyword hit (0.25) is worth a third vector hit, so a name, date, number or formula that only keywords find still reaches the top three (`fusion_keeps_exact_hits_near_the_top_and_gives_a_keyword_vote_half_the_weight`).

**Choice: k = 1, weight 0.5, kept.** On the main set it is within .003 MRR and one question of R@1 of the best cell (k = 1, weight 0.3 or 0.7); on the held-out set it is one question short of the best cell. That one question is the only difference the held-out set shows between any two cells: `ru-h-06` (the discriminant formula) gets its answer second in vectors and in hybrid, while FTS has it first; only weight 1.0 lifts it to first, by letting the keyword hit count as much as the vector one. Weight 1.0 costs 4 first places on the main set (R@1 .78 to .70) and does not change R@10 anywhere, so it is not the robust choice. R@10 is .98 in every cell of the main grid and 1.00 in every cell of the held-out one, so the choice rests on the first ranks and on MRR.

### Held-out set

`heldout.json` has 19 questions (10 Russian, 9 Kazakh) that lean on an exact term: a date, a name, a number or a formula. They were written after the settings above were chosen. Their passages join the corpus (266 passages in total), and next to each answering passage stands a twin with another name, date or number (the 1728 Bulanty battle next to the 1729 Anyrakay one, Altynsarin next to Valikhanov, the arithmetic next to the geometric progression, the formula for the roots next to the discriminant), so that the vectors have something to blur. Two answers lie in longer notes with headings, which split into several chunks (the 1854 Zailiyskoe fortification in the last section of a note on the 19th century; the 1985 Bayanaul park in a middle section of a note on national parks). The first version had no twins, and FTS, vectors and hybrid all scored 1.000 on it, so it could not tell anything apart; the twins were added before any setting was compared on it.

| Mode | R@1 | R@5 | R@10 | MRR@10 |
|---|---|---|---|---|
| FTS | 1.000 | 1.000 | 1.000 | 1.000 |
| Vectors | .947 | 1.000 | 1.000 | .974 |
| Hybrid (k = 1, weight 0.5) | .947 | 1.000 | 1.000 | .974 |

FTS finds every exact term first, as it should, and hybrid does not lose it: it is level with vectors rather than with FTS because it follows the vector ranking when the keyword hit is only worth a third place. The set is small and near the ceiling: it shows that the settings keep exact terms in the top 2, not how they rank against each other.

### Similarity floor

No floor is kept. The best cosine of the 24 `absent` questions is .801 to .878 (median .838); the answering passage of the 50 real questions scores .787 to .930 (median .852). The ranges overlap, so every absolute floor loses answers before it silences many questions (measured before the distractor wording fixes, which moved the cosines by at most .005):

| Floor on the best cosine | Absent silenced | Answers lost |
|---|---|---|
| .80 | 0 of 24 | 2 |
| .81 | 3 | 5 |
| .82 | 7 | 10 |
| .84 | 13 | 19 |

Adding the condition that the ten best cosines lie close together does not help: best below .80 with a spread under .02 loses 1 answer and silences none; best below .81 with the same spread loses 2 and silences 2. The variant tried first (best below .805 and tenth within .020) silenced 1 of the 24 and cost one answer at R@5 and at R@10. One silenced question for one lost answer is not worth a constant read off this eval, so `hybrid.rs` has no floor. Judging whether a question has an answer needs another signal than the cosine.

## Locking

`library::blocking` takes the file lock `library.lock` for a whole operation. Retrieval embedded the query (e5 on CPU) and scanned every vector inside it, so imports, reading and background indexing waited. Now `retrieve` hands the lock back around those two CPU-only steps (`Library::compute`) and holds it only for SQLite reads: one connection for an existence check of vectors in the notebook's documents (and, when there are none, for the keyword search itself), one read of the vectors of the right dimension into a packed buffer, and one batched read of the fused candidates, which replaces a query per chunk. An empty snapshot skips the scan. After each gap it takes the lock again and fails with `VaultChanged` (`vault_changed` in the UI: "The library changed while searching. Try again.") if the vault was switched meanwhile; `Busy` stays for a second run of the same task. The scan decodes the buffer 128 vectors at a time instead of allocating per chunk, and the bytes of each neighbour are compared with the row afterwards, so a vector replaced during the scan is never returned stale. `concurrent_reader_can_lock_and_list_documents_during_query_embedding` takes the lock from another handle and lists the index while the query is being embedded, then checks that the operation holds the lock again. Tests cover a vault switch in either gap, a rebuild during the scan (a deleted note is not returned and a reused rowid gets no vector vote), a reused rowid whose document is outside the documents asked for, and a query of the wrong width. The lookup of a chunk by document and offset has the index `chunks(document_id, start)`.

## Historical baseline (49 passages)

`main` at `a3f6f0c` (retrieval code unchanged since `b8f6bb6`), 2026-12-02, Windows 11 on x86-64, e5 revision `614241f6`. The FTS numbers were identical on every run; so were the e5 numbers on this machine (another CPU might differ slightly).

| Mode | Questions | n | R@1 | R@5 | R@10 | MRR@10 |
|---|---|---|---|---|---|---|
| fts | all | 50 | 0.760 | 0.820 | 0.840 | 0.790 |
| fts | ru | 25 | 0.680 | 0.800 | 0.800 | 0.733 |
| fts | kk | 25 | 0.840 | 0.840 | 0.880 | 0.846 |
| vectors | all | 50 | 0.960 | 1.000 | 1.000 | 0.974 |
| vectors | ru | 25 | 0.960 | 1.000 | 1.000 | 0.980 |
| vectors | kk | 25 | 0.960 | 1.000 | 1.000 | 0.968 |
| hybrid | all | 50 | 0.820 | 0.960 | 0.980 | 0.870 |
| hybrid | ru | 25 | 0.800 | 0.960 | 1.000 | 0.858 |
| hybrid | kk | 25 | 0.840 | 0.960 | 0.960 | 0.881 |

Each cell below is R@1 / R@5 / MRR@10.

| Group | n | fts | vectors | hybrid |
|---|---|---|---|---|
| ru direct | 8 | 0.875 / 1.000 / 0.938 | 1.000 / 1.000 / 1.000 | 0.875 / 1.000 / 0.938 |
| ru paraphrase | 10 | 0.600 / 0.700 / 0.650 | 0.900 / 1.000 / 0.950 | 0.800 / 0.900 / 0.842 |
| ru word form | 7 | 0.571 / 0.714 / 0.619 | 1.000 / 1.000 / 1.000 | 0.714 / 1.000 / 0.790 |
| kk direct | 7 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 | 1.000 / 1.000 / 1.000 |
| kk paraphrase | 9 | 0.778 / 0.778 / 0.794 | 1.000 / 1.000 / 1.000 | 0.778 / 0.889 / 0.815 |
| kk word form | 9 | 0.778 / 0.778 / 0.778 | 0.889 / 1.000 / 0.911 | 0.778 / 1.000 / 0.856 |
| ru, answer has Kazakh letters | 6 | 0.500 / 0.667 / 0.556 | 1.000 / 1.000 / 1.000 | 0.667 / 1.000 / 0.756 |
| kk, answer has no Kazakh letters | 4 | 0.500 / 0.500 / 0.500 | 0.750 / 1.000 / 0.800 | 0.500 / 0.750 / 0.550 |

**Not in sources.** Of the 3 unanswerable questions per language, these got passages anyway: fts 3 Russian and 1 Kazakh; vectors and hybrid all 6. Nothing filters by similarity (#36).

**What a cosine floor would see (49 passages).** The answering passage scores 0.787 to 0.930 (median 0.852). The best passage for a question with no answer scores 0.770 to 0.813 (median 0.804). The ranges overlap: a floor high enough to silence all six would also drop 9 of the 50 real answers.

## Where it fails and why (49 passages, before the changes above)

Causes 1 to 3, and the stop words in 5, are what #37 changed.

These are all the questions whose answer is not in the top 5. Causes marked "checked" were confirmed with a temporary test that is not part of the harness.

### FTS: 9 misses

1. **A Kazakh letter switches Russian stemming off** (`ru-03`, `ru-24`; not returned). The chunk becomes `kk`, so its words are indexed unstemmed and a query only reaches them by prefix: `законами` misses `законы`, `сайгакам` misses `сайгак`, `воздухом` misses `воздух`. Checked: with the Kazakh names respelled in Russian letters, all 6 questions on these passages rank 1st (`ru-12` was 3rd), taking the group from R@1 0.500 to 1.000.
2. **Kazakh without Kazakh-only letters is read as Russian** (`kk-23`; not returned). As a `kk` chunk, `жайлау` would match `жайлауда` by prefix. As `ru`, both go through the Russian stemmer (`жайла`, `жайлауд`) and never meet. Checked: adding one Kazakh letter to the passage puts it 1st. `kk-24`, on the same passage, does not change: its cause is 4.
3. **Kazakh case endings** (`kk-09`; not returned). A `kk` chunk matches only when the query word is a prefix of the passage word: `Каспийді` misses `Каспий`, and `көлге` misses `көл`. The example that prompted this eval behaves the same (checked on the single word): `мемлекетте` misses `Мемлекеттің`. No question uses it since the review of PR #49 reworded `kk-07`.
4. **Different words** (`ru-04`, `ru-08`, `kk-24`: no query word reaches the answer; `ru-02`: only `в`, so the answer is 19th; `kk-05`: only `Қазақстан`, which many passages share, so the answer is 7th). Keyword search cannot bridge synonyms. `kk-24` also has the longer form `Жайлаудағы`, which prefix matching cannot take back to `Жайлауда`. Vectors rank all five 1st.

### Vectors: no misses

Every answer is in the top 5. The lowest is `kk-23` (5th); no cause was tested.

### Hybrid: 2 misses

`ru-02` (6th) and `kk-24` (12th, outside the tutor's top 10), although vectors alone rank both 1st: cause 5.

5. **Fusion puts keyword hits above a meaning-only answer.** Hybrid is below vectors alone (R@1 0.820 against 0.960, R@10 0.980 against 1.000). RRF adds `1/(60 + rank)` per list, and each list has at most 50 places, so a passage on both lists (at least `2/110`) always beats a passage on one (at most `1/61`). An answer that shares no word with the question therefore drops below every keyword hit that is also a vector candidate: with 11 such hits, `kk-24` lands 12th. `ru-02` is on both lists (19th by keywords, 1st by vectors) but five passages with a better combined score still go above it. On all 8 questions where hybrid ranks the answer lower than vectors do (`ru-01`, `ru-02`, `ru-03`, `ru-08`, `ru-24`, `kk-05`, `kk-09`, `kk-24`), every passage above it also matched a query word (checked).

   Many of those hits come from short common words. `в` matches 23 of the 24 keyword hits for `ru-02` and `за` 10 of them. All 11 hits for `kk-24` come from the Kazakh `не` ("what"): it is spelt like the Russian "not", and in `kk` chunks it also matches by prefix, as in `немесе`, or `необычным` in a Russian passage tagged `kk`. Kazakh query words go through the Russian stemmer too: `неге` ("why") becomes `нег`, the stem of `него`, which is the only keyword hit for `kk-09`.

   With 49 passages and 50 places, the vector list holds every passage, so every keyword hit is on both lists. In a larger set fewer hits are also vector candidates, so the effect should be weaker; a notebook of up to 50 chunks behaves like this set, since the tutor searches only its sources. Measure on a larger set before generalising the gap between hybrid and vectors.

## Kazakh wording for native review

All Kazakh was written for this set. An AI review of PR #49 corrected some phrases (applied below); no native speaker has checked any of it. Please check first:

- `kk-23` «Жайлау ауасы қандай?». The review suggested «Жайлаудың ауасы қандай?». The unmarked form is kept on purpose: «жайлау» is a prefix of the passage's «жайлауда», which is what this question probes, and the former prefix matcher missed «жайлаудың». Is it idiomatic (compare «тау ауасы»)?
- Taken from the review: `kk-07` «Мұхитқа шығар жолы жоқ қай мемлекеттің жер аумағы ең үлкен?», `kk-16` «Тіктөртбұрышты алаңды қоршау үшін…», `kk-17` «…неше рет қол алысады?», `kk-19` «Бір гектар неше сотыққа тең?», `kk-26` «Дөңгелектің ауданын қалай табады?», and in passages «жеті металдың қоспасынан құйылған Тайқазан», «аталып өтеді», «Әйгерім», «ғылыми-көпшілік».
- Still doubtful: `kk-math-probability` («ойын сүйегі» for a die, «жұп санның түсуіне қолайлы үш нәтиже»), `kk-read-water` «…ұсақ тамшыларға айналады, олардан бұлт түзіледі», and the species names «самырсын», «сусар» in `kk-geo-altai`.
- `kk-read-village`, `kk-read-sport` and `kk-geo-altai` avoid all Kazakh-only letters on purpose, which limits word choice: «Арман домбыра сазына тамсанады», «жарыста сайысады», «серуендеп, бой жазады», «саяхатшылар жиналады, … тау мен орманды тамашалайды». Any fix must keep them free of those letters.
- Added with issue #36, not checked by a native speaker: the 16 Kazakh fact distractors (`kk-*-fact-*`; after review: «шөлді үстірт», «альпі шалғындары», «таутекелер», «қасқа жол», «балапан кезінен», «бір ішкенде»), the nine Kazakh near misses in `absent.json` (`kk-29` to `kk-37`) and the Kazakh passages and questions of `heldout.json` (`kk-held-*`, `kk-h-*`), in particular «Түрксіб», «Қашғарға сапар шегіп», «келтірілген квадрат теңдеу», «Дәрігерлік ғылым каноны» and the error text «Іздеу кезінде кітапхана өзгерді. Қайталап көріңіз.».
- Reworded after the review of PR #52, also unchecked: «Түркістан–Сібір темір жолының (Түрксіб) құрылысы 1930 жылы аяқталды», «шамамен 980 жылы», «−p-ге, көбейтіндісі q-ға», «Көлсай көлдері», and «Оның аумағындағы көлдерде құстар мекендейді».
