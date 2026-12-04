use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Where a concept is explained in a source. Offsets are UTF-16 code units in the
/// full text returned by `read_note` (frontmatter included), like search citations.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Anchor {
    pub note: Uuid,
    /// Vault-relative path of the source, for people reading the file.
    pub path: String,
    pub quote: String,
    pub start: u32,
    pub end: u32,
}

/// A confirmed concept, read from `<vault>/Concepts/<file title>.md`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Concept {
    pub id: Uuid,
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub task: Option<String>,
    pub aliases: Vec<String>,
    /// Markdown body of the file.
    pub definition: String,
    /// Concepts to understand first. Links that resolve to no concept are dropped.
    pub requires: Vec<Uuid>,
    pub sources: Vec<Anchor>,
    /// Vault-relative path of the concept file.
    pub path: String,
}

/// A concept suggested by the model and not yet confirmed.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Candidate {
    /// Stable within a draft.
    pub key: String,
    pub title: String,
    pub definition: String,
    /// Exact source text between `start` and `end`.
    pub quote: String,
    pub start: u32,
    pub end: u32,
    /// Titles of other candidates or existing concepts.
    pub requires: Vec<String>,
    /// Index of the part of the source it came from.
    pub part: u32,
    /// An existing concept with the same title; accepting adds this anchor to it.
    pub existing: Option<Uuid>,
    /// The existing concept already cites this passage.
    pub duplicate: bool,
}

/// The result of an extraction, kept until the user saves or discards it.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Draft {
    pub document_id: Uuid,
    pub candidates: Vec<Candidate>,
    /// Suggestions dropped because their quote is not in the source.
    pub skipped: u32,
    pub parts: u32,
    pub failed_parts: Vec<u32>,
    /// False when the run stopped early.
    pub finished: bool,
    pub provider: String,
    pub model: String,
    /// Unix seconds.
    pub created_at: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct PlanProvider {
    pub id: String,
    pub name: String,
    /// The model runs on this device; nothing leaves it.
    pub local: bool,
}

/// What an extraction would send, for the consent sheet.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ExtractionPlan {
    pub words: u32,
    pub parts: u32,
    /// `None` when no default model is chosen.
    pub provider: Option<PlanProvider>,
    pub model: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ExtractEvent {
    Started {
        parts: u32,
    },
    Part {
        index: u32,
    },
    Candidates {
        items: Vec<Candidate>,
    },
    PartFailed {
        index: u32,
        error: super::Error,
    },
    Done {
        found: u32,
        skipped: u32,
        failed_parts: Vec<u32>,
    },
}

/// A candidate as the user confirmed it, possibly edited.
#[derive(Clone, Debug, PartialEq, Deserialize)]
pub struct AcceptedConcept {
    pub title: String,
    pub definition: String,
    pub quote: String,
    pub start: u32,
    pub end: u32,
    pub requires: Vec<String>,
    pub existing: Option<Uuid>,
}

/// A concept's passage in the note being read.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ConceptMark {
    pub concept_id: Uuid,
    pub title: String,
    pub start: u32,
    pub end: u32,
}

/// Key for matching titles: lower case, `ё` folded to `е`, only letters and digits
/// separated by single spaces.
pub fn title_key(title: &str) -> String {
    let mut key = String::with_capacity(title.len());
    let mut gap = false;
    for c in title.chars().flat_map(char::to_lowercase) {
        let c = if c == 'ё' { 'е' } else { c };
        if c.is_alphanumeric() {
            if gap && !key.is_empty() {
                key.push(' ');
            }
            gap = false;
            key.push(c);
        } else {
            gap = true;
        }
    }
    key
}

#[cfg(test)]
mod tests {
    use super::title_key;

    #[test]
    fn title_key_ignores_case_punctuation_and_yo() {
        assert_eq!(title_key("  Ёлка — «Зелёная»!  "), "елка зеленая");
        assert_eq!(title_key("COVID-19"), "covid 19");
        assert_eq!(title_key("Құқық негіздері"), "құқық негіздері");
        assert_eq!(title_key("..."), "");
    }
}
