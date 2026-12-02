//! Bank and completed attempts in a previously resolved notebook directory.
use super::{
    attempt::{Attempt, Mode},
    blueprint::Subject,
    model::{require, Item, SCHEMA},
};
use crate::{
    mdfile::{checked_dir, ensure_checked_dir, split_frontmatter, write_atomic},
    tutor::{Error, Result, TutorError},
};
use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
};
use uuid::Uuid;

pub(crate) const ROOT: &str = "ent";
pub(crate) const BANK: &str = "bank";
pub(crate) const ATTEMPTS: &str = "attempts";
const MAX_BYTES: u64 = 32 * 1024 * 1024;
const OPEN: &str = "```amber-json";
const CLOSE: &str = "```";
/// Attempts that start in the same millisecond take the next free stamp.
const STAMP_TRIES: u64 = 1000;

fn folder(notebook: &Path, sub: &str, create: bool) -> Result<PathBuf> {
    let notebook = checked_dir(notebook)?;
    let check = if create {
        ensure_checked_dir
    } else {
        checked_dir
    };
    let ent = check(&notebook.join(ROOT))?;
    Ok(check(&ent.join(sub))?)
}

fn read_error(e: io::Error) -> Error {
    match e.kind() {
        io::ErrorKind::NotFound => TutorError::NotFound.into(),
        _ => e.into(),
    }
}

/// The JSON inside the last complete `amber-json` block. Same rules as the Studio store:
/// fence lines may have surrounding spaces, but a closing fence with other text does not count.
fn find_json(text: &str) -> Option<&str> {
    let (mut found, mut open, mut offset) = (None, None, 0);
    for line in text.split_inclusive('\n') {
        match open {
            None if line.trim() == OPEN => open = Some(offset + line.len()),
            Some(start) if line.trim() == CLOSE => {
                found = Some(&text[start..offset]);
                open = None;
            }
            _ => {}
        }
        offset += line.len();
    }
    found
}

fn encode(header: &impl Serialize, title: &str, data: &impl Serialize) -> Result<String> {
    let yaml = serde_yaml_ng::to_string(header).map_err(|_| TutorError::InvalidInput)?;
    let json = serde_json::to_string_pretty(data).map_err(|_| TutorError::InvalidInput)?;
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = format!("---\n{yaml}---\n\n{title}\n\n{OPEN}\n{json}\n{CLOSE}\n");
    require(text.len() as u64 <= MAX_BYTES)?;
    Ok(text)
}

fn decode<H: DeserializeOwned, T: DeserializeOwned>(path: &Path) -> Result<(H, T)> {
    let meta = fs::symlink_metadata(path).map_err(read_error)?;
    require(meta.is_file() && meta.len() <= MAX_BYTES)?;
    let bytes = fs::read(path).map_err(read_error)?;
    let text = String::from_utf8(bytes)
        .map_err(|_| TutorError::InvalidInput)?
        .replace("\r\n", "\n");
    let (yaml, body) =
        split_frontmatter(text.trim_start_matches('\u{feff}')).ok_or(TutorError::InvalidInput)?;
    let json = find_json(body).ok_or(TutorError::InvalidInput)?;
    let header = serde_yaml_ng::from_str(yaml).map_err(|_| TutorError::InvalidInput)?;
    let data = serde_json::from_str(json).map_err(|_| TutorError::InvalidInput)?;
    Ok((header, data))
}

fn is_md(path: &Path) -> bool {
    path.extension()
        .is_some_and(|e| e.eq_ignore_ascii_case("md"))
}

#[derive(Serialize, Deserialize)]
struct BankHeader {
    schema: u8,
    id: Uuid,
    subject: Subject,
}

pub fn save_item(notebook: &Path, subject: Subject, item: &Item) -> Result<()> {
    item.validate(subject)?;
    let header = BankHeader {
        schema: SCHEMA,
        id: item.id,
        subject,
    };
    let text = encode(&header, &item.topic, item)?;
    let path = folder(notebook, BANK, true)?.join(format!("{}.md", item.id));
    match fs::symlink_metadata(&path) {
        Ok(_) => {
            read_item(&path, item.id)?;
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => (),
        Err(e) => return Err(e.into()),
    }
    Ok(write_atomic(&path, &text)?)
}

fn read_item(path: &Path, id: Uuid) -> Result<(Subject, Item)> {
    let (head, item): (BankHeader, Item) = decode(path)?;
    require(head.schema == SCHEMA && head.id == id && item.id == id)?;
    item.validate(head.subject)?;
    Ok((head.subject, item))
}

pub fn load_item(notebook: &Path, id: Uuid) -> Result<(Subject, Item)> {
    read_item(&folder(notebook, BANK, false)?.join(format!("{id}.md")), id)
}

/// Removes a bank item, only if its file is a valid Amber item. One already gone is fine.
pub fn delete_item(notebook: &Path, id: Uuid) -> Result<()> {
    let path = folder(notebook, BANK, false)?.join(format!("{id}.md"));
    if !path.try_exists()? {
        return Ok(());
    }
    read_item(&path, id)?;
    Ok(fs::remove_file(path)?)
}

/// Every item in the bank. Files that are not valid Amber items are skipped.
pub fn list_items(notebook: &Path) -> Result<Vec<(Subject, Item)>> {
    let dir = folder(notebook, BANK, false)?;
    if !dir.try_exists()? {
        return Ok(Vec::new());
    }
    let mut out = Vec::new();
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        let id = path.file_stem().and_then(|s| s.to_str());
        if let Some(Ok(id)) = id.map(Uuid::try_parse) {
            if is_md(&path) {
                out.extend(read_item(&path, id));
            }
        }
    }
    Ok(out)
}

#[derive(Serialize, Deserialize)]
struct AttemptHeader {
    schema: u8,
    subject: Subject,
    mode: Mode,
    score: usize,
    maximum: usize,
    started: u64,
    finished: u64,
}

/// Saves a finished attempt and returns the stamp that names its file: `started`, or the next
/// free millisecond when another attempt already took it. Never overwrites a file.
pub fn save_attempt(notebook: &Path, attempt: &Attempt) -> Result<u64> {
    let (score, maximum) = attempt.totals()?;
    let header = AttemptHeader {
        schema: attempt.schema,
        subject: attempt.subject,
        mode: attempt.mode,
        score,
        maximum,
        started: attempt.started,
        finished: attempt.finished,
    };
    let text = encode(&header, &format!("{score} / {maximum}"), &attempt.items)?;
    let dir = folder(notebook, ATTEMPTS, true)?;
    let mut temp = tempfile::NamedTempFile::new_in(&dir)?;
    temp.write_all(text.as_bytes())?;
    temp.as_file().sync_all()?;
    for stamp in attempt.started..attempt.started.saturating_add(STAMP_TRIES) {
        match temp.persist_noclobber(dir.join(format!("{stamp}.md"))) {
            Ok(_) => return Ok(stamp),
            Err(e) if e.error.kind() == io::ErrorKind::AlreadyExists => temp = e.file,
            Err(e) => return Err(e.error.into()),
        }
    }
    Err(io::Error::from(io::ErrorKind::AlreadyExists).into())
}

fn read_attempt(path: &Path) -> Result<Attempt> {
    let (head, items): (AttemptHeader, _) = decode(path)?;
    let attempt = Attempt {
        schema: head.schema,
        subject: head.subject,
        mode: head.mode,
        started: head.started,
        finished: head.finished,
        items,
    };
    require(attempt.totals()? == (head.score, head.maximum))?;
    Ok(attempt)
}

/// Loads the attempt saved under `stamp`, as returned by `save_attempt`.
pub fn load_attempt(notebook: &Path, stamp: u64) -> Result<Attempt> {
    read_attempt(&folder(notebook, ATTEMPTS, false)?.join(format!("{stamp}.md")))
}

/// On ordinary notebook deletion, remove only recognized Amber records and empty directories.
pub(crate) fn delete_records(notebook: &Path) -> Result<()> {
    for sub in [BANK, ATTEMPTS] {
        let dir = folder(notebook, sub, false)?;
        if !dir.try_exists()? {
            continue;
        }
        for entry in fs::read_dir(&dir)? {
            let entry = entry?;
            let path = entry.path();
            if !entry.file_type()?.is_file() || !is_md(&path) {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let owned = if sub == BANK {
                Uuid::try_parse(stem).is_ok_and(|id| read_item(&path, id).is_ok())
            } else {
                stem.parse::<u64>().is_ok() && read_attempt(&path).is_ok()
            };
            if owned {
                fs::remove_file(path)?;
            }
        }
        remove_empty(&dir)?;
    }
    remove_empty(&checked_dir(&notebook.join(ROOT))?)?;
    Ok(())
}

fn remove_empty(dir: &Path) -> io::Result<()> {
    match fs::remove_dir(dir) {
        Err(e)
            if matches!(
                e.kind(),
                io::ErrorKind::NotFound | io::ErrorKind::DirectoryNotEmpty
            ) =>
        {
            Ok(())
        }
        result => result,
    }
}
