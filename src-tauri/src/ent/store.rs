//! Bank, open session and completed attempts in a previously resolved notebook directory.
use super::{
    attempt::{Attempt, Mode, Pauses},
    blueprint::Subject,
    model::{require, Item, SCHEMA},
    session::Session,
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
/// The notebook's open test, directly in the ENT folder.
pub(crate) const SESSION: &str = "session.md";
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
    #[serde(default)]
    id: Option<Uuid>,
    #[serde(default)]
    limit_ms: Option<u64>,
    #[serde(default)]
    pauses: Pauses,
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
        id: attempt.id,
        limit_ms: attempt.limit_ms,
        pauses: attempt.pauses,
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

/// Reads the attempt file named `stamp`, which `save_attempt` puts at or just after `started`.
fn read_attempt(path: &Path, stamp: u64) -> Result<Attempt> {
    let (head, items): (AttemptHeader, _) = decode(path)?;
    require(
        stamp
            .checked_sub(head.started)
            .is_some_and(|later| later < STAMP_TRIES),
    )?;
    let attempt = Attempt {
        schema: head.schema,
        subject: head.subject,
        mode: head.mode,
        started: head.started,
        finished: head.finished,
        items,
        id: head.id,
        limit_ms: head.limit_ms,
        pauses: head.pauses,
    };
    require(attempt.totals()? == (head.score, head.maximum))?;
    Ok(attempt)
}

/// Loads the attempt saved under `stamp`, as returned by `save_attempt`.
pub fn load_attempt(notebook: &Path, stamp: u64) -> Result<Attempt> {
    let path = folder(notebook, ATTEMPTS, false)?.join(format!("{stamp}.md"));
    read_attempt(&path, stamp)
}

/// The stamps of the attempt files, newest first.
fn stamps(notebook: &Path) -> Result<Vec<u64>> {
    let dir = folder(notebook, ATTEMPTS, false)?;
    if !dir.try_exists()? {
        return Ok(Vec::new());
    }
    let mut out = Vec::<u64>::new();
    for entry in fs::read_dir(dir)? {
        let name = entry?.file_name();
        let Some(name) = name.to_str() else {
            continue;
        };
        let stamp: Option<u64> = name.split('.').next().and_then(|s| s.parse().ok());
        // Only the name Amber writes: `050.md` is not attempt 50 a second time.
        out.extend(stamp.filter(|stamp| name == format!("{stamp}.md")));
    }
    out.sort_unstable_by(|a, b| b.cmp(a));
    Ok(out)
}

/// Every attempt with its stamp, newest first. Files that are not valid attempts are skipped.
pub fn list_attempts(notebook: &Path) -> Result<Vec<(u64, Attempt)>> {
    Ok(stamps(notebook)?
        .into_iter()
        .filter_map(|stamp| Some((stamp, load_attempt(notebook, stamp).ok()?)))
        .collect())
}

/// The stamp under which the session `id`, started at `started`, was already saved.
pub(super) fn find_attempt(notebook: &Path, id: Uuid, started: u64) -> Result<Option<u64>> {
    Ok(stamps(notebook)?.into_iter().find(|&stamp| {
        stamp >= started
            && stamp - started < STAMP_TRIES
            && load_attempt(notebook, stamp).is_ok_and(|a| a.id == Some(id))
    }))
}

#[derive(Serialize, Deserialize)]
struct SessionHeader {
    schema: u8,
    subject: Subject,
    mode: Mode,
    started: u64,
}

fn session_path(notebook: &Path, create: bool) -> Result<PathBuf> {
    let check = if create {
        ensure_checked_dir
    } else {
        checked_dir
    };
    Ok(check(&checked_dir(notebook)?.join(ROOT))?.join(SESSION))
}

pub(super) fn save_session(notebook: &Path, session: &Session) -> Result<()> {
    session.check()?;
    let header = SessionHeader {
        schema: session.schema,
        subject: session.subject,
        mode: session.mode,
        started: session.started,
    };
    let text = encode(&header, "ENT test in progress", session)?;
    Ok(write_atomic(&session_path(notebook, true)?, &text)?)
}

fn read_session_file(path: &Path) -> Result<Session> {
    let (head, session): (SessionHeader, Session) = decode(path)?;
    require(
        head.schema == session.schema
            && head.subject == session.subject
            && head.mode == session.mode
            && head.started == session.started,
    )?;
    session.check()?;
    Ok(session)
}

/// The open session: `None` without a session file, `Some(Err)` when what is there is not a
/// valid session. A file that cannot be read (locked, no permission) is an error of its own,
/// so that the caller can try again.
pub(super) fn read_session(notebook: &Path) -> Result<Option<Result<Session>>> {
    let path = session_path(notebook, false)?;
    match fs::symlink_metadata(&path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        _ => match read_session_file(&path) {
            Err(e) if e != Error::from(TutorError::InvalidInput) => Err(e),
            read => Ok(Some(read)),
        },
    }
}

/// Removes the session file, whatever is in it.
pub(super) fn remove_session(notebook: &Path) -> Result<()> {
    match fs::remove_file(session_path(notebook, false)?) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

/// On ordinary notebook deletion, remove only recognized Amber records and empty directories.
pub(crate) fn delete_records(notebook: &Path) -> Result<()> {
    // One that cannot be read stays, as any other file that cannot be recognised.
    if read_session_file(&session_path(notebook, false)?).is_ok() {
        remove_session(notebook)?;
    }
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
                stem.parse()
                    .is_ok_and(|stamp| read_attempt(&path, stamp).is_ok())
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
