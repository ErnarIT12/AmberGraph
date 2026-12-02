//! Puts a test together from a notebook's bank. Pure: the same bank, history and seed give the
//! same test.
use super::{
    attempt::{kind, tasks, Mode, KINDS},
    bank::BankItem,
    blueprint::{Subject, DIFFICULTY_PERCENT, MINUTES_PER_TASK},
    model::{require, Content, Difficulty, Item, Lang},
    plan::{self, ItemType, Request, MAX_PRACTICE},
    prepare::TopicRef,
    topics::{self, Medium, Topic},
};
use crate::tutor::{Result, TutorError};
use serde::{Deserialize, Serialize};
use std::{
    cmp::Reverse,
    collections::{HashMap, HashSet},
    hash::{DefaultHasher, Hash, Hasher},
};
use uuid::Uuid;

/// What the student asks for, as it comes over IPC.
#[derive(Clone, Debug, Deserialize)]
pub struct TestRequest {
    pub lang: Lang,
    #[serde(default)]
    pub medium: Medium,
    /// Allows items that did not pass blind verification.
    #[serde(default)]
    pub unverified: bool,
    /// Whether the test has a deadline; when absent, only a drill has one.
    pub timed: Option<bool>,
    pub test: Test,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum Test {
    /// The subject's blueprint, as far as the bank goes.
    SubjectDrill,
    /// `count` items of the chosen types in turn, from the chosen topics, or from all.
    TopicPractice {
        types: Vec<ItemType>,
        count: u32,
        #[serde(default)]
        topics: Option<Vec<String>>,
    },
    /// A practice of these bank items, such as the ones missed before.
    Items { ids: Vec<Uuid> },
}

#[derive(Debug, PartialEq, Serialize)]
pub struct TypeCount {
    pub kind: ItemType,
    pub items: u32,
    pub tasks: u32,
    /// Items of this type that were asked for and the bank does not have.
    pub missing: u32,
}

/// What a request would give.
#[derive(Debug, PartialEq, Serialize)]
pub struct Preview {
    pub subject: Subject,
    pub items: u32,
    pub tasks: u32,
    pub maximum: u32,
    /// Chosen items that did not pass blind verification.
    pub unverified: u32,
    /// The time the test would have; absent when untimed.
    pub limit_ms: Option<u64>,
    /// A drill with every task of the blueprint.
    pub full: bool,
    pub types: Vec<TypeCount>,
    /// Official topics asked for that have no usable item.
    pub missing_topics: Vec<TopicRef>,
    /// Asked-for item ids that cannot be used.
    pub missing_ids: Vec<Uuid>,
}

#[derive(Debug)]
pub struct Assembly {
    pub mode: Mode,
    /// In the order of the test: single, context, matching, multiple; shuffled within a type.
    pub items: Vec<Item>,
    pub preview: Preview,
}

/// One item to find: its type and, in a drill, the size of a context block.
#[derive(Clone, Copy)]
struct Want {
    kind: ItemType,
    tasks: Option<u8>,
}

fn official(subject: Subject, medium: Medium) -> Vec<&'static Topic> {
    topics::topic_list(subject, medium)
        .into_iter()
        .flat_map(|list| &list.sections)
        .flat_map(|section| &section.topics)
        .collect()
}

fn difficulties(item: &Item) -> Vec<Difficulty> {
    match &item.content {
        Content::Context { questions, .. } => questions.iter().map(|q| q.difficulty).collect(),
        _ => vec![item.difficulty],
    }
}

/// How far from 50/30/20 the test would be with `item` added to the `have` tasks of A, B, C.
fn imbalance(mut have: [u32; 3], item: &Item) -> u32 {
    for difficulty in difficulties(item) {
        have[difficulty as usize] += 1;
    }
    let total: u32 = have.iter().sum();
    have.iter()
        .zip(DIFFICULTY_PERCENT)
        .map(|(&n, percent)| (n * 100).abs_diff(total * u32::from(percent)))
        .sum()
}

fn shuffled(seed: u64, id: Uuid) -> u64 {
    let mut hasher = DefaultHasher::new();
    (seed, id).hash(&mut hasher);
    hasher.finish()
}

/// Fills the wanted places from `pool`. Items never seen always come first, even when they are
/// all of one difficulty: a new question is worth more than an exact mix. Then come the ones
/// seen longest ago, so that the bank goes round; then, in a drill, the ones that keep the mix
/// closest to 50/30/20; then the topics used least here. Single tasks are many and even out the
/// mix, so among the seen ones theirs comes before their age.
fn pick<'a>(
    pool: &[&'a Item],
    mut wants: Vec<Want>,
    drill: bool,
    seen: &HashMap<Uuid, u64>,
    seed: u64,
) -> Vec<&'a Item> {
    // The scarcest types first and larger blocks before smaller ones, so that the small and
    // plentiful picks that follow can still even out the mix.
    wants.sort_by_key(|w| {
        let scarcity = match w.kind {
            ItemType::Context => 0,
            ItemType::Matching => 1,
            ItemType::Multiple => 2,
            ItemType::Single => 3,
        };
        (scarcity, Reverse(w.tasks))
    });
    let mut taken = HashSet::new();
    let mut used = HashMap::<&str, u32>::new();
    let mut mix = [0; 3];
    let mut out = Vec::new();
    for want in wants {
        let best = pool
            .iter()
            .copied()
            .filter(|item| {
                let tasks = tasks(item);
                kind(item) == want.kind
                    && want.tasks.is_none_or(|n| tasks.len() == usize::from(n))
                    && !taken.contains(&item.id)
                    && tasks.iter().all(|(id, _)| !taken.contains(id))
            })
            .min_by_key(|item| {
                let last = seen.get(&item.id).copied();
                let fit = if drill { imbalance(mix, item) } else { 0 };
                let single = want.kind == ItemType::Single;
                (
                    last.is_some(),
                    last.filter(|_| !single),
                    fit,
                    last,
                    used.get(item.topic.as_str()).copied(),
                    shuffled(seed, item.id),
                )
            });
        if let Some(item) = best {
            taken.insert(item.id);
            taken.extend(tasks(item).into_iter().map(|(id, _)| id));
            *used.entry(&item.topic).or_default() += 1;
            for difficulty in difficulties(item) {
                mix[difficulty as usize] += 1;
            }
            out.push(item);
        }
    }
    out
}

fn distinct<T: Hash + Eq>(values: &[T]) -> bool {
    let mut seen = HashSet::new();
    values.iter().all(|v| seen.insert(v))
}

/// The places a blueprint or practice request has. Only a drill fixes the size of a block.
fn wants(subject: Subject, request: &Request) -> Result<Vec<Want>> {
    let sized = matches!(request, Request::Full);
    Ok(plan::shapes(subject, request)?
        .into_iter()
        .map(|shape| Want {
            kind: shape.kind,
            tasks: (sized && shape.kind == ItemType::Context).then_some(shape.questions),
        })
        .collect())
}

/// The test `request` asks for from `bank`. `seen` holds when each item was last in a finished
/// attempt. `invalid_input` for a type, topic, count or id list the subject cannot have.
pub fn assemble(
    subject: Subject,
    request: &TestRequest,
    bank: &[BankItem],
    seen: &HashMap<Uuid, u64>,
    seed: u64,
) -> Result<Assembly> {
    let list = topics::topic_list(subject, request.medium).ok_or(TutorError::InvalidInput)?;
    let programme = official(subject, request.medium);
    let on_list = |id: &str| programme.iter().any(|t| t.id == id);
    // Some subjects have a second programme, whose topics do not belong in this one; items
    // asked for by id are wanted whichever programme they are from.
    let by_id = matches!(request.test, Test::Items { .. });
    let other = official(
        subject,
        match request.medium {
            Medium::Native => Medium::Second,
            Medium::Second => Medium::Native,
        },
    );
    let mut pool: Vec<&Item> = bank
        .iter()
        .filter(|b| {
            b.subject == subject
                && !b.stale
                && (b.item.verified || request.unverified)
                && b.item.lang == request.lang
                && (by_id || on_list(&b.item.topic) || other.iter().all(|t| t.id != b.item.topic))
        })
        .map(|b| &b.item)
        .collect();

    let drill = matches!(request.test, Test::SubjectDrill);
    let mut scope = programme.clone();
    let mut missing_ids = Vec::new();
    let wanted = match &request.test {
        Test::SubjectDrill => wants(subject, &Request::Full)?,
        Test::TopicPractice {
            types,
            count,
            topics,
        } => {
            let practice = Request::Practice {
                types: types.clone(),
                count: *count,
                topics: topics.clone(),
            };
            let wanted = wants(subject, &practice)?;
            scope = plan::asked_topics(list, &practice)?;
            pool.retain(|item| types.contains(&kind(item)));
            if topics.is_some() {
                pool.retain(|item| scope.iter().any(|t| t.id == item.topic));
            }
            wanted
        }
        Test::Items { ids } => {
            require((1..=MAX_PRACTICE as usize).contains(&ids.len()) && distinct(ids))?;
            scope.clear();
            pool.retain(|item| ids.contains(&item.id));
            missing_ids = ids
                .iter()
                .filter(|&&id| pool.iter().all(|item| item.id != id))
                .copied()
                .collect();
            pool.iter()
                .map(|item| Want {
                    kind: kind(item),
                    tasks: None,
                })
                .collect()
        }
    };
    let missing_topics = scope
        .iter()
        .filter(|t| pool.iter().all(|item| item.topic != t.id))
        .filter_map(|t| {
            Some(TopicRef {
                id: t.id.clone(),
                title: t.title(request.lang.into())?.to_owned(),
            })
        })
        .collect();

    let mut chosen = pick(&pool, wanted.clone(), drill, seen, seed);
    // The order of picking would show the difficulty pattern. `!seed` keeps this shuffle apart
    // from the one that broke ties while picking.
    chosen.sort_by_cached_key(|item| {
        let place = KINDS.iter().position(|&k| k == kind(item));
        (place, shuffled(!seed, item.id))
    });
    let types: Vec<TypeCount> = KINDS
        .into_iter()
        .filter_map(|k| {
            let asked = wanted.iter().filter(|w| w.kind == k).count() as u32;
            let of_type = chosen.iter().filter(|item| kind(item) == k);
            let items = of_type.clone().count() as u32;
            (asked > 0).then(|| TypeCount {
                kind: k,
                items,
                tasks: of_type.map(|item| tasks(item).len() as u32).sum(),
                missing: asked.saturating_sub(items),
            })
        })
        .collect();
    let all: Vec<(Uuid, u8)> = chosen.iter().flat_map(|item| tasks(item)).collect();
    let timed = request.timed.unwrap_or(drill);
    let preview = Preview {
        subject,
        items: chosen.len() as u32,
        tasks: all.len() as u32,
        maximum: all.iter().map(|&(_, points)| u32::from(points)).sum(),
        unverified: chosen.iter().filter(|item| !item.verified).count() as u32,
        limit_ms: timed.then(|| all.len() as u64 * u64::from(MINUTES_PER_TASK) * 60_000),
        full: drill && types.iter().all(|t| t.missing == 0),
        types,
        missing_topics,
        missing_ids,
    };
    Ok(Assembly {
        mode: if drill {
            Mode::SubjectDrill
        } else {
            Mode::TopicPractice
        },
        items: chosen.into_iter().cloned().collect(),
        preview,
    })
}
