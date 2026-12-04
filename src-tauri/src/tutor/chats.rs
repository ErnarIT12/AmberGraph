//! Chat files: `<notebook>/chats/<date>-<id>.md`, frontmatter `id`, `created`, `title`, then
//! turns as `## You` / `## Tutor` sections; a tutor turn may end with a `## Sources` list.

use super::notebook::{self, CHATS, MAX_FILE_BYTES};
use super::{calendar, Result, TutorError};
use crate::mdfile::{key, split_frontmatter, string, write_atomic};
use serde::{Deserialize, Serialize};
use serde_yaml_ng::{Mapping, Value};
use std::{
    fs, io,
    path::{Path, PathBuf},
};
use uuid::Uuid;

const MAX_TITLE: usize = 60;
const PREVIEW: usize = 120;

/// A passage a tutor answer cites as `[n]`. Offsets are UTF-16 code units in the full text
/// returned by `read_note`, like search citations.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Source {
    pub n: u32,
    pub document_id: Uuid,
    pub title: String,
    pub quote: String,
    pub start_utf16: u32,
    pub end_utf16: u32,
    /// The pages of a book on which the passage starts and ends; files written before them
    /// have none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub page: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub page_end: Option<u32>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    User,
    Tutor,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Turn {
    pub role: Role,
    pub text: String,
    /// The passages the text cites; only on tutor turns.
    pub sources: Vec<Source>,
}

/// How the tutor answers in a chat.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    /// Teaches: questions, hints, checks.
    #[default]
    Tutor,
    /// Answers directly and concisely, with citations.
    Reference,
}

impl Mode {
    fn name(self) -> &'static str {
        match self {
            Self::Tutor => "tutor",
            Self::Reference => "reference",
        }
    }

    fn read(text: Option<&str>) -> Self {
        match text.map(str::trim) {
            Some("reference") => Self::Reference,
            _ => Self::Tutor,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct ChatSummary {
    /// Eight hex digits.
    pub id: String,
    /// The first message, at most 60 characters.
    pub title: String,
    /// `YYYY-MM-DDTHH:MM:SSZ`.
    pub created: String,
    /// The mode of the latest message; old chats read as `tutor`.
    pub mode: Mode,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Chat {
    #[serde(flatten)]
    pub summary: ChatSummary,
    pub turns: Vec<Turn>,
}

/// A chat file as read from disk.
struct Entry {
    chat: Chat,
    /// The whole frontmatter, so keys Amber does not know survive a rewrite.
    header: Mapping,
    file: PathBuf,
}

// ---------------------------------------------------------------- format

/// A line that would start or end a turn when read back.
fn is_marker(line: &str) -> bool {
    matches!(
        line.trim_end().trim_start_matches('\\'),
        "## You" | "## Tutor" | "## Sources"
    )
}

/// Marker lines inside a message get a backslash, so the file reads back as written.
fn escape(text: &str) -> String {
    let lines: Vec<String> = text
        .lines()
        .map(|l| {
            if is_marker(l) {
                format!("\\{l}")
            } else {
                l.to_owned()
            }
        })
        .collect();
    lines.join("\n")
}

fn unescape(lines: &[&str]) -> String {
    let lines: Vec<&str> = lines
        .iter()
        .map(|&l| {
            if is_marker(l) {
                l.strip_prefix('\\').unwrap_or(l)
            } else {
                l
            }
        })
        .collect();
    lines.join("\n").trim().to_owned()
}

fn source_line(s: &Source) -> String {
    // `>` is escaped so that the quote cannot end the comment.
    let json = serde_json::to_string(s)
        .unwrap_or_default()
        .replace('>', "\\u003e");
    let quote: String = s.quote.split_whitespace().collect::<Vec<_>>().join(" ");
    let quote: String = quote.chars().take(PREVIEW).collect();
    format!(
        "- <!--{json}--> [{}] {}: {quote}",
        s.n,
        s.title.replace('\n', " ")
    )
}

fn parse_source(line: &str) -> Option<Source> {
    let rest = line.trim().strip_prefix("- <!--")?;
    serde_json::from_str(&rest[..rest.find("-->")?]).ok()
}

/// The first message as a title.
fn title_of(text: &str) -> String {
    let one_line = text.split_whitespace().collect::<Vec<_>>().join(" ");
    one_line.chars().take(MAX_TITLE).collect()
}

fn render(mut header: Mapping, chat: &Chat) -> Result<String> {
    let s = &chat.summary;
    header.insert(key("id"), Value::String(s.id.clone()));
    header.insert(key("created"), Value::String(s.created.clone()));
    header.insert(key("title"), Value::String(s.title.clone()));
    header.insert(key("mode"), Value::String(s.mode.name().to_owned()));
    let yaml =
        serde_yaml_ng::to_string(&Value::Mapping(header)).map_err(|_| crate::library::Error::Io)?;
    let mut text = format!("---\n{yaml}---\n");
    for turn in &chat.turns {
        let name = match turn.role {
            Role::User => "You",
            Role::Tutor => "Tutor",
        };
        text.push_str(&format!("\n## {name}\n\n{}\n", escape(&turn.text)));
        if !turn.sources.is_empty() {
            text.push_str("\n## Sources\n\n");
            for source in &turn.sources {
                text.push_str(&source_line(source));
                text.push('\n');
            }
        }
    }
    Ok(text)
}

fn parse_turns(body: &str) -> Vec<Turn> {
    #[derive(Clone, Copy, PartialEq)]
    enum Section {
        Turn(Role),
        Sources,
    }
    fn finish(turns: &mut Vec<Turn>, section: Option<Section>, lines: &mut Vec<&str>) {
        match section {
            Some(Section::Turn(role)) => turns.push(Turn {
                role,
                text: unescape(lines),
                sources: vec![],
            }),
            Some(Section::Sources) => {
                if let Some(turn) = turns.last_mut().filter(|t| t.role == Role::Tutor) {
                    turn.sources = lines.iter().filter_map(|l| parse_source(l)).collect();
                }
            }
            None => {}
        }
        lines.clear();
    }
    let (mut turns, mut lines, mut section) = (Vec::new(), Vec::new(), None);
    for line in body.lines() {
        let next = match line.trim_end() {
            "## You" => Some(Section::Turn(Role::User)),
            "## Tutor" => Some(Section::Turn(Role::Tutor)),
            "## Sources" => Some(Section::Sources),
            _ => None,
        };
        match next {
            Some(next) => {
                finish(&mut turns, section, &mut lines);
                section = Some(next);
            }
            None => lines.push(line),
        }
    }
    finish(&mut turns, section, &mut lines);
    turns
}

fn valid_id(id: &str) -> bool {
    id.len() == 8 && id.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn parse(file: &Path, text: &str) -> Option<Entry> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let (header, body) = split_frontmatter(text)?;
    let Value::Mapping(map) = serde_yaml_ng::from_str::<Value>(header).ok()? else {
        return None;
    };
    let id = map.get("id").and_then(string)?.trim().to_owned();
    if !valid_id(&id) {
        return None;
    }
    Some(Entry {
        chat: Chat {
            summary: ChatSummary {
                id,
                title: map.get("title").and_then(string).unwrap_or_default(),
                created: map.get("created").and_then(string).unwrap_or_default(),
                mode: Mode::read(map.get("mode").and_then(string).as_deref()),
            },
            turns: parse_turns(body),
        },
        header: map,
        file: file.to_owned(),
    })
}

// ---------------------------------------------------------------- reading

/// The chats folder of a notebook; a link out of the notebook is refused.
fn chats_dir(notebook_dir: &Path) -> Result<PathBuf> {
    Ok(crate::mdfile::checked_dir(&notebook_dir.join(CHATS))?)
}

fn read_all(notebook_dir: &Path) -> Result<Vec<Entry>> {
    let mut files = Vec::new();
    match fs::read_dir(chats_dir(notebook_dir)?) {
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
    let mut entries = Vec::new();
    for file in files {
        let meta = fs::symlink_metadata(&file)?;
        if !meta.is_file() || meta.len() > MAX_FILE_BYTES {
            continue;
        }
        let Ok(text) = String::from_utf8(fs::read(&file)?) else {
            continue;
        };
        if let Some(entry) = parse(&file, &text) {
            if !entries
                .iter()
                .any(|e: &Entry| e.chat.summary.id == entry.chat.summary.id)
            {
                entries.push(entry);
            }
        }
    }
    Ok(entries)
}

fn find(notebook_dir: &Path, id: &str) -> Result<Entry> {
    if !valid_id(id) {
        return Err(TutorError::InvalidInput.into());
    }
    read_all(notebook_dir)?
        .into_iter()
        .find(|e| e.chat.summary.id == id)
        .ok_or_else(|| TutorError::NotFound.into())
}

/// Chats of a notebook, newest first.
pub fn list(vault: &Path, notebook: Uuid) -> Result<Vec<ChatSummary>> {
    let dir = notebook::find(vault, notebook)?.dir;
    let mut chats: Vec<ChatSummary> = read_all(&dir)?
        .into_iter()
        .map(|e| e.chat.summary)
        .collect();
    chats.sort_by(|a, b| b.created.cmp(&a.created).then_with(|| a.id.cmp(&b.id)));
    Ok(chats)
}

pub fn load(vault: &Path, notebook: Uuid, id: &str) -> Result<Chat> {
    Ok(find(&notebook::find(vault, notebook)?.dir, id)?.chat)
}

pub fn delete(vault: &Path, notebook: Uuid, id: &str) -> Result<()> {
    fs::remove_file(find(&notebook::find(vault, notebook)?.dir, id)?.file)?;
    Ok(())
}

/// A chat with the notebook it belongs to.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct RecentChat {
    pub notebook_id: Uuid,
    pub notebook_title: String,
    pub chat: ChatSummary,
}

/// The newest chats across all notebooks, newest first; `limit` is 1 to 50.
pub fn list_recent(vault: &Path, limit: u32) -> Result<Vec<RecentChat>> {
    if !(1..=50).contains(&limit) {
        return Err(TutorError::InvalidInput.into());
    }
    let mut recent = Vec::new();
    for entry in notebook::read_all(vault)? {
        // A notebook whose chats cannot be read is skipped, not fatal.
        let Ok(chats) = read_all(&entry.dir) else {
            continue;
        };
        for chat in chats {
            recent.push(RecentChat {
                notebook_id: entry.notebook.id,
                notebook_title: entry.notebook.title.clone(),
                chat: chat.chat.summary,
            });
        }
    }
    recent.sort_by(|a, b| {
        b.chat
            .created
            .cmp(&a.chat.created)
            .then_with(|| a.chat.id.cmp(&b.chat.id))
    });
    recent.truncate(limit as usize);
    Ok(recent)
}

// ---------------------------------------------------------------- writing

/// Adds turns to a chat, or starts one when `id` is `None`, and writes the file atomically.
pub(super) fn append(
    vault: &Path,
    notebook: Uuid,
    id: Option<&str>,
    turns: Vec<Turn>,
    mode: Mode,
) -> Result<ChatSummary> {
    let dir = notebook::find(vault, notebook)?.dir;
    let (mut chat, header, file) = match id {
        Some(id) => {
            let e = find(&dir, id)?;
            (e.chat, e.header, Some(e.file))
        }
        None => {
            let created = calendar::timestamp(calendar::now());
            let id = Uuid::new_v4().simple().to_string()[..8].to_owned();
            let title = turns
                .iter()
                .find(|t| t.role == Role::User)
                .map_or_else(String::new, |t| title_of(&t.text));
            let summary = ChatSummary {
                id,
                title,
                created,
                mode,
            };
            (
                Chat {
                    summary,
                    turns: vec![],
                },
                Mapping::new(),
                None,
            )
        }
    };
    chat.summary.mode = mode;
    chat.turns.extend(turns);
    let text = render(header, &chat)?;
    if text.len() as u64 > MAX_FILE_BYTES {
        return Err(TutorError::InvalidInput.into());
    }
    let file = match file {
        Some(file) => file,
        None => {
            let chats = crate::mdfile::ensure_checked_dir(&dir.join(CHATS))?;
            let s = &chat.summary;
            chats.join(format!("{}-{}.md", calendar::date_of(&s.created), s.id))
        }
    };
    write_atomic(&file, &text)?;
    Ok(chat.summary)
}

// ---------------------------------------------------------------- commands

use super::notebook::vault_of;

#[tauri::command]
pub async fn list_chats(app: tauri::AppHandle, notebook_id: Uuid) -> Result<Vec<ChatSummary>> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| list(&v, notebook_id)))
    })
    .await?
}

#[tauri::command]
pub async fn list_recent_chats(app: tauri::AppHandle, limit: u32) -> Result<Vec<RecentChat>> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| list_recent(&v, limit)))
    })
    .await?
}

#[tauri::command]
pub async fn load_chat(app: tauri::AppHandle, notebook_id: Uuid, chat_id: String) -> Result<Chat> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| load(&v, notebook_id, &chat_id)))
    })
    .await?
}

#[tauri::command]
pub async fn delete_chat(app: tauri::AppHandle, notebook_id: Uuid, chat_id: String) -> Result<()> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| delete(&v, notebook_id, &chat_id)))
    })
    .await?
}
