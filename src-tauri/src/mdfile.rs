//! Helpers for Markdown files with YAML frontmatter that live in the vault and are shared by
//! the concept and notebook stores: reading values, atomic writes and safe file names.

use crate::library::Error;
use serde_yaml_ng::Value;
use std::{
    collections::HashSet,
    fs,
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

/// A folder that must be a real directory directly inside `dir`'s canonical parent: never a
/// symlink, junction or other reparse point, also not a broken one. The name may differ in
/// case on a case-insensitive file system. A missing folder is returned as is; an existing
/// one as its real path.
pub fn checked_dir(dir: &Path) -> Result<PathBuf, Error> {
    let meta = match fs::symlink_metadata(dir) {
        Ok(meta) => meta,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(dir.to_owned()),
        Err(e) => return Err(e.into()),
    };
    if !meta.is_dir() || is_link(&meta) {
        return Err(Error::InvalidPath);
    }
    let (Some(parent), Some(name)) = (dir.parent(), dir.file_name()) else {
        return Err(Error::InvalidPath);
    };
    let real = dir.canonicalize()?;
    // Only a case-insensitive file system may report a folder in another case.
    let same_name = real.file_name().is_some_and(|n| {
        n == name
            || (cfg!(any(windows, target_os = "macos"))
                && n.to_string_lossy().to_lowercase() == name.to_string_lossy().to_lowercase())
    });
    if same_name && real.parent() == Some(parent.canonicalize()?.as_path()) {
        Ok(real)
    } else {
        Err(Error::InvalidPath)
    }
}

#[cfg(windows)]
fn is_link(meta: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const REPARSE_POINT: u32 = 0x400;
    meta.file_type().is_symlink() || meta.file_attributes() & REPARSE_POINT != 0
}

#[cfg(not(windows))]
fn is_link(meta: &fs::Metadata) -> bool {
    meta.file_type().is_symlink()
}

/// `checked_dir`, creating the folder (its parent must exist) and checking it again.
pub fn ensure_checked_dir(dir: &Path) -> Result<PathBuf, Error> {
    let checked = checked_dir(dir)?;
    if !checked.try_exists()? {
        match fs::create_dir(&checked) {
            Err(e) if e.kind() != io::ErrorKind::AlreadyExists => return Err(e.into()),
            _ => (),
        }
    }
    checked_dir(dir)
}

/// Points `link` at `target`: a symlink, or a junction on Windows.
#[cfg(test)]
pub(crate) fn link_dir(target: &Path, link: &Path) {
    #[cfg(unix)]
    std::os::unix::fs::symlink(target, link).unwrap();
    #[cfg(windows)]
    assert!(std::process::Command::new("cmd")
        .args(["/d", "/c", "mklink", "/j"])
        .arg(link.to_string_lossy().replace('/', "\\"))
        .arg(target.to_string_lossy().replace('/', "\\"))
        .output()
        .unwrap()
        .status
        .success());
}

#[cfg(test)]
mod dir_tests {
    use super::*;

    #[test]
    fn a_real_folder_is_accepted_in_any_case_and_a_missing_one_is_returned_as_is() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        assert_eq!(
            checked_dir(&root.join("studio")).unwrap(),
            root.join("studio")
        );
        fs::create_dir(root.join("studio")).unwrap();
        assert!(checked_dir(&root.join("studio")).is_ok());
        // On a case-insensitive file system this is the same folder; elsewhere it is missing.
        assert!(checked_dir(&root.join("Studio")).is_ok());
        assert!(ensure_checked_dir(&root.join("Studio")).is_ok());
        assert!(ensure_checked_dir(&root.join("Chats")).unwrap().is_dir());
    }

    #[test]
    fn links_files_and_broken_links_are_refused() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        fs::create_dir(root.join("elsewhere")).unwrap();
        link_dir(&root.join("elsewhere"), &root.join("linked"));
        fs::write(root.join("file"), "x").unwrap();
        for name in ["linked", "file"] {
            assert_eq!(
                checked_dir(&root.join(name)),
                Err(Error::InvalidPath),
                "{name}"
            );
            assert_eq!(
                ensure_checked_dir(&root.join(name)),
                Err(Error::InvalidPath)
            );
        }
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(root.join("gone"), root.join("broken")).unwrap();
            assert_eq!(checked_dir(&root.join("broken")), Err(Error::InvalidPath));
        }
    }
}
