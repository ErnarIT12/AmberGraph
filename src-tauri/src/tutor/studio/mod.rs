//! The studio: study material generated from a notebook's sources (quiz, flashcards, mind map,
//! plan, theory), saved as Markdown in `<notebook>/studio/`. See docs/architecture/notebooks.md.

mod data;
pub mod generate;
pub mod keep;
mod parse;
mod render;
mod schema;
pub mod store;
#[cfg(test)]
mod tests_generate;
#[cfg(test)]
mod tests_keep;
#[cfg(test)]
mod tests_parse;
#[cfg(test)]
mod tests_store;

use super::chats::Source;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Quiz,
    Flashcards,
    Mindmap,
    Plan,
    Theory,
}

impl Kind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Quiz => "quiz",
            Self::Flashcards => "flashcards",
            Self::Mindmap => "mindmap",
            Self::Plan => "plan",
            Self::Theory => "theory",
        }
    }

    fn of(name: &str) -> Option<Self> {
        serde_json::from_value(Value::String(name.trim().to_owned())).ok()
    }
}

/// A generated item as stored in `<notebook>/studio/<kind>-<date>-<id>.md`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StudioItem {
    /// Eight hex digits.
    pub id: String,
    pub kind: Kind,
    pub title: String,
    pub topic: Option<String>,
    /// `YYYY-MM-DDTHH:MM:SSZ`.
    pub created: String,
    /// The passages the item may cite as `[n]`.
    pub sources: Vec<Source>,
    /// The shape of `kind`; see docs/architecture/notebooks.md.
    pub data: Value,
    /// What the app keeps about the item: ticked tasks, quiz score; `kept` holds the card
    /// indexes already turned into concepts. A JSON object.
    pub progress: Option<Value>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StudioSummary {
    pub id: String,
    pub kind: Kind,
    pub title: String,
    pub created: String,
}
