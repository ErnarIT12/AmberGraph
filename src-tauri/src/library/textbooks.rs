//! The official free textbooks of grades 7 to 11: the list in `textbooks.json` and the import of
//! one of them from its publisher. Only an id comes over IPC, never an address.
use super::{blocking, model, notes, open, web, Error, Library, Result};
use crate::ent::blueprint::Subject;
use reqwest::{header::HeaderMap, Response, StatusCode, Url};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File},
    io::Read,
    path::{Path, PathBuf},
    sync::{Arc, LazyLock, Mutex},
    time::Duration,
};
use tauri::ipc::Channel;
use tempfile::TempPath;
use tokio::sync::Notify;

const LIST: &str = include_str!("textbooks.json");
/// About one progress message per this many bytes keeps the channel quiet.
const PROGRESS_STEP: u64 = 1 << 20;

/// The file's other keys record where the list came from and the publishers' terms.
#[derive(Debug, Deserialize)]
pub(super) struct Catalogue {
    /// The only hosts a download may start at or be redirected to.
    pub hosts: Vec<String>,
    pub books: Vec<Textbook>,
}

/// Language of instruction.
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Language {
    Ru,
    Kk,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Format {
    Epub,
    Pdf,
}

impl Format {
    pub(super) fn extension(self) -> &'static str {
        match self {
            Self::Epub => "epub",
            Self::Pdf => "pdf",
        }
    }

    fn magic(self) -> &'static [u8] {
        match self {
            Self::Epub => b"PK\x03\x04",
            Self::Pdf => b"%PDF-",
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Textbook {
    pub id: String,
    pub title: String,
    pub grade: u8,
    pub language: Language,
    /// The ENT subjects the book serves.
    pub subjects: Vec<Subject>,
    pub publisher: String,
    pub year: Option<u16>,
    /// The publisher's page that offers the file.
    pub page_url: String,
    pub file_url: String,
    pub format: Format,
    pub size_bytes: Option<u64>,
}

pub(super) fn catalogue() -> &'static Catalogue {
    static CATALOGUE: LazyLock<Catalogue> =
        LazyLock::new(|| serde_json::from_str(LIST).expect("textbooks.json is checked by a test"));
    &CATALOGUE
}

pub(super) fn filter(subject: Option<Subject>, language: Option<Language>) -> Vec<Textbook> {
    catalogue()
        .books
        .iter()
        .filter(|b| subject.is_none_or(|s| b.subjects.contains(&s)))
        .filter(|b| language.is_none_or(|l| b.language == l))
        .cloned()
        .collect()
}

/// The listed book `id`.
pub(super) fn find(id: &str) -> Result<&'static Textbook> {
    catalogue()
        .books
        .iter()
        .find(|b| b.id == id)
        .ok_or(Error::NotFound)
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Progress {
    /// Bytes received.
    pub done: u64,
    /// Bytes expected, or 0 while unknown.
    pub total: u64,
}

/// What a download is held to.
pub(super) struct Rules<'a> {
    pub hosts: &'a [String],
    /// Public https addresses only; off only in tests, which talk to a local server.
    pub public_only: bool,
    pub cap: u64,
    /// Longest silence of the server.
    pub idle: Duration,
    pub total: Duration,
}

impl Rules<'_> {
    pub(super) fn allows(&self, url: &Url) -> bool {
        // A default port is not explicit: the parser drops it.
        (!self.public_only || (url.scheme() == "https" && url.port().is_none()))
            && url
                .host_str()
                .is_some_and(|host| self.hosts.iter().any(|h| h == host))
    }
}

/// A request or body that broke off means there is no connection to the publisher.
fn unreachable(error: Error) -> Error {
    match error {
        Error::Fetch => Error::Unreachable,
        other => other,
    }
}

/// The successful response for `url`, every redirect held to the rules of the first address.
pub(super) async fn request(url: Url, rules: &Rules<'_>) -> Result<Response> {
    let allow = |url: &Url| rules.allows(url);
    let headers = HeaderMap::new();
    let (_, response) = web::follow(url, rules.public_only, rules.idle, &allow, &headers)
        .await
        .map_err(unreachable)?;
    match response.status() {
        status if status.is_success() => Ok(response),
        StatusCode::NOT_FOUND | StatusCode::GONE => Err(Error::DeadLink),
        _ => Err(Error::BadStatus),
    }
}

/// `dir`, created if missing; a link or junction in its place is refused.
fn download_dir(dir: &Path) -> Result<PathBuf> {
    fs::create_dir_all(dir.parent().ok_or(Error::InvalidPath)?)?;
    crate::mdfile::ensure_checked_dir(dir)
}

/// Removes partial files nobody has written to for `age`, the longest a download may take: a
/// younger one may belong to another window or process. One that cannot be removed stays.
fn remove_stale_partials(dir: &Path, age: Duration) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for path in entries.flatten().map(|entry| entry.path()) {
        // Asked of the file itself: Windows lists stale times for a file that is still open.
        let stale = path.extension().is_some_and(|e| e == "part")
            && fs::symlink_metadata(&path).is_ok_and(|meta| {
                meta.is_file()
                    && meta
                        .modified()
                        .is_ok_and(|at| at.elapsed().is_ok_and(|old| old > age))
            });
        if stale {
            let _ = fs::remove_file(path);
        }
    }
}

/// The book's file as a temporary file in `dir`, which is removed when the result is dropped,
/// and on every failure.
async fn download(
    book: &Textbook,
    rules: &Rules<'_>,
    dir: &Path,
    mut progress: impl FnMut(Progress),
) -> Result<TempPath> {
    let url = web::parse_url(&book.file_url, rules.public_only)?;
    if !rules.allows(&url) {
        return Err(Error::InvalidUrl);
    }
    let dir = download_dir(dir)?;
    // Left behind only if the app was killed during an earlier download.
    remove_stale_partials(&dir, rules.total);
    let response = request(url, rules).await?;
    let total = response.content_length().or(book.size_bytes).unwrap_or(0);
    let mut file = tempfile::Builder::new().suffix(".part").tempfile_in(&dir)?;
    let (mut done, mut sent) = (0, 0);
    progress(Progress { done, total });
    web::save_body(response, &mut file, rules.cap, |chunk| {
        done += chunk.len() as u64;
        if done - sent >= PROGRESS_STEP {
            sent = done;
            progress(Progress {
                done,
                total: if total == 0 { 0 } else { total.max(done) },
            });
        }
    })
    .await
    .map_err(unreachable)?;
    progress(Progress { done, total: done });
    let magic = book.format.magic();
    let mut head = Vec::new();
    File::open(file.path())?
        .take(magic.len() as u64)
        .read_to_end(&mut head)?;
    if head != magic {
        return Err(Error::WrongFormat);
    }
    Ok(file.into_temp_path())
}

/// `download` under the overall deadline; `None` once `cancel` is notified, which drops the
/// download and with it the temporary file.
pub(super) async fn fetch(
    book: &Textbook,
    rules: &Rules<'_>,
    dir: &Path,
    cancel: &Notify,
    progress: impl FnMut(Progress),
) -> Result<Option<TempPath>> {
    tokio::select! {
        biased;
        () = cancel.notified() => Ok(None),
        done = tokio::time::timeout(rules.total, download(book, rules, dir, progress)) => {
            done.map_err(|_| Error::Unreachable)?.map(Some)
        }
    }
}

/// The running import, if any, and its stop signal.
pub(super) type Slot = Mutex<Option<Arc<Notify>>>;

static ACTIVE: Slot = Mutex::new(None);

/// One textbook import at a time (`busy`); released on drop, along with any unheard cancel.
pub(super) struct Claim {
    slot: &'static Slot,
    pub cancel: Arc<Notify>,
}

impl Claim {
    pub(super) fn new(slot: &'static Slot) -> Result<Self> {
        let mut active = crate::sync::lock(slot);
        if active.is_some() {
            return Err(Error::Busy);
        }
        let cancel = Arc::new(Notify::new());
        *active = Some(cancel.clone());
        Ok(Self { slot, cancel })
    }
}

impl Drop for Claim {
    fn drop(&mut self) {
        *crate::sync::lock(self.slot) = None;
    }
}

/// Stops the running download; with none running nothing is stored.
pub(super) fn cancel(slot: &Slot) {
    if let Some(cancel) = crate::sync::lock(slot).as_ref() {
        cancel.notify_one();
    }
}

/// Saves the downloaded book into `vault`, the one chosen when its download began, or fails
/// with `vault_changed`; the caller holds the library lock. The temporary `file` is removed.
pub(super) fn import(
    lib: &Library,
    vault: &Path,
    book: &Textbook,
    file: TempPath,
) -> Result<notes::ImportResult> {
    if lib.vault()? != vault {
        return Err(Error::VaultChanged);
    }
    lib.import_download(&file, book.format.extension(), &book.title, &book.file_url)
}

#[tauri::command]
pub fn list_textbooks(subject: Option<Subject>, language: Option<Language>) -> Vec<Textbook> {
    filter(subject, language)
}

/// Downloads the listed book `id` from its publisher and imports it under its official title.
/// Failures come back inline, like files; `None` means the download was cancelled. A cancel
/// that arrives once the file is complete is too late: the book is imported.
#[tauri::command]
pub async fn import_textbook(
    app: tauri::AppHandle,
    id: String,
    on_progress: Channel<Progress>,
) -> Result<Option<notes::ImportResult>> {
    let book = find(&id)?;
    let claim = Claim::new(&ACTIVE)?;
    let dir = open(&app)?.app_cache.join("textbooks");
    // The book belongs to the vault open now, not to one chosen while it downloads.
    let vault = blocking(app.clone(), Library::vault).await?;
    let rules = Rules {
        hosts: &catalogue().hosts,
        public_only: true,
        cap: notes::MAX_FILE_BYTES,
        idle: web::IDLE,
        total: model::TOTAL_TIMEOUT,
    };
    let fetched = fetch(book, &rules, &dir, &claim.cancel, |p| {
        let _ = on_progress.send(p);
    })
    .await;
    match fetched {
        Ok(None) => Ok(None),
        Ok(Some(file)) => blocking(app, move |lib| import(lib, &vault, book, file))
            .await
            .map(Some),
        Err(error) => Ok(Some(notes::ImportResult {
            path: book.file_url.clone().into(),
            outcome: notes::Outcome::Failed { error },
        })),
    }
}

#[tauri::command]
pub fn cancel_textbook_import() {
    cancel(&ACTIVE);
}
