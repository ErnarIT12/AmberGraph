//! What the UI gets of an open session. These types have no place for a key: only an answered
//! practice task carries a `Reveal`, and a paused session carries no items.
use super::{
    attempt::{tasks, Mode, Pauses},
    blueprint::Subject,
    model::{Citation, Content, Item, Lang},
    results::topic_title,
    scoring::{score, Answer},
    session::Session,
};
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, Serialize)]
pub struct SessionView {
    pub id: Uuid,
    pub subject: Subject,
    pub mode: Mode,
    pub lang: Option<Lang>,
    pub started: u64,
    pub limit_ms: Option<u64>,
    pub remaining_ms: Option<u64>,
    /// Unix milliseconds; absent while paused or untimed.
    pub deadline: Option<u64>,
    pub paused: bool,
    pub pauses: Pauses,
    pub tasks: u32,
    pub answered: u32,
    /// Empty while paused.
    pub items: Vec<ItemView>,
}

#[derive(Debug, Serialize)]
pub struct ItemView {
    pub id: Uuid,
    pub topic: String,
    pub topic_title: Option<String>,
    pub verified: bool,
    pub content: ContentView,
    /// One per question of a context block, otherwise one with the item's id.
    pub tasks: Vec<TaskView>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ContentView {
    Single {
        stem: String,
        options: Vec<String>,
    },
    Context {
        stimulus: String,
        questions: Vec<QuestionView>,
    },
    Matching {
        stem: String,
        left: [String; 2],
        right: [String; 4],
    },
    Multiple {
        stem: String,
        options: [String; 6],
    },
}

#[derive(Debug, Serialize)]
pub struct QuestionView {
    pub id: Uuid,
    pub stem: String,
    pub options: [String; 4],
}

#[derive(Debug, Serialize)]
pub struct TaskView {
    pub id: Uuid,
    pub answer: Option<Answer>,
    pub flagged: bool,
    pub elapsed_ms: u64,
    /// Only for an answered task in practice.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reveal: Option<Reveal>,
}

#[derive(Debug, Serialize)]
pub struct Reveal {
    pub key: Answer,
    pub points: u8,
    pub explanation: String,
    pub cites: Vec<Citation>,
}

fn content(content: &Content) -> ContentView {
    match content {
        Content::Single { stem, options, .. } => ContentView::Single {
            stem: stem.clone(),
            options: options.clone(),
        },
        Content::Context {
            stimulus,
            questions,
        } => ContentView::Context {
            stimulus: stimulus.clone(),
            questions: questions
                .iter()
                .map(|q| QuestionView {
                    id: q.id,
                    stem: q.stem.clone(),
                    options: q.options.clone(),
                })
                .collect(),
        },
        Content::Matching {
            stem, left, right, ..
        } => ContentView::Matching {
            stem: stem.clone(),
            left: left.clone(),
            right: right.clone(),
        },
        Content::Multiple { stem, options, .. } => ContentView::Multiple {
            stem: stem.clone(),
            options: options.clone(),
        },
    }
}

/// The key of one task and why it is the key.
fn key(item: &Item, task: Uuid) -> Option<(Answer, &str)> {
    Some(match &item.content {
        Content::Single { correct, .. } => (Answer::Single(Some(*correct)), &item.explanation),
        Content::Context { questions, .. } => {
            let q = questions.iter().find(|q| q.id == task)?;
            (Answer::Single(Some(q.correct)), &q.explanation)
        }
        Content::Matching { correct, .. } => {
            (Answer::Matching(correct.map(Some)), &item.explanation)
        }
        Content::Multiple { correct, .. } => (Answer::Multiple(correct.clone()), &item.explanation),
    })
}

fn task(session: &Session, item: &Item, id: Uuid) -> TaskView {
    let state = session.tasks.get(&id).cloned().unwrap_or_default();
    let reveal = state
        .answer
        .as_ref()
        .filter(|_| session.closed(id))
        .and_then(|answer| {
            let (key, explanation) = key(item, id)?;
            Some(Reveal {
                key,
                points: score(item, id, answer).ok()?,
                explanation: explanation.to_owned(),
                cites: item.cites.clone(),
            })
        });
    TaskView {
        id,
        answer: state.answer,
        flagged: state.flagged,
        elapsed_ms: state.elapsed_ms,
        reveal,
    }
}

impl SessionView {
    pub fn of(session: &Session) -> Self {
        let shown: &[Item] = if session.paused { &[] } else { &session.items };
        let items = shown
            .iter()
            .map(|item| ItemView {
                id: item.id,
                topic: item.topic.clone(),
                topic_title: topic_title(session.subject, item),
                verified: item.verified,
                content: content(&item.content),
                tasks: tasks(item)
                    .into_iter()
                    .map(|(id, _)| task(session, item, id))
                    .collect(),
            })
            .collect();
        SessionView {
            id: session.id,
            subject: session.subject,
            mode: session.mode,
            lang: session.items.first().map(|item| item.lang),
            started: session.started,
            limit_ms: session.limit_ms,
            remaining_ms: session.remaining_ms(),
            deadline: session.deadline(),
            paused: session.paused,
            pauses: session.pauses,
            tasks: session.items.iter().map(|i| tasks(i).len() as u32).sum(),
            answered: session
                .tasks
                .values()
                .filter(|t| t.answer.is_some())
                .count() as u32,
            items,
        }
    }
}
