//! Bank and completed attempts in a previously resolved notebook directory.
use super::{
    attempt::Attempt,
    model::{require, Format, Item},
};
use crate::{
    mdfile::{checked_dir, ensure_checked_dir, split_frontmatter, write_atomic},
    tutor::{Result, TutorError},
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

fn encode(header: &impl Serialize, title: &str, data: &impl Serialize) -> Result<String> {
    let yaml = serde_yaml_ng::to_string(header).map_err(|_| TutorError::InvalidInput)?;
    let json = serde_json::to_string_pretty(data).map_err(|_| TutorError::InvalidInput)?;
    let title = title.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = format!("---\n{yaml}---\n\n{title}\n\n```amber-json\n{json}\n```\n");
    require(text.len() as u64 <= MAX_BYTES)?;
    Ok(text)
}

fn decode<H: DeserializeOwned, T: DeserializeOwned>(path: &Path) -> Result<(H, T)> {
    let meta = fs::symlink_metadata(path)?;
    require(meta.is_file() && meta.len() <= MAX_BYTES)?;
    let text = fs::read_to_string(path)?.replace("\r\n", "\n");
    let (yaml, body) =
        split_frontmatter(text.trim_start_matches('\u{feff}')).ok_or(TutorError::InvalidInput)?;
    let (_, tail) = body
        .rsplit_once("```amber-json\n")
        .ok_or(TutorError::InvalidInput)?;
    let (json, _) = tail.split_once("\n```").ok_or(TutorError::InvalidInput)?;
    let header = serde_yaml_ng::from_str(yaml).map_err(|_| TutorError::InvalidInput)?;
    let data = serde_json::from_str(json).map_err(|_| TutorError::InvalidInput)?;
    Ok((header, data))
}

#[derive(Serialize, Deserialize)]
struct BankHeader {
    id: Uuid,
    #[serde(flatten)]
    format: Format,
}

pub fn save_item(notebook: &Path, format: Format, item: &Item) -> Result<()> {
    item.validate(format)?;
    let header = BankHeader {
        id: item.id,
        format,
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

fn read_item(path: &Path, id: Uuid) -> Result<(Format, Item)> {
    let (head, item): (BankHeader, Item) = decode(path)?;
    require(head.id == id && item.id == id)?;
    item.validate(head.format)?;
    Ok((head.format, item))
}

pub fn load_item(notebook: &Path, id: Uuid) -> Result<(Format, Item)> {
    read_item(&folder(notebook, BANK, false)?.join(format!("{id}.md")), id)
}

#[derive(Serialize, Deserialize)]
struct AttemptHeader {
    #[serde(flatten)]
    format: Format,
    mode: super::attempt::Mode,
    score: usize,
    maximum: usize,
    started: u64,
    finished: u64,
}

pub fn save_attempt(notebook: &Path, attempt: &Attempt) -> Result<()> {
    let (score, maximum) = attempt.totals()?;
    let header = AttemptHeader {
        format: attempt.format,
        mode: attempt.mode,
        score,
        maximum,
        started: attempt.started,
        finished: attempt.finished,
    };
    let text = encode(&header, &format!("{score} / {maximum}"), &attempt.items)?;
    let dir = folder(notebook, ATTEMPTS, true)?;
    // A timestamp collision must never overwrite another completed attempt.
    let mut temp = tempfile::NamedTempFile::new_in(&dir)?;
    temp.write_all(text.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist_noclobber(dir.join(format!("{}.md", attempt.started)))
        .map_err(|e| e.error)?;
    Ok(())
}

fn read_attempt(path: &Path, started: u64) -> Result<Attempt> {
    let (head, items): (AttemptHeader, _) = decode(path)?;
    require(head.started == started)?;
    let attempt = Attempt {
        format: head.format,
        mode: head.mode,
        started,
        finished: head.finished,
        items,
    };
    require(attempt.totals()? == (head.score, head.maximum))?;
    Ok(attempt)
}

pub fn load_attempt(notebook: &Path, started: u64) -> Result<Attempt> {
    read_attempt(
        &folder(notebook, ATTEMPTS, false)?.join(format!("{started}.md")),
        started,
    )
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
            if !entry.file_type()?.is_file() || path.extension().is_none_or(|e| e != "md") {
                continue;
            }
            let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
                continue;
            };
            let owned = if sub == BANK {
                Uuid::try_parse(stem).is_ok_and(|id| read_item(&path, id).is_ok())
            } else {
                stem.parse::<u64>()
                    .is_ok_and(|t| read_attempt(&path, t).is_ok())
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
