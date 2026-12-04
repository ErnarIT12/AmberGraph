//! Blind verification: a second call answers an item from its cited passages without seeing
//! the key, and says whether it is about the slot's topic. The item's own scoring decides
//! whether the answer agrees with the key.
use super::{
    blueprint::OPTIONS,
    draft::Passage,
    model::{Content, Item},
    scoring::{score, Answer},
};
use crate::ai::{boundary::Boundary, ResponseFormat};
use crate::concepts::prompt::json_value;
use crate::tutor::chats::Source;
use crate::tutor::prompt::{passages_block, Cited};
use serde_json::{json, Value};

pub const SYSTEM: &str = include_str!("prompts/verify.md");

#[derive(Debug, PartialEq)]
pub struct Verdict {
    /// Option indexes; `None` where the passages do not settle the question.
    pub answers: Vec<Option<u8>>,
    pub on_topic: bool,
}

pub fn format() -> ResponseFormat {
    ResponseFormat::JsonSchema {
        schema: json!({
            "type": "object",
            "properties": {
                "answers": {"type": "array", "items": {"type": "integer"}},
                "on_topic": {"type": "boolean"}
            },
            "required": ["answers", "on_topic"],
            "additionalProperties": false
        }),
    }
}

fn options(label: &str, options: &[String]) -> String {
    let lines = options
        .iter()
        .enumerate()
        .map(|(i, o)| format!("{i}) {o}\n"));
    format!("{label}:\n{}", lines.collect::<String>())
}

/// The slot's official topic and the item without its key, explanation or difficulty, with the
/// passages it cites. `passages` are the ones the draft saw; only the cited ones are sent.
pub fn message(boundary: &Boundary, item: &Item, topic: &str, passages: &[&Passage]) -> String {
    let cited: Vec<Cited> = item
        .cites
        .iter()
        .filter_map(|cite| {
            let passage = passages.iter().find(|p| {
                p.source.document_id == cite.passage.document_id
                    && p.source.start_utf16 == cite.passage.start_utf16
            })?;
            Some(Cited {
                source: Source {
                    n: cite.passage.n,
                    ..passage.source.clone()
                },
                text: passage.text.clone(),
            })
        })
        .collect();
    let context = format!(
        "\n{}\n{}\n",
        passages_block(boundary, &cited),
        boundary.inline("topic", topic)
    );
    let mut question = String::new();
    match &item.content {
        Content::Single {
            stem, options: o, ..
        } => question.push_str(&format!(
            "Type: single\n{}\n{}",
            stem,
            options("Options", o)
        )),
        Content::Context {
            stimulus,
            questions,
        } => {
            question.push_str(&format!("Type: context\n{stimulus}\n"));
            for (i, q) in questions.iter().enumerate() {
                question.push_str(&format!(
                    "\nQuestion {}: {}\n{}",
                    i + 1,
                    q.stem,
                    options("Options", &q.options)
                ));
            }
        }
        Content::Matching {
            stem, left, right, ..
        } => question.push_str(&format!(
            "Type: matching\n{}\nLeft item 1: {}\nLeft item 2: {}\n{}",
            stem,
            left[0],
            left[1],
            options("Options", right)
        )),
        Content::Multiple {
            stem, options: o, ..
        } => question.push_str(&format!(
            "Type: multiple\n{}\n{}",
            stem,
            options("Options", o)
        )),
    }
    format!(
        "{}\n{}\n\n{}",
        boundary.notice(),
        boundary.around("context", &context),
        boundary.block("question", question.trim_end_matches('\n'))
    )
}

/// `-1` or `null` is "not settled"; anything else must be one of the `count` option indexes.
fn index(value: &Value, count: usize) -> Option<Option<u8>> {
    if value.is_null() || value.as_i64() == Some(-1) {
        return Some(None);
    }
    let n = u8::try_from(value.as_u64()?).ok()?;
    (usize::from(n) < count).then_some(Some(n))
}

/// `None`, an unreadable answer, unless it has `on_topic` and one entry per task of the item
/// (for a multiple-answer task, a list without repeats), each an index or "not settled".
pub fn parse(item: &Item, answer: &str) -> Option<Verdict> {
    let value = json_value(answer)?;
    let on_topic = value["on_topic"].as_bool()?;
    let (entries, count) = match &item.content {
        Content::Single { .. } => (Some(1), OPTIONS),
        Content::Context { questions, .. } => (Some(questions.len()), OPTIONS),
        Content::Matching { right, .. } => (Some(2), right.len()),
        Content::Multiple { options, .. } => (None, options.len()),
    };
    let list = value["answers"].as_array()?;
    let answers: Vec<Option<u8>> = list
        .iter()
        .map(|v| index(v, count))
        .collect::<Option<_>>()?;
    let shaped = match entries {
        Some(n) => answers.len() == n,
        None => (1..answers.len()).all(|i| !answers[..i].contains(&answers[i])),
    };
    shaped.then_some(Verdict { answers, on_topic })
}

/// Whether every task of the item gets full points for `answers`.
pub fn agrees(item: &Item, answers: &[Option<u8>]) -> bool {
    let full = |task, answer, points| score(item, task, &answer).is_ok_and(|p| p == points);
    match &item.content {
        Content::Single { .. } => {
            answers.len() == 1 && full(item.id, Answer::Single(answers[0]), 1)
        }
        Content::Context { questions, .. } => {
            answers.len() == questions.len()
                && questions
                    .iter()
                    .zip(answers)
                    .all(|(q, &a)| full(q.id, Answer::Single(a), 1))
        }
        Content::Matching { .. } => {
            answers.len() == 2 && full(item.id, Answer::Matching([answers[0], answers[1]]), 2)
        }
        Content::Multiple { .. } => answers
            .iter()
            .copied()
            .collect::<Option<Vec<u8>>>()
            .is_some_and(|selected| full(item.id, Answer::Multiple(selected), 2)),
    }
}
