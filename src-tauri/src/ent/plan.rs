//! Which items a generation asks for: shapes from the subject's blueprint, spread over the
//! official topics the notebook's sources cover, with difficulty mixed 50/30/20 over the tasks.
use super::{
    blueprint::{Subject, DIFFICULTY_PERCENT},
    model::{require, Difficulty},
    topics::{Topic, TopicList},
};
use crate::tutor::Result;
use serde::{Deserialize, Serialize};

/// Most items one practice request may ask for.
pub const MAX_PRACTICE: u32 = 60;
/// Tasks drafted in one model call; a larger context block goes alone.
const BATCH_TASKS: u8 = 5;
const DIFFICULTIES: [Difficulty; 3] = [Difficulty::A, Difficulty::B, Difficulty::C];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ItemType {
    Single,
    Context,
    Matching,
    Multiple,
}

#[derive(Clone, Debug, PartialEq, Deserialize)]
#[serde(tag = "mode", rename_all = "lowercase")]
pub enum Request {
    /// One test following the subject's blueprint.
    Full,
    /// `count` items, taking the chosen types in turn, on the official topics with the ids in
    /// `topics`, or on all of them.
    Practice {
        types: Vec<ItemType>,
        count: u32,
        #[serde(default)]
        topics: Option<Vec<String>>,
    },
}

/// The form of one item.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Shape {
    pub kind: ItemType,
    /// Questions in a context block; 1 for every other type.
    pub questions: u8,
}

#[derive(Clone, Debug)]
pub struct Slot {
    pub shape: Shape,
    pub topic: &'static Topic,
    /// One per task: each question of a context block has its own.
    pub difficulties: Vec<Difficulty>,
}

impl Slot {
    /// The difficulty of the item as a whole: the middle one of its tasks.
    pub fn difficulty(&self) -> Difficulty {
        let mut sorted = self.difficulties.clone();
        sorted.sort_by_key(|&d| d as u8);
        sorted
            .get(sorted.len() / 2)
            .copied()
            .unwrap_or(Difficulty::A)
    }
}

/// The items a request asks for. `invalid_input` for a type the subject does not have, no
/// type, a repeated type or a count out of range.
pub fn shapes(subject: Subject, request: &Request) -> Result<Vec<Shape>> {
    let blueprint = subject.blueprint();
    let one = |kind| Shape { kind, questions: 1 };
    let block = |questions| Shape {
        kind: ItemType::Context,
        questions,
    };
    let Request::Practice { types, count, .. } = request else {
        let mut out = vec![one(ItemType::Single); blueprint.single.into()];
        out.extend(blueprint.context_blocks.iter().map(|&n| block(n)));
        out.extend(vec![one(ItemType::Matching); blueprint.matching.into()]);
        out.extend(vec![one(ItemType::Multiple); blueprint.multiple.into()]);
        return Ok(out);
    };
    let has = |kind: &ItemType| match kind {
        ItemType::Single => blueprint.single > 0,
        ItemType::Context => !blueprint.context_blocks.is_empty(),
        ItemType::Matching => blueprint.matching > 0,
        ItemType::Multiple => blueprint.multiple > 0,
    };
    require(
        (1..=MAX_PRACTICE).contains(count)
            && !types.is_empty()
            && types
                .iter()
                .enumerate()
                .all(|(i, t)| has(t) && !types[..i].contains(t)),
    )?;
    let mut blocks = blueprint.context_blocks.iter().cycle();
    Ok(types
        .iter()
        .cycle()
        .take(*count as usize)
        .map(|&kind| match kind {
            ItemType::Context => block(blocks.next().copied().unwrap_or(1)),
            _ => one(kind),
        })
        .collect())
}

/// The official topics a request draws on, in the list's order: all of them, or the ones a
/// practice names (`invalid_input` for none, a repeat or an id the list does not have).
pub fn asked_topics(list: &'static TopicList, request: &Request) -> Result<Vec<&'static Topic>> {
    let all = list.sections.iter().flat_map(|s| &s.topics);
    let Request::Practice {
        topics: Some(ids), ..
    } = request
    else {
        return Ok(all.collect());
    };
    let chosen: Vec<_> = all.filter(|t| ids.contains(&t.id)).collect();
    // As many topics found as ids given: every id is known and none is repeated.
    require(!ids.is_empty() && chosen.len() == ids.len())?;
    Ok(chosen)
}

/// `n` difficulties in the 50/30/20 proportion, interleaved so that every run of tasks mixes
/// them.
fn difficulties(n: usize) -> Vec<Difficulty> {
    let percent = DIFFICULTY_PERCENT.map(usize::from);
    let mut target = percent.map(|p| n * p / 100);
    // Largest remainders take the tasks that rounding down left over.
    let mut order = [0, 1, 2];
    order.sort_by_key(|&d| std::cmp::Reverse(n * percent[d] % 100));
    let left = n - target.iter().sum::<usize>();
    for &d in order.iter().take(left) {
        target[d] += 1;
    }
    let mut used = [0usize; 3];
    (1..=n)
        .map(|i| {
            // The difficulty furthest behind its share; the easier one on a tie.
            let d = (0..3)
                .filter(|&d| used[d] < target[d])
                .rev()
                .max_by_key(|&d| (target[d] * i) as isize - (used[d] * n) as isize)
                .unwrap_or(0);
            used[d] += 1;
            DIFFICULTIES[d]
        })
        .collect()
}

/// `size` of the shapes, each type scaled by largest remainder. While there is room for one of
/// every type, none disappears.
fn shorten(shapes: Vec<Shape>, size: usize) -> Vec<Shape> {
    let wanted = shapes.len();
    let mut kinds: Vec<(ItemType, usize)> = Vec::new();
    for shape in &shapes {
        match kinds.iter_mut().find(|k| k.0 == shape.kind) {
            Some(kind) => kind.1 += 1,
            None => kinds.push((shape.kind, 1)),
        }
    }
    let mut keep = vec![usize::from(size >= kinds.len()); kinds.len()];
    while keep.iter().sum::<usize>() < size.min(wanted) {
        // The type furthest below its exact share; the earlier one on a tie.
        let Some(next) = (0..kinds.len())
            .filter(|&k| keep[k] < kinds[k].1)
            .rev()
            .max_by_key(|&k| (kinds[k].1 * size) as isize - (keep[k] * wanted) as isize)
        else {
            break;
        };
        keep[next] += 1;
    }
    shapes
        .into_iter()
        .filter(|shape| {
            let left = kinds.iter().position(|k| k.0 == shape.kind);
            left.is_some_and(|k| {
                let take = keep[k] > 0;
                keep[k] = keep[k].saturating_sub(1);
                take
            })
        })
        .collect()
}

/// Gives every shape a topic and its tasks their difficulties. Topics are taken evenly across
/// `covered`, starting at `offset` so that later runs reach other topics.
///
/// A full test takes at most `ceil(wanted / programme)` items from a topic (`programme` is the
/// number of topics in the official list), so over sources that cover little of the subject it
/// gets shorter instead of repeating that part. History has 12 items and 55 topics, so sources
/// covering 12 of them get the full test, which is fine: holding those 12 topics to their share
/// of the programme instead would leave about three tasks, which is useless.
pub fn plan(
    shapes: Vec<Shape>,
    covered: &[&'static Topic],
    programme: usize,
    request: &Request,
    offset: usize,
) -> Vec<Slot> {
    if covered.is_empty() {
        return Vec::new();
    }
    let shapes = match request {
        Request::Full => {
            let wanted = shapes.len();
            let each = wanted.div_ceil(programme.max(1));
            shorten(shapes, wanted.min(covered.len() * each))
        }
        Request::Practice { .. } => shapes,
    };
    let size = shapes.len();
    let tasks = shapes.iter().map(|s| usize::from(s.questions)).sum();
    let mut dealt = difficulties(tasks).into_iter();
    shapes
        .into_iter()
        .enumerate()
        .map(|(i, shape)| Slot {
            shape,
            topic: covered[(offset + i * covered.len() / size) % covered.len()],
            difficulties: dealt.by_ref().take(shape.questions.into()).collect(),
        })
        .collect()
}

/// Sizes of the consecutive batches the shapes are drafted in.
pub fn batches(shapes: impl IntoIterator<Item = Shape>) -> Vec<usize> {
    let (mut out, mut tasks) = (Vec::new(), 0);
    for shape in shapes {
        match out.last_mut() {
            Some(size) if tasks + shape.questions <= BATCH_TASKS => {
                *size += 1;
                tasks += shape.questions;
            }
            _ => {
                out.push(1);
                tasks = shape.questions;
            }
        }
    }
    out
}
