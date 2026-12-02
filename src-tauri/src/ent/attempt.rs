use super::{
    blueprint::Subject,
    model::{require, Content, Item, SCHEMA},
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

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct TaskResult {
    pub task_id: Uuid,
    pub answer: Answer,
    pub points: u8,
    pub elapsed_ms: u64,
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
            match &item.content {
                Content::Context { questions, .. } => {
                    for q in questions {
                        require(ids.insert(q.id))?;
                        expected.insert(q.id);
                    }
                    maximum += questions.len();
                }
                content => {
                    expected.insert(item.id);
                    maximum += if matches!(content, Content::Single { .. }) {
                        1
                    } else {
                        2
                    };
                }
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
