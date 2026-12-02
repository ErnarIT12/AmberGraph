use super::*;
use std::io::Read;

// Imports accept 50 MiB of source text; allow room for the generated YAML header.
pub(super) const MAX_NOTE_BYTES: u64 = 51 * 1024 * 1024;

#[derive(Debug, PartialEq, Serialize)]
pub struct Skipped {
    pub path: String,
    pub error: Error,
}

pub(super) fn relative(vault: &Path, path: &Path) -> String {
    path.strip_prefix(vault)
        .unwrap_or(path)
        .to_string_lossy()
        .into_owned()
}

#[derive(Default)]
pub(super) struct Scan {
    pub files: Vec<PathBuf>,
    pub skipped: Vec<Skipped>,
}

impl Scan {
    pub fn skip(&mut self, vault: &Path, path: &Path, error: Error) {
        self.skipped.push(Skipped {
            path: relative(vault, path),
            error,
        });
    }
}

pub(super) fn markdown(vault: &Path) -> Scan {
    let mut result = Scan::default();
    let mut dirs = vec![vault.to_owned()];
    while let Some(dir) = dirs.pop() {
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(e) => {
                result.skip(vault, &dir, e.into());
                continue;
            }
        };
        for entry in entries {
            let entry = match entry {
                Ok(entry) => entry,
                Err(e) => {
                    result.skip(vault, &dir, e.into());
                    continue;
                }
            };
            let path = entry.path();
            let kind = match entry.file_type() {
                Ok(kind) => kind,
                Err(e) => {
                    result.skip(vault, &path, e.into());
                    continue;
                }
            };
            if kind.is_dir() {
                let name = entry.file_name();
                // Concept and notebook files are not documents; nested folders of those names are.
                if name.to_string_lossy().starts_with('.')
                    || name.eq_ignore_ascii_case("node_modules")
                    || (dir == vault
                        && (name.eq_ignore_ascii_case("Concepts")
                            || name.eq_ignore_ascii_case("Notebooks")))
                {
                    continue;
                }
            } else if !kind.is_file()
                || !path
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("md"))
            {
                continue;
            }
            if path.to_str().is_none() {
                result.skip(vault, &path, Error::InvalidPath);
                continue;
            }
            match path.canonicalize() {
                Ok(real) if real == path => {
                    if kind.is_dir() {
                        dirs.push(path);
                    } else {
                        result.files.push(path);
                    }
                }
                Ok(_) => (), // Never follow junctions.
                Err(e) => result.skip(vault, &path, e.into()),
            }
        }
    }
    // Keep the managed original ahead of Finder/Explorer copies with the same ID.
    let sources = vault.join("Sources");
    // Otherwise prefer the oldest file: earliest creation, then modification, then path.
    result.files.sort_by_cached_key(|p| {
        let original = p.parent() == Some(&sources)
            && p.file_stem()
                .and_then(|s| s.to_str())
                .is_some_and(|s| uuid::Uuid::try_parse(s).is_ok());
        let meta = fs::metadata(p).ok();
        let created = meta.as_ref().and_then(|m| m.created().ok());
        let modified = meta.as_ref().and_then(|m| m.modified().ok());
        (
            !original,
            created.is_none(),
            created,
            modified.is_none(),
            modified,
            p.clone(),
        )
    });
    result
}

// Returns the text without a UTF-8 BOM and the BOM length in bytes.
pub(super) fn read_note(path: &Path) -> Result<(String, usize)> {
    let file = File::open(path)?;
    if file.metadata()?.len() > MAX_NOTE_BYTES {
        return Err(Error::TooLarge);
    }
    let mut bytes = Vec::new();
    file.take(MAX_NOTE_BYTES + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_NOTE_BYTES {
        return Err(Error::TooLarge);
    }
    let bom = if bytes.starts_with(b"\xEF\xBB\xBF") {
        3
    } else {
        0
    };
    bytes.drain(..bom);
    Ok((
        String::from_utf8(bytes).map_err(|_| Error::InvalidText)?,
        bom,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reserved_root_folders_ignore_case_and_nested_names_are_allowed() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().canonicalize().unwrap();
        for dir in ["concepts", "NOTEBOOKS", "notes/concepts"] {
            let folder = root.join(dir);
            fs::create_dir_all(&folder).unwrap();
            fs::write(folder.join("sample.md"), "sample").unwrap();
        }
        assert_eq!(
            markdown(&root).files,
            [root.join("notes/concepts/sample.md")]
        );
    }
}
