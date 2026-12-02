# RAG eval: Russian and Kazakh

A repeatable measurement of retrieval quality on ENT-like material, so that retrieval changes (similarity floor #36, Kazakh stemming #37) are judged by numbers. It only measures: it calls the retrieval code and changes none of it. Harness and data: `src-tauri/src/library/rag_eval/`.

## What is measured

**Gold set.** 49 short passages (25 Russian, 24 Kazakh) on history of Kazakhstan, geography, mathematical literacy and reading literacy, written for this repository. 56 questions, 28 per language: 15 `direct` (reuse the passage's key words), 19 `paraphrase`, 16 `word_form` (same words in other forms or case endings) and 6 `absent` (about 11%, answered by no passage; some are near misses, such as the length of a river that a passage names). Each of the other 50 has exactly one answering passage, in its own language.

Two traps for the per-chunk language detection (`search::analyze`):

- Russian passages that spell a Kazakh name with Kazakh letters (5 passages, 6 questions). One such letter makes the whole chunk `kk`.
- Kazakh passages with none of `ә ғ қ ң ө ұ ү һ і` (3 passages, 4 questions). Such a chunk is treated as Russian.

Each passage is imported with `import_text` into a temporary vault and must stay one chunk.

**Modes.**

| Mode | Code | What it stands for |
|---|---|---|
| fts | `hybrid::retrieve` with no vectors in the index | What the tutor gets until the model is downloaded and the notes embedded: any query word may match, bm25 order. |
| vectors | `vectors::nearest` | The e5 model alone (not a product mode). |
| hybrid | `hybrid::hybrid` with e5 | What `retrieve` ranks once vectors exist: RRF of the two lists above, 50 candidates each. |

**Metrics**, over the answerable questions: Recall@k is the share of a question's answering passages in the top k (one per question today, so a hit rate). MRR@10 is the mean of 1/rank of the first answering passage, 0 beyond rank 10. The tutor takes the top 10. For `absent` questions the report counts how many get any passage. The e5 run also prints the cosines a similarity floor would see.

**Not measured:** the tutor's multi-turn query (`query_of` adds the previous turns to the message), the `search` command (every word must match), documents split into several chunks, and corpora larger than the 50-candidate pool.

## Running

The FTS part runs in every `cargo test` and fails when Recall@1, @5, @10 or MRR@10 of either language drops below `FTS_FLOORS` in `mod.rs` (0.005 under the baseline; losing one answer is 0.04). To see the table:

```sh
cd src-tauri
cargo test rag_eval::fts -- --nocapture
```

The e5 part is `#[ignore]`. Like the ignored test in `library/model.rs`, it reads `config.json`, `tokenizer.json` and `model.safetensors` (about 488 MB, revision and SHA-256 pinned there) from the folder in `AMBER_E5_DIR`. The app downloads them to `<app local data>/models/multilingual-e5-small`. The test only reads them; the passages go into a temporary vault. It prints all three modes and asserts no quality bounds. Use `--release`, because candle is far slower unoptimised (first build about 8.5 minutes on 12 logical CPUs, then the test takes about 12 s).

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

1. Passages are in `passages.json`: `id`, `subject` (`history`, `geography`, `math`, `reading`), `lang` (`ru`, `kk`), `text`. Keep each under 800 characters so it stays one chunk. Write them yourself, check every fact, and avoid facts that change (laws in force, office holders, records). No textbook or web text.
2. Questions are in `questions.json`: `id`, `lang`, `kind` (`direct`, `paraphrase`, `word_form`, `absent`), `question`, `answers`. List every passage that answers it, all in the question's language; `absent` has `[]`. Check the whole set for a second answer.
3. Write the question before you see how it ranks, and do not reword it to move a number.
4. Run `cargo test rag_eval`. If the numbers move, update `FTS_FLOORS` and the baseline below, and rerun the e5 part. The gold-set test checks ids, languages, balance, the share of `absent` and coverage of both traps.
5. List new Kazakh wording you are unsure of for native review.

## Baseline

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

**What a cosine floor would see.** The answering passage scores 0.787 to 0.930 (median 0.852). The best passage for a question with no answer scores 0.770 to 0.813 (median 0.804). The ranges overlap: a floor high enough to silence all six would also drop 9 of the 50 real answers.

## Where it fails and why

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

- `kk-23` «Жайлау ауасы қандай?». The review suggested «Жайлаудың ауасы қандай?». The unmarked form is kept on purpose: «жайлау» is a prefix of the passage's «жайлауда», which is what this question probes, and «жайлаудың» would not match it either way. Is it idiomatic (compare «тау ауасы»)?
- Taken from the review: `kk-07` «Мұхитқа шығар жолы жоқ қай мемлекеттің жер аумағы ең үлкен?», `kk-16` «Тіктөртбұрышты алаңды қоршау үшін…», `kk-17` «…неше рет қол алысады?», `kk-19` «Бір гектар неше сотыққа тең?», `kk-26` «Дөңгелектің ауданын қалай табады?», and in passages «жеті металдың қоспасынан құйылған Тайқазан», «аталып өтеді», «Әйгерім», «ғылыми-көпшілік».
- Still doubtful: `kk-math-probability` («ойын сүйегі» for a die, «жұп санның түсуіне қолайлы үш нәтиже»), `kk-read-water` «…ұсақ тамшыларға айналады, олардан бұлт түзіледі», and the species names «самырсын», «сусар» in `kk-geo-altai`.
- `kk-read-village`, `kk-read-sport` and `kk-geo-altai` avoid all Kazakh-only letters on purpose, which limits word choice: «Арман домбыра сазына тамсанады», «жарыста сайысады», «серуендеп, бой жазады», «саяхатшылар жиналады, … тау мен орманды тамашалайды». Any fix must keep them free of those letters.
