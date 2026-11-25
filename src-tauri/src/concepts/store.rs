//! The concept store: Markdown files in `<vault>/Concepts`, one per concept.
//! Logic lives in plain functions over paths; the Tauri commands only wrap them.

use super::{title_key, AcceptedConcept, Anchor, Concept, ConceptError, ConceptMark, Result};
use crate::library::Library;
use serde_yaml_ng::{Mapping, Value};
use std::{
    collections::{HashMap, HashSet},
    fs, io,
    io::Write,
    path::{Path, PathBuf},
};
use uuid::Uuid;

const DIR: &str = "Concepts";
const MAX_FILE_BYTES: u64 = 1024 * 1024;
const MAX_TITLE: usize = 200;
const MAX_DEFINITION: usize = 4000;
const MAX_FILE_TITLE: usize = 100;
const MAX_QUOTE: usize = 2000;
const MAX_REQUIRES: usize = 20;
const MAX_REQUIRE: usize = 200;
const MAX_BATCH: usize = 500;

/// A concept file as read from disk.
struct Entry {
    concept: Concept,
    /// The whole frontmatter, so keys Amber does not know survive a rewrite.
    header: Mapping,
    /// `requires` as written, resolved or not.
    links: Vec<String>,
    /// `sources` items that are not valid anchors; written back as they were.
    stray_sources: Vec<Value>,
    file: PathBuf,
    stem: String,
}

// ---------------------------------------------------------------- reading

fn string(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

fn strings(value: Option<&Value>) -> Vec<String> {
    let items = match value {
        Some(Value::Sequence(items)) => items.iter().filter_map(string).collect(),
        Some(value) => string(value).into_iter().collect(),
        None => vec![],
    };
    items
        .into_iter()
        .map(|s| s.trim().to_owned())
        .filter(|s| !s.is_empty())
        .collect()
}

/// A link as one string. Obsidian writes an unquoted `[[X]]` list item, which YAML reads as
/// nested lists; that becomes `[[X]]` again.
fn link(value: &Value) -> Option<String> {
    let text = match value {
        Value::Sequence(items) if items.len() == 1 => link(&items[0])?,
        other => string(other)?,
    };
    let text = text.trim();
    match value {
        Value::Sequence(_) if !text.starts_with("[[") => Some(format!("[[{text}]]")),
        _ => Some(text.to_owned()),
    }
    .filter(|s| !s.is_empty())
}

fn links(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Sequence(items)) => items.iter().filter_map(link).collect(),
        Some(value) => link(value).into_iter().collect(),
        None => vec![],
    }
}

/// Splits `---` frontmatter from the body. Accepts LF and CRLF.
fn split_frontmatter(text: &str) -> Option<(&str, &str)> {
    let rest = text.strip_prefix("---")?;
    let rest = rest
        .strip_prefix("\r\n")
        .or_else(|| rest.strip_prefix('\n'))?;
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return Some((&rest[..offset], &rest[offset + line.len()..]));
        }
        offset += line.len();
    }
    None
}

fn parse(path: &Path, text: &str) -> Option<Entry> {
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
    let (mut sources, mut stray_sources) = (vec![], vec![]);
    if let Some(Value::Sequence(items)) = map.get("sources") {
        for item in items {
            match serde_yaml_ng::from_value::<Anchor>(item.clone()) {
                Ok(anchor) => sources.push(anchor),
                Err(_) => stray_sources.push(item.clone()),
            }
        }
    }
    let name = path.file_name()?.to_str()?;
    let stem = path.file_stem()?.to_str()?.to_owned();
    Some(Entry {
        concept: Concept {
            id,
            title,
            aliases: strings(map.get("aliases")),
            definition: body.replace("\r\n", "\n").trim().to_owned(),
            requires: vec![],
            sources,
            path: format!("{DIR}/{name}"),
        },
        links: links(map.get("requires")),
        stray_sources,
        header: map,
        file: path.to_owned(),
        stem,
    })
}

/// Name lookups shared by loading and saving: file stem first, then title key.
struct Lookup<T> {
    stems: HashMap<String, T>,
    keys: HashMap<String, T>,
}

fn key_of(title: &str) -> String {
    let key = title_key(title);
    if key.is_empty() {
        title.trim().to_lowercase()
    } else {
        key
    }
}

/// The note a link points to: without brackets, `|alias`, `#heading` and folders.
fn link_target(link: &str) -> &str {
    let link = link.trim();
    let link = link.strip_prefix("[[").unwrap_or(link);
    let link = link.strip_suffix("]]").unwrap_or(link);
    let link = link.split('|').next().unwrap_or("");
    let link = link.split('#').next().unwrap_or("");
    link.rsplit('/').next().unwrap_or("").trim()
}

impl<T: Copy> Lookup<T> {
    fn new(entries: &[Entry], slot: impl Fn(usize) -> T) -> Self {
        let mut lookup = Self {
            stems: HashMap::new(),
            keys: HashMap::new(),
        };
        for (i, e) in entries.iter().enumerate() {
            lookup.stem(&e.stem, slot(i));
        }
        for (i, e) in entries.iter().enumerate() {
            lookup.key(&e.concept.title, slot(i));
        }
        for (i, e) in entries.iter().enumerate() {
            for alias in &e.concept.aliases {
                lookup.key(alias, slot(i));
            }
        }
        lookup
    }

    fn stem(&mut self, stem: &str, value: T) {
        self.stems.entry(stem.to_lowercase()).or_insert(value);
    }

    fn key(&mut self, title: &str, value: T) {
        self.keys.entry(key_of(title)).or_insert(value);
    }

    /// By file title (case-insensitive), then by title key.
    fn name(&self, name: &str) -> Option<T> {
        self.stems
            .get(&name.trim().to_lowercase())
            .or_else(|| self.keys.get(&key_of(name)))
            .copied()
    }

    fn link(&self, link: &str) -> Option<T> {
        self.name(link_target(link))
    }
}

/// The concepts folder, resolved. A folder that is a link leading out of the vault is refused.
/// A missing folder is returned as is.
fn concepts_dir(vault: &Path) -> Result<PathBuf> {
    let dir = vault.join(DIR);
    match dir.canonicalize() {
        Ok(real) if real.starts_with(vault.canonicalize()?) => Ok(real),
        Ok(_) => Err(crate::library::Error::InvalidPath.into()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(dir),
        Err(e) => Err(e.into()),
    }
}

fn read_entries(vault: &Path) -> Result<Vec<Entry>> {
    let mut paths = Vec::new();
    match fs::read_dir(concepts_dir(vault)?) {
        Ok(dir) => {
            for entry in dir {
                let entry = entry?;
                let path = entry.path();
                let is_md = path
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("md"));
                if is_md && entry.file_type()?.is_file() {
                    paths.push(path);
                }
            }
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(vec![]),
        Err(e) => return Err(e.into()),
    }
    paths.sort();
    let mut seen = HashSet::new();
    let mut entries = Vec::new();
    for path in paths {
        if fs::metadata(&path)?.len() > MAX_FILE_BYTES {
            continue;
        }
        let Ok(text) = String::from_utf8(fs::read(&path)?) else {
            continue;
        };
        if let Some(entry) = parse(&path, &text) {
            if seen.insert(entry.concept.id) {
                entries.push(entry);
            }
        }
    }
    let lookup = Lookup::new(&entries, |i| entries[i].concept.id);
    let requires: Vec<Vec<Uuid>> = entries
        .iter()
        .map(|e| {
            let mut ids: Vec<Uuid> = Vec::new();
            for id in e.links.iter().filter_map(|l| lookup.link(l)) {
                if id != e.concept.id && !ids.contains(&id) {
                    ids.push(id);
                }
            }
            ids
        })
        .collect();
    for (entry, ids) in entries.iter_mut().zip(requires) {
        entry.concept.requires = ids;
    }
    Ok(entries)
}

/// All confirmed concepts in the vault.
pub fn load_all(vault: &Path) -> Result<Vec<Concept>> {
    Ok(read_entries(vault)?
        .into_iter()
        .map(|e| e.concept)
        .collect())
}

// ---------------------------------------------------------------- writing

fn file_name(title: &str) -> String {
    const UNSAFE: &[char] = &[
        '/', '\\', ':', '*', '?', '"', '<', '>', '|', '#', '^', '[', ']',
    ];
    let spaced: String = title
        .chars()
        .map(|c| {
            if c.is_control() || UNSAFE.contains(&c) {
                ' '
            } else {
                c
            }
        })
        .collect();
    let collapsed = spaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let cut: String = collapsed.chars().take(MAX_FILE_TITLE).collect();
    // Leading dots would hide the file in Obsidian.
    let name = cut.trim_matches(['.', ' ']);
    if name.is_empty() {
        return "Concept".into();
    }
    // Windows cannot open `CON`, `NUL.x` and the like.
    let (base, rest) = name.split_once('.').unwrap_or((name, ""));
    if is_reserved(base) {
        let dot = if rest.is_empty() { "" } else { "." };
        return format!("{base}_{dot}{rest}");
    }
    name.to_owned()
}

fn is_reserved(base: &str) -> bool {
    let base = base.trim_end().to_ascii_uppercase();
    matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ["COM", "LPT"].iter().any(|p| {
            base.strip_prefix(p)
                .is_some_and(|n| matches!(n.as_bytes(), [b'1'..=b'9']))
        })
}

/// `base`, or `base 2`, `base 3` ... when a file of that name exists (case-insensitive).
fn unique_stem(base: &str, taken: &mut HashSet<String>) -> String {
    let mut stem = base.to_owned();
    let mut n = 1;
    while taken.contains(&format!("{stem}.md").to_lowercase()) {
        n += 1;
        stem = format!("{base} {n}");
    }
    taken.insert(format!("{stem}.md").to_lowercase());
    stem
}

fn key(name: &str) -> Value {
    Value::String(name.to_owned())
}

fn put_list(header: &mut Mapping, name: &str, items: Vec<Value>) {
    if items.is_empty() {
        header.shift_remove(name);
    } else {
        header.insert(key(name), Value::Sequence(items));
    }
}

struct Doc<'a> {
    id: Uuid,
    title: &'a str,
    aliases: &'a [String],
    links: &'a [String],
    sources: &'a [Anchor],
    definition: &'a str,
    /// Unreadable `sources` items, kept after the readable ones.
    stray_sources: &'a [Value],
}

/// The file text: Amber's keys updated inside `header`, everything else untouched.
fn render(mut header: Mapping, doc: &Doc) -> Result<String> {
    let strings = |items: &[String]| items.iter().map(|s| Value::String(s.clone())).collect();
    let sources = doc
        .sources
        .iter()
        .map(serde_yaml_ng::to_value)
        .collect::<std::result::Result<Vec<_>, _>>()
        .map_err(|_| crate::library::Error::Io)?
        .into_iter()
        .chain(doc.stray_sources.iter().cloned())
        .collect();
    header.insert(key("id"), Value::String(doc.id.to_string()));
    header.insert(key("title"), Value::String(doc.title.to_owned()));
    put_list(&mut header, "aliases", strings(doc.aliases));
    put_list(&mut header, "requires", strings(doc.links));
    put_list(&mut header, "sources", sources);
    let yaml =
        serde_yaml_ng::to_string(&Value::Mapping(header)).map_err(|_| crate::library::Error::Io)?;
    let mut text = format!("---\n{yaml}---\n");
    if !doc.definition.is_empty() {
        text.push_str(doc.definition);
        text.push('\n');
    }
    Ok(text)
}

fn write_atomic(path: &Path, text: &str) -> Result<()> {
    let dir = path.parent().ok_or(crate::library::Error::InvalidPath)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(text.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

fn validate(item: &AcceptedConcept) -> Result<()> {
    let title = item.title.trim();
    let ok = !title.is_empty()
        && title.chars().count() <= MAX_TITLE
        && item.definition.trim().chars().count() <= MAX_DEFINITION
        && !item.quote.trim().is_empty()
        && item.quote.chars().count() <= MAX_QUOTE
        && item.requires.len() <= MAX_REQUIRES
        && item
            .requires
            .iter()
            .all(|r| r.chars().count() <= MAX_REQUIRE)
        && item.start < item.end;
    if ok {
        Ok(())
    } else {
        Err(ConceptError::InvalidInput.into())
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Slot {
    Old(usize),
    New(usize),
}

/// Everything the batch says about one concept.
struct Group {
    old: Option<usize>,
    key: String,
    title: String,
    definition: String,
    requires: Vec<String>,
    anchors: Vec<Anchor>,
    id: Uuid,
    stem: String,
    /// The file the concept was read from.
    file: Option<PathBuf>,
}

fn overlaps(a: &Anchor, b: &Anchor) -> bool {
    a.note == b.note && a.start < b.end && b.start < a.end
}

fn group(entries: &[Entry], note: Uuid, note_path: &str, items: &[AcceptedConcept]) -> Vec<Group> {
    let existing = Lookup::new(entries, |i| i);
    let mut groups: Vec<Group> = Vec::new();
    for item in items {
        let title = item.title.trim();
        let key = key_of(title);
        let old = item
            .existing
            .and_then(|id| entries.iter().position(|e| e.concept.id == id))
            .or_else(|| existing.name(title));
        let at = groups.iter().position(|g| match old {
            Some(_) => g.old == old,
            None => g.old.is_none() && g.key == key,
        });
        let at = at.unwrap_or_else(|| {
            groups.push(Group {
                old,
                key,
                title: title.to_owned(),
                definition: String::new(),
                requires: vec![],
                anchors: vec![],
                id: old.map_or_else(Uuid::new_v4, |o| entries[o].concept.id),
                stem: old.map_or_else(String::new, |o| entries[o].stem.clone()),
                file: old.map(|o| entries[o].file.clone()),
            });
            groups.len() - 1
        });
        let g = &mut groups[at];
        if g.definition.is_empty() {
            g.definition = item.definition.trim().to_owned();
        }
        for required in &item.requires {
            if !g.requires.iter().any(|r| key_of(r) == key_of(required)) {
                g.requires.push(required.clone());
            }
        }
        g.anchors.push(Anchor {
            note,
            path: note_path.to_owned(),
            quote: item.quote.clone(),
            start: item.start,
            end: item.end,
        });
    }
    groups
}

/// Creates or merges the accepted concepts of one note and returns them as stored.
pub fn save(
    vault: &Path,
    note: Uuid,
    note_path: &str,
    items: &[AcceptedConcept],
) -> Result<Vec<Concept>> {
    if items.len() > MAX_BATCH {
        return Err(ConceptError::InvalidInput.into());
    }
    items.iter().try_for_each(validate)?;
    if super::extract::is_running(note) {
        return Err(ConceptError::Busy.into());
    }
    if items.is_empty() {
        return Ok(vec![]);
    }
    let entries = read_entries(vault)?;
    let mut groups = group(&entries, note, note_path, items);

    fs::create_dir_all(vault.join(DIR))?;
    let dir = concepts_dir(vault)?;
    let mut taken = HashSet::new();
    for entry in fs::read_dir(&dir)? {
        taken.insert(entry?.file_name().to_string_lossy().to_lowercase());
    }
    for g in groups.iter_mut().filter(|g| g.old.is_none()) {
        g.stem = unique_stem(&file_name(&g.title), &mut taken);
    }

    let mut slots = Lookup::new(&entries, Slot::Old);
    for (i, g) in groups.iter().enumerate() {
        let own = g.old.map_or(Slot::New(i), Slot::Old);
        if g.old.is_none() {
            slots.stem(&g.stem, own);
        }
        slots.key(&g.title, own);
    }

    for (i, g) in groups.iter().enumerate() {
        let own = g.old.map_or(Slot::New(i), Slot::Old);
        let mut needs: Vec<Slot> = Vec::new();
        for slot in g.requires.iter().filter_map(|t| slots.name(t)) {
            if slot != own && !needs.contains(&slot) {
                needs.push(slot);
            }
        }
        let (header, mut title, aliases, mut known, mut links, mut sources, mut def, stray) =
            match g.old {
                Some(o) => {
                    let e = &entries[o];
                    let c = &e.concept;
                    (
                        e.header.clone(),
                        c.title.clone(),
                        c.aliases.clone(),
                        c.requires.clone(),
                        e.links.clone(),
                        c.sources.clone(),
                        c.definition.clone(),
                        e.stray_sources.clone(),
                    )
                }
                None => Default::default(),
            };
        let mut changed = g.old.is_none();
        if g.old.is_none() {
            title = g.title.clone();
        }
        for slot in needs {
            let (id, stem) = match slot {
                Slot::Old(o) => (entries[o].concept.id, &entries[o].stem),
                Slot::New(n) => (groups[n].id, &groups[n].stem),
            };
            if !known.contains(&id) {
                known.push(id);
                links.push(format!("[[{stem}]]"));
                changed = true;
            }
        }
        for anchor in &g.anchors {
            if !sources.iter().any(|s| overlaps(s, anchor)) {
                sources.push(anchor.clone());
                changed = true;
            }
        }
        if def.is_empty() && !g.definition.is_empty() {
            def = g.definition.clone();
            changed = true;
        }
        if changed {
            let doc = Doc {
                id: g.id,
                title: &title,
                aliases: &aliases,
                links: &links,
                sources: &sources,
                definition: &def,
                stray_sources: &stray,
            };
            let path = g
                .file
                .clone()
                .unwrap_or_else(|| dir.join(format!("{}.md", g.stem)));
            write_atomic(&path, &render(header, &doc)?)?;
        }
    }

    let stored = load_all(vault)?;
    Ok(groups
        .iter()
        .filter_map(|g| stored.iter().find(|c| c.id == g.id).cloned())
        .collect())
}

/// Removes the file of a concept.
pub fn delete(vault: &Path, id: Uuid) -> Result<()> {
    let entries = read_entries(vault)?;
    let entry = entries
        .iter()
        .find(|e| e.concept.id == id)
        .ok_or(ConceptError::NotFound)?;
    fs::remove_file(&entry.file)?;
    Ok(())
}

// ---------------------------------------------------------------- marks

/// The passages of `note` that concepts cite, located in the current `text`.
pub fn marks(vault: &Path, note: Uuid, text: &str) -> Result<Vec<ConceptMark>> {
    let units: Vec<u16> = text.encode_utf16().collect();
    let mut marks = Vec::new();
    for concept in load_all(vault)? {
        for anchor in concept.sources.iter().filter(|a| a.note == note) {
            if anchor.quote.is_empty() {
                continue;
            }
            let (start, end) = match locate(text, &units, anchor) {
                Some(range) => range,
                None => continue,
            };
            marks.push(ConceptMark {
                concept_id: concept.id,
                title: concept.title.clone(),
                start,
                end,
            });
        }
    }
    marks.sort_by_key(|m| (m.start, m.end));
    Ok(marks)
}

fn locate(text: &str, units: &[u16], anchor: &Anchor) -> Option<(u32, u32)> {
    let slice = units.get(anchor.start as usize..anchor.end as usize);
    if slice.is_some_and(|s| String::from_utf16(s).is_ok_and(|s| s == anchor.quote)) {
        return Some((anchor.start, anchor.end));
    }
    let byte = text.find(&anchor.quote)?;
    let start = text[..byte].encode_utf16().count();
    let end = start + anchor.quote.encode_utf16().count();
    Some((u32::try_from(start).ok()?, u32::try_from(end).ok()?))
}

// ---------------------------------------------------------------- commands

fn vault_of(lib: &Library) -> Result<PathBuf> {
    Ok(lib.vault_root()?)
}

#[tauri::command]
pub async fn list_concepts(app: tauri::AppHandle) -> Result<Vec<Concept>> {
    crate::library::blocking(app, move |lib| Ok(vault_of(lib).and_then(|v| load_all(&v)))).await?
}

#[tauri::command]
pub async fn concept_marks(app: tauri::AppHandle, document_id: Uuid) -> Result<Vec<ConceptMark>> {
    crate::library::blocking(app, move |lib| {
        Ok((|| {
            let vault = vault_of(lib)?;
            marks(&vault, document_id, &lib.note_text(document_id)?)
        })())
    })
    .await?
}

#[tauri::command]
pub async fn delete_concept(app: tauri::AppHandle, concept_id: Uuid) -> Result<()> {
    crate::library::blocking(app, move |lib| {
        Ok(vault_of(lib).and_then(|v| delete(&v, concept_id)))
    })
    .await?
}

#[tauri::command]
pub async fn save_concepts(
    app: tauri::AppHandle,
    document_id: Uuid,
    concepts: Vec<AcceptedConcept>,
) -> Result<Vec<Concept>> {
    let saved = crate::library::blocking(app.clone(), move |lib| {
        Ok((|| {
            let vault = vault_of(lib)?;
            let path = lib.note_path(document_id)?.ok_or(ConceptError::NotFound)?;
            save(&vault, document_id, &path, &concepts)
        })())
    })
    .await??;
    // The draft is disposable: a leftover one must not turn a saved batch into an error.
    if let Ok(dir) = super::draft::dir(&app) {
        let _ = super::draft::remove(&dir, document_id);
    }
    Ok(saved)
}
