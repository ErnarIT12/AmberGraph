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

fn apply(model: &FSRS, previous: Option<&CardState>, review: &Review) -> Result<CardState, String> {
    let elapsed = match previous {
        Some(card) => review
            .reviewed_at
            .checked_sub(card.last_review)
            .ok_or("review time moved backwards")?,
        None => 0,
    };
    let days = u32::try_from(elapsed / DAY).map_err(|_| "invalid review interval")?;
    let choices = model
        .next_states(previous.map(|c| c.memory), 0.9, days)
        .map_err(|_| "invalid FSRS state")?;
    let next = match review.rating {
        Rating::Again => choices.again,
        Rating::Hard => choices.hard,
        Rating::Good => choices.good,
        Rating::Easy => choices.easy,
    };
    let interval_days = next.interval.round().clamp(1., 36500.) as u64;
    Ok(CardState {
        memory: next.memory,
        last_review: review.reviewed_at,
        due: review
            .reviewed_at
            .checked_add(interval_days * DAY)
            .ok_or("invalid due date")?,
    })
}

fn io_error(err: std::io::Error) -> String {
    format!("review journal: {}", err.kind())
}

// The newline commits a record. An interrupted append may leave an incomplete
// suffix; preserve all committed bytes and discard only this suffix on retry.
fn journal(
    dir: &Path,
    card: Uuid,
    pending: Option<(Uuid, Rating)>,
    clock: impl FnOnce() -> Result<u64, String>,
) -> Result<Option<CardState>, String> {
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
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(io_error(e)),
        };
        f.lock_shared().map_err(io_error)?;
        f
    };

    let model = FSRS::new(&FSRS6_DEFAULT_PARAMETERS).map_err(|_| "invalid scheduler parameters")?;
    let mut state = None;
    let mut reader = BufReader::new(&file);
    let mut line = Vec::new();
    let mut committed = 0;
    let mut recorded = false;
    loop {
        line.clear();
        reader.read_until(b'\n', &mut line).map_err(io_error)?;
        if line.last() != Some(&b'\n') {
            break;
        }
        let event: Review =
            serde_json::from_slice(&line).map_err(|_| "invalid review journal entry")?;
        state = Some(apply(&model, state.as_ref(), &event)?);
        if let Some((id, rating)) = pending {
            if id == event.review_id {
                if rating != event.rating {
                    return Err("review ID already has another rating".into());
                }
                recorded = true;
            }
        }
        committed += line.len() as u64;
    }
    if let Some((review_id, rating)) = pending {
        if !line.is_empty() {
            file.set_len(committed).map_err(io_error)?;
        }
        if !recorded {
            let event = Review {
                review_id,
                rating,
                reviewed_at: clock()?,
            };
            state = Some(apply(&model, state.as_ref(), &event)?);
            let mut bytes = serde_json::to_vec(&event).map_err(|_| "cannot encode review")?;
            bytes.push(b'\n');
            file.seek(SeekFrom::Start(committed)).map_err(io_error)?;
            file.write_all(&bytes).map_err(io_error)?;
        }
        file.sync_all().map_err(io_error)?;
    }
    Ok(state)
}

fn directory(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|_| "no application data directory")?
        .join("reviews-v1"))
}

#[tauri::command]
pub async fn get_card_state(
    app: tauri::AppHandle,
    card_id: Uuid,
) -> Result<Option<CardState>, String> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || journal(&dir, card_id, None, || Ok(0)))
        .await
        .map_err(|_| "review worker failed")?
}

#[tauri::command]
pub async fn record_review(
    app: tauri::AppHandle,
    card_id: Uuid,
    review_id: Uuid,
    rating: Rating,
) -> Result<CardState, String> {
    let dir = directory(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let clock = || {
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|_| String::from("invalid clock"))
                .map(|duration| duration.as_secs())
        };
        journal(&dir, card_id, Some((review_id, rating)), clock)?
            .ok_or_else(|| "missing review".into())
    })
    .await
    .map_err(|_| "review worker failed")?
}

#[cfg(test)]
mod tests;
