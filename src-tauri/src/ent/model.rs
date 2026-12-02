use super::blueprint::Subject;
use crate::tutor::{chats::Source, Result, TutorError};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use uuid::Uuid;

pub const SCHEMA: u8 = 1;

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
#[serde(deny_unknown_fields)]
pub struct ContextQuestion {
    pub id: Uuid,
    pub stem: String,
    pub options: [String; 4],
    pub correct: u8,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase", deny_unknown_fields)]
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

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Item {
    pub schema: u8,
    pub id: Uuid,
    pub topic: String,
    pub difficulty: Difficulty,
    pub lang: Lang,
    pub explanation: String,
    pub cites: Vec<Citation>,
    pub content: Content,
}

/// Saved with bank entries and attempts so the configured option count survives a reload.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Format {
    pub subject: Subject,
    pub single_options: u8,
}

impl From<Subject> for Format {
    fn from(subject: Subject) -> Self {
        Self {
            subject,
            single_options: subject.blueprint().single_options,
        }
    }
}

pub(super) fn require(valid: bool) -> Result<()> {
    valid.then_some(()).ok_or(TutorError::InvalidInput.into())
}

fn options_valid(options: &[String]) -> bool {
    let mut seen = HashSet::new();
    options.iter().all(|s| {
        let normalized = s
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ")
            .to_lowercase();
        !normalized.is_empty() && seen.insert(normalized)
    })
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
    pub fn validate(&self, format: Format) -> Result<()> {
        let blueprint = format.subject.blueprint();
        require(
            self.schema == SCHEMA
                && !self.topic.trim().is_empty()
                && !self.explanation.trim().is_empty()
                && valid_cites(&self.cites)
                && format
                    .subject
                    .supports_single_options(format.single_options),
        )?;
        require(match &self.content {
            Content::Single {
                stem,
                options,
                correct,
            } => {
                blueprint.single > 0
                    && !stem.trim().is_empty()
                    && options_valid(options)
                    && options.len() == usize::from(format.single_options)
                    && *correct < format.single_options
            }
            Content::Context {
                stimulus,
                questions,
            } => {
                let mut ids = HashSet::from([self.id]);
                !blueprint.context_blocks.is_empty()
                    && !stimulus.trim().is_empty()
                    && (2..=5).contains(&questions.len())
                    && questions.iter().all(|q| {
                        ids.insert(q.id)
                            && !q.stem.trim().is_empty()
                            && options_valid(&q.options)
                            && q.correct < 4
                    })
            }
            Content::Matching {
                stem,
                left,
                right,
                correct,
            } => {
                blueprint.matching > 0
                    && !stem.trim().is_empty()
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
                    && !stem.trim().is_empty()
                    && options_valid(options)
                    && (1..=3).contains(&correct.len())
                    && valid_indexes(correct, options.len())
            }
        })
    }
}
