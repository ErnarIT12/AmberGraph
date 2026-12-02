//! Reads and checks a model's answer for each kind: every field is trimmed and capped, entries
//! that are not valid are dropped, and an answer left with nothing is unreadable (`None`).

use super::data::{
    Card, Cards, Data, Day, MindNode, Mindmap, Plan, Question, QuestionKind, Quiz, Theory,
};
use super::Kind;
use crate::concepts::prompt::{capped, json_value};
use crate::tutor::{calendar, citations::cited_numbers};
use serde_json::Value;
use std::collections::HashSet;

pub const QUIZ_DEFAULT: usize = 10;
pub const QUIZ_MAX: usize = 30;
pub const CARDS_DEFAULT: usize = 15;
pub const CARDS_MAX: usize = 50;
const MAX_DEPTH: usize = 3;
const MAX_NODES: usize = 60;
const MAX_DAYS: usize = 120;
const MAX_TASKS: usize = 8;
const MAX_CITES: usize = 6;
pub const MAX_THEORY: usize = 12_000;

/// What an answer is checked against.
pub struct Spec {
    pub kind: Kind,
    /// Most questions or cards to keep.
    pub count: usize,
    /// Passages the model was given; citations must be in `1..=sources`.
    pub sources: u32,
    /// Day numbers (see `calendar::day_number`) that bound a plan's dates, inclusive.
    pub first_day: u64,
    pub last_day: u64,
}

fn cites(value: &Value, sources: u32) -> Option<Vec<u32>> {
    let mut out: Vec<u32> = Vec::new();
    for n in value.as_array().into_iter().flatten() {
        let n = n.as_u64().and_then(|n| u32::try_from(n).ok());
        if let Some(n) = n.filter(|n| (1..=sources).contains(n) && !out.contains(n)) {
            out.push(n);
        }
    }
    out.truncate(MAX_CITES);
    (!out.is_empty()).then_some(out)
}

fn list<'a>(value: &'a Value, name: &str) -> &'a [Value] {
    let items = match value {
        Value::Array(items) => Some(items),
        other => other[name].as_array(),
    };
    items.map_or(&[], Vec::as_slice)
}

fn question(v: &Value, sources: u32) -> Option<Question> {
    let prompt = capped(&v["prompt"], 500)?;
    let mut q = Question {
        kind: QuestionKind::Short,
        prompt,
        options: None,
        answer_index: None,
        answer: None,
        explanation: capped(&v["explanation"], 800).unwrap_or_default(),
        cites: cites(&v["cites"], sources)?,
    };
    match v["kind"].as_str()?.trim().to_lowercase().as_str() {
        "mcq" => {
            let options: Vec<String> = v["options"]
                .as_array()?
                .iter()
                .map_while(|o| capped(o, 300))
                .collect();
            let answer = v["answer_index"]
                .as_u64()
                .and_then(|i| u8::try_from(i).ok())?;
            let distinct: HashSet<String> = options.iter().map(|o| o.to_lowercase()).collect();
            if options.len() != 4 || distinct.len() != 4 || answer > 3 {
                return None;
            }
            q.kind = QuestionKind::Mcq;
            q.options = Some(options);
            q.answer_index = Some(answer);
        }
        "short" => q.answer = Some(capped(&v["answer"], 600)?),
        _ => return None,
    }
    Some(q)
}

fn quiz(value: &Value, spec: &Spec) -> Option<Data> {
    let questions: Vec<Question> = list(value, "questions")
        .iter()
        .filter_map(|q| question(q, spec.sources))
        .take(spec.count)
        .collect();
    (!questions.is_empty()).then_some(Data::Quiz(Quiz { questions }))
}

fn flashcards(value: &Value, spec: &Spec) -> Option<Data> {
    let cards: Vec<Card> = list(value, "cards")
        .iter()
        .filter_map(|c| {
            Some(Card {
                front: capped(&c["front"], 300)?,
                back: capped(&c["back"], 1000)?,
                cites: cites(&c["cites"], spec.sources)?,
            })
        })
        .take(spec.count)
        .collect();
    (!cards.is_empty()).then_some(Data::Cards(Cards { cards }))
}

fn node(v: &Value, depth: usize) -> Option<MindNode> {
    let children = match v["children"].as_array() {
        Some(items) if depth < MAX_DEPTH => {
            items.iter().filter_map(|c| node(c, depth + 1)).collect()
        }
        _ => vec![],
    };
    Some(MindNode {
        title: capped(&v["title"], 120)?,
        children,
    })
}

fn count(node: &MindNode) -> usize {
    1 + node.children.iter().map(count).sum::<usize>()
}

fn height(node: &MindNode) -> usize {
    node.children
        .iter()
        .map(|c| 1 + height(c))
        .max()
        .unwrap_or(0)
}

/// Removes the last node `level` levels below `node`.
fn remove_last(node: &mut MindNode, level: usize) -> bool {
    if level == 1 {
        return node.children.pop().is_some();
    }
    node.children
        .iter_mut()
        .rev()
        .any(|child| remove_last(child, level - 1))
}

fn mindmap(value: &Value) -> Option<Data> {
    let mut root = node(value.get("root").unwrap_or(value), 0)?;
    // Over the cap, the deepest, last nodes go first so every main branch stays.
    while count(&root) > MAX_NODES {
        let level = height(&root);
        remove_last(&mut root, level);
    }
    (!root.children.is_empty()).then_some(Data::Mindmap(Mindmap { root }))
}

fn day(d: &Value, spec: &Spec) -> Option<(u64, Day)> {
    let date = d["date"].as_str()?.trim();
    let number = calendar::day_number(date)?;
    let tasks: Vec<String> = d["tasks"]
        .as_array()?
        .iter()
        .filter_map(|t| capped(t, 300))
        .take(MAX_TASKS)
        .collect();
    let focus = capped(&d["focus"], 200)?;
    let inside = (spec.first_day..=spec.last_day).contains(&number);
    (inside && !tasks.is_empty()).then(|| {
        let date = date.to_owned();
        (number, Day { date, focus, tasks })
    })
}

fn plan(value: &Value, spec: &Spec) -> Option<Data> {
    let mut days: Vec<(u64, Day)> = Vec::new();
    for found in list(value, "days").iter().filter_map(|d| day(d, spec)) {
        if days.iter().all(|(n, _)| *n != found.0) {
            days.push(found);
        }
    }
    days.sort_by_key(|(n, _)| *n);
    days.truncate(MAX_DAYS);
    (!days.is_empty()).then(|| {
        Data::Plan(Plan {
            days: days.into_iter().map(|(_, d)| d).collect(),
        })
    })
}

/// `markdown` without citations to passages that do not exist.
fn keep_real_cites(markdown: &str, sources: u32) -> String {
    let mut out = String::with_capacity(markdown.len());
    let mut rest = markdown;
    while let Some(i) = rest.find('[') {
        out.push_str(&rest[..i]);
        let tail = &rest[i..];
        let digits = tail[1..].bytes().take_while(u8::is_ascii_digit).count();
        let number = tail[1..1 + digits].parse::<u32>().ok();
        let dangling = tail[1 + digits..].starts_with(']')
            && digits > 0
            && !number.is_some_and(|n| (1..=sources).contains(&n));
        let skip = if dangling { digits + 2 } else { 1 };
        if !dangling {
            out.push_str(&tail[..skip]);
        }
        rest = &tail[skip..];
    }
    out.push_str(rest);
    out
}

fn theory(value: &Value, spec: &Spec, topic: &str) -> Option<Data> {
    let markdown: String = value["markdown"]
        .as_str()?
        .trim()
        .chars()
        .take(MAX_THEORY)
        .collect();
    let markdown = keep_real_cites(markdown.trim(), spec.sources);
    (!cited_numbers(&markdown, spec.sources as usize).is_empty()).then(|| {
        Data::Theory(Theory {
            title: capped(&value["title"], 120).unwrap_or_else(|| topic.to_owned()),
            markdown,
        })
    })
}

/// The item a model answer describes; `topic` titles theory notes that come without a title.
pub fn parse(answer: &str, spec: &Spec, topic: &str) -> Option<Data> {
    let value = json_value(answer)?;
    match spec.kind {
        Kind::Quiz => quiz(&value, spec),
        Kind::Flashcards => flashcards(&value, spec),
        Kind::Mindmap => mindmap(&value),
        Kind::Plan => plan(&value, spec),
        Kind::Theory => theory(&value, spec, topic),
    }
}
