//! One versioned append-only journal per card. Timestamps are UTC Unix seconds.
use fsrs::{MemoryState, FSRS, FSRS6_DEFAULT_PARAMETERS};
use serde::{Deserialize, Serialize};
use std::{
    fs::{self, File, OpenOptions},
    io::{BufRead, BufReader, Seek, SeekFrom, Write},
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const DESIRED_RETENTION: f32 = 0.9;
const DAY: u64 = 86_400;

#[derive(Debug, Copy, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Rating {
    Again,
    Hard,
    Good,
    Easy,
}

#[derive(Deserialize, Serialize)]
struct Review {
    review_id: Uuid,
    rating: Rating,
    reviewed_at: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct CardState {
    memory: MemoryState,
    last_review: u64,
    due: u64,
    #[serde(skip)]
    reviews: u32,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum JournalWarning {
    SkippedInvalidRecords { count: u64 },
}

#[derive(Debug, Default, PartialEq, Serialize)]
pub struct JournalResult {
    state: Option<CardState>,
    warning: Option<JournalWarning>,
}

#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum SchedulerError {
    InvalidReviewTime,
    InvalidInterval,
    InvalidMemoryState,
    InvalidParameters,
    ConflictingRating,
    EncodeFailed,
    DataDirectoryUnavailable,
    ClockUnavailable,
    WorkerFailed,
    InvalidInput,
    JournalIo { reason: String },
}

fn apply(
    model: &FSRS,
    previous: Option<&CardState>,
    review: &Review,
) -> Result<CardState, SchedulerError> {
    let elapsed = match previous {
        Some(card) => review
            .reviewed_at
            .checked_sub(card.last_review)
            .ok_or(SchedulerError::InvalidReviewTime)?,
        None => 0,
    };
    let days = u32::try_from(elapsed / DAY).map_err(|_| SchedulerError::InvalidInterval)?;
    let choices = model
        .next_states(previous.map(|c| c.memory), DESIRED_RETENTION, days)
        .map_err(|_| SchedulerError::InvalidMemoryState)?;
    let next = match review.rating {
        Rating::Again => choices.again,
        Rating::Hard => choices.hard,
        Rating::Good => choices.good,
        Rating::Easy => choices.easy,
    };
    if !next.interval.is_finite() {
        return Err(SchedulerError::InvalidInterval);
    }
    let interval_days = next.interval.round().clamp(1., 36500.) as u64;
    Ok(CardState {
        memory: next.memory,
        last_review: review.reviewed_at,
        due: review
            .reviewed_at
            .checked_add(interval_days * DAY)
            .ok_or(SchedulerError::InvalidInterval)?,
        reviews: previous.map_or(0, |c| c.reviews).saturating_add(1),
    })
}

fn io_error(err: std::io::Error) -> SchedulerError {
    SchedulerError::JournalIo {
        reason: err.kind().to_string(),
    }
}

// The newline commits a record. An interrupted append may leave an incomplete
// suffix; preserve all committed bytes and discard only this suffix on retry.
fn journal(
    dir: &Path,
    card: Uuid,
    pending: Option<(Uuid, Rating)>,
    clock: impl FnOnce() -> Result<u64, SchedulerError>,
) -> Result<JournalResult, SchedulerError> {
    let path = dir.join(format!("{card}.jsonl"));
    let mut file = if pending.is_some() {
        fs::create_dir_all(dir).map_err(io_error)?;
        let f = OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .read(true)
            .open(path)
            .map_err(io_error)?;
        f.lock().map_err(io_error)?;
        f
    } else {
        let f = match File::open(path) {
            Ok(f) => f,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
                return Ok(JournalResult::default())
            }
            Err(e) => return Err(io_error(e)),
        };
        f.lock_shared().map_err(io_error)?;
        f
    };

    let model =
        FSRS::new(&FSRS6_DEFAULT_PARAMETERS).map_err(|_| SchedulerError::InvalidParameters)?;
    let mut state = None;
    let mut reader = BufReader::new(&file);
    let mut line = Vec::new();
    let mut committed = 0;
    let mut recorded = false;
    let mut skipped = 0;
    loop {
        line.clear();
        reader.read_until(b'\n', &mut line).map_err(io_error)?;
        if line.last() != Some(&b'\n') {
            break;
        }
        committed += line.len() as u64;
        let Ok(event) = serde_json::from_slice::<Review>(&line) else {
            skipped += 1;
            continue;
        };
        let Ok(next) = apply(&model, state.as_ref(), &event) else {
            skipped += 1;
            continue;
        };
        state = Some(next);
        if let Some((id, rating)) = pending {
            if id == event.review_id {
                if rating != event.rating {
                    return Err(SchedulerError::ConflictingRating);
                }
                recorded = true;
            }
        }
    }
    if let Some((review_id, rating)) = pending {
        if !recorded {
            let event = Review {
                review_id,
                rating,
                reviewed_at: clock()?.max(state.as_ref().map_or(0, |card| card.last_review)),
            };
            state = Some(apply(&model, state.as_ref(), &event)?);
            let mut bytes = serde_json::to_vec(&event).map_err(|_| SchedulerError::EncodeFailed)?;
            bytes.push(b'\n');
            if !line.is_empty() {
                file.set_len(committed).map_err(io_error)?;
            }
            file.seek(SeekFrom::Start(committed)).map_err(io_error)?;
            file.write_all(&bytes).map_err(io_error)?;
        }
        file.sync_all().map_err(io_error)?;
        // Also repeat the directory flush on retries after an earlier I/O error.
        #[cfg(unix)]
        {
            File::open(dir)
                .and_then(|d| d.sync_all())
                .map_err(io_error)?;
            if let Some(parent) = dir.parent() {
                File::open(parent)
                    .and_then(|d| d.sync_all())
                    .map_err(io_error)?;
            }
        }
    }
    Ok(JournalResult {
        state,
        warning: (skipped > 0).then_some(JournalWarning::SkippedInvalidRecords { count: skipped }),
    })
}

pub(crate) fn directory<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
) -> Result<std::path::PathBuf, SchedulerError> {
    use tauri::Manager;
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| SchedulerError::DataDirectoryUnavailable)?
        .join("reviews-v1"))
}

/// Both IPC commands deserialize cardId through this type before any file access.
#[derive(Deserialize)]
#[serde(transparent)]
pub struct CardId(Uuid);

#[tauri::command]
pub async fn get_card_state(
    app: tauri::AppHandle,
    card_id: CardId,
) -> Result<JournalResult, SchedulerError> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || journal(&dir, card_id.0, None, || Ok(0)))
        .await
        .map_err(|_| SchedulerError::WorkerFailed)?
}

#[tauri::command]
pub async fn record_review(
    app: tauri::AppHandle,
    card_id: CardId,
    review_id: Uuid,
    rating: Rating,
) -> Result<JournalResult, SchedulerError> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let clock = || {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|_| SchedulerError::ClockUnavailable)
                .map(|duration| duration.as_secs())
        };
        journal(&dir, card_id.0, Some((review_id, rating)), clock)
    })
    .await
    .map_err(|_| SchedulerError::WorkerFailed)?
}

/// When the card would be due for each rating, were it reviewed now.
#[derive(Debug, PartialEq, Serialize)]
pub struct ReviewPreview {
    again: u64,
    hard: u64,
    good: u64,
    easy: u64,
}

fn preview_at(dir: &Path, card: Uuid, now: u64) -> Result<ReviewPreview, SchedulerError> {
    let state = journal(dir, card, None, || Ok(0))?.state;
    let model =
        FSRS::new(&FSRS6_DEFAULT_PARAMETERS).map_err(|_| SchedulerError::InvalidParameters)?;
    // Same clock rule as recording: a review never predates the previous one.
    let reviewed_at = now.max(state.as_ref().map_or(0, |card| card.last_review));
    let due = |rating| {
        let review = Review {
            review_id: Uuid::nil(),
            rating,
            reviewed_at,
        };
        apply(&model, state.as_ref(), &review).map(|next| next.due)
    };
    Ok(ReviewPreview {
        again: due(Rating::Again)?,
        hard: due(Rating::Hard)?,
        good: due(Rating::Good)?,
        easy: due(Rating::Easy)?,
    })
}

#[tauri::command]
pub async fn preview_review(
    app: tauri::AppHandle,
    card_id: CardId,
) -> Result<ReviewPreview, SchedulerError> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| SchedulerError::ClockUnavailable)?
            .as_secs();
        preview_at(&dir, card_id.0, now)
    })
    .await
    .map_err(|_| SchedulerError::WorkerFailed)?
}

const MAX_MEMORY_BATCH: usize = 5_000;

#[derive(Debug, PartialEq, Serialize)]
pub struct ConceptMemory {
    pub(crate) id: Uuid,
    pub(crate) retrievability: Option<f32>,
    pub(crate) due: Option<u64>,
    pub(crate) reviews: u32,
}

pub(crate) fn memory_at(
    dir: &Path,
    ids: &[Uuid],
    now: u64,
) -> Result<Vec<ConceptMemory>, SchedulerError> {
    if ids.len() > MAX_MEMORY_BATCH {
        return Err(SchedulerError::InvalidInput);
    }
    let model =
        FSRS::new(&FSRS6_DEFAULT_PARAMETERS).map_err(|_| SchedulerError::InvalidParameters)?;
    let mut seen = std::collections::HashSet::new();
    Ok(ids
        .iter()
        .filter(|id| seen.insert(**id))
        .map(|&id| {
            // An unreadable journal gives this card no memory, not a failed batch.
            let state = journal(dir, id, None, || Ok(0)).ok().and_then(|r| r.state);
            let (retrievability, due, reviews) = match state {
                Some(card) => {
                    let days = now.saturating_sub(card.last_review) as f32 / DAY as f32;
                    let r = model.current_retrievability(card.memory, days);
                    (Some(r.clamp(0., 1.)), Some(card.due), card.reviews)
                }
                None => (None, None, 0),
            };
            ConceptMemory {
                id,
                retrievability,
                due,
                reviews,
            }
        })
        .collect())
}

#[tauri::command]
pub async fn concept_memory(
    app: tauri::AppHandle,
    concept_ids: Vec<Uuid>,
) -> Result<Vec<ConceptMemory>, SchedulerError> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| SchedulerError::ClockUnavailable)?
            .as_secs();
        memory_at(&dir, &concept_ids, now)
    })
    .await
    .map_err(|_| SchedulerError::WorkerFailed)?
}

#[cfg(test)]
mod tests;
