//! Extraction drafts: `<app_local_data>/concept-drafts/<note id>.json`.
//! A draft is disposable; an unreadable file counts as no draft.

use super::{Draft, Result};
use std::{
    fs, io,
    io::Write,
    path::{Path, PathBuf},
};
use uuid::Uuid;

pub fn dir(app: &tauri::AppHandle) -> Result<PathBuf> {
    use tauri::Manager;
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|_| crate::library::Error::InvalidPath)?;
    Ok(base.join("concept-drafts"))
}

fn file(dir: &Path, id: Uuid) -> PathBuf {
    dir.join(format!("{id}.json"))
}

pub fn load(dir: &Path, id: Uuid) -> Result<Option<Draft>> {
    match fs::read(file(dir, id)) {
        Ok(data) => Ok(serde_json::from_slice(&data).ok()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.into()),
    }
}

pub fn save(dir: &Path, draft: &Draft) -> Result<()> {
    fs::create_dir_all(dir)?;
    let data = serde_json::to_vec(draft).map_err(|_| crate::library::Error::Io)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(&data)?;
    temp.as_file().sync_all()?;
    temp.persist(file(dir, draft.document_id))
        .map_err(|e| e.error)?;
    Ok(())
}

pub fn remove(dir: &Path, id: Uuid) -> Result<()> {
    match fs::remove_file(file(dir, id)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn draft(id: Uuid) -> Draft {
        Draft {
            document_id: id,
            candidates: vec![],
            skipped: 1,
            parts: 2,
            failed_parts: vec![1],
            finished: false,
            provider: "anthropic".into(),
            model: "claude-opus-5-5".into(),
            created_at: 1,
        }
    }

    #[test]
    fn saves_loads_and_removes() {
        let tmp = tempfile::tempdir().unwrap();
        let dir = tmp.path().join("concept-drafts");
        let id = Uuid::new_v4();
        assert_eq!(load(&dir, id).unwrap(), None);
        save(&dir, &draft(id)).unwrap();
        assert_eq!(load(&dir, id).unwrap(), Some(draft(id)));
        remove(&dir, id).unwrap();
        remove(&dir, id).unwrap();
        assert_eq!(load(&dir, id).unwrap(), None);
    }

    #[test]
    fn unreadable_draft_counts_as_none() {
        let tmp = tempfile::tempdir().unwrap();
        let id = Uuid::new_v4();
        fs::write(file(tmp.path(), id), b"{not json").unwrap();
        assert_eq!(load(tmp.path(), id).unwrap(), None);
    }
}
