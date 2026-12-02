//! The gold set: self-written passages (`passages.json`, plus `distractors.json` that answer
//! nothing) and questions (`questions.json`, plus the near-miss `absent.json`).
use serde::Deserialize;

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Lang {
    Ru,
    Kk,
}

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum Subject {
    History,
    Geography,
    Math,
    Reading,
}

/// How a question relates to the wording of the passage that answers it.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub(super) enum QuestionKind {
    /// Reuses the passage's key words.
    Direct,
    /// Says it in other words.
    Paraphrase,
    /// Same words in other grammatical forms (case endings, number, tense).
    WordForm,
    /// Not answered by any passage.
    Absent,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Passage {
    pub id: String,
    pub subject: Subject,
    pub lang: Lang,
    pub text: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Question {
    pub id: String,
    pub lang: Lang,
    pub kind: QuestionKind,
    pub question: String,
    /// Ids of the passages that answer it; empty for `absent`.
    pub answers: Vec<String>,
}

/// `heldout.json`: questions that lean on exact terms, with their passages. They were written
/// after the fusion settings were chosen and judge those settings on data they were not tuned on.
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct HeldOut {
    passages: Vec<Passage>,
    questions: Vec<Question>,
}

pub(super) struct Gold {
    pub passages: Vec<Passage>,
    pub questions: Vec<Question>,
}

impl Gold {
    pub fn load() -> Self {
        let mut passages: Vec<Passage> =
            serde_json::from_str(include_str!("passages.json")).expect("passages.json");
        let distractors: Vec<Passage> =
            serde_json::from_str(include_str!("distractors.json")).expect("distractors.json");
        passages.extend(distractors);
        let mut questions: Vec<Question> =
            serde_json::from_str(include_str!("questions.json")).expect("questions.json");
        let absent: Vec<Question> =
            serde_json::from_str(include_str!("absent.json")).expect("absent.json");
        questions.extend(absent);
        Self {
            passages,
            questions,
        }
    }

    /// The whole corpus plus the held-out passages, with only the held-out questions.
    pub fn heldout() -> Self {
        let mut gold = Self::load();
        let held: HeldOut =
            serde_json::from_str(include_str!("heldout.json")).expect("heldout.json");
        gold.passages.extend(held.passages);
        gold.questions = held.questions;
        gold
    }

    pub fn passage(&self, id: &str) -> &Passage {
        self.passages
            .iter()
            .find(|p| p.id == id)
            .unwrap_or_else(|| panic!("no passage {id}"))
    }

    /// `q` is Russian and its answer spells a Kazakh name with Kazakh letters.
    pub fn has_kazakh_name(&self, q: &Question) -> bool {
        q.lang == Lang::Ru && self.answers_any(q, |p| has_kazakh_letters(&p.text))
    }

    /// `q` is Kazakh and its answer happens to use none of the Kazakh-only letters.
    pub fn lacks_kazakh_letters(&self, q: &Question) -> bool {
        q.lang == Lang::Kk && self.answers_any(q, |p| !has_kazakh_letters(&p.text))
    }

    fn answers_any(&self, q: &Question, test: impl Fn(&Passage) -> bool) -> bool {
        q.answers.iter().any(|id| test(self.passage(id)))
    }
}

fn has_kazakh_letters(text: &str) -> bool {
    text.to_lowercase()
        .contains(['ә', 'ғ', 'қ', 'ң', 'ө', 'ұ', 'ү', 'һ', 'і'])
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn distractors_compete_in_every_subject_without_changing_the_gold_labels() {
        let gold = Gold::load();
        let answers: HashSet<_> = gold.questions.iter().flat_map(|q| &q.answers).collect();
        let distractors: Vec<_> = gold
            .passages
            .iter()
            .filter(|p| !answers.contains(&p.id))
            .collect();
        assert!(distractors.len() >= 150);
        for lang in [Lang::Ru, Lang::Kk] {
            for subject in [
                Subject::History,
                Subject::Geography,
                Subject::Math,
                Subject::Reading,
            ] {
                assert!(
                    distractors
                        .iter()
                        .filter(|p| p.lang == lang && p.subject == subject)
                        .count()
                        >= 18
                );
            }
        }
    }

    #[test]
    fn heldout_set_is_well_formed_and_has_exact_term_and_multi_chunk_questions() {
        let gold = Gold::heldout();
        let mut ids = HashSet::new();
        for p in &gold.passages {
            assert!(ids.insert(&p.id), "duplicate passage id {}", p.id);
        }
        assert!((15..=20).contains(&gold.questions.len()));
        for lang in [Lang::Ru, Lang::Kk] {
            assert!(gold.questions.iter().filter(|q| q.lang == lang).count() >= 8);
        }
        for q in &gold.questions {
            assert!(ids.insert(&q.id), "duplicate id {}", q.id);
            assert_ne!(q.kind, QuestionKind::Absent);
            assert_eq!(q.answers.len(), 1, "{}", q.id);
            assert_eq!(gold.passage(&q.answers[0]).lang, q.lang, "{}", q.id);
            assert!(
                q.answers[0].contains("held"),
                "{} answers from the main set",
                q.id
            );
        }
        let multi_chunk = |p: &Passage| {
            p.text
                .matches(
                    "
# ",
                )
                .count()
                >= 2
        };
        let long_note_answers = gold
            .questions
            .iter()
            .filter(|q| multi_chunk(gold.passage(&q.answers[0])))
            .count();
        assert!(
            long_note_answers >= 2,
            "{long_note_answers} answers in long notes"
        );
    }

    #[test]
    fn gold_set_is_well_formed_and_covers_what_it_claims_to() {
        let gold = Gold::load();
        let mut ids = HashSet::new();
        for id in gold.passages.iter().map(|p| &p.id) {
            assert!(ids.insert(id), "duplicate passage id {id}");
        }
        for q in &gold.questions {
            assert!(ids.insert(&q.id), "duplicate id {}", q.id);
            assert_eq!(
                q.kind == QuestionKind::Absent,
                q.answers.is_empty(),
                "{}",
                q.id
            );
            let mut answers = HashSet::new();
            for id in &q.answers {
                assert!(answers.insert(id), "{} repeats {id}", q.id);
                assert_eq!(gold.passage(id).lang, q.lang, "{} -> {id}", q.id);
            }
        }
        for lang in [Lang::Ru, Lang::Kk] {
            for subject in [
                Subject::History,
                Subject::Geography,
                Subject::Math,
                Subject::Reading,
            ] {
                assert!(
                    gold.passages
                        .iter()
                        .any(|p| p.lang == lang && p.subject == subject),
                    "no {lang:?} {subject:?} passage"
                );
            }
        }
        let total = gold.questions.len();
        assert!(total >= 40, "{total} questions");
        let count =
            |test: &dyn Fn(&Question) -> bool| gold.questions.iter().filter(|q| test(q)).count();
        let russian = count(&|q| q.lang == Lang::Ru);
        assert!(
            (total * 2 / 5..=total * 3 / 5).contains(&russian),
            "{russian} Russian"
        );
        let absent = count(&|q| q.kind == QuestionKind::Absent);
        assert!(
            (total / 20..=total * 2 / 5).contains(&absent),
            "{absent} absent"
        );
        for lang in [Lang::Ru, Lang::Kk] {
            let per_language = count(&|q| q.kind == QuestionKind::Absent && q.lang == lang);
            assert!(per_language >= 9, "{per_language} absent {lang:?}");
        }
        assert!(count(&|q| gold.has_kazakh_name(q)) >= 4);
        assert!(count(&|q| gold.lacks_kazakh_letters(q)) >= 3);
    }
}
