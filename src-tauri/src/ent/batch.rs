//! One batch of slots: draft, check and, unless the student turned that off, verify blind,
//! sending rejected items back to the writer.
use super::{
    draft::{self, Order, Passage},
    generate::Dropped,
    model::Item,
    prepare::{Planned, Prepared, TopicRef, PER_TOPIC},
    verify::{self, Verdict},
    Reason,
};
use crate::ai::{boundary::Boundary, ResponseFormat};
use crate::concepts::{
    extract::{Model, Stop},
    ConceptError,
};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

/// Passages one drafting call carries; with the size cap of a passage they stay within what
/// the tutor sends.
const CALL_PASSAGES: usize = 10;
/// Times a rejected item is sent back before it is dropped.
pub(super) const MAX_FIXES: usize = 2;

pub(super) struct Askers<'a> {
    pub writer: Model<'a>,
    pub reader: Model<'a>,
    /// The response formats, lowered for the rest of the job if the provider rejects one.
    pub writing: Option<ResponseFormat>,
    pub reading: Option<ResponseFormat>,
}

#[derive(Default)]
pub(super) struct Outcome {
    pub accepted: Vec<Item>,
    pub dropped: Vec<Dropped>,
    /// Topics the model said the passages do not support, or only wrote off-topic items for.
    pub uncovered: Vec<TopicRef>,
    /// Why the batch, and with it the job, ended early.
    pub stopped: Option<Stop>,
}

/// An answer that stays unusable costs its items, not the job.
fn unusable(stop: &Stop) -> bool {
    matches!(
        stop,
        Stop::Failed(crate::concepts::Error::Concept(
            ConceptError::UnreadableAnswer | ConceptError::Refused
        ))
    )
}

fn refused(stop: &Stop) -> bool {
    matches!(
        stop,
        Stop::Failed(crate::concepts::Error::Concept(ConceptError::Refused))
    )
}

/// The passages of a call, each topic once, and every slot's numbers in that list.
fn gather<'a>(slots: &[&'a Planned]) -> (Vec<&'a Passage>, Vec<Vec<usize>>) {
    let distinct: HashSet<&str> = slots.iter().map(|p| p.slot.topic.id.as_str()).collect();
    let each = (CALL_PASSAGES / distinct.len().max(1)).clamp(1, PER_TOPIC);
    let mut list: Vec<&Passage> = Vec::new();
    let mut at: HashMap<&str, Vec<usize>> = HashMap::new();
    let numbers = slots
        .iter()
        .map(|planned| {
            at.entry(planned.slot.topic.id.as_str())
                .or_insert_with(|| {
                    let first = list.len() + 1;
                    list.extend(planned.passages.iter().take(each));
                    (first..=list.len()).collect()
                })
                .clone()
        })
        .collect();
    (list, numbers)
}

struct Pending<'a> {
    planned: &'a Planned,
    rejected: Option<(Reason, Option<Value>)>,
}

fn topic(planned: &Planned) -> TopicRef {
    TopicRef {
        id: planned.slot.topic.id.clone(),
        title: planned.title.clone(),
    }
}

fn dropped(planned: &Planned, reason: Reason) -> Dropped {
    Dropped {
        topic: planned.slot.topic.id.clone(),
        kind: planned.slot.shape.kind,
        reason,
    }
}

/// A second call, given only the item, its cited passages and the slot's topic. `None` when
/// the verifier refuses or its answer stays unreadable: that says nothing about the item.
async fn verdict(
    askers: &mut Askers<'_>,
    item: &Item,
    title: &str,
    passages: &[&Passage],
) -> Result<Option<Verdict>, Stop> {
    let message = verify::message(&Boundary::new(), item, title, passages);
    let parse = |answer: &str| verify::parse(item, answer);
    match askers
        .reader
        .ask_with_format(message, &mut askers.reading, parse)
        .await
    {
        Ok(found) => Ok(Some(found)),
        Err(stop) if unusable(&stop) => Ok(None),
        Err(stop) => Err(stop),
    }
}

pub(super) async fn run(
    askers: &mut Askers<'_>,
    prepared: &Prepared,
    slots: &[Planned],
) -> Outcome {
    let mut out = Outcome::default();
    let mut pending: Vec<Pending> = slots
        .iter()
        .map(|planned| Pending {
            planned,
            rejected: None,
        })
        .collect();
    for _ in 0..=MAX_FIXES {
        if pending.is_empty() {
            break;
        }
        let asked: Vec<&Planned> = pending.iter().map(|p| p.planned).collect();
        let (passages, numbers) = gather(&asked);
        let orders: Vec<Order> = pending
            .iter()
            .zip(&numbers)
            .map(|(p, passages)| Order {
                slot: &p.planned.slot,
                title: &p.planned.title,
                passages: passages.clone(),
                rejected: p.rejected.as_ref(),
            })
            .collect();
        let message = draft::message(
            &Boundary::new(),
            prepared.target.subject,
            prepared.terms.lang,
            &prepared.student,
            &passages,
            &orders,
        );
        let answer = match askers
            .writer
            .ask_with_format(message, &mut askers.writing, draft::parse)
            .await
        {
            Ok(answer) => answer,
            Err(stop) if unusable(&stop) => {
                // An earlier reason says more than this answer does.
                for p in &mut pending {
                    p.rejected.get_or_insert((Reason::Unreadable, None));
                }
                // A refusal would only be repeated.
                if refused(&stop) {
                    break;
                }
                continue;
            }
            Err(stop) => {
                out.stopped = Some(stop);
                return out;
            }
        };
        let mut again = Vec::new();
        for (i, (mut p, allowed)) in pending.into_iter().zip(numbers).enumerate() {
            let number = i + 1;
            if answer.unsupported(number) {
                out.uncovered.push(topic(p.planned));
                continue;
            }
            let Some(written) = answer.item(number) else {
                p.rejected = Some((Reason::NotWritten, None));
                again.push(p);
                continue;
            };
            let item = draft::assemble(
                written,
                prepared.target.subject,
                prepared.terms.lang,
                &p.planned.slot,
                &passages,
                &allowed,
            );
            let reason = match item {
                Err(reason) => reason,
                Ok(item) if !prepared.terms.verify => {
                    out.accepted.push(item);
                    continue;
                }
                Ok(mut item) => match verdict(askers, &item, &p.planned.title, &passages).await {
                    Ok(None) => {
                        out.dropped.push(dropped(p.planned, Reason::Unchecked));
                        continue;
                    }
                    Ok(Some(found)) if !found.on_topic => Reason::OffTopic,
                    Ok(Some(found)) if verify::agrees(&item, &found.answers) => {
                        item.verified = true;
                        out.accepted.push(item);
                        continue;
                    }
                    Ok(Some(_)) => Reason::Disagreed,
                    Err(stop) => {
                        out.stopped = Some(stop);
                        return out;
                    }
                },
            };
            p.rejected = Some((reason, Some(written.clone())));
            again.push(p);
        }
        pending = again;
    }
    for p in pending {
        let reason = p.rejected.map_or(Reason::NotWritten, |r| r.0);
        if reason == Reason::OffTopic {
            out.uncovered.push(topic(p.planned));
        }
        out.dropped.push(dropped(p.planned, reason));
    }
    out
}
