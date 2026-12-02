//! Studio files: `<notebook>/studio/<kind>-<date>-<id>.md`. Frontmatter `id`, `kind`, `title`,
//! `topic`, `created`, `sources`; then the item as readable Markdown; then a fenced
//! `amber-json` block holding `{"data": ..., "progress": ...}`, which is what the app reads.
//! Text around the block may be edited by hand; progress updates replace only the block.

use super::{Kind, StudioItem, StudioSummary};
use crate::mdfile::{key, split_frontmatter, string, write_atomic};
use crate::tutor::chats::Source;
use crate::tutor::notebook::{self, vault_of, MAX_FILE_BYTES};
use crate::tutor::{calendar, Result, TutorError};
use serde_json::Value;
use serde_yaml_ng::{Mapping, Value as Yaml};
use std::{
    fs, io,
    ops::Range,
    path::{Path, PathBuf},
};
use uuid::Uuid;

const STUDIO: &str = "studio";
const OPEN: &str = "```amber-json";
const CLOSE: &str = "```";
const MAX_PROGRESS: usize = 64 * 1024;

/// A studio file as read from disk.
struct Entry {
    item: StudioItem,
    /// The whole file, without a byte order mark.
    text: String,
    file: PathBuf,
}

fn valid_id(id: &str) -> bool {
    id.len() == 8 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

pub(super) fn new_id() -> String {
    Uuid::new_v4().simple().to_string()[..8].to_owned()
}

// ---------------------------------------------------------------- format

/// Byte range of the last complete `amber-json` block and the JSON inside it.
fn find_block(text: &str) -> Option<(Range<usize>, &str)> {
    let (mut found, mut open, mut offset) = (None, None, 0);
    for l in text.split_inclusive('\n') {
        let end = offset + l.len();
        match open {
            None if l.trim() == OPEN => open = Some((offset, end)),
            Some((start, json)) if l.trim() == CLOSE => {
                found = Some((start..end, &text[json..offset]));
                open = None;
            }
            _ => {}
        }
        offset = end;
    }
    found
}

fn block(item: &StudioItem) -> Result<String> {
    let mut json = serde_json::json!({ "data": item.data });
    if let Some(progress) = &item.progress {
        json["progress"] = progress.clone();
    }
    let json = serde_json::to_string_pretty(&json).map_err(|_| crate::library::Error::Io)?;
    Ok(format!("{OPEN}\n{json}\n{CLOSE}\n"))
}

fn header(item: &StudioItem) -> Result<String> {
    let mut map = Mapping::new();
    let text = |s: &str| Yaml::String(s.to_owned());
    map.insert(key("id"), text(&item.id));
    map.insert(key("kind"), text(item.kind.as_str()));
    map.insert(key("title"), text(&item.title));
    map.insert(key("topic"), item.topic.as_deref().map_or(Yaml::Null, text));
    map.insert(key("created"), text(&item.created));
    map.insert(
        key("sources"),
        serde_yaml_ng::to_value(&item.sources).map_err(|_| crate::library::Error::Io)?,
    );
    serde_yaml_ng::to_string(&Yaml::Mapping(map)).map_err(|_| crate::library::Error::Io.into())
}

fn parse(file: &Path, text: &str) -> Option<Entry> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let (head, _) = split_frontmatter(text)?;
    let Yaml::Mapping(map) = serde_yaml_ng::from_str::<Yaml>(head).ok()? else {
        return None;
    };
    let id = map.get("id").and_then(string)?.trim().to_owned();
    let kind = Kind::of(&map.get("kind").and_then(string)?)?;
    let Value::Object(mut json) = serde_json::from_str(find_block(text)?.1).ok()? else {
        return None;
    };
    let data = json.remove("data").filter(Value::is_object)?;
    // Older files could contain extra app-owned fields. Keep any valid progress for this kind.
    let progress = json.remove("progress").and_then(|mut progress| {
        progress
            .as_object_mut()?
            .retain(|k, _| progress_fields(kind).contains(&k.as_str()));
        valid_progress(kind, &data, &progress).then_some(progress)
    });
    let item = StudioItem {
        kind,
        title: map.get("title").and_then(string).unwrap_or_default(),
        topic: map
            .get("topic")
            .and_then(string)
            .map(|t| t.trim().to_owned())
            .filter(|t| !t.is_empty()),
        created: map.get("created").and_then(string).unwrap_or_default(),
        sources: map
            .get("sources")
            .and_then(|s| serde_yaml_ng::from_value::<Vec<Source>>(s.clone()).ok())
            .unwrap_or_default(),
        data,
        progress,
        id,
    };
    valid_id(&item.id).then(|| Entry {
        item,
        text: text.to_owned(),
        file: file.to_owned(),
    })
}

// ---------------------------------------------------------------- reading

/// The studio folder of a notebook; a link out of the notebook is refused.
fn studio_dir(notebook_dir: &Path) -> Result<PathBuf> {
    Ok(crate::mdfile::checked_dir(&notebook_dir.join(STUDIO))?)
}

fn read_all(notebook_dir: &Path) -> Result<Vec<Entry>> {
    let mut files = Vec::new();
    match fs::read_dir(studio_dir(notebook_dir)?) {
        Ok(dir) => {
            for entry in dir {
                let entry = entry?;
                let path = entry.path();
                let is_md = path
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("md"));
                if is_md && entry.file_type()?.is_file() {
                    files.push(path);
                }
            }
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.into()),
    }
    files.sort();
    let mut entries: Vec<Entry> = Vec::new();
    for file in files {
        let meta = fs::symlink_metadata(&file)?;
        if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
            continue;
        }
        let Ok(text) = String::from_utf8(fs::read(&file)?) else {
            continue;
        };
        if let Some(entry) = parse(&file, &text) {
            if !entries.iter().any(|e| e.item.id == entry.item.id) {
                entries.push(entry);
            }
        }
    }
    Ok(entries)
}

fn find(vault: &Path, notebook: Uuid, id: &str) -> Result<Entry> {
    if !valid_id(id) {
        return Err(TutorError::InvalidInput.into());
    }
    let dir = notebook::find(vault, notebook)?.dir;
    read_all(&dir)?
        .into_iter()
        .find(|e| e.item.id == id)
        .ok_or_else(|| TutorError::NotFound.into())
}

/// Items of a notebook, newest first.
pub fn list(vault: &Path, notebook: Uuid) -> Result<Vec<StudioSummary>> {
    let dir = notebook::find(vault, notebook)?.dir;
    let mut items: Vec<StudioSummary> = read_all(&dir)?
        .into_iter()
        .map(|e| StudioSummary {
            id: e.item.id,
            kind: e.item.kind,
            title: e.item.title,
            created: e.item.created,
        })
        .collect();
    items.sort_by(|a, b| b.created.cmp(&a.created).then_with(|| a.id.cmp(&b.id)));
    Ok(items)
}

pub fn load(vault: &Path, notebook: Uuid, id: &str) -> Result<StudioItem> {
    Ok(find(vault, notebook, id)?.item)
}

pub fn delete(vault: &Path, notebook: Uuid, id: &str) -> Result<()> {
    fs::remove_file(find(vault, notebook, id)?.file)?;
    Ok(())
}

// ---------------------------------------------------------------- writing

/// Writes a new item: `markdown` is the readable part. A clashing id is replaced.
pub(super) fn create(
    vault: &Path,
    notebook: Uuid,
    mut item: StudioItem,
    markdown: &str,
) -> Result<StudioItem> {
    let dir = notebook::find(vault, notebook)?.dir;
    let taken: Vec<String> = read_all(&dir)?.into_iter().map(|e| e.item.id).collect();
    while taken.contains(&item.id) {
        item.id = new_id();
    }
    let text = format!(
        "---\n{}---\n\n{}\n\n{}",
        header(&item)?,
        markdown.trim_end(),
        block(&item)?
    );
    if text.len() as u64 > MAX_FILE_BYTES {
        return Err(TutorError::InvalidInput.into());
    }
    let studio = crate::mdfile::ensure_checked_dir(&dir.join(STUDIO))?;
    let name = format!(
        "{}-{}-{}.md",
        item.kind.as_str(),
        calendar::date_of(&item.created),
        item.id
    );
    write_atomic(&studio.join(name), &text)?;
    Ok(item)
}

fn progress_fields(kind: Kind) -> &'static [&'static str] {
    match kind {
        Kind::Quiz => &["score", "total"],
        Kind::Flashcards => &["kept"],
        Kind::Plan => &["done"],
        Kind::Mindmap | Kind::Theory => &[],
    }
}

/// Look up the plan task addressed by the UI's zero-based "day.task" key.
fn plan_task<'a>(days: &'a [Value], key: &Value) -> Option<&'a Value> {
    let (day, task) = key.as_str()?.split_once('.')?;
    let index = |s: &str| s.parse::<usize>().ok().filter(|n| n.to_string() == s);
    days.get(index(day)?)?
        .get("tasks")?
        .as_array()?
        .get(index(task)?)
}

fn valid_progress(kind: Kind, data: &Value, progress: &Value) -> bool {
    let Some(fields) = progress.as_object() else {
        return false;
    };
    if fields.len() != progress_fields(kind).len() {
        return false;
    }
    match kind {
        Kind::Quiz => {
            matches!((progress["score"].as_u64(), progress["total"].as_u64(), data["questions"].as_array()),
            (Some(score), Some(total), Some(questions)) if score <= total && total == questions.len() as u64)
        }
        Kind::Flashcards => progress["kept"]
            .as_array()
            .zip(data["cards"].as_array())
            .is_some_and(|(kept, cards)| {
                kept.iter()
                    .all(|i| i.as_u64().is_some_and(|n| n < cards.len() as u64))
            }),
        Kind::Plan => progress["done"]
            .as_array()
            .zip(data["days"].as_array())
            .is_some_and(|(done, days)| done.iter().all(|key| plan_task(days, key).is_some())),
        Kind::Mindmap | Kind::Theory => false,
    }
}

/// Replaces only the data block, after checking the size and the fields for this item.
pub fn set_progress(vault: &Path, notebook: Uuid, id: &str, progress: Value) -> Result<()> {
    let small = serde_json::to_string(&progress).is_ok_and(|s| s.len() <= MAX_PROGRESS);
    if !progress.is_object() || !small {
        return Err(TutorError::InvalidInput.into());
    }
    let Entry {
        mut item,
        text,
        file,
    } = find(vault, notebook, id)?;
    if !valid_progress(item.kind, &item.data, &progress) {
        return Err(TutorError::InvalidInput.into());
    }
    item.progress = Some(progress);
    let range = find_block(&text).ok_or(TutorError::NotFound)?.0;
    let text = format!(
        "{}{}{}",
        &text[..range.start],
        block(&item)?,
        &text[range.end..]
    );
    if text.len() as u64 > MAX_FILE_BYTES {
        return Err(TutorError::InvalidInput.into());
    }
    write_atomic(&file, &text)?;
    Ok(())
}

// ---------------------------------------------------------------- commands

#[tauri::command]
pub async fn list_studio(app: tauri::AppHandle, notebook_id: Uuid) -> Result<Vec<StudioSummary>> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| list(&v, notebook_id)))
    })
    .await?
}

#[tauri::command]
pub async fn load_studio_item(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    item_id: String,
) -> Result<StudioItem> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| load(&v, notebook_id, &item_id)))
    })
    .await?
}

#[tauri::command]
pub async fn delete_studio_item(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    item_id: String,
) -> Result<()> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| delete(&v, notebook_id, &item_id)))
    })
    .await?
}

#[tauri::command]
pub async fn update_studio_progress(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    item_id: String,
    progress: Value,
) -> Result<()> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| set_progress(&v, notebook_id, &item_id, progress)))
    })
    .await?
}
