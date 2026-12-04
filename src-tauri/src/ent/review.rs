//! Review eligibility is computed from the saved attempt and the current vault under the library lock.
use super::{
    attempt::Attempt,
    bank::{source_hash, topic_title},
    model::{require, Citation, Content, Item},
    results::Results,
    task_title,
};
use crate::{
    concepts::{
        store::{self, TaskCard},
        Anchor,
    },
    library::{BookText, Library},
    mdfile::split_frontmatter,
    tutor::{Result, TutorError},
};
use serde::Serialize;
use std::collections::{BTreeMap, HashMap, HashSet};
use uuid::Uuid;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    CanAdd,
    InReview,
    NoSource,
}

pub type States = BTreeMap<Uuid, ReviewState>;

/// `text` with the line endings of `body`: a source saved again may have changed them.
fn with_endings_of(body: &str, text: &str) -> String {
    let lf = text.replace("\r\n", "\n");
    if body.contains("\r\n") {
        lf.replace('\n', "\r\n")
    } else {
        lf
    }
}

/// Where the cited passage is in `note`, in UTF-16 units. A long passage is saved cut, ending
/// in `…`, while its offsets cover all of it. In an unchanged source the saved place holds, and
/// the passage may occur several times; otherwise the saved words must identify one place.
fn locate(
    note: &str,
    book: &BookText,
    units: &[u16],
    hash: &str,
    cite: &Citation,
) -> Option<(u32, u32)> {
    let s = &cite.passage;
    let cut = s.quote.strip_suffix('…');
    if hash.eq_ignore_ascii_case(&cite.source_sha256)
        && book
            .clean_units(s.start_utf16..s.end_utf16)
            .and_then(|range| units.get(range))
            .is_some_and(|slice| {
                slice.iter().copied().eq(s.quote.encode_utf16())
                    || cut.is_some_and(|head| {
                        slice.starts_with(&head.encode_utf16().collect::<Vec<_>>())
                    })
            })
    {
        return Some((s.start_utf16, s.end_utf16));
    }
    // A title may repeat the passage, so only the body counts. The frontmatter holds no page
    // marker, so the body ends the text without markers as it ends the note.
    let clean = book.text();
    let body = split_frontmatter(clean).map_or(clean, |(_, body)| body);
    let (found, at) = [Some(s.quote.as_str()), cut]
        .into_iter()
        .flatten()
        .flat_map(|quote| [quote.to_owned(), with_endings_of(body, quote)])
        .find_map(|quote| body.find(&quote).map(|at| (quote, at)))?;
    // Advancing by a character also catches overlapping occurrences.
    if body[at + found.chars().next()?.len_utf8()..].contains(&found) {
        return None;
    }
    let start = clean.len() - body.len() + at;
    let raw = book.raw_bytes(start..start + found.len());
    let start = note[..raw.start].encode_utf16().count() as u32;
    Some((start, start + note[raw].encode_utf16().count() as u32))
}

/// Read each cited document once, even when a whole test came from a single book.
fn anchors(lib: &Library, items: &[&Item]) -> Result<HashMap<Uuid, Vec<Anchor>>> {
    let mut docs = HashMap::new();
    for item in items {
        for (index, cite) in item.cites.iter().enumerate() {
            docs.entry(cite.passage.document_id)
                .or_insert_with(Vec::new)
                .push((item.id, index, cite));
        }
    }
    let mut found = HashMap::<Uuid, BTreeMap<usize, Anchor>>::new();
    for (doc, cites) in docs {
        let Some(path) = lib.note_path(doc)? else {
            continue;
        };
        // One unreadable note must not hide the results of a whole test.
        let Ok(note) = lib.note_text(doc) else {
            continue;
        };
        let book = BookText::from_note(&note);
        let units: Vec<_> = book.text().encode_utf16().collect();
        let hash = source_hash(&note);
        for (item, index, cite) in cites {
            if let Some((start, end)) = locate(&note, &book, &units, &hash, cite) {
                found.entry(item).or_default().insert(
                    index,
                    Anchor {
                        note: doc,
                        path: path.clone(),
                        quote: cite.passage.quote.clone(),
                        start,
                        end,
                    },
                );
            }
        }
    }
    Ok(found
        .into_iter()
        .map(|(item, cites)| (item, cites.into_values().collect()))
        .collect())
}

/// One option or row as a paragraph of its own. A line break inside it would read as the next
/// one, or break it apart, so its lines are joined.
fn entry(mark: impl std::fmt::Display, text: &str) -> String {
    // A lone `\r` breaks a line too in the app's Markdown.
    let lines: Vec<_> = text
        .split(['\n', '\r'])
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .collect();
    format!("{mark} {}", lines.join(" "))
}

fn option(index: usize, text: &str) -> String {
    entry(format!("{})", char::from(b'A' + index as u8)), text)
}

/// A row of a matching task. The bold number keeps it out of a Markdown list, which an
/// explanation that starts with its own list would renumber.
fn row(index: usize, text: &str) -> String {
    entry(format!("**{}.**", index + 1), text)
}

/// Paragraphs, so that each stands on its own line in every Markdown reader.
fn paragraphs(lines: impl IntoIterator<Item = String>) -> String {
    lines.into_iter().collect::<Vec<_>>().join("\n\n")
}

/// All the options, and those of the key.
fn choices(options: &[String], correct: &[u8]) -> (String, String) {
    let all = options.iter().enumerate().map(|(i, s)| option(i, s));
    let key = all
        .clone()
        .enumerate()
        .filter(|(i, _)| correct.contains(&(*i as u8)))
        .map(|(_, s)| s);
    (paragraphs(all), paragraphs(key))
}

fn card(item: &Item, id: Uuid, topic: &str, sources: &[Anchor]) -> Result<TaskCard> {
    let (stem, task, key, explanation) = match &item.content {
        Content::Single {
            stem,
            options,
            correct,
        } => {
            let (options, key) = choices(options, &[*correct]);
            (stem, format!("{stem}\n\n{options}"), key, &item.explanation)
        }
        Content::Multiple {
            stem,
            options,
            correct,
        } => {
            let (options, key) = choices(options, correct);
            (stem, format!("{stem}\n\n{options}"), key, &item.explanation)
        }
        Content::Context {
            stimulus,
            questions,
        } => {
            let q = questions
                .iter()
                .find(|q| q.id == id)
                .ok_or(TutorError::InvalidInput)?;
            let (options, key) = choices(&q.options, &[q.correct]);
            (
                &q.stem,
                format!("{stimulus}\n\n{}\n\n{options}", q.stem),
                key,
                &q.explanation,
            )
        }
        Content::Matching {
            stem,
            left,
            right,
            correct,
        } => {
            let rows = left.iter().enumerate().map(|(i, s)| row(i, s));
            let keys = rows
                .clone()
                .zip(correct)
                .map(|(row, &k)| format!("{row} — {}", option(k.into(), &right[usize::from(k)])));
            let (options, _) = choices(right, &[]);
            (
                stem,
                format!("{stem}\n\n{}\n\n{options}", paragraphs(rows)),
                paragraphs(keys),
                &item.explanation,
            )
        }
    };
    Ok(TaskCard {
        id,
        title: task_title::title(stem, topic),
        task,
        definition: format!("{key}\n\n{explanation}"),
        sources: sources.to_vec(),
    })
}

/// With no selection this is a read. Validate the whole selection before preparing any writes.
pub(super) fn review(
    lib: &Library,
    attempt: &Attempt,
    results: &Results,
    selection: Option<&[Uuid]>,
) -> Result<States> {
    let missed: HashSet<_> = results
        .tasks
        .iter()
        .filter(|t| t.points < t.maximum)
        .map(|t| t.task_id)
        .collect();
    let selected: HashSet<_> = selection.unwrap_or_default().iter().copied().collect();
    if let Some(ids) = selection {
        require(!ids.is_empty() && ids.len() == selected.len() && selected.is_subset(&missed))?;
    }
    if missed.is_empty() {
        return Ok(States::new());
    }
    let vault = lib.vault_root()?;
    let concepts = match store::load_all(&vault) {
        // Only reading: a `Concepts/` that cannot be read must not keep the attempt closed.
        Err(_) if selection.is_none() => Vec::new(),
        loaded => loaded?,
    };
    let existing: HashSet<_> = concepts.into_iter().map(|c| c.id).collect();
    let needed: Vec<_> = attempt
        .items
        .iter()
        .filter(|e| {
            e.results
                .iter()
                .any(|r| missed.contains(&r.task_id) && !existing.contains(&r.task_id))
        })
        .map(|e| &e.item)
        .collect();
    let anchors = anchors(lib, &needed)?;
    let mut states = States::new();
    let mut cards = Vec::new();
    for entry in &attempt.items {
        let item = &entry.item;
        for r in entry.results.iter().filter(|r| missed.contains(&r.task_id)) {
            let id = r.task_id;
            let state = if existing.contains(&id) {
                ReviewState::InReview
            } else if let Some(cites) = anchors.get(&item.id) {
                if selected.contains(&id) {
                    let topic = topic_title(attempt.subject, item);
                    cards.push(card(
                        item,
                        id,
                        topic.as_deref().unwrap_or(&item.topic),
                        cites,
                    )?);
                    ReviewState::InReview
                } else {
                    ReviewState::CanAdd
                }
            } else {
                ReviewState::NoSource
            };
            states.insert(id, state);
        }
    }
    store::save_tasks(&vault, &cards)?;
    Ok(states)
}
