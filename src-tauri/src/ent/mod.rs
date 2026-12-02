//! ENT subject drills and practice records stored in the student's notebook.
pub mod attempt;
pub mod bank;
pub mod blueprint;
mod checks;
pub mod commands;
mod draft;
pub mod generate;
pub mod model;
pub mod plan;
pub mod prepare;
pub mod scoring;
pub mod store;
pub mod topics;
mod verify;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_generate;
#[cfg(test)]
mod tests_store;

/// Why a drafted item did not reach the bank.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    /// Not the item shape that was asked for.
    Invalid,
    /// No cited passage, or one that does not exist.
    Citation,
    GivesAway,
    Maths,
    Language,
    /// The blind answer differed from the key.
    Disagreed,
    Unreadable,
    NotWritten,
    Duplicate,
}
