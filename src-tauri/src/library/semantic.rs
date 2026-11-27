//! Tauri commands for local embeddings and hybrid search, and the resumable embedding run.
use super::embed::{Embedder, Kind};
use super::hybrid::{self, ScoredHit};
use super::*;
use std::sync::{
    atomic::{AtomicBool, Ordering::SeqCst},
    Mutex,
};
use tauri::ipc::Channel;

/// Chunks embedded per library-lock cycle.
const BATCH: usize = 16;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Event {
    /// Chunks embedded so far of all chunks, or bytes downloaded of the expected total.
    Progress {
        done: u64,
        total: u64,
    },
    Done {
        cancelled: bool,
    },
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Status {
    model: &'static str,
    downloaded: bool,
    bytes_total: u64,
    chunks_total: u64,
    chunks_embedded: u64,
}

static EMBEDDING: AtomicBool = AtomicBool::new(false);
static DOWNLOADING: AtomicBool = AtomicBool::new(false);
static CANCEL: AtomicBool = AtomicBool::new(false);

/// At most one run of each kind; released on drop.
struct Running(&'static AtomicBool);

impl Running {
    fn start(flag: &'static AtomicBool) -> Result<Self> {
        if flag.swap(true, SeqCst) {
            return Err(Error::Busy);
        }
        Ok(Self(flag))
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        self.0.store(false, SeqCst);
    }
}

/// Makes "is a run active" and "store a cancel" one step relative to the end of a run.
static GATE: Mutex<()> = Mutex::new(());

/// Ends a run: clears its cancel request and releases the run in one step under `GATE`, so a
/// cancel cannot slip in after the clear and stop the next run.
struct EndRun {
    running: Option<Running>,
    cancel: &'static AtomicBool,
}

impl Drop for EndRun {
    fn drop(&mut self) {
        let _gate = crate::sync::lock(&GATE);
        self.cancel.store(false, SeqCst);
        drop(self.running.take());
    }
}

/// Asks the run to stop. With no run active there is nothing to cancel, so nothing is stored.
fn request_cancel(active: &AtomicBool, cancel: &AtomicBool) {
    let _gate = crate::sync::lock(&GATE);
    if active.load(SeqCst) {
        cancel.store(true, SeqCst);
    }
}

/// Embeds every chunk without a vector, a batch at a time. The library lock is taken per step
/// and never held while the model runs. Returns false when cancelled before the end.
fn run(
    lib: &Library,
    embedder: &dyn Embedder,
    cancel: &AtomicBool,
    mut emit: impl FnMut(Event),
) -> Result<bool> {
    loop {
        if cancel.load(SeqCst) {
            return Ok(false);
        }
        let (batch, done, total) = {
            let _lock = lib.lock()?;
            lib.with_index(&lib.vault()?, |db| {
                let (total, done) = vectors::counts(&db)?;
                Ok((vectors::missing(&db, BATCH)?, done, total))
            })?
        };
        emit(Event::Progress { done, total });
        if batch.is_empty() {
            return Ok(true);
        }
        let texts: Vec<&str> = batch.iter().map(|b| b.1.as_str()).collect();
        let vectors = embedder.embed(&texts, Kind::Passage)?;
        if vectors.len() != batch.len() {
            return Err(Error::Model);
        }
        let _lock = lib.lock()?;
        lib.with_index(&lib.vault()?, |mut db| {
            vectors::store(&mut db, &batch, &vectors)
        })?;
    }
}

fn status(lib: &Library) -> Result<Status> {
    let (chunks_total, chunks_embedded) =
        lib.with_index(&lib.vault()?, |db| vectors::counts(&db))?;
    Ok(Status {
        model: model::NAME,
        downloaded: model::is_downloaded(&lib.models_dir()),
        bytes_total: model::BYTES_TOTAL,
        chunks_total,
        chunks_embedded,
    })
}

#[tauri::command]
pub async fn embedding_status(app: tauri::AppHandle) -> Result<Status> {
    blocking(app, status).await
}

/// Downloads the model into app-local data and verifies it; progress counts bytes.
#[tauri::command]
pub async fn download_embedding_model(
    app: tauri::AppHandle,
    on_progress: Channel<Event>,
) -> Result<()> {
    let dir = open(&app)?.models_dir();
    let _running = Running::start(&DOWNLOADING)?;
    let mut sent = 0;
    model::download(&dir, |done, total| {
        // About one message per MiB keeps the channel quiet.
        if done - sent >= 1 << 20 || done == total {
            sent = done;
            let _ = on_progress.send(Event::Progress { done, total });
        }
    })
    .await?;
    let _ = on_progress.send(Event::Done { cancelled: false });
    Ok(())
}

/// Embeds chunks that lack vectors; resumable, so call it again after a cancel or a rebuild.
#[tauri::command]
pub async fn index_embeddings(app: tauri::AppHandle, on_progress: Channel<Event>) -> Result<()> {
    let running = Running::start(&EMBEDDING)?;
    tauri::async_runtime::spawn_blocking(move || {
        let _end = EndRun {
            running: Some(running),
            cancel: &CANCEL,
        };
        let lib = open(&app)?;
        let model = model::shared(&lib.models_dir())?;
        let finished = run(&lib, &*model, &CANCEL, |event| {
            let _ = on_progress.send(event);
        })?;
        let _ = on_progress.send(Event::Done {
            cancelled: !finished,
        });
        Ok(())
    })
    .await
    .map_err(|_| Error::Worker)?
}

#[tauri::command]
pub fn cancel_embeddings() {
    request_cancel(&EMBEDDING, &CANCEL);
}

/// Hybrid (lexical + semantic) search over all notes or only `document_ids`.
#[tauri::command]
pub async fn hybrid_search(
    app: tauri::AppHandle,
    query: String,
    document_ids: Option<Vec<uuid::Uuid>>,
    limit: u32,
) -> Result<Vec<ScoredHit>> {
    let limit = limit as usize;
    hybrid::validate(&query, document_ids.as_deref(), limit)?;
    blocking(app, move |lib| {
        let passages = hybrid::retrieve(lib, &query, document_ids.as_deref(), limit)?;
        Ok(passages.into_iter().map(|p| p.hit).collect())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::super::embed::Fake;
    use super::super::tests::{setup, write};
    use super::*;

    #[test]
    fn run_embeds_everything_in_batches_and_reports_progress() {
        let (_t, lib) = setup();
        let vault = lib.vault().unwrap();
        for i in 0..(BATCH + 3) {
            write(
                &vault,
                &format!("n{i}.md"),
                format!("note number {i}").as_bytes(),
            );
        }
        let mut events = Vec::new();
        let finished = run(&lib, &Fake, &AtomicBool::new(false), |e| events.push(e)).unwrap();
        assert!(finished);
        let total = (BATCH + 3) as u64;
        assert_eq!(events.first(), Some(&Event::Progress { done: 0, total }));
        assert_eq!(events.last(), Some(&Event::Progress { done: total, total }));
        assert_eq!(events.len(), 3, "two batches and the final check");
        let s = status(&lib).unwrap();
        assert_eq!(
            (s.chunks_total, s.chunks_embedded, s.downloaded),
            (total, total, false)
        );
        assert_eq!(s.model, "multilingual-e5-small");
    }

    #[test]
    fn cancel_stops_between_batches_and_a_second_run_resumes() {
        let (_t, lib) = setup();
        let vault = lib.vault().unwrap();
        for i in 0..(BATCH * 2) {
            write(
                &vault,
                &format!("n{i}.md"),
                format!("note number {i}").as_bytes(),
            );
        }
        let cancel = AtomicBool::new(false);
        // Cancel as soon as the first batch starts; it still completes.
        let finished = run(&lib, &Fake, &cancel, |_| cancel.store(true, SeqCst)).unwrap();
        assert!(!finished);
        let s = status(&lib).unwrap();
        assert_eq!(s.chunks_embedded, BATCH as u64);
        assert!(run(&lib, &Fake, &AtomicBool::new(false), |_| ()).unwrap());
        assert_eq!(status(&lib).unwrap().chunks_embedded, (BATCH * 2) as u64);
    }

    #[test]
    fn cancel_is_kept_from_the_moment_a_run_is_claimed_and_cleared_when_it_ends() {
        static ACTIVE: AtomicBool = AtomicBool::new(false);
        static CANCEL: AtomicBool = AtomicBool::new(false);
        request_cancel(&ACTIVE, &CANCEL);
        assert!(
            !CANCEL.load(SeqCst),
            "idle cancel must not outlive the call"
        );
        let running = Running::start(&ACTIVE).unwrap();
        request_cancel(&ACTIVE, &CANCEL);
        assert!(
            CANCEL.load(SeqCst),
            "cancel right after the claim is honoured"
        );
        drop(EndRun {
            running: Some(running),
            cancel: &CANCEL,
        });
        assert!(!CANCEL.load(SeqCst) && !ACTIVE.load(SeqCst));
        request_cancel(&ACTIVE, &CANCEL);
        assert!(
            !CANCEL.load(SeqCst),
            "a cancel after the run ended is dropped"
        );
    }

    #[test]
    fn only_one_run_at_a_time() {
        static FLAG: AtomicBool = AtomicBool::new(false);
        let first = Running::start(&FLAG).unwrap();
        assert_eq!(Running::start(&FLAG).err(), Some(Error::Busy));
        drop(first);
        assert!(Running::start(&FLAG).is_ok());
    }
}
