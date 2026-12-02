//! Notebooks and the AI tutor: a notebook is one subject with its sources, goal and chats,
//! stored as Markdown in `<vault>/Notebooks/<title>/`. See docs/architecture/notebooks.md.

mod calendar;
pub mod chats;
mod citations;
pub mod notebook;
mod progress;
pub(crate) mod prompt;
pub mod send;
pub mod studio;
#[cfg(test)]
mod tests_chats;
#[cfg(test)]
mod tests_citations;
#[cfg(test)]
mod tests_notebook;
#[cfg(test)]
mod tests_progress;
#[cfg(test)]
mod tests_prompt;
#[cfg(test)]
mod tests_send;

use serde::{Deserialize, Deserializer, Serialize};
use uuid::Uuid;

/// Serialised as a plain string code: a library code, an AI code, or a tutor code.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Error {
    Library(crate::library::Error),
    Ai(crate::ai::Error),
    Tutor(TutorError),
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum TutorError {
    NotFound,
    InvalidInput,
    /// The notebook has chats; deleting it needs `force`.
    HasChats,
    /// Stopped before the tutor wrote anything; nothing was saved.
    Cancelled,
    /// The model's answer was not usable, even after one retry.
    UnreadableAnswer,
    /// The provider declined to answer.
    Refused,
    /// The notebook's sources have no passages to build on.
    NoPassages,
    /// A source is being extracted into concepts right now.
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
impl From<TutorError> for Error {
    fn from(e: TutorError) -> Self {
        Self::Tutor(e)
    }
}
impl From<crate::concepts::Error> for Error {
    fn from(e: crate::concepts::Error) -> Self {
        use crate::concepts::{ConceptError as C, Error as E};
        match e {
            E::Library(e) => Self::Library(e),
            E::Ai(e) => Self::Ai(e),
            E::Concept(C::NotFound) => TutorError::NotFound.into(),
            E::Concept(C::InvalidInput) => TutorError::InvalidInput.into(),
            E::Concept(C::UnreadableAnswer) => TutorError::UnreadableAnswer.into(),
            E::Concept(C::Refused) => TutorError::Refused.into(),
            E::Concept(C::Busy) => TutorError::Busy.into(),
        }
    }
}
impl From<std::io::Error> for Error {
    fn from(e: std::io::Error) -> Self {
        Self::Library(e.into())
    }
}

/// A notebook, read from `<vault>/Notebooks/<title>/notebook.md`.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Notebook {
    pub id: Uuid,
    pub title: String,
    pub goal: String,
    /// `YYYY-MM-DD`.
    pub exam_date: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ent_subject: Option<crate::ent::blueprint::Subject>,
    /// Library document ids.
    pub sources: Vec<Uuid>,
    /// Sources (a subset of `sources`) the tutor skips by default.
    pub excluded_sources: Vec<Uuid>,
    /// What the tutor learned about how the student likes to study.
    pub preferences: Vec<String>,
    /// Markdown body of the file.
    pub notes: String,
    /// Vault-relative path of the notebook folder.
    pub path: String,
    /// `YYYY-MM-DDTHH:MM:SSZ`, from the frontmatter; older notebooks use the file's age.
    pub created: String,
    /// `YYYY-MM-DDTHH:MM:SSZ`: the newest of `notebook.md`, `ent/session.md` and the files in
    /// `chats`, `studio`, `ent/bank` and `ent/attempts`.
    pub updated: String,
}

/// Fields to change; absent ones stay. `exam_date: null` clears the date.
#[derive(Debug, Default, Deserialize)]
pub struct NotebookPatch {
    pub title: Option<String>,
    pub goal: Option<String>,
    #[serde(default, deserialize_with = "present")]
    pub exam_date: Option<Option<String>>,
    #[serde(default, deserialize_with = "present")]
    pub ent_subject: Option<Option<crate::ent::blueprint::Subject>>,
    pub sources: Option<Vec<Uuid>>,
    pub excluded_sources: Option<Vec<Uuid>>,
    pub preferences: Option<Vec<String>>,
    pub notes: Option<String>,
}

/// Tells a missing field (`None`) from an explicit `null` (`Some(None)`).
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    d: D,
) -> std::result::Result<Option<Option<T>>, D::Error> {
    Option::<T>::deserialize(d).map(Some)
}
