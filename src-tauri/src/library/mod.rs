mod index;
mod notes;
mod search;
#[cfg(test)]
mod tests;

use serde::Serialize;
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Component, Path, PathBuf},
};
use tempfile::NamedTempFile;

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Error {
    InvalidPath,
    UnsupportedFormat,
    TooLarge,
    InvalidText,
    InvalidPdf,
    NoText,
    InvalidNote,
    ConflictingId,
    Io,
    Database,
    InvalidQuery,
    Worker,
}
type Result<T> = std::result::Result<T, Error>;
impl From<io::Error> for Error {
    fn from(_: io::Error) -> Self {
        Self::Io
    }
}
impl From<rusqlite::Error> for Error {
    fn from(_: rusqlite::Error) -> Self {
        Self::Database
    }
}

struct Library {
    documents: PathBuf,
    config: PathBuf,
    cache: PathBuf,
}

fn sync_dir(dir: &Path) -> Result<()> {
    #[cfg(unix)]
    File::open(dir)?.sync_all()?;
    #[cfg(not(unix))]
    let _ = dir;
    Ok(())
}

// Flush newly created directory entries as well as the files inside them.
fn ensure_dir(dir: &Path) -> Result<()> {
    if dir.is_dir() {
        return Ok(());
    }
    let parent = dir.parent().ok_or(Error::InvalidPath)?;
    ensure_dir(parent)?;
    match fs::create_dir(dir) {
        Ok(()) => (),
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists && dir.is_dir() => (),
        Err(e) => return Err(e.into()),
    }
    sync_dir(parent)
}

fn validate_path(path: &Path) -> Result<()> {
    if !path.is_absolute() || path.components().any(|c| c == Component::ParentDir) {
        return Err(Error::InvalidPath);
    }
    #[cfg(windows)]
    for c in path.components() {
        use std::path::Prefix;
        match c {
            Component::Prefix(p)
                if !matches!(p.kind(), Prefix::Disk(_) | Prefix::VerbatimDisk(_)) =>
            {
                return Err(Error::InvalidPath)
            }
            Component::Normal(s) if s.to_string_lossy().contains([':', '/', '\\']) => {
                return Err(Error::InvalidPath)
            }
            _ => (),
        }
    }
    Ok(())
}

fn atomic_write(path: &Path, data: &[u8], replace: bool) -> Result<()> {
    let dir = path.parent().ok_or(Error::InvalidPath)?;
    let mut temp = NamedTempFile::new_in(dir)?;
    temp.write_all(data)?;
    temp.as_file().sync_all()?;
    if replace {
        temp.persist(path)
    } else {
        temp.persist_noclobber(path)
    }
    .map_err(|e| e.error)?;
    sync_dir(dir)
}

impl Library {
    fn lock(&self) -> Result<File> {
        ensure_dir(&self.config)?;
        let file = OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(self.config.join("library.lock"))?;
        file.lock()?;
        Ok(file)
    }

    fn vault(&self) -> Result<PathBuf> {
        let path = match fs::read(self.config.join("vault.json")) {
            Ok(data) => serde_json::from_slice(&data).map_err(|_| Error::InvalidPath)?,
            Err(e) if e.kind() == io::ErrorKind::NotFound => {
                let default = self.documents.join("Amber");
                ensure_dir(&default)?;
                default
            }
            Err(e) => return Err(e.into()),
        };
        canonical_vault(&path)
    }

    fn set(&self, path: &Path) -> Result<PathBuf> {
        let path = canonical_vault(path)?;
        let json = serde_json::to_vec(&path).map_err(|_| Error::InvalidPath)?;
        atomic_write(&self.config.join("vault.json"), &json, true)?;
        Ok(path)
    }
}

fn canonical_vault(path: &Path) -> Result<PathBuf> {
    validate_path(path)?;
    let path = path.canonicalize().map_err(|_| Error::InvalidPath)?;
    if path.parent().is_none() || !path.is_dir() || path.to_str().is_none() {
        return Err(Error::InvalidPath);
    }
    Ok(path)
}

async fn blocking<T: Send + 'static>(
    app: tauri::AppHandle,
    op: impl FnOnce(&Library) -> Result<T> + Send + 'static,
) -> Result<T> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        let dirs = app.path();
        let lib = Library {
            documents: dirs.document_dir().map_err(|_| Error::InvalidPath)?,
            config: dirs.app_config_dir().map_err(|_| Error::InvalidPath)?,
            cache: dirs
                .app_local_data_dir()
                .map_err(|_| Error::InvalidPath)?
                .join("index-v1"),
        };
        let _lock = lib.lock()?;
        op(&lib)
    })
    .await
    .map_err(|_| Error::Worker)?
}

#[tauri::command]
pub async fn get_vault(app: tauri::AppHandle) -> Result<PathBuf> {
    blocking(app, Library::vault).await
}
#[tauri::command]
pub async fn set_vault(app: tauri::AppHandle, path: PathBuf) -> Result<PathBuf> {
    blocking(app, move |lib| lib.set(&path)).await
}
#[tauri::command]
pub async fn import_files(
    app: tauri::AppHandle,
    paths: Vec<PathBuf>,
) -> Result<Vec<notes::ImportResult>> {
    blocking(app, move |lib| lib.import(&paths)).await
}
#[tauri::command]
pub async fn list_documents(app: tauri::AppHandle) -> Result<Vec<index::Document>> {
    blocking(app, |lib| index::list(&lib.connection(&lib.vault()?)?)).await
}
#[tauri::command]
pub async fn search(app: tauri::AppHandle, query: String, limit: u32) -> Result<Vec<search::Hit>> {
    blocking(app, move |lib| {
        search::find(&lib.connection(&lib.vault()?)?, &query, limit)
    })
    .await
}
#[tauri::command]
pub async fn rebuild_index(app: tauri::AppHandle) -> Result<()> {
    blocking(app, |lib| lib.rebuild(&lib.vault()?)).await
}
