//! Order No. 204, point 18. Indexes are zero-based; a missing selection earns no credit.
use super::model::{require, valid_indexes, Content, Item};
use crate::tutor::{Result, TutorError};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "selected", rename_all = "lowercase")]
pub enum Answer {
    /// Also used for each question inside a context block.
    Single(Option<u8>),
    Matching([Option<u8>; 2]),
    Multiple(Vec<u8>),
}

fn partial_credit(key_count: usize, hits: usize, wrong: usize) -> u8 {
    match (key_count, hits, wrong) {
        (n, h, 0) if h == n => 2,
        (1, 1, 1) | (2, 1..=2, 0..=1) | (3, 2..=3, 0..=1) => 1,
        _ => 0,
    }
}

fn single(key: u8, selected: Option<u8>, count: usize) -> Result<u8> {
    require(selected.is_none_or(|i| usize::from(i) < count))?;
    Ok(u8::from(selected == Some(key)))
}

/// Score one task of a validated item. For a context block, supply its question id.
pub fn score(item: &Item, task_id: Uuid, answer: &Answer) -> Result<u8> {
    if let Content::Context { questions, .. } = &item.content {
        let q = questions
            .iter()
            .find(|q| q.id == task_id)
            .ok_or(TutorError::InvalidInput)?;
        let Answer::Single(selected) = answer else {
            return Err(TutorError::InvalidInput.into());
        };
        return single(q.correct, *selected, q.options.len());
    }
    require(task_id == item.id)?;
    match (&item.content, answer) {
        (
            Content::Single {
                correct, options, ..
            },
            Answer::Single(selected),
        ) => single(*correct, *selected, options.len()),
        (Content::Matching { correct, .. }, Answer::Matching(selected)) => {
            let (mut hits, mut wrong) = (0, 0);
            for (&key, &choice) in correct.iter().zip(selected) {
                if let Some(i) = choice {
                    require(i < 4)?;
                    if i == key {
                        hits += 1;
                    } else {
                        wrong += 1;
                    }
                }
            }
            Ok(partial_credit(2, hits, wrong))
        }
        (
            Content::Multiple {
                correct, options, ..
            },
            Answer::Multiple(selected),
        ) => {
            require((1..=3).contains(&correct.len()))?;
            require(valid_indexes(selected, options.len()))?;
            let hits = selected.iter().filter(|i| correct.contains(i)).count();
            Ok(partial_credit(correct.len(), hits, selected.len() - hits))
        }
        _ => Err(TutorError::InvalidInput.into()),
    }
}

#[cfg(test)]
mod tests;
