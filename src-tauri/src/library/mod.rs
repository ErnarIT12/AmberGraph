mod cleanup;
mod code;
mod docx;
mod embed;
mod epub;
pub mod formats;
mod html;
pub(crate) mod hybrid;
#[cfg(test)]
mod import_tests;
mod index;
pub(crate) use index::BookText;
mod kazakh;
mod model;
mod notes;
mod office;
mod opendoc;
#[cfg(test)]
mod pages_tests;
mod pptx;
#[cfg(test)]
mod rag_eval;
mod rtf;
mod scan;
mod search;
pub mod semantic;
mod table;
#[cfg(test)]
pub(crate) mod tests;
pub mod textbooks;
#[cfg(test)]
mod textbooks_tests;
mod titles;
mod vectors;
#[cfg(test)]
mod vectors_tests;
mod web;
mod xlsx;
mod youtube;

use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{self, Write},
    path::{Component, Path, PathBuf},
};
use tempfile::NamedTempFile;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Error {
    NoDefaultVault,
    NotFound,
    PermissionDenied,
    InvalidPath,
    UnsupportedFormat,
    TooLarge,
    InvalidText,
    TitleTooLong,
    InvalidPdf,
    InvalidDocument,
    InvalidUrl,
    Fetch,
    NoText,
    NoTranscript,
    InvalidNote,
    ConflictingId,
    Io,
    Database,
    CorruptIndex,
    InvalidQuery,
    Worker,
    Model,
    Download,
    Busy,
    /// No answer from the server, or the connection broke off.
    Unreachable,
    /// The server says the file is gone.
    DeadLink,
    /// The server answered with another error.
    BadStatus,
    /// The downloaded file is not what the list says it is.
    WrongFormat,
    /// The vault was switched while a search was computing without the library lock.
    VaultChanged,
}
type Result<T> = std::result::Result<T, Error>;
impl From<io::Error> for Error {
    fn from(error: io::Error) -> Self {
        if error.kind() == io::ErrorKind::PermissionDenied {
            Self::PermissionDenied
        } else {
            Self::Io
        }
    }
}
impl From<rusqlite::Error> for Error {
    fn from(e: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode::*;
        if matches!(e.sqlite_error_code(), Some(DatabaseCorrupt | NotADatabase)) {
            Self::CorruptIndex
        } else {
            Self::Database
        }
    }
}

pub(crate) struct Library {
    // Owned by the blocking operation. Retrieval can yield it while doing CPU-only
    // work, then reacquire it before the caller continues its notebook operation.
    operation_lock: Option<File>,
    documents: Box<dyn Fn() -> Result<PathBuf>>,
    home: PathBuf,
    app_cache: PathBuf,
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
    fn compute<T>(&self, vault: &Path, work: impl FnOnce() -> T) -> Result<T> {
        let Some(lock) = &self.operation_lock else {
            return Ok(work());
        };
        lock.unlock()?;
        let value = work();
        lock.lock()?;
        if self.vault()? != vault {
            return Err(Error::VaultChanged);
        }
        Ok(value)
    }

    /// Downloaded embedding models live next to the index, under app-local data.
    fn models_dir(&self) -> PathBuf {
        self.cache.with_file_name("models").join(model::NAME)
    }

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
                let default = (self.documents)()?.join("Amber");
                ensure_dir(&default)?;
                default
            }
            Err(e) => return Err(e.into()),
        };
        self.canonical_vault(&path)
    }

    fn set(&self, path: &Path) -> Result<PathBuf> {
        let path = self.canonical_vault(path)?;
        let json = serde_json::to_vec(&path).map_err(|_| Error::InvalidPath)?;
        atomic_write(&self.config.join("vault.json"), &json, true)?;
        Ok(path)
    }

    fn canonical_vault(&self, path: &Path) -> Result<PathBuf> {
        validate_path(path)?;
        let path = path.canonicalize().map_err(|_| Error::InvalidPath)?;
        if path.parent().is_none() || !path.is_dir() || path.to_str().is_none() {
            return Err(Error::InvalidPath);
        }
        if path == self.home.canonicalize()? {
            return Err(Error::InvalidPath);
        }
        for internal in [&self.config, &self.cache, &self.app_cache] {
            let internal = resolve_location(internal)?;
            if internal.starts_with(&path) || path.starts_with(&internal) {
                return Err(Error::InvalidPath);
            }
        }
        Ok(path)
    }
}

// Internal directories need not exist yet. Resolve links in the existing prefix.
fn resolve_location(path: &Path) -> Result<PathBuf> {
    match path.canonicalize() {
        Ok(p) => Ok(p),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            Ok(resolve_location(path.parent().ok_or(Error::InvalidPath)?)?
                .join(path.file_name().ok_or(Error::InvalidPath)?))
        }
        Err(e) => Err(e.into()),
    }
}

fn open(app: &tauri::AppHandle) -> Result<Library> {
    use tauri::Manager;
    let dirs = app.path();
    Ok(Library {
        operation_lock: None,
        documents: Box::new({
            let app = app.clone();
            move || app.path().document_dir().map_err(|_| Error::NoDefaultVault)
        }),
        home: dirs.home_dir().map_err(|_| Error::InvalidPath)?,
        app_cache: dirs.app_cache_dir().map_err(|_| Error::InvalidPath)?,
        config: dirs.app_config_dir().map_err(|_| Error::InvalidPath)?,
        cache: dirs
            .app_local_data_dir()
            .map_err(|_| Error::InvalidPath)?
            .join("index-v2"),
    })
}

/// Runs `op` on a worker thread under the library lock.
pub(crate) async fn blocking<T: Send + 'static>(
    app: tauri::AppHandle,
    op: impl FnOnce(&Library) -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut lib = open(&app)?;
        lib.operation_lock = Some(lib.lock()?);
        op(&lib)
    })
    .await
    .map_err(|_| Error::Worker)?
}

/// Read access for other modules (concepts). Call inside `blocking`.
impl Library {
    pub(crate) fn vault_root(&self) -> Result<PathBuf> {
        self.vault()
    }
    pub(crate) fn note_text(&self, id: uuid::Uuid) -> Result<String> {
        self.read(id)
    }
    /// Vault-relative path of an indexed note.
    pub(crate) fn note_path(&self, id: uuid::Uuid) -> Result<Option<String>> {
        self.with_index(&self.vault()?, |db| index::path(&db, &id.to_string()))
    }
    /// L2-normalised e5 query vectors of `texts`, or `None` while the model is not downloaded
    /// (never downloads it) or cannot run. The library lock is released while it runs, so the
    /// vault may have changed (`vault_changed`).
    pub(crate) fn embed_queries(&self, texts: &[&str]) -> Result<Option<Vec<Vec<f32>>>> {
        use embed::Embedder;
        let vault = self.vault()?;
        self.compute(&vault, || {
            model::shared(&self.models_dir())
                .ok()?
                .embed(texts, embed::Kind::Query)
                .ok()
        })
    }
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
/// Fetches a web page (outside the library lock) and saves it as a source.
#[tauri::command]
pub async fn import_url(
    app: tauri::AppHandle,
    url: String,
    lang: Option<String>,
) -> Result<notes::ImportResult> {
    if let Some(id) = youtube::video_id(&url) {
        let lang = lang.filter(|l| {
            (2..=8).contains(&l.len()) && l.chars().all(|c| c.is_ascii_alphabetic() || c == '-')
        });
        let lang = lang.as_deref().unwrap_or("en");
        return match youtube::fetch_transcript(&id, lang, youtube::ORIGIN, true).await {
            Ok(transcript) => {
                blocking(app, move |lib| lib.import_transcript(&url, &transcript)).await
            }
            Err(error) => Ok(notes::ImportResult {
                path: url.into(),
                outcome: notes::Outcome::Failed { error },
            }),
        };
    }
    match web::fetch(&url, true).await {
        Ok(page) => blocking(app, move |lib| lib.import_url(&url, &page)).await,
        Err(error) => Ok(notes::ImportResult {
            path: url.into(),
            outcome: notes::Outcome::Failed { error },
        }),
    }
}
/// Saves pasted text as a source (kind `text`).
#[tauri::command]
pub async fn import_text(
    app: tauri::AppHandle,
    title: String,
    text: String,
) -> Result<notes::ImportResult> {
    blocking(app, move |lib| lib.import_text(&title, &text)).await
}
#[tauri::command]
pub async fn list_documents(app: tauri::AppHandle) -> Result<Vec<index::Document>> {
    blocking(app, |lib| {
        lib.with_index(&lib.vault()?, |db| index::list(&db))
    })
    .await
}
#[tauri::command]
pub async fn search(app: tauri::AppHandle, query: String, limit: u32) -> Result<Vec<search::Hit>> {
    blocking(app, move |lib| {
        lib.with_index(&lib.vault()?, |db| search::find(&db, &query, limit))
    })
    .await
}
#[tauri::command]
pub async fn list_skipped(app: tauri::AppHandle) -> Result<Vec<scan::Skipped>> {
    blocking(app, |lib| {
        lib.with_index(&lib.vault()?, |db| index::skipped(&db))
    })
    .await
}
#[tauri::command]
pub async fn read_note(app: tauri::AppHandle, document_id: uuid::Uuid) -> Result<String> {
    blocking(app, move |lib| lib.read(document_id)).await
}
#[tauri::command]
pub async fn rebuild_index(app: tauri::AppHandle) -> Result<Vec<scan::Skipped>> {
    blocking(app, |lib| lib.rebuild(&lib.vault()?)).await
}
