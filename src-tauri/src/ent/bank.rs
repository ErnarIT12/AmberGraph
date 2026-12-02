//! The item bank of a notebook: new items are saved unless they repeat one, and an item whose
//! cited source changed or left the notebook is listed as stale.
use super::{
    blueprint::Subject,
    model::{require, Content, Item},
    store, topics,
};
use crate::library::{self, Library};
use crate::mdfile::split_frontmatter;
use crate::tutor::{notebook, Result};
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::{Path, PathBuf},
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
/// Signs that change what a formula asks.
const OPERATORS: &str = "+-*/=<>≤≥^×·÷";

#[derive(Clone, Debug, Serialize)]
pub struct BankItem {
    pub subject: Subject,
    pub item: Item,
    /// The official topic title in the item's language.
    pub topic_title: Option<String>,
    /// A cited source changed or is no longer in the notebook; the item is not to be used.
    pub stale: bool,
}

/// Where a job's items belong, as it was when the job was prepared.
#[derive(Clone)]
pub struct Target {
    pub vault: PathBuf,
    pub notebook: Uuid,
    pub subject: Subject,
    /// Vectors of the questions embedded so far, by item id, so that each is embedded once.
    vectors: HashMap<Uuid, Vec<f32>>,
}

impl Target {
    pub fn new(vault: PathBuf, notebook: Uuid, subject: Subject) -> Self {
        Target {
            vault,
            notebook,
            subject,
            vectors: HashMap::new(),
        }
    }

    /// The notebook, if the job may still save into it: `vault_changed` after another vault
    /// was chosen, `not_found` once deleted, `invalid_input` once its subject changed.
    fn entry(&self, lib: &Library) -> Result<notebook::Entry> {
        if lib.vault_root()? != self.vault {
            return Err(library::Error::VaultChanged.into());
        }
        let entry = notebook::find(&self.vault, self.notebook)?;
        require(entry.notebook.ent_subject == Some(self.subject))?;
        Ok(entry)
    }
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

/// The question as asked, with its keyed answers: stems such as "Choose the correct
/// statements" say nothing without them. A context block's questions come before its text,
/// which may fill the 512 tokens the model reads.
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
            let asked: Vec<String> = questions
                .iter()
                .map(|q| format!("{}\n{}", q.stem, keyed(&q.options, &[q.correct])))
                .collect();
            format!("{}\n{stimulus}", asked.join("\n"))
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

/// The numbers, operators and LaTeX commands of a question, in order: maths questions that
/// differ only in them read alike to the model and to `normal`, but are different questions.
/// An operator counts inside a formula or next to a digit; elsewhere it is punctuation.
fn signature(text: &str) -> Vec<String> {
    let chars: Vec<char> = text.replace('−', "-").chars().collect();
    let digit = |c: Option<&char>| c.is_some_and(char::is_ascii_digit);
    let (mut out, mut at, mut formula) = (Vec::new(), 0, false);
    while let Some(&c) = chars.get(at) {
        let run =
            |from: usize, of: fn(&char) -> bool| chars[from..].iter().take_while(|c| of(c)).count();
        let length = match c {
            // At least two, so that `\$` is not read as a delimiter.
            '\\' => 1 + run(at + 1, char::is_ascii_alphabetic).max(1),
            '$' => run(at, |&c| c == '$'),
            _ if c.is_ascii_digit() => run(at, char::is_ascii_digit),
            _ => 1,
        };
        formula ^= c == '$';
        let command = c == '\\' && chars.get(at + 1).is_some_and(char::is_ascii_alphabetic);
        let operator = OPERATORS.contains(c)
            && (formula
                || digit(chars[..at].iter().rev().find(|c| !c.is_whitespace()))
                || digit(chars[at + 1..].iter().find(|c| !c.is_whitespace())));
        if c.is_ascii_digit() || command || operator {
            out.push(chars[at..at + length].iter().collect());
        }
        at += length;
    }
    out
}

/// For each of `new`, `None` if it repeats an item in `old` or an earlier one in `new` and is
/// to be left out; otherwise the unverified items it replaces, being verified. Two items repeat
/// when their signatures are equal and so are their words, or their `vectors` are `SIMILAR`.
fn judge(old: &[&Item], new: &[Item], vectors: Option<&[&Vec<f32>]>) -> Vec<Option<Vec<Uuid>>> {
    let all: Vec<&Item> = old.iter().copied().chain(new).collect();
    let texts: Vec<String> = all.iter().map(|item| question(item)).collect();
    let same = |a: usize, b: usize| {
        all[a].lang == all[b].lang
            && signature(&texts[a]) == signature(&texts[b])
            && (normal(&texts[a]) == normal(&texts[b])
                || vectors.is_some_and(|v| {
                    let dot: f32 = v[a].iter().zip(v[b]).map(|(x, y)| x * y).sum();
                    dot >= SIMILAR
                }))
    };
    let mut kept: Vec<usize> = (0..old.len()).collect();
    (old.len()..all.len())
        .map(|i| {
            let matches: Vec<usize> = kept.iter().copied().filter(|&k| same(k, i)).collect();
            if !matches.is_empty() && (!all[i].verified || matches.iter().any(|&k| all[k].verified))
            {
                return None;
            }
            kept.retain(|k| !matches.contains(k));
            kept.push(i);
            Some(matches.iter().map(|&k| all[k].id).collect())
        })
        .collect()
}

/// Saves the items that repeat nothing in the usable (not stale) bank of the target's subject,
/// removing the unverified items that verified ones replace, and returns the ids of the ones
/// left out. `embed` gives `None` when there is no model.
pub(super) fn save_with(
    lib: &Library,
    target: &mut Target,
    items: &[Item],
    embed: impl FnOnce(&[&str]) -> Result<Option<Vec<Vec<f32>>>>,
) -> Result<HashSet<Uuid>> {
    let entry = target.entry(lib)?;
    let bank = read(lib, &entry.notebook.sources, &entry.dir)?;
    let old: Vec<&Item> = bank
        .iter()
        .filter(|b| b.subject == target.subject && !b.stale)
        .map(|b| &b.item)
        .collect();
    let all: Vec<&Item> = old.iter().copied().chain(items).collect();
    let unknown: Vec<&&Item> = all
        .iter()
        .filter(|item| !target.vectors.contains_key(&item.id))
        .collect();
    let texts: Vec<String> = unknown.iter().map(|item| question(item)).collect();
    let refs: Vec<&str> = texts.iter().map(String::as_str).collect();
    if let Some(vectors) = embed(&refs)? {
        target
            .vectors
            .extend(unknown.iter().map(|item| item.id).zip(vectors));
    }
    let vectors: Option<Vec<&Vec<f32>>> = all
        .iter()
        .map(|item| target.vectors.get(&item.id))
        .collect();
    let verdicts = judge(&old, items, vectors.as_deref());
    // Embedding gave the lock back for a while: the notebook may have changed since.
    let dir = target.entry(lib)?.dir;
    let mut skipped = HashSet::new();
    for (item, verdict) in items.iter().zip(verdicts) {
        let Some(replaced) = verdict else {
            skipped.insert(item.id);
            continue;
        };
        // Saved first: a failure between the two steps leaves a repeat, not a loss.
        store::save_item(&dir, target.subject, item)?;
        for id in replaced {
            store::delete_item(&dir, id)?;
        }
    }
    Ok(skipped)
}

/// `save_with` using the local e5 model; while it is not downloaded or cannot run, only repeats
/// in the same words are caught. Call inside `blocking`.
pub(crate) fn save(lib: &Library, target: &mut Target, items: &[Item]) -> Result<HashSet<Uuid>> {
    if items.is_empty() {
        return Ok(HashSet::new());
    }
    save_with(lib, target, items, |texts| {
        // The model runs one tensor per call, so a large bank goes through in pieces.
        let mut vectors = Vec::with_capacity(texts.len());
        for piece in texts.chunks(EMBED_BATCH) {
            match lib.embed_queries(piece)? {
                Some(found) => vectors.extend(found),
                None => return Ok(None),
            }
        }
        Ok(Some(vectors))
    })
}
