//! Which items a generation asks for: shapes from the subject's blueprint, spread over the
//! official topics the notebook's sources cover, with difficulty mixed 50/30/20.
use super::{
    blueprint::{Subject, DIFFICULTY_PERCENT},
    model::{require, Difficulty},
    topics::Topic,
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
    /// `count` items, taking the chosen types in turn.
    Practice { types: Vec<ItemType>, count: u32 },
}

/// The form of one item.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Shape {
    pub kind: ItemType,
    /// Questions in a context block; 1 for every other type.
    pub questions: u8,
}

#[derive(Clone, Copy, Debug)]
pub struct Slot {
    pub shape: Shape,
    pub topic: &'static Topic,
    pub difficulty: Difficulty,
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
    let Request::Practice { types, count } = request else {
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

/// `n` difficulties in the 50/30/20 proportion, interleaved so that every run of slots mixes
/// them.
fn difficulties(n: usize) -> Vec<Difficulty> {
    let percent = DIFFICULTY_PERCENT.map(usize::from);
    let mut target = percent.map(|p| n * p / 100);
    // Largest remainders take the slots that rounding down left over.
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

/// Gives every shape a topic and a difficulty. Topics are taken evenly across `covered`,
/// starting at `offset` so that later runs reach other topics. A full test takes no more
/// from a topic than its share of the whole programme (`programme` topics): when the sources
/// cover only part of it, the test gets shorter instead of repeating the covered part.
pub fn plan(
    shapes: Vec<Shape>,
    covered: &[&'static Topic],
    programme: usize,
    request: &Request,
    offset: usize,
) -> Vec<Slot> {
    let wanted = shapes.len();
    let size = match request {
        _ if covered.is_empty() => 0,
        Request::Full => wanted.min(covered.len() * wanted.div_ceil(programme.max(1))),
        Request::Practice { .. } => wanted,
    };
    // A shorter test keeps the blueprint's mix of types.
    let kept = (0..size).map(|i| shapes[i * wanted / size]);
    kept.zip(difficulties(size))
        .enumerate()
        .map(|(i, (shape, difficulty))| Slot {
            shape,
            topic: covered[(offset + i * covered.len() / size) % covered.len()],
            difficulty,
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
