//! What a finished attempt says, computed from its snapshot every time and never stored.
use super::{
    attempt::{kind, tasks, Attempt, Mode, Pauses, KINDS},
    blueprint::Subject,
    model::{Item, Lang},
    plan::{self, ItemType, Request},
    topics::{self, Medium},
};
use crate::tutor::Result;
use serde::Serialize;
use std::collections::BTreeMap;
use uuid::Uuid;

pub(super) fn title_lang(lang: Lang) -> topics::Lang {
    match lang {
        Lang::Ru => topics::Lang::Ru,
        Lang::Kk => topics::Lang::Kk,
    }
}

/// The official title of an item's topic, in the item's language.
pub(super) fn topic_title(subject: Subject, item: &Item) -> Option<String> {
    [Medium::Native, Medium::Second]
        .into_iter()
        .filter_map(|medium| topics::topic_list(subject, medium))
        .flat_map(|list| &list.sections)
        .flat_map(|section| &section.topics)
        .find(|t| t.id == item.topic)
        .and_then(|t| t.title(title_lang(item.lang)))
        .map(str::to_owned)
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TypePoints {
    pub kind: ItemType,
    pub score: u32,
    pub maximum: u32,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TopicPoints {
    pub topic: String,
    /// The official title; absent for a topic that is not on an official list.
    pub title: Option<String>,
    pub score: u32,
    pub maximum: u32,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TaskPoints {
    pub task_id: Uuid,
    pub item_id: Uuid,
    pub points: u8,
    pub maximum: u8,
    pub elapsed_ms: u64,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Results {
    pub score: u32,
    pub maximum: u32,
    /// The subject's threshold, which is set for the full test.
    pub threshold: u8,
    /// A drill with every task of the subject's blueprint.
    pub full: bool,
    /// Only for a full drill.
    pub passed: Option<bool>,
    /// Some item did not pass blind verification.
    pub unverified: bool,
    pub types: Vec<TypePoints>,
    pub topics: Vec<TopicPoints>,
    /// In the order of the test.
    pub tasks: Vec<TaskPoints>,
    /// Items with a task that did not get full points.
    pub missed: Vec<Uuid>,
}

/// The shape of a test: the type and number of tasks of every item, in any order.
fn shape(items: impl Iterator<Item = (ItemType, usize)>) -> Vec<(usize, usize)> {
    let mut out: Vec<_> = items.map(|(kind, tasks)| (position(kind), tasks)).collect();
    out.sort_unstable();
    out
}

fn position(kind: ItemType) -> usize {
    KINDS.iter().position(|&k| k == kind).unwrap_or(0)
}

fn is_full(attempt: &Attempt) -> Result<bool> {
    let blueprint = plan::shapes(attempt.subject, &Request::Full)?;
    let taken = attempt
        .items
        .iter()
        .map(|e| (kind(&e.item), tasks(&e.item).len()));
    Ok(attempt.mode == Mode::SubjectDrill
        && shape(blueprint.iter().map(|s| (s.kind, usize::from(s.questions)))) == shape(taken))
}

pub fn results(attempt: &Attempt) -> Result<Results> {
    // Also checks the stored points against the snapshot and the answers.
    attempt.totals()?;
    let mut types = BTreeMap::<usize, (u32, u32)>::new();
    let mut topics = BTreeMap::<&str, TopicPoints>::new();
    let (mut per_task, mut missed) = (Vec::new(), Vec::new());
    let (mut score, mut maximum) = (0, 0);
    for entry in &attempt.items {
        let item = &entry.item;
        let of_type = types.entry(position(kind(item))).or_default();
        let topic = topics.entry(&item.topic).or_insert_with(|| TopicPoints {
            topic: item.topic.clone(),
            title: topic_title(attempt.subject, item),
            score: 0,
            maximum: 0,
        });
        let mut all = true;
        for (task_id, most) in tasks(item) {
            for result in entry.results.iter().filter(|r| r.task_id == task_id) {
                let (points, most_points) = (u32::from(result.points), u32::from(most));
                of_type.0 += points;
                of_type.1 += most_points;
                topic.score += points;
                topic.maximum += most_points;
                score += points;
                maximum += most_points;
                all &= result.points == most;
                per_task.push(TaskPoints {
                    task_id,
                    item_id: item.id,
                    points: result.points,
                    maximum: most,
                    elapsed_ms: result.elapsed_ms,
                });
            }
        }
        if !all {
            missed.push(item.id);
        }
    }
    let threshold = attempt.subject.blueprint().threshold;
    let full = is_full(attempt)?;
    Ok(Results {
        score,
        maximum,
        threshold,
        full,
        passed: full.then_some(score >= u32::from(threshold)),
        unverified: attempt.items.iter().any(|e| !e.item.verified),
        types: types
            .into_iter()
            .map(|(position, (score, maximum))| TypePoints {
                kind: KINDS[position],
                score,
                maximum,
            })
            .collect(),
        topics: topics.into_values().collect(),
        tasks: per_task,
        missed,
    })
}

/// One line of the attempt history.
#[derive(Debug, PartialEq, Serialize)]
pub struct Summary {
    /// The stamp the attempt is loaded by.
    pub attempt: u64,
    pub subject: Subject,
    pub mode: Mode,
    pub started: u64,
    pub finished: u64,
    pub limit_ms: Option<u64>,
    pub pauses: Pauses,
    pub score: u32,
    pub maximum: u32,
    pub threshold: u8,
    pub full: bool,
    pub passed: Option<bool>,
    pub unverified: bool,
}

pub fn summary(stamp: u64, attempt: &Attempt) -> Result<Summary> {
    let r = results(attempt)?;
    Ok(Summary {
        attempt: stamp,
        subject: attempt.subject,
        mode: attempt.mode,
        started: attempt.started,
        finished: attempt.finished,
        limit_ms: attempt.limit_ms,
        pauses: attempt.pauses,
        score: r.score,
        maximum: r.maximum,
        threshold: r.threshold,
        full: r.full,
        passed: r.passed,
        unverified: r.unverified,
    })
}
