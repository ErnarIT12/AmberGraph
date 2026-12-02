//! Recall@k and MRR over the gold set, and the printed tables.
use super::gold::{Gold, Lang, Question, QuestionKind};

const CUTOFFS: [usize; 3] = [1, 5, 10];
/// MRR counts the first answering passage only within this many results.
const MRR_DEPTH: usize = 10;
/// A question is listed as a miss when its answer is not within this many results.
const MISS_DEPTH: usize = 5;

/// One mode's ranked passage ids for every question, in gold-set order.
pub(super) struct Run {
    pub mode: &'static str,
    pub rankings: Vec<Vec<String>>,
}

#[derive(Debug)]
pub(super) struct Scores {
    pub n: usize,
    pub recall: [f64; 3],
    pub mrr: f64,
}

/// Means over `(answers, ranking)` pairs. Recall@k is the share of a question's answering
/// passages found in the top k.
fn scores<'a>(items: impl Iterator<Item = (&'a [String], &'a [String])>) -> Scores {
    let mut total = Scores {
        n: 0,
        recall: [0.0; 3],
        mrr: 0.0,
    };
    for (answers, ranking) in items {
        total.n += 1;
        for (sum, k) in total.recall.iter_mut().zip(CUTOFFS) {
            let top = &ranking[..ranking.len().min(k)];
            let found = answers.iter().filter(|a| top.contains(a)).count();
            *sum += found as f64 / answers.len() as f64;
        }
        if let Some(rank) = first_rank(answers, ranking).filter(|r| *r <= MRR_DEPTH) {
            total.mrr += 1.0 / rank as f64;
        }
    }
    let n = total.n.max(1) as f64;
    total.recall.iter_mut().for_each(|sum| *sum /= n);
    total.mrr /= n;
    total
}

/// 1-based position of the first answering passage.
fn first_rank(answers: &[String], ranking: &[String]) -> Option<usize> {
    ranking
        .iter()
        .position(|id| answers.contains(id))
        .map(|i| i + 1)
}

fn label(rank: Option<usize>) -> String {
    rank.map_or("-".into(), |r| r.to_string())
}

impl Run {
    /// Scores over the answerable questions that `keep` selects.
    pub fn scores(&self, gold: &Gold, keep: impl Fn(&Question) -> bool) -> Scores {
        scores(
            gold.questions
                .iter()
                .zip(&self.rankings)
                .filter(|(q, _)| q.kind != QuestionKind::Absent && keep(q))
                .map(|(q, ranking)| (q.answers.as_slice(), ranking.as_slice())),
        )
    }

    /// Where this run put the answer to `q`: a 1-based rank, or `-` when it is not returned.
    pub fn answer_rank(&self, gold: &Gold, q: &Question) -> String {
        let at = gold.questions.iter().position(|other| other.id == q.id);
        label(first_rank(&q.answers, &self.rankings[at.unwrap()]))
    }

    /// The table of this mode and the questions it misses; `explain` adds evidence per miss.
    pub fn print(&self, gold: &Gold, explain: impl Fn(&Question) -> String) {
        type Group = (&'static str, fn(&Gold, &Question) -> bool);
        use QuestionKind::{Direct, Paraphrase, WordForm};
        const GROUPS: [Group; 11] = [
            ("all", |_, _| true),
            ("ru", |_, q| q.lang == Lang::Ru),
            ("kk", |_, q| q.lang == Lang::Kk),
            ("ru direct", |_, q| q.lang == Lang::Ru && q.kind == Direct),
            ("ru paraphrase", |_, q| {
                q.lang == Lang::Ru && q.kind == Paraphrase
            }),
            ("ru word form", |_, q| {
                q.lang == Lang::Ru && q.kind == WordForm
            }),
            ("kk direct", |_, q| q.lang == Lang::Kk && q.kind == Direct),
            ("kk paraphrase", |_, q| {
                q.lang == Lang::Kk && q.kind == Paraphrase
            }),
            ("kk word form", |_, q| {
                q.lang == Lang::Kk && q.kind == WordForm
            }),
            ("ru, answer has Kazakh letters", |g, q| g.has_kazakh_name(q)),
            ("kk, answer has no Kazakh letters", |g, q| {
                g.lacks_kazakh_letters(q)
            }),
        ];
        println!("\n== {} ==", self.mode);
        println!(
            "{:<34}{:>3}{:>7}{:>7}{:>7}{:>8}",
            "answerable questions", "n", "R@1", "R@5", "R@10", "MRR@10"
        );
        for (name, keep) in GROUPS {
            let s = self.scores(gold, |q| keep(gold, q));
            println!(
                "{name:<34}{:>3}{:>7.3}{:>7.3}{:>7.3}{:>8.3}",
                s.n, s.recall[0], s.recall[1], s.recall[2], s.mrr
            );
        }
        for lang in [Lang::Ru, Lang::Kk] {
            let absent: Vec<_> = gold
                .questions
                .iter()
                .zip(&self.rankings)
                .filter(|(q, _)| q.lang == lang && q.kind == QuestionKind::Absent)
                .collect();
            let answered = absent.iter().filter(|(_, r)| !r.is_empty()).count();
            println!(
                "not in sources ({lang:?}): passages returned for {answered} of {}",
                absent.len()
            );
        }
        println!("misses (answer not in the top {MISS_DEPTH}); rank - means not returned:");
        for (q, ranking) in gold.questions.iter().zip(&self.rankings) {
            let rank = first_rank(&q.answers, ranking);
            if q.kind == QuestionKind::Absent || rank.is_some_and(|r| r <= MISS_DEPTH) {
                continue;
            }
            let top = ranking.first().map_or("-", String::as_str);
            println!(
                "  {} {:?} rank {}, first: {top}; {}\n    {}",
                q.id,
                q.kind,
                label(rank),
                explain(q),
                q.question
            );
        }
    }
}

/// `min / median / max` of some cosines.
pub(super) fn spread(mut values: Vec<f32>) -> String {
    values.sort_by(f32::total_cmp);
    let (Some(min), Some(max)) = (values.first(), values.last()) else {
        return "none".into();
    };
    let middle = values.len() / 2;
    let median = if values.len().is_multiple_of(2) {
        (values[middle - 1] + values[middle]) / 2.0
    } else {
        values[middle]
    };
    format!("min {min:.3}  median {median:.3}  max {max:.3}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn recall_and_mrr_match_a_hand_computed_example() {
        let first = (ids(&["a"]), ids(&["a", "b"]));
        let seventh = (ids(&["a"]), ids(&["b", "c", "d", "e", "f", "g", "a"]));
        // Two answers: one at rank 1, the other at rank 11, outside every cutoff.
        let two = (
            ids(&["a", "z"]),
            ids(&["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "z"]),
        );
        let nothing = (ids(&["a"]), Vec::new());
        let all = [first, seventh, two, nothing];
        let s = scores(all.iter().map(|(a, r)| (a.as_slice(), r.as_slice())));
        assert_eq!(s.n, 4);
        assert_eq!(s.recall, [0.375, 0.375, 0.625]);
        assert!((s.mrr - (1.0 + 1.0 / 7.0 + 1.0) / 4.0).abs() < 1e-12);
    }

    #[test]
    fn mrr_ignores_answers_beyond_its_depth_and_empty_input_scores_zero() {
        let late = (
            ids(&["z"]),
            ids(&["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "z"]),
        );
        let s = scores(std::iter::once((late.0.as_slice(), late.1.as_slice())));
        assert_eq!((s.recall, s.mrr), ([0.0; 3], 0.0));
        let none = scores(std::iter::empty());
        assert_eq!((none.n, none.recall, none.mrr), (0, [0.0; 3], 0.0));
    }

    #[test]
    fn spread_orders_before_picking() {
        assert_eq!(
            spread(vec![0.3, 0.1, 0.2]),
            "min 0.100  median 0.200  max 0.300"
        );
        // An even count takes the mean of the two middle values.
        assert_eq!(
            spread(vec![0.4, 0.1, 0.3, 0.2]),
            "min 0.100  median 0.250  max 0.400"
        );
        assert_eq!(spread(Vec::new()), "none");
    }
}
