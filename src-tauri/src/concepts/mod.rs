//! Concepts: ideas a learner should be able to explain, each anchored to a passage of a
//! source. Stored as Markdown files in `<vault>/Concepts`. See docs/architecture/concepts.md.

pub mod check;
mod draft;
pub mod extract;
mod json_repair;
mod locate;
mod model;
pub(crate) mod prompt;
pub mod store;
#[cfg(test)]
mod tests_check;
#[cfg(test)]
mod tests_extract;
#[cfg(test)]
mod tests_store;

pub use model::*;
use serde::Serialize;

/// Serialised as a plain string code: a library code, an AI code, or a concept code.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Error {
    Library(crate::library::Error),
    Ai(crate::ai::Error),
    Concept(ConceptError),
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ConceptError {
    NotFound,
    InvalidInput,
    UnreadableAnswer,
    /// The provider declined to answer.
    Refused,
    Busy,
}

pub type Result<T> = std::result::Result<T, Error>;

impl From<crate::library::Error> for Error {
    fn from(e: crate::library::Error) -> Self {
        Self::Library(e)
    }
}
impl From<crate::ai::Error> for Error {
    fn from(e: crate::ai::Error) -> Self {
        Self::Ai(e)
    }
}
impl From<ConceptError> for Error {
    fn from(e: ConceptError) -> Self {
        Self::Concept(e)
    }
}
impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::Library(e.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_serialise_as_plain_codes() {
        let codes = [
            Error::Library(crate::library::Error::NotFound),
            Error::Ai(crate::ai::Error::InvalidKey),
            Error::Concept(ConceptError::UnreadableAnswer),
        ]
        .map(|e| serde_json::to_value(e).unwrap());
        assert_eq!(codes, ["not_found", "invalid_key", "unreadable_answer"]);
    }
}
