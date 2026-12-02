//! Blind verification: a second call answers an item from its cited passages without seeing
//! the key, and the item's own scoring decides whether the two agree.
use super::{
    draft::Passage,
    model::{Content, Item},
    scoring::{score, Answer},
};
use crate::ai::ResponseFormat;
use crate::concepts::prompt::json_value;
use crate::tutor::chats::Source;
use crate::tutor::prompt::{passage_line, safe, Cited};
use serde_json::{json, Value};

pub const SYSTEM: &str = include_str!("prompts/verify.md");

pub fn format() -> ResponseFormat {
    ResponseFormat::JsonSchema {
        schema: json!({
            "type": "object",
            "properties": {"answers": {"type": "array", "items": {"type": "integer"}}},
            "required": ["answers"],
            "additionalProperties": false
        }),
    }
}

fn options(label: &str, options: &[String]) -> String {
    let lines = options
        .iter()
        .enumerate()
        .map(|(i, o)| format!("{i}) {}\n", safe(o)));
    format!("{label}:\n{}", lines.collect::<String>())
}

/// The item without its key, explanation or difficulty, with the passages it cites.
/// `passages` are the ones the draft saw; only the cited ones are sent.
pub fn message(item: &Item, passages: &[&Passage]) -> String {
    let mut out = String::from("<context>\n<passages>\n");
    for cite in &item.cites {
        let found = passages.iter().find(|p| {
            p.source.document_id == cite.passage.document_id
                && p.source.start_utf16 == cite.passage.start_utf16
        });
        if let Some(passage) = found {
            out.push_str(&passage_line(&Cited {
                source: Source {
                    n: cite.passage.n,
                    ..passage.source.clone()
                },
                text: passage.text.clone(),
            }));
        }
    }
    out.push_str("</passages>\n</context>\n\n<question>\n");
    match &item.content {
        Content::Single {
            stem, options: o, ..
        } => out.push_str(&format!(
            "Type: single\n{}\n{}",
            safe(stem),
            options("Options", o)
        )),
        Content::Context {
            stimulus,
            questions,
        } => {
            out.push_str(&format!("Type: context\n{}\n", safe(stimulus)));
            for (i, q) in questions.iter().enumerate() {
                out.push_str(&format!(
                    "\nQuestion {}: {}\n{}",
                    i + 1,
                    safe(&q.stem),
                    options("Options", &q.options)
                ));
            }
        }
        Content::Matching {
            stem, left, right, ..
        } => out.push_str(&format!(
            "Type: matching\n{}\nLeft item 1: {}\nLeft item 2: {}\n{}",
            safe(stem),
            safe(&left[0]),
            safe(&left[1]),
            options("Options", right)
        )),
        Content::Multiple {
            stem, options: o, ..
        } => out.push_str(&format!(
            "Type: multiple\n{}\n{}",
            safe(stem),
            options("Options", o)
        )),
    }
    out.push_str("</question>");
    out
}

/// The answers list; an entry that is not an option index (such as -1) stays as `None`.
pub fn parse(answer: &str) -> Option<Vec<Option<u8>>> {
    let value = json_value(answer)?;
    let list = value["answers"].as_array()?;
    Some(
        list.iter()
            .map(|v: &Value| v.as_u64().and_then(|n| u8::try_from(n).ok()))
            .collect(),
    )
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
