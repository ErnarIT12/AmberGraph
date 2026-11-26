//! Helpers for Markdown files with YAML frontmatter that live in the vault and are shared by
//! the concept and notebook stores: reading values, atomic writes and safe file names.

use crate::library::Error;
use serde_yaml_ng::Value;
use std::{
    collections::HashSet,
    io::{self, Write},
    path::{Path, PathBuf},
};

const MAX_FILE_TITLE: usize = 100;

pub fn string(value: &Value) -> Option<String> {
    match value {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        Value::Bool(b) => Some(b.to_string()),
        _ => None,
    }
}

/// A list of trimmed, non-empty strings; a single scalar counts as a list of one.
pub fn strings(value: Option<&Value>) -> Vec<String> {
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

pub fn key(name: &str) -> Value {
    Value::String(name.to_owned())
}

/// Splits `---` frontmatter from the body. Accepts LF and CRLF.
pub fn split_frontmatter(text: &str) -> Option<(&str, &str)> {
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

pub fn write_atomic(path: &Path, text: &str) -> Result<(), Error> {
    let dir = path.parent().ok_or(Error::InvalidPath)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(text.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

/// A title as a file name that is safe on every platform and in Obsidian; `fallback` when
/// nothing is left.
pub fn file_name(title: &str, fallback: &str) -> String {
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
        return fallback.into();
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

/// `base`, or `base 2`, `base 3` ... when a name is taken. `taken` holds lower-cased names
/// with the given extension; the result is added to it.
pub fn unique_stem(base: &str, ext: &str, taken: &mut HashSet<String>) -> String {
    let name = |stem: &str| format!("{stem}{ext}").to_lowercase();
    let mut stem = base.to_owned();
    let mut n = 1;
    while taken.contains(&name(&stem)) {
        n += 1;
        stem = format!("{base} {n}");
    }
    taken.insert(name(&stem));
    stem
}

/// A top-level vault folder, resolved. A folder that is a link leading out of the vault is
/// refused. A missing folder is returned as is.
pub fn vault_dir(vault: &Path, name: &str) -> Result<PathBuf, Error> {
    let dir = vault.join(name);
    match dir.canonicalize() {
        Ok(real) if real.starts_with(vault.canonicalize()?) => Ok(real),
        Ok(_) => Err(Error::InvalidPath),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(dir),
        Err(e) => Err(e.into()),
    }
}
