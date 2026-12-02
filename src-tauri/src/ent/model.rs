use super::blueprint::{Subject, OPTIONS};
use crate::tutor::{chats::Source, Result, TutorError};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

pub const SCHEMA: u8 = 1;
/// Longest texts of an item, in characters.
pub const MAX_STEM: usize = 2000;
pub const MAX_OPTION: usize = 500;
pub const MAX_STIMULUS: usize = 8000;
/// Per task: a context block's own explanation may join those of its questions.
pub const MAX_EXPLANATION: usize = 2000;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub enum Difficulty {
    A,
    B,
    C,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    Ru,
    Kk,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Citation {
    #[serde(flatten)]
    pub passage: Source,
    /// SHA-256 of the cited source content at the time of generation.
    pub source_sha256: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct ContextQuestion {
    pub id: Uuid,
    pub difficulty: Difficulty,
    pub explanation: String,
    pub stem: String,
    pub options: [String; 4],
    pub correct: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Content {
    Single {
        stem: String,
        options: Vec<String>,
        correct: u8,
    },
    Context {
        stimulus: String,
        questions: Vec<ContextQuestion>,
    },
    Matching {
        stem: String,
        left: [String; 2],
        right: [String; 4],
        correct: [u8; 2],
    },
    Multiple {
        stem: String,
        options: [String; 6],
        correct: Vec<u8>,
    },
}

/// Stored files may carry fields a newer version added; model output is checked by
/// `Item::from_model_json`.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Item {
    pub schema: u8,
    pub id: Uuid,
    pub topic: String,
    pub difficulty: Difficulty,
    pub lang: Lang,
    pub explanation: String,
    pub cites: Vec<Citation>,
    pub content: Content,
    /// Whether a blind second call answered the item with its key. Only Amber sets it.
    #[serde(default)]
    pub verified: bool,
}

pub(super) fn require(valid: bool) -> Result<()> {
    valid.then_some(()).ok_or(TutorError::InvalidInput.into())
}

/// Something to read, no longer than `max` characters.
fn text(value: &str, max: usize) -> bool {
    !value.trim().is_empty() && value.chars().count() <= max
}

fn distinct<'a>(texts: impl IntoIterator<Item = &'a String>, max: usize) -> bool {
    let mut seen = HashSet::new();
    texts.into_iter().all(|s| {
        // Case matters: `CO` and `Co`, `$t$` and `$T$` are different options.
        let normalized = s.split_whitespace().collect::<Vec<_>>().join(" ");
        text(s, max) && seen.insert(normalized)
    })
}

fn options_valid(options: &[String]) -> bool {
    distinct(options, MAX_OPTION)
}

pub(super) fn valid_indexes(indexes: &[u8], count: usize) -> bool {
    let mut seen = HashSet::new();
    indexes
        .iter()
        .all(|&i| usize::from(i) < count && seen.insert(i))
}

fn valid_cites(cites: &[Citation]) -> bool {
    let mut numbers = HashSet::new();
    let mut hashes = HashMap::new();
    !cites.is_empty()
        && cites.iter().all(|cite| {
            let s = &cite.passage;
            let hash = &cite.source_sha256;
            s.n > 0
                && numbers.insert(s.n)
                && !s.quote.trim().is_empty()
                && s.start_utf16 < s.end_utf16
                && hash.len() == 64
                && hash.bytes().all(|b| b.is_ascii_hexdigit())
                && hashes
                    .insert(s.document_id, hash)
                    .is_none_or(|prev| prev.eq_ignore_ascii_case(hash))
        })
}

impl Item {
    pub fn validate(&self, subject: Subject) -> Result<()> {
        let blueprint = subject.blueprint();
        let explanation = match &self.content {
            // Room for the questions' explanations and the blank lines between them.
            Content::Context { questions, .. } => (MAX_EXPLANATION + 2) * questions.len(),
            _ => MAX_EXPLANATION,
        };
        require(
            self.schema == SCHEMA
                && !self.topic.trim().is_empty()
                && text(&self.explanation, explanation)
                && valid_cites(&self.cites),
        )?;
        require(match &self.content {
            Content::Single {
                stem,
                options,
                correct,
            } => {
                blueprint.single > 0
                    && text(stem, MAX_STEM)
                    && options_valid(options)
                    && options.len() == OPTIONS
                    && usize::from(*correct) < OPTIONS
            }
            Content::Context {
                stimulus,
                questions,
            } => {
                let mut ids = HashSet::from([self.id]);
                !blueprint.context_blocks.is_empty()
                    && text(stimulus, MAX_STIMULUS)
                    && blueprint
                        .context_blocks
                        .contains(&u8::try_from(questions.len()).unwrap_or(0))
                    && distinct(questions.iter().map(|q| &q.stem), MAX_STEM)
                    && questions.iter().all(|q| {
                        ids.insert(q.id)
                            && text(&q.explanation, MAX_EXPLANATION)
                            && options_valid(&q.options)
                            && usize::from(q.correct) < OPTIONS
                    })
            }
            Content::Matching {
                stem,
                left,
                right,
                correct,
            } => {
                blueprint.matching > 0
                    && text(stem, MAX_STEM)
                    && options_valid(left)
                    && options_valid(right)
                    && correct.iter().all(|&i| i < 4)
                    && correct[0] != correct[1]
            }
            Content::Multiple {
                stem,
                options,
                correct,
            } => {
                blueprint.multiple > 0
                    && text(stem, MAX_STEM)
                    && options_valid(options)
                    && (1..=3).contains(&correct.len())
                    && valid_indexes(correct, options.len())
            }
        })
    }

    /// Parses an item a model wrote. Unlike a stored file, it may not carry unknown fields,
    /// nor `verified`.
    pub fn from_model_json(json: &str) -> Result<Item> {
        let raw: serde_json::Value =
            serde_json::from_str(json).map_err(|_| TutorError::InvalidInput)?;
        let item: Item =
            serde_json::from_value(raw.clone()).map_err(|_| TutorError::InvalidInput)?;
        let mut kept = serde_json::to_value(&item).map_err(|_| TutorError::InvalidInput)?;
        if let Some(fields) = kept.as_object_mut() {
            fields.remove("verified");
        }
        require(kept == raw)?;
        Ok(item)
    }
}
