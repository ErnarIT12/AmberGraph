//! ENT subject drills and practice records stored in the student's notebook.
pub mod assemble;
pub mod attempt;
pub mod bank;
mod batch;
pub mod blueprint;
mod checks;
pub mod commands;
mod draft;
pub mod generate;
pub mod jobs;
pub mod model;
pub mod plan;
pub mod prepare;
pub mod results;
mod review;
pub mod scoring;
pub mod session;
pub mod session_commands;
pub mod store;
mod task_title;
pub mod topics;
mod verify;
pub mod view;

#[cfg(test)]
mod tests;
#[cfg(test)]
mod tests_assemble;
#[cfg(test)]
mod tests_bank;
#[cfg(test)]
mod tests_checks;
#[cfg(test)]
mod tests_citations;
#[cfg(test)]
mod tests_control;
#[cfg(test)]
mod tests_job;
#[cfg(test)]
mod tests_plan;
#[cfg(test)]
mod tests_review;
#[cfg(test)]
mod tests_session;
#[cfg(test)]
mod tests_store;
#[cfg(test)]
mod tests_world;

/// Why a drafted item did not reach the bank.
#[derive(Clone, Copy, Debug, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Reason {
    /// Not the item shape that was asked for.
    Invalid,
    /// No cited passage, or one not listed for the slot.
    Citation,
    GivesAway,
    Maths,
    Language,
    /// The blind answer differed from the key.
    Disagreed,
    /// The verifier judged the item to be about something else than the slot's topic.
    OffTopic,
    /// The verifier refused or answered unreadably, so the item was neither passed nor failed.
    Unchecked,
    Unreadable,
    NotWritten,
    Duplicate,
}
