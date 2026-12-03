//! Structured output requested from the model. The regular parser still validates every item.
use super::Kind;
use crate::ai::ResponseFormat;
use serde_json::{json, Value};

fn object(properties: Value) -> Value {
    let fields: Vec<_> = properties
        .as_object()
        .expect("schema properties")
        .keys()
        .collect();
    json!({"type": "object", "properties": properties, "required": fields, "additionalProperties": false})
}

pub(super) fn format(kind: Kind) -> ResponseFormat {
    let text = json!({"type": "string"});
    let integer = json!({"type": "integer"});
    let list = |items: &Value| json!({"type": "array", "items": items});
    let schema = match kind {
        Kind::Theory => object(json!({"title": text, "markdown": text})),
        Kind::Plan => {
            let day = object(json!({"date": text, "focus": text, "tasks": list(&text)}));
            object(json!({"days": list(&day)}))
        }
        Kind::Flashcards => {
            let card = object(json!({"front": text, "back": text, "cites": list(&integer)}));
            object(json!({"cards": list(&card)}))
        }
        Kind::Quiz => {
            let variant = |kind: &str| json!({"type": "string", "enum": [kind]});
            let mcq = object(
                json!({"kind": variant("mcq"), "prompt": text, "explanation": text,
                "cites": list(&integer), "options": list(&text), "answer_index": integer}),
            );
            let short = object(
                json!({"kind": variant("short"), "prompt": text, "explanation": text,
                "cites": list(&integer), "answer": text}),
            );
            object(json!({"questions": list(&json!({"anyOf": [mcq, short]}))}))
        }
        Kind::Mindmap => {
            let mut node = object(json!({"title": text}));
            for _ in 0..super::parse::MAX_DEPTH {
                node = object(json!({"title": text, "children": list(&node)}));
            }
            object(json!({"root": node}))
        }
    };
    ResponseFormat::JsonSchema { schema }
}
