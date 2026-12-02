//! Retrieval eval over a small ENT-like gold set in Russian and Kazakh: Recall@k and MRR for
//! FTS, vectors and hybrid. It measures retrieval and does not change it.
//! How to run it, add questions and today's numbers: `docs/architecture/rag-eval.md`.
mod gold;
mod report;

use super::embed::{decode, dot, Embedder, Kind};
use super::model::E5;
use super::notes::Outcome;
use super::search::{self, Words};
use super::{hybrid, hybrid::Fusion, tests::setup, vectors, Library, Result};
use gold::{Gold, Lang, Question, QuestionKind};
use report::{spread, Run};
use rusqlite::Connection;
use std::{cell::RefCell, collections::HashMap, path::Path};
use tempfile::TempDir;

/// Lower bounds `[R@1, R@5, R@10, MRR@10]` for FTS, 0.005 under the numbers measured on
/// 2026-12-02 on the corpus with distractors (233 passages): a regression gate, not a goal.
/// Losing one answer fails it (a question is 0.04).
/// A change that moves the numbers updates these and the doc.
const FTS_FLOORS: [(Lang, [f64; 4]); 2] = [
    (Lang::Ru, [0.555, 0.755, 0.755, 0.645]),
    (Lang::Kk, [0.595, 0.795, 0.835, 0.683]),
];

/// `semantic::run` embeds this many chunks at a time.
const BATCH: usize = 16;

/// The gold passages imported into a temporary vault through the pasted-text path.
struct Corpus {
    _temp: TempDir,
    lib: Library,
    /// Index document id to gold passage id.
    passage_of: HashMap<String, String>,
}

impl Corpus {
    fn import(gold: &Gold) -> Self {
        let (temp, lib) = setup();
        let mut passage_of = HashMap::new();
        for passage in &gold.passages {
            let result = lib.import_text(&passage.id, &passage.text).unwrap();
            let Outcome::Imported { document_id } = result.outcome else {
                panic!("{}: {:?}", passage.id, result.outcome);
            };
            passage_of.insert(document_id, passage.id.clone());
        }
        let corpus = Self {
            _temp: temp,
            lib,
            passage_of,
        };
        let chunks = vectors::counts(&corpus.db()).unwrap().0;
        // A note with headings (`heldout.json`) splits into one chunk per section.
        if gold.passages.iter().any(|p| p.text.contains("\n# ")) {
            assert!(chunks > gold.passages.len() as u64);
        } else {
            assert_eq!(chunks, gold.passages.len() as u64, "one chunk per passage");
        }
        corpus
    }

    fn db(&self) -> Connection {
        self.lib.connection(&self.lib.vault().unwrap()).unwrap()
    }

    /// Searches every question; `search` returns index document ids, best first.
    fn run(&self, mode: &'static str, gold: &Gold, search: impl Fn(&str) -> Vec<String>) -> Run {
        let rankings = gold
            .questions
            .iter()
            .map(|q| {
                search(&q.question)
                    .iter()
                    .map(|id| self.passage_of[id].clone())
                    .collect()
            })
            .collect();
        Run { mode, rankings }
    }

    /// `retrieve`, the tutor's entry point. With no vectors in the index it ranks by FTS alone.
    fn fts(&self, gold: &Gold) -> Run {
        self.run("fts", gold, |query| {
            hybrid::retrieve(&self.lib, query, None, hybrid::MAX_LIMIT)
                .unwrap()
                .into_iter()
                .map(|p| p.hit.hit.document_id)
                .collect()
        })
    }

    fn document_of<'a>(&'a self, passage: &str) -> &'a String {
        self.passage_of
            .iter()
            .find_map(|(document, id)| (id == passage).then_some(document))
            .unwrap()
    }

    /// What a similarity floor would see for `q`: the best cosine of an answering passage (`MIN`
    /// when none answers it) and the best cosine of any passage.
    fn answer_and_top_cosine(&self, db: &Connection, model: &E5, q: &Question) -> (f32, f32) {
        let scores = cosines(db, &embed_query(model, &q.question));
        let answer = q.answers.iter().map(|id| scores[self.document_of(id)]);
        (
            answer.fold(f32::MIN, f32::max),
            scores.into_values().fold(f32::MIN, f32::max),
        )
    }

    /// The query words that match anywhere in an answering passage: the evidence for an FTS miss.
    fn reaching_words(&self, db: &Connection, q: &Question) -> String {
        let documents: Vec<String> = q
            .answers
            .iter()
            .map(|id| self.document_of(id).clone())
            .collect();
        let lower = q.question.to_lowercase();
        let words: Vec<&str> = lower
            .split(|c: char| !c.is_alphanumeric())
            .filter(|word| !word.is_empty())
            .filter(|word| {
                !search::find_in(db, word, 1, Some(&documents), Words::Any)
                    .unwrap()
                    .is_empty()
            })
            .collect();
        format!("words matching the answer: [{}]", words.join(" "))
    }
}

/// Embeds every chunk a batch at a time, as the app's embedding run does.
fn embed_all(db: &mut Connection, model: &E5) {
    loop {
        let batch = vectors::missing(db, BATCH).unwrap();
        if batch.is_empty() {
            return;
        }
        let texts: Vec<&str> = batch.iter().map(|row| row.1.as_str()).collect();
        let embedded = model.embed(&texts, Kind::Passage).unwrap();
        vectors::store(db, &batch, &embedded).unwrap();
    }
}

fn embed_query(model: &E5, query: &str) -> Vec<f32> {
    model.embed(&[query], Kind::Query).unwrap().remove(0)
}

fn chunk_documents(db: &Connection) -> HashMap<i64, String> {
    db.prepare("SELECT id,document_id FROM chunks")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

/// The cosine of `query` with every passage, by document id.
fn cosines(db: &Connection, query: &[f32]) -> HashMap<String, f32> {
    let mut statement = db
        .prepare("SELECT c.document_id,v.data FROM vectors v JOIN chunks c ON c.id=v.chunk_id")
        .unwrap();
    statement
        .query_map([], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, Vec<u8>>(1)?))
        })
        .unwrap()
        .map(|row| {
            let (document, data) = row.unwrap();
            (document, dot(query, &decode(&data).unwrap()))
        })
        .collect()
}

#[test]
fn fts_eval_stays_at_or_above_the_baseline() {
    let gold = Gold::load();
    let corpus = Corpus::import(&gold);
    let run = corpus.fts(&gold);
    let db = corpus.db();
    // Cargo shows this only when a bound fails, or with `--nocapture`.
    run.print(&gold, |q| corpus.reaching_words(&db, q));
    for (lang, floors) in FTS_FLOORS {
        let s = run.scores(&gold, |q| q.lang == lang);
        let measured = [s.recall[0], s.recall[1], s.recall[2], s.mrr];
        for ((name, value), floor) in ["R@1", "R@5", "R@10", "MRR@10"]
            .into_iter()
            .zip(measured)
            .zip(floors)
        {
            assert!(
                value >= floor,
                "{lang:?} {name} fell to {value:.3}, floor {floor}"
            );
        }
    }
}

/// Query embeddings computed once, for runs that rank the same queries many times.
struct Cached<'a> {
    model: &'a E5,
    seen: RefCell<HashMap<String, Vec<f32>>>,
}

impl Embedder for Cached<'_> {
    fn embed(&self, texts: &[&str], kind: Kind) -> Result<Vec<Vec<f32>>> {
        let mut seen = self.seen.borrow_mut();
        texts
            .iter()
            .map(|text| {
                if !seen.contains_key(*text) {
                    seen.insert((*text).into(), self.model.embed(&[text], kind)?.remove(0));
                }
                Ok(seen[*text].clone())
            })
            .collect()
    }
}

const GRID_K: [f32; 4] = [1.0, 5.0, 10.0, 60.0];
const GRID_WEIGHT: [f32; 4] = [0.3, 0.5, 0.7, 1.0];

/// Hybrid on `gold` for every fusion setting of the grid, printed as R@1 R@5 R@10 MRR@10.
fn print_grid(label: &str, corpus: &Corpus, gold: &Gold, model: &E5) {
    let cached = Cached {
        model,
        seen: RefCell::default(),
    };
    println!("\n== fusion grid, {label}: R@1 R@5 R@10 MRR@10 ==");
    for k in GRID_K {
        let cells: Vec<String> = GRID_WEIGHT
            .iter()
            .map(|&keyword_weight| {
                let fusion = Fusion { k, keyword_weight };
                let run = corpus.run("grid", gold, |query| {
                    let found = hybrid::hybrid_with(
                        &corpus.lib,
                        Some(&cached),
                        query,
                        None,
                        hybrid::MAX_LIMIT,
                        fusion,
                    );
                    found
                        .unwrap()
                        .into_iter()
                        .map(|h| h.hit.document_id)
                        .collect()
                });
                let s = run.scores(gold, |_| true);
                format!(
                    "w={keyword_weight} {:.2} {:.2} {:.2} {:.3}",
                    s.recall[0], s.recall[1], s.recall[2], s.mrr
                )
            })
            .collect();
        println!("k={k:<3} {}", cells.join(" | "));
    }
}

/// Embeds the corpus and ranks every question of `gold` three ways, with the shipped fusion.
fn three_modes(corpus: &Corpus, gold: &Gold, model: &E5) -> (Run, Run, Run) {
    let fts = corpus.fts(gold); // before any vector exists
    let mut db = corpus.db();
    embed_all(&mut db, model);
    let documents = chunk_documents(&db);
    let by_vector = corpus.run("vectors", gold, |query| {
        let query = embed_query(model, query);
        vectors::Snapshot::read(&db, query.len(), None)
            .unwrap()
            .nearest(&query, hybrid::MAX_LIMIT)
            .into_iter()
            .map(|n| documents[&n.id].clone())
            .collect()
    });
    // `retrieve` is `hybrid` plus loading the app's copy of the model.
    let combined = corpus.run("hybrid", gold, |query| {
        hybrid::hybrid(&corpus.lib, Some(model), query, None, hybrid::MAX_LIMIT)
            .unwrap()
            .into_iter()
            .map(|h| h.hit.document_id)
            .collect()
    });
    (fts, by_vector, combined)
}

fn print_summary(run: &Run, gold: &Gold) {
    let s = run.scores(gold, |_| true);
    println!(
        "{:<10}{:>3}{:>7.3}{:>7.3}{:>7.3}{:>8.3}",
        run.mode, s.n, s.recall[0], s.recall[1], s.recall[2], s.mrr
    );
}

/// Needs the real model: `AMBER_E5_DIR=<dir with config.json, tokenizer.json, model.safetensors>`,
/// then `cargo test --release rag_eval::e5 -- --ignored --nocapture`.
#[test]
#[ignore]
fn e5_eval_reports_fts_vectors_and_hybrid() {
    let dir = std::env::var("AMBER_E5_DIR").expect("set AMBER_E5_DIR");
    let model = E5::load(Path::new(&dir)).unwrap();
    let gold = Gold::load();
    let corpus = Corpus::import(&gold);
    let (fts, by_vector, combined) = three_modes(&corpus, &gold, &model);
    // `hybrid` falls back to FTS without a word if embedding fails; with vectors it fills the list.
    let full = gold.passages.len().min(hybrid::MAX_LIMIT);
    assert!(
        combined.rankings.iter().all(|r| r.len() == full),
        "hybrid ran without the vectors"
    );
    let db = corpus.db();
    println!(
        "{} passages, {} questions",
        gold.passages.len(),
        gold.questions.len()
    );
    fts.print(&gold, |q| corpus.reaching_words(&db, q));
    by_vector.print(&gold, |q| {
        let (answer, top) = corpus.answer_and_top_cosine(&db, &model, q);
        format!("cosine of answer {answer:.3}, of first {top:.3}")
    });
    combined.print(&gold, |q| {
        let (fts_rank, vector_rank) = (fts.answer_rank(&gold, q), by_vector.answer_rank(&gold, q));
        format!("answer ranked {fts_rank} by fts, {vector_rank} by vectors")
    });
    let (mut answers, mut unanswerable) = (Vec::new(), Vec::new());
    for q in &gold.questions {
        let (answer, top) = corpus.answer_and_top_cosine(&db, &model, q);
        if q.kind == QuestionKind::Absent {
            unanswerable.push(top);
        } else {
            answers.push(answer);
        }
    }
    let highest_unanswerable = unanswerable.iter().copied().fold(f32::MIN, f32::max);
    let below = answers
        .iter()
        .filter(|c| **c <= highest_unanswerable)
        .count();
    println!("\ncosine of the answering passage: {}", spread(answers));
    println!(
        "cosine of the top passage, not in sources: {}",
        spread(unanswerable)
    );
    println!("a floor above every not-in-sources cosine would also drop {below} real answers");
    print_grid("main set", &corpus, &gold, &model);

    let held = Gold::heldout();
    let held_corpus = Corpus::import(&held);
    let (held_fts, held_vectors, held_hybrid) = three_modes(&held_corpus, &held, &model);
    println!(
        "\n== held-out set, {} passages, {} questions ==",
        held.passages.len(),
        held.questions.len()
    );
    println!(
        "{:<10}{:>3}{:>7}{:>7}{:>7}{:>8}",
        "mode", "n", "R@1", "R@5", "R@10", "MRR@10"
    );
    for run in [&held_fts, &held_vectors, &held_hybrid] {
        print_summary(run, &held);
    }
    for q in &held.questions {
        println!(
            "  {} answer ranked {} by fts, {} by vectors, {} by hybrid",
            q.id,
            held_fts.answer_rank(&held, q),
            held_vectors.answer_rank(&held, q),
            held_hybrid.answer_rank(&held, q)
        );
    }
    print_grid("held-out set", &held_corpus, &held, &model);

    let v = by_vector.scores(&gold, |_| true);
    let h = combined.scores(&gold, |_| true);
    assert!(
        h.recall[2] >= v.recall[2] && h.mrr >= v.mrr,
        "hybrid {h:?}, vectors {v:?}"
    );
}
