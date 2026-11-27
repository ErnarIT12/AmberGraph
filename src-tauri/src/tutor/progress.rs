//! The `<progress>` block: what the student remembers of the concepts behind the notebook's
//! sources, from the review history. Built best effort; any failure just omits it.

use super::chats::Source;
use crate::concepts::{prompt::defuse, Concept};
use crate::scheduler::ConceptMemory;
use std::collections::HashMap;
use uuid::Uuid;

/// Most concepts listed.
const MAX_CONCEPTS: usize = 40;
/// Most characters of all lines together.
const MAX_CHARS: usize = 2000;
/// Most characters of a concept title.
const MAX_TITLE: usize = 120;
/// Retrievability at or above which a concept counts as solid.
const SOLID: f32 = 0.85;
/// Retrievability below which a reviewed concept counts as shaky.
const SHAKY: f32 = 0.70;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    Solid,
    Shaky,
    Learning,
    New,
}

impl Status {
    fn name(self) -> &'static str {
        match self {
            Self::Solid => "solid",
            Self::Shaky => "shaky",
            Self::Learning => "learning",
            Self::New => "new",
        }
    }
}

pub fn classify(memory: &ConceptMemory, now: u64) -> Status {
    if memory.reviews == 0 {
        return Status::New;
    }
    let retrievability = memory.retrievability;
    if retrievability.is_some_and(|r| r >= SOLID) {
        Status::Solid
    } else if retrievability.is_some_and(|r| r < SHAKY) || memory.due.is_some_and(|d| d <= now) {
        Status::Shaky
    } else {
        Status::Learning
    }
}

/// How a concept relates to the retrieved passages; lower comes first.
#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Tier {
    /// Anchored in a retrieved chunk.
    Chunk,
    /// Anchored in a retrieved document, elsewhere.
    Document,
    /// Required by a concept of the first two tiers.
    Prerequisite,
    Shaky,
    Other,
}

fn one_line(text: &str) -> String {
    let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    defuse(
        &line.chars().take(MAX_TITLE).collect::<String>(),
        "progress",
    )
}

/// The lines of the block, or an empty string when there is nothing to say.
/// `concepts` are those anchored in the active sources; `passages` the retrieved ones.
pub fn block(
    concepts: &[Concept],
    memory: &[ConceptMemory],
    passages: &[Source],
    now: u64,
) -> String {
    let memory: HashMap<Uuid, &ConceptMemory> = memory.iter().map(|m| (m.id, m)).collect();
    let status = |c: &Concept| memory.get(&c.id).map_or(Status::New, |m| classify(m, now));
    let anchored = |c: &Concept, chunks: bool| {
        c.sources.iter().any(|a| {
            passages.iter().any(|p| {
                p.document_id == a.note
                    && (!chunks || (a.start < p.end_utf16 && p.start_utf16 < a.end))
            })
        })
    };
    let by_id: HashMap<Uuid, &Concept> = concepts.iter().map(|c| (c.id, c)).collect();
    // Concept id -> (tier, the concept it is a prerequisite of).
    let mut ranked: HashMap<Uuid, (Tier, Option<&str>)> = HashMap::new();
    for c in concepts {
        if anchored(c, true) {
            ranked.insert(c.id, (Tier::Chunk, None));
        } else if anchored(c, false) {
            ranked.insert(c.id, (Tier::Document, None));
        }
    }
    let mut needed: Vec<&Concept> = concepts
        .iter()
        .filter(|c| ranked.contains_key(&c.id))
        .collect();
    needed.sort_by(|a, b| (ranked[&a.id].0, &a.title).cmp(&(ranked[&b.id].0, &b.title)));
    for c in needed {
        for id in &c.requires {
            if by_id.contains_key(id) && !ranked.contains_key(id) {
                ranked.insert(*id, (Tier::Prerequisite, Some(c.title.as_str())));
            }
        }
    }
    let mut rows: Vec<(Tier, &Concept, Status, Option<&str>)> = concepts
        .iter()
        .filter(|c| !c.title.trim().is_empty())
        .map(|c| {
            let st = status(c);
            let (tier, of) = ranked
                .get(&c.id)
                .copied()
                .unwrap_or(if st == Status::Shaky {
                    (Tier::Shaky, None)
                } else {
                    (Tier::Other, None)
                });
            (tier, c, st, of)
        })
        .collect();
    rows.sort_by(|a, b| (a.0, &a.1.title, a.1.id).cmp(&(b.0, &b.1.title, b.1.id)));
    let mut out = String::new();
    for (_, c, st, of) in rows.into_iter().take(MAX_CONCEPTS) {
        let note = of.map_or_else(String::new, |t| {
            format!(" (prerequisite of {})", one_line(t))
        });
        let line = format!("- {} — {}{note}\n", one_line(&c.title), st.name());
        if out.chars().count() + line.chars().count() > MAX_CHARS {
            continue;
        }
        out.push_str(&line);
    }
    out.trim_end().to_owned()
}
