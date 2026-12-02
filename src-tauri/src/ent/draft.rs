//! The drafting call: what the model is asked, and how its answer becomes checked items.
use super::{
    blueprint::Subject,
    checks,
    model::{Citation, Item, Lang, SCHEMA},
    plan::{ItemType, Slot},
    Reason,
};
use crate::ai::ResponseFormat;
use crate::concepts::prompt::json_value;
use crate::tutor::chats::Source;
use crate::tutor::prompt::{passage_line, safe, Cited};
use serde_json::{json, Value};
use uuid::Uuid;

pub const SYSTEM: &str = include_str!("prompts/draft.md");

/// A retrieved passage with the hash of the source it was cut from.
#[derive(Clone)]
pub struct Passage {
    pub source: Source,
    pub text: String,
    pub source_sha256: String,
}

/// One slot as a call asks for it.
pub struct Order<'a> {
    pub slot: &'a Slot,
    pub title: &'a str,
    /// Numbers, in this call's passage list, of the passages found for the slot's topic.
    pub passages: Vec<usize>,
    /// Why the last try was rejected, and what it was.
    pub rejected: Option<&'a (Reason, Option<Value>)>,
}

pub struct Answer {
    items: Vec<Value>,
    unsupported: Vec<u64>,
}

impl Answer {
    /// The model said the passages do not support slot `number`.
    pub fn unsupported(&self, number: usize) -> bool {
        self.unsupported.contains(&(number as u64))
    }

    pub fn item(&self, number: usize) -> Option<&Value> {
        self.items
            .iter()
            .find(|v| v["slot"].as_u64() == Some(number as u64))
    }
}

pub fn language(lang: Lang) -> &'static str {
    match lang {
        Lang::Ru => "Russian",
        Lang::Kk => "Kazakh (Cyrillic)",
    }
}

fn kind_name(slot: &Slot) -> String {
    match slot.shape.kind {
        ItemType::Single => "single".to_owned(),
        ItemType::Context => format!("context with {} questions", slot.shape.questions),
        ItemType::Matching => "matching".to_owned(),
        ItemType::Multiple => "multiple".to_owned(),
    }
}

fn why(reason: Reason) -> &'static str {
    match reason {
        Reason::Invalid => "it did not have the required fields and shape",
        Reason::Citation => "it cited no passage, or one that does not exist",
        Reason::GivesAway => "the stem gave the answer away",
        Reason::Maths => "a formula had unbalanced $ or braces",
        Reason::Language => "the explanation was not in the required language",
        Reason::Disagreed => {
            "a second reader, using only the cited passages, answered differently from your key"
        }
        Reason::Unreadable => "the answer could not be read",
        Reason::NotWritten => "it was missing from the answer",
        Reason::Duplicate => "it repeated an existing item",
    }
}

/// `subject`, `student` (the notebook's tagged fields, already neutralised), the passages,
/// then one line per slot.
pub fn message(
    subject: Subject,
    lang: Lang,
    student: &str,
    passages: &[&Passage],
    orders: &[Order],
) -> String {
    let name = serde_json::to_value(subject)
        .ok()
        .and_then(|v| v.as_str().map(|s| s.replace('_', " ")))
        .unwrap_or_default();
    let mut out = format!(
        "Subject: {name}\nLanguage: {}\n\n<context>\n{student}Passages; cite them by number.\n<passages>\n",
        language(lang)
    );
    for (i, passage) in passages.iter().enumerate() {
        out.push_str(&passage_line(&Cited {
            source: Source {
                n: u32::try_from(i + 1).unwrap_or(u32::MAX),
                ..passage.source.clone()
            },
            text: passage.text.clone(),
        }));
    }
    out.push_str("</passages>\n</context>\n\nWrite one item for each slot.\n");
    for (i, order) in orders.iter().enumerate() {
        let numbers: Vec<String> = order.passages.iter().map(|n| format!("[{n}]")).collect();
        out.push_str(&format!(
            "Slot {}: {}, difficulty {:?}, passages {}. Topic: {}\n",
            i + 1,
            kind_name(order.slot),
            order.slot.difficulty,
            numbers.join(""),
            order.title
        ));
        if let Some((reason, previous)) = order.rejected {
            out.push_str(&format!(
                "The last try for slot {} was rejected: {}. Correct it or write a new item.\n",
                i + 1,
                why(*reason)
            ));
            if let Some(previous) = previous {
                out.push_str(&format!(
                    "<question>\n{}\n</question>\n",
                    safe(&previous.to_string())
                ));
            }
        }
    }
    out
}

fn object(properties: Value) -> Value {
    let required: Vec<&String> = properties
        .as_object()
        .map(|p| p.keys().collect())
        .unwrap_or_default();
    json!({"type": "object", "required": required, "properties": properties, "additionalProperties": false})
}

pub fn format() -> ResponseFormat {
    let text = json!({"type": "string"});
    let number = json!({"type": "integer"});
    let list = |of: &Value| json!({"type": "array", "items": of});
    let kind = |name: &str| json!({"type": "string", "enum": [name]});
    let question = object(json!({
        "stem": text, "options": list(&text), "correct": number, "explanation": text
    }));
    let content = json!({"anyOf": [
        object(json!({"kind": kind("single"), "stem": text, "options": list(&text), "correct": number})),
        object(json!({"kind": kind("context"), "stimulus": text, "questions": list(&question)})),
        object(json!({"kind": kind("matching"), "stem": text, "left": list(&text), "right": list(&text), "correct": list(&number)})),
        object(json!({"kind": kind("multiple"), "stem": text, "options": list(&text), "correct": list(&number)})),
    ]});
    let item = object(json!({
        "slot": number, "cites": list(&number), "explanation": text, "content": content
    }));
    ResponseFormat::JsonSchema {
        schema: object(json!({"items": list(&item), "unsupported": list(&number)})),
    }
}

/// `None` when no JSON object with an `items` list is found.
pub fn parse(answer: &str) -> Option<Answer> {
    let mut value = json_value(answer)?;
    let unsupported = value["unsupported"]
        .as_array()
        .map(|list| list.iter().filter_map(Value::as_u64).collect())
        .unwrap_or_default();
    let Value::Array(items) = value["items"].take() else {
        return None;
    };
    Some(Answer { items, unsupported })
}

/// The cited passages, numbered from 1 within the item.
fn citations(cites: &Value, passages: &[&Passage]) -> Option<Vec<Citation>> {
    let mut numbers: Vec<u64> = Vec::new();
    for n in cites.as_array()? {
        let n = n.as_u64()?;
        if !numbers.contains(&n) {
            numbers.push(n);
        }
    }
    let found = numbers.iter().enumerate().map(|(i, &n)| {
        let passage = passages.get(usize::try_from(n).ok()?.checked_sub(1)?)?;
        Some(Citation {
            passage: Source {
                n: u32::try_from(i + 1).ok()?,
                ..passage.source.clone()
            },
            source_sha256: passage.source_sha256.clone(),
        })
    });
    let found: Option<Vec<_>> = found.collect();
    found.filter(|f| !f.is_empty())
}

/// Builds the item the model wrote for `slot` and runs the checks on it. The model writes the
/// content, explanation and passage numbers; Amber fills in everything else.
pub fn assemble(
    written: &Value,
    subject: Subject,
    lang: Lang,
    slot: &Slot,
    passages: &[&Passage],
) -> Result<Item, Reason> {
    const WRITTEN: [&str; 4] = ["slot", "cites", "explanation", "content"];
    let fields = written.as_object().ok_or(Reason::Invalid)?;
    if !fields.keys().all(|key| WRITTEN.contains(&key.as_str())) {
        return Err(Reason::Invalid);
    }
    let mut content = written["content"].clone();
    let kind: ItemType =
        serde_json::from_value(content["kind"].clone()).map_err(|_| Reason::Invalid)?;
    if kind != slot.shape.kind {
        return Err(Reason::Invalid);
    }
    let mut explanation = written["explanation"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    if kind == ItemType::Context {
        let questions = content["questions"]
            .as_array_mut()
            .filter(|q| q.len() == usize::from(slot.shape.questions))
            .ok_or(Reason::Invalid)?;
        for question in questions.iter_mut() {
            let question = question.as_object_mut().ok_or(Reason::Invalid)?;
            question.insert("id".into(), json!(Uuid::new_v4()));
            question.insert("difficulty".into(), json!(slot.difficulty));
        }
        if explanation.trim().is_empty() {
            let each: Vec<&str> = questions
                .iter()
                .filter_map(|q| q["explanation"].as_str())
                .collect();
            explanation = each.join("\n\n");
        }
    }
    let cites = citations(&written["cites"], passages).ok_or(Reason::Citation)?;
    let item = json!({
        "schema": SCHEMA,
        "id": Uuid::new_v4(),
        "topic": slot.topic.id,
        "difficulty": slot.difficulty,
        "lang": lang,
        "explanation": explanation,
        "cites": cites,
        "content": content,
    });
    let item = Item::from_model_json(&item.to_string()).map_err(|_| Reason::Invalid)?;
    checks::check(&item, subject)?;
    Ok(item)
}
