//! The notebook store: `<vault>/Notebooks/<title>/notebook.md`, one folder per notebook.
//! Logic lives in plain functions over paths; the Tauri commands only wrap them.

use super::{calendar, Notebook, NotebookPatch, Result, TutorError};
use crate::ent::store::{self as ent_store, ATTEMPTS, BANK, ROOT as ENT, SESSION};
use crate::library::Library;
use crate::mdfile::write_atomic;
use crate::mdfile::{
    checked_dir, ensure_checked_dir, file_name, key, split_frontmatter, string, strings,
    unique_stem,
};
use serde_yaml_ng::{Mapping, Value};
use std::{
    collections::HashSet,
    fs, io,
    path::{Path, PathBuf},
};
use uuid::Uuid;

pub(super) const DIR: &str = "Notebooks";
const FILE: &str = "notebook.md";
pub(super) const CHATS: &str = "chats";
pub(super) const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_TITLE: usize = 200;
const MAX_GOAL: usize = 4000;
const MAX_NOTES: usize = 100_000;
const MAX_SOURCES: usize = 500;
pub(super) const MAX_PREFERENCES: usize = 20;
pub(super) const MAX_PREFERENCE: usize = 300;

/// A notebook file as read from disk.
pub(crate) struct Entry {
    pub notebook: Notebook,
    /// The whole frontmatter, so keys Amber does not know survive a rewrite.
    header: Mapping,
    pub dir: PathBuf,
}

/// `YYYY-MM-DDTHH:MM:SSZ`.
fn is_timestamp(text: &str) -> bool {
    text.len() == 20
        && text.ends_with('Z')
        && text.as_bytes()[10] == b'T'
        && calendar::is_date(&text[..10])
}

fn secs(time: std::time::SystemTime) -> u64 {
    time.duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs())
}

/// When a file was created, or last changed where the system does not say.
fn born_at(file: &Path) -> String {
    let when = fs::symlink_metadata(file)
        .ok()
        .and_then(|m| m.created().or_else(|_| m.modified()).ok())
        .map_or(0, secs);
    calendar::timestamp(when)
}

/// The newest change in the notebook, chats, Studio items, ENT bank, open test or attempt
/// history.
fn updated_at(dir: &Path) -> String {
    let modified = |p: &Path| {
        fs::symlink_metadata(p)
            .ok()
            .and_then(|m| m.modified().ok())
            .map_or(0, secs)
    };
    let mut newest = modified(&dir.join(FILE));
    let mut folders = vec![dir.join(CHATS), dir.join("studio")];
    if let Ok(ent) = checked_dir(&dir.join(ENT)) {
        newest = newest.max(modified(&ent.join(SESSION)));
        folders.extend([ent.join(BANK), ent.join(ATTEMPTS)]);
    }
    for path in folders {
        let Ok(sub) = checked_dir(&path) else {
            continue;
        };
        if let Ok(files) = fs::read_dir(sub) {
            for file in files.flatten() {
                newest = newest.max(modified(&file.path()));
            }
        }
    }
    calendar::timestamp(newest)
}

fn parse(dir: &Path, text: &str) -> Option<Entry> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let (header, body) = split_frontmatter(text)?;
    let Value::Mapping(map) = serde_yaml_ng::from_str::<Value>(header).ok()? else {
        return None;
    };
    let id = Uuid::try_parse(map.get("id").and_then(string)?.trim()).ok()?;
    let title = map.get("title").and_then(string)?.trim().to_owned();
    if title.is_empty() {
        return None;
    }
    let mut sources: Vec<Uuid> = Vec::new();
    for source in strings(map.get("sources")) {
        match Uuid::try_parse(&source) {
            Ok(id) if !sources.contains(&id) => sources.push(id),
            _ => {}
        }
    }
    let mut excluded: Vec<Uuid> = Vec::new();
    for id in strings(map.get("excluded_sources")) {
        match Uuid::try_parse(&id) {
            Ok(id) if sources.contains(&id) && !excluded.contains(&id) => excluded.push(id),
            _ => {}
        }
    }
    Some(Entry {
        notebook: Notebook {
            id,
            title,
            ent_subject: map
                .get("ent_subject")
                .and_then(|v| serde_yaml_ng::from_value(v.clone()).ok()),
            goal: map.get("goal").and_then(string).unwrap_or_default(),
            exam_date: map
                .get("exam_date")
                .and_then(string)
                .map(|d| d.trim().to_owned())
                .filter(|d| calendar::is_date(d)),
            sources,
            excluded_sources: excluded,
            preferences: strings(map.get("preferences")),
            notes: body.replace("\r\n", "\n").trim().to_owned(),
            path: format!("{DIR}/{}", dir.file_name()?.to_str()?),
            created: map
                .get("created")
                .and_then(string)
                .map(|c| c.trim().to_owned())
                .filter(|c| is_timestamp(c))
                .unwrap_or_else(|| born_at(&dir.join(FILE))),
            updated: String::new(),
        },
        header: map,
        dir: dir.to_owned(),
    })
}

fn root_dir(vault: &Path) -> Result<PathBuf> {
    Ok(checked_dir(&vault.canonicalize()?.join(DIR))?)
}

pub(super) fn read_all(vault: &Path) -> Result<Vec<Entry>> {
    let mut dirs = Vec::new();
    match fs::read_dir(root_dir(vault)?) {
        Ok(root) => {
            for entry in root {
                let entry = entry?;
                if entry.file_type()?.is_dir() && checked_dir(&entry.path()).is_ok() {
                    dirs.push(entry.path());
                }
            }
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.into()),
    }
    dirs.sort();
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for dir in dirs {
        let file = dir.join(FILE);
        let Ok(meta) = fs::symlink_metadata(&file) else {
            continue;
        };
        if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
            continue;
        }
        let Ok(text) = String::from_utf8(fs::read(&file)?) else {
            continue;
        };
        if let Some(entry) = parse(&dir, &text) {
            if seen.insert(entry.notebook.id) {
                entries.push(entry);
            }
        }
    }
    Ok(entries)
}

/// All notebooks in the vault, by folder name.
pub fn load_all(vault: &Path) -> Result<Vec<Notebook>> {
    Ok(read_all(vault)?
        .into_iter()
        .map(|mut e| {
            e.notebook.updated = updated_at(&e.dir);
            e.notebook
        })
        .collect())
}

pub(crate) fn find(vault: &Path, id: Uuid) -> Result<Entry> {
    read_all(vault)?
        .into_iter()
        .find(|e| e.notebook.id == id)
        .ok_or_else(|| TutorError::NotFound.into())
}

// ---------------------------------------------------------------- writing

/// The file text: Amber's keys updated inside `header`, everything else untouched.
fn render(mut header: Mapping, nb: &Notebook) -> Result<String> {
    let list = |items: Vec<String>| Value::Sequence(items.into_iter().map(Value::String).collect());
    header.insert(key("id"), Value::String(nb.id.to_string()));
    header.insert(key("title"), Value::String(nb.title.clone()));
    header.insert(key("created"), Value::String(nb.created.clone()));
    header.insert(key("goal"), Value::String(nb.goal.clone()));
    if let Some(subject) = nb.ent_subject {
        header.insert(
            key("ent_subject"),
            serde_yaml_ng::to_value(subject).map_err(|_| crate::library::Error::Io)?,
        );
    } else {
        header.remove("ent_subject");
    }
    header.insert(
        key("exam_date"),
        nb.exam_date.clone().map_or(Value::Null, Value::String),
    );
    header.insert(
        key("sources"),
        list(nb.sources.iter().map(ToString::to_string).collect()),
    );
    header.insert(
        key("excluded_sources"),
        list(
            nb.excluded_sources
                .iter()
                .map(ToString::to_string)
                .collect(),
        ),
    );
    header.insert(key("preferences"), list(nb.preferences.clone()));
    let yaml =
        serde_yaml_ng::to_string(&Value::Mapping(header)).map_err(|_| crate::library::Error::Io)?;
    let mut text = format!("---\n{yaml}---\n");
    if !nb.notes.is_empty() {
        text.push_str(&nb.notes);
        text.push('\n');
    }
    Ok(text)
}

fn invalid<T>() -> Result<T> {
    Err(TutorError::InvalidInput.into())
}

fn one_line(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Trimmed single-line items without repeats (ignoring case), in order.
pub(super) fn dedupe(items: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    items
        .iter()
        .map(|s| one_line(s))
        .filter(|s| !s.is_empty() && seen.insert(s.to_lowercase()))
        .collect()
}

/// Checks the patch and applies it. Nothing changes when it is refused.
fn apply(nb: &mut Notebook, patch: NotebookPatch) -> Result<()> {
    let mut next = nb.clone();
    if let Some(subject) = patch.ent_subject {
        next.ent_subject = subject;
    }
    if let Some(title) = patch.title {
        next.title = one_line(&title);
        if next.title.is_empty() || next.title.chars().count() > MAX_TITLE {
            return invalid();
        }
    }
    if let Some(goal) = patch.goal {
        next.goal = goal.trim().to_owned();
        if next.goal.chars().count() > MAX_GOAL {
            return invalid();
        }
    }
    if let Some(date) = patch.exam_date {
        if date.as_deref().is_some_and(|d| !calendar::is_date(d)) {
            return invalid();
        }
        next.exam_date = date;
    }
    if let Some(sources) = patch.sources {
        if sources.len() > MAX_SOURCES {
            return invalid();
        }
        next.sources.clear();
        for id in sources {
            if !next.sources.contains(&id) {
                next.sources.push(id);
            }
        }
        let kept = next.sources.clone();
        next.excluded_sources.retain(|id| kept.contains(id));
    }
    if let Some(excluded) = patch.excluded_sources {
        let mut unique: Vec<Uuid> = Vec::new();
        for id in excluded {
            if !next.sources.contains(&id) {
                return invalid();
            }
            if !unique.contains(&id) {
                unique.push(id);
            }
        }
        next.excluded_sources = unique;
    }
    if let Some(items) = patch.preferences {
        next.preferences = dedupe(&items);
        let long = next
            .preferences
            .iter()
            .any(|p| p.chars().count() > MAX_PREFERENCE);
        if items.len() > MAX_PREFERENCES || long {
            return invalid();
        }
    }
    if let Some(notes) = patch.notes {
        next.notes = notes.replace("\r\n", "\n").trim().to_owned();
        if next.notes.chars().count() > MAX_NOTES {
            return invalid();
        }
    }
    *nb = next;
    Ok(())
}

/// The sources a request may search: `chosen` (which must belong to the notebook), or the
/// notebook's sources without the excluded ones.
pub(crate) fn active_sources(nb: &Notebook, chosen: Option<&[Uuid]>) -> Result<Vec<Uuid>> {
    match chosen {
        None => Ok(nb
            .sources
            .iter()
            .filter(|id| !nb.excluded_sources.contains(id))
            .copied()
            .collect()),
        Some(ids) if ids.iter().all(|id| nb.sources.contains(id)) => {
            let mut out: Vec<Uuid> = Vec::new();
            for id in ids {
                if !out.contains(id) {
                    out.push(*id);
                }
            }
            Ok(out)
        }
        Some(_) => invalid(),
    }
}

/// Lower-cased names in `root`, except `skip`, for numbering colliding folders.
fn taken_names(root: &Path, skip: Option<&Path>) -> Result<HashSet<String>> {
    let mut taken = HashSet::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        if skip != Some(entry.path().as_path()) {
            taken.insert(entry.file_name().to_string_lossy().to_lowercase());
        }
    }
    Ok(taken)
}

/// Creates an empty notebook; a title that is taken gets a numbered folder.
pub fn create(vault: &Path, title: &str) -> Result<Notebook> {
    let mut nb = Notebook {
        id: Uuid::new_v4(),
        title: String::new(),
        goal: String::new(),
        exam_date: None,
        ent_subject: None,
        sources: vec![],
        excluded_sources: vec![],
        preferences: vec![],
        notes: String::new(),
        path: String::new(),
        created: calendar::timestamp(calendar::now()),
        updated: String::new(),
    };
    apply(
        &mut nb,
        NotebookPatch {
            title: Some(title.to_owned()),
            ..Default::default()
        },
    )?;
    let root = ensure_checked_dir(&vault.canonicalize()?.join(DIR))?;
    let stem = unique_stem(
        &file_name(&nb.title, "Notebook"),
        "",
        &mut taken_names(&root, None)?,
    );
    let dir = root.join(&stem);
    fs::create_dir(&dir)?;
    nb.path = format!("{DIR}/{stem}");
    write_atomic(&dir.join(FILE), &render(Mapping::new(), &nb)?)?;
    nb.updated = updated_at(&dir);
    Ok(nb)
}

/// Applies the patch; a new title renames the folder.
pub fn update(vault: &Path, id: Uuid, patch: NotebookPatch) -> Result<Notebook> {
    let Entry {
        mut notebook,
        header,
        dir,
    } = find(vault, id)?;
    let old_title = notebook.title.clone();
    apply(&mut notebook, patch)?;
    write_atomic(&dir.join(FILE), &render(header, &notebook)?)?;
    notebook.updated = updated_at(&dir);
    if notebook.title != old_title {
        let root = dir.parent().ok_or(crate::library::Error::InvalidPath)?;
        let stem = unique_stem(
            &file_name(&notebook.title, "Notebook"),
            "",
            &mut taken_names(root, Some(&dir))?,
        );
        let current = dir.file_name().map(|n| n.to_string_lossy().to_lowercase());
        if current.is_none_or(|c| c != stem.to_lowercase()) {
            fs::rename(&dir, root.join(&stem))?;
            notebook.path = format!("{DIR}/{stem}");
        }
    }
    Ok(notebook)
}

fn has_markdown(dir: &Path) -> Result<bool> {
    match fs::read_dir(checked_dir(dir)?) {
        Ok(entries) => {
            for entry in entries {
                if entry?
                    .path()
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("md"))
                {
                    return Ok(true);
                }
            }
            Ok(false)
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.into()),
    }
}

/// Deletes a notebook. Chats and Studio items are only deleted with `force`; without it the folder keeps
/// any file that is not Amber's, and goes away only when nothing is left.
pub fn delete(vault: &Path, id: Uuid, force: bool) -> Result<()> {
    let dir = checked_dir(&find(vault, id)?.dir)?;
    if force {
        fs::remove_dir_all(&dir)?;
    } else if has_markdown(&dir.join(CHATS))? || has_markdown(&dir.join("studio"))? {
        return Err(TutorError::HasChats.into());
    } else {
        ent_store::delete_records(&dir)?;
        fs::remove_file(dir.join(FILE))?;
        // Best effort: foreign files in these folders stay.
        let _ = fs::remove_dir(dir.join(CHATS));
        let _ = fs::remove_dir(dir.join("studio"));
        let _ = fs::remove_dir(&dir);
    }
    Ok(())
}

// ---------------------------------------------------------------- commands

pub(super) fn vault_of(lib: &Library) -> Result<PathBuf> {
    Ok(lib.vault_root()?)
}

#[tauri::command]
pub async fn list_notebooks(app: tauri::AppHandle) -> Result<Vec<Notebook>> {
    crate::library::blocking(app, move |lib| Ok(vault_of(lib).and_then(|v| load_all(&v)))).await?
}

#[tauri::command]
pub async fn create_notebook(app: tauri::AppHandle, title: String) -> Result<Notebook> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| create(&v, &title)))
    })
    .await?
}

#[tauri::command]
pub async fn update_notebook(
    app: tauri::AppHandle,
    id: Uuid,
    patch: NotebookPatch,
) -> Result<Notebook> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| update(&v, id, patch)))
    })
    .await?
}

#[tauri::command]
pub async fn delete_notebook(app: tauri::AppHandle, id: Uuid, force: Option<bool>) -> Result<()> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| delete(&v, id, force.unwrap_or(false))))
    })
    .await?
}
