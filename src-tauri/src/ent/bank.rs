//! The item bank of a notebook: new items are saved unless they repeat one, and an item whose
//! cited source changed or left the notebook is listed as stale.
use super::{
    blueprint::Subject,
    model::{Content, Item},
    store, topics,
};
use crate::library::Library;
use crate::mdfile::split_frontmatter;
use crate::tutor::{notebook, Result};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};
use uuid::Uuid;

/// Cosine similarity of e5 query vectors from which two stems count as the same question.
/// e5 similarities crowd between 0.7 and 1.0: different questions on one topic commonly score
/// around 0.9, so only near-identical wording may cross the line. Erring high keeps a
/// reworded repeat at worst; erring low would silently throw good items away. Not yet tuned
/// on a corpus of real items.
pub const SIMILAR: f32 = 0.96;
/// Questions embedded in one model call.
const EMBED_BATCH: usize = 16;

#[derive(Clone, Debug, Serialize)]
pub struct BankItem {
    pub subject: Subject,
    pub item: Item,
    /// The official topic title in the item's language.
    pub topic_title: Option<String>,
    /// A cited source changed or is no longer in the notebook; the item is not to be used.
    pub stale: bool,
}

/// SHA-256 of a note without its frontmatter, so that renaming a source does not age items.
pub fn source_hash(note: &str) -> String {
    let body = split_frontmatter(note).map_or(note, |(_, body)| body);
    format!("{:x}", Sha256::digest(body.replace("\r\n", "\n")))
}

fn topic_title(subject: Subject, item: &Item) -> Option<String> {
    let lang = match item.lang {
        super::model::Lang::Ru => topics::Lang::Ru,
        super::model::Lang::Kk => topics::Lang::Kk,
    };
    [topics::Medium::Native, topics::Medium::Second]
        .into_iter()
        .filter_map(|medium| topics::topic_list(subject, medium))
        .flat_map(|list| &list.sections)
        .flat_map(|section| &section.topics)
        .find(|t| t.id == item.topic)
        .and_then(|t| t.title(lang))
        .map(str::to_owned)
}

fn stale(
    lib: &Library,
    sources: &[Uuid],
    item: &Item,
    hashes: &mut HashMap<Uuid, Option<String>>,
) -> bool {
    item.cites.iter().any(|cite| {
        let id = cite.passage.document_id;
        let now = hashes.entry(id).or_insert_with(|| {
            sources
                .contains(&id)
                .then(|| lib.note_text(id).ok())
                .flatten()
                .map(|text| source_hash(&text))
        });
        now.as_ref()
            .is_none_or(|hash| !hash.eq_ignore_ascii_case(&cite.source_sha256))
    })
}

fn read(lib: &Library, sources: &[Uuid], dir: &Path) -> Result<Vec<BankItem>> {
    let mut hashes = HashMap::new();
    let mut out: Vec<BankItem> = store::list_items(dir)?
        .into_iter()
        .map(|(subject, item)| BankItem {
            subject,
            topic_title: topic_title(subject, &item),
            stale: stale(lib, sources, &item, &mut hashes),
            item,
        })
        .collect();
    out.sort_by(|a, b| (&a.item.topic, a.item.id).cmp(&(&b.item.topic, b.item.id)));
    Ok(out)
}

/// The notebook's bank. Call inside `blocking`.
pub(crate) fn list(lib: &Library, notebook_id: Uuid) -> Result<Vec<BankItem>> {
    let entry = notebook::find(&lib.vault_root()?, notebook_id)?;
    read(lib, &entry.notebook.sources, &entry.dir)
}

fn normal(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

/// The question as asked, followed by its keyed answers: stems such as "Choose the correct
/// statements" say nothing without them.
fn question(item: &Item) -> String {
    let keyed = |options: &[String], key: &[u8]| {
        let mut keys: Vec<&str> = key
            .iter()
            .filter_map(|&k| options.get(usize::from(k)).map(String::as_str))
            .collect();
        keys.sort_unstable();
        keys.join("\n")
    };
    match &item.content {
        Content::Single {
            stem,
            options,
            correct,
        } => format!("{stem}\n{}", keyed(options, &[*correct])),
        Content::Context {
            stimulus,
            questions,
        } => {
            let stems: Vec<&str> = questions.iter().map(|q| q.stem.as_str()).collect();
            format!("{stimulus}\n{}", stems.join("\n"))
        }
        Content::Matching {
            stem,
            left,
            right,
            correct,
        } => format!("{stem}\n{}\n{}", left.join("\n"), keyed(right, correct)),
        Content::Multiple {
            stem,
            options,
            correct,
        } => format!("{stem}\n{}", keyed(options, correct)),
    }
}

/// The numbers in a question: maths questions that differ only in them read alike to the
/// model but are different questions.
fn numbers(text: &str) -> Vec<&str> {
    text.split(|c: char| !c.is_ascii_digit())
        .filter(|n| !n.is_empty())
        .collect()
}

/// Which of `new` repeat an item in `old` or an earlier one in `new`: the same words, or, when
/// `embed` gives vectors, a similarity of `SIMILAR` or more with the same numbers.
fn repeats(
    old: &[&Item],
    new: &[Item],
    embed: impl FnOnce(&[&str]) -> Option<Vec<Vec<f32>>>,
) -> Vec<bool> {
    let all: Vec<&Item> = old.iter().copied().chain(new).collect();
    let texts: Vec<String> = all.iter().map(|item| question(item)).collect();
    let refs: Vec<&str> = texts.iter().map(String::as_str).collect();
    let vectors = embed(&refs).filter(|v| v.len() == all.len());
    let same = |a: usize, b: usize| {
        all[a].lang == all[b].lang
            && (normal(&texts[a]) == normal(&texts[b])
                || vectors.as_ref().is_some_and(|v| {
                    let dot: f32 = v[a].iter().zip(&v[b]).map(|(x, y)| x * y).sum();
                    dot >= SIMILAR && numbers(&texts[a]) == numbers(&texts[b])
                }))
    };
    let mut kept: Vec<usize> = (0..old.len()).collect();
    (old.len()..all.len())
        .map(|i| {
            let repeat = kept.iter().any(|&k| same(k, i));
            if !repeat {
                kept.push(i);
            }
            repeat
        })
        .collect()
}

/// Saves the items that repeat nothing in the usable (not stale) bank of their subject, and
/// returns the ids of the ones left out.
pub(super) fn save_with(
    lib: &Library,
    notebook_id: Uuid,
    subject: Subject,
    items: &[Item],
    embed: impl FnOnce(&[&str]) -> Option<Vec<Vec<f32>>>,
) -> Result<HashSet<Uuid>> {
    let vault = lib.vault_root()?;
    let entry = notebook::find(&vault, notebook_id)?;
    let bank = read(lib, &entry.notebook.sources, &entry.dir)?;
    let old: Vec<&Item> = bank
        .iter()
        .filter(|b| b.subject == subject && !b.stale)
        .map(|b| &b.item)
        .collect();
    let repeat = repeats(&old, items, embed);
    // Embedding gave the lock back for a while: the notebook may have been renamed since.
    let dir = notebook::find(&vault, notebook_id)?.dir;
    let mut skipped = HashSet::new();
    for (item, repeat) in items.iter().zip(repeat) {
        if repeat {
            skipped.insert(item.id);
        } else {
            store::save_item(&dir, subject, item)?;
        }
    }
    Ok(skipped)
}

/// `save_with` using the local e5 model when it is downloaded; without it only repeats in the
/// same words are caught. Call inside `blocking`.
pub(crate) fn save(
    lib: &Library,
    notebook_id: Uuid,
    subject: Subject,
    items: &[Item],
) -> Result<HashSet<Uuid>> {
    if items.is_empty() {
        return Ok(HashSet::new());
    }
    save_with(lib, notebook_id, subject, items, |texts| {
        // The model runs one tensor per call, so a large bank goes through in pieces.
        let mut vectors = Vec::with_capacity(texts.len());
        for piece in texts.chunks(EMBED_BATCH) {
            vectors.extend(lib.embed_queries(piece)?);
        }
        Some(vectors)
    })
}
