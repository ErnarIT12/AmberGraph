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

fn directory<R: tauri::Runtime>(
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

#[cfg(test)]
mod tests;
