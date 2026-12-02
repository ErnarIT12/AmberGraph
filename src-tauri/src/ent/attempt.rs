use super::{
    blueprint::Subject,
    model::{require, Content, Item, SCHEMA},
    plan::ItemType,
    scoring::{score, Answer},
};
use crate::tutor::Result;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use uuid::Uuid;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    SubjectDrill,
    TopicPractice,
}

/// The item types in the order their tasks come in a test.
pub const KINDS: [ItemType; 4] = [
    ItemType::Single,
    ItemType::Context,
    ItemType::Matching,
    ItemType::Multiple,
];

pub fn kind(item: &Item) -> ItemType {
    match item.content {
        Content::Single { .. } => ItemType::Single,
        Content::Context { .. } => ItemType::Context,
        Content::Matching { .. } => ItemType::Matching,
        Content::Multiple { .. } => ItemType::Multiple,
    }
}

/// The tasks of an item with their maximum points: one per question of a context block,
/// otherwise the item itself.
pub fn tasks(item: &Item) -> Vec<(Uuid, u8)> {
    match &item.content {
        Content::Single { .. } => vec![(item.id, 1)],
        Content::Context { questions, .. } => questions.iter().map(|q| (q.id, 1)).collect(),
        Content::Matching { .. } | Content::Multiple { .. } => vec![(item.id, 2)],
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TaskResult {
    pub task_id: Uuid,
    pub answer: Answer,
    pub points: u8,
    pub elapsed_ms: u64,
    #[serde(default)]
    pub flagged: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Pauses {
    pub count: u32,
    pub total_ms: u64,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct AttemptItem {
    /// Owned snapshot, independent of the bank file.
    pub item: Item,
    pub results: Vec<TaskResult>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Attempt {
    pub schema: u8,
    pub subject: Subject,
    pub mode: Mode,
    /// Unix milliseconds, UTC.
    pub started: u64,
    pub finished: u64,
    pub items: Vec<AttemptItem>,
    /// The session the attempt came from, so that it is never saved twice.
    #[serde(default)]
    pub id: Option<Uuid>,
    /// The time allowed; absent for an untimed test.
    #[serde(default)]
    pub limit_ms: Option<u64>,
    #[serde(default)]
    pub pauses: Pauses,
}

impl Attempt {
    /// Check snapshot/answer correspondence and stored points before returning score and maximum.
    pub fn totals(&self) -> Result<(usize, usize)> {
        require(self.schema == SCHEMA && self.finished >= self.started && !self.items.is_empty())?;
        let mut ids = HashSet::new();
        let (mut total, mut maximum) = (0, 0);
        for entry in &self.items {
            let item = &entry.item;
            item.validate(self.subject)?;
            require(ids.insert(item.id))?;
            let mut expected = HashSet::new();
            for (id, points) in tasks(item) {
                require(id == item.id || ids.insert(id))?;
                expected.insert(id);
                maximum += usize::from(points);
            }
            for result in &entry.results {
                require(expected.remove(&result.task_id))?;
                require(score(item, result.task_id, &result.answer)? == result.points)?;
                total += usize::from(result.points);
            }
            require(expected.is_empty())?;
        }
        Ok((total, maximum))
    }
}
