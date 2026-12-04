//! Working with a stored item: flashcards become concepts, and the model checks short quiz
//! answers. The library lock is never held while the model is asked.

use super::data::{Cards, Question, QuestionKind, Quiz};
use super::{store, Kind, StudioItem};
use crate::ai::{self, boundary::Boundary, Engine};
use crate::concepts::prompt::{capped, json_value};
use crate::concepts::{self, AcceptedConcept, Concept};
use crate::library::Library;
use crate::tutor::notebook::vault_of;
use crate::tutor::{Error, Result, TutorError};
use serde::Serialize;
use serde_json::{json, Value};
use std::sync::Arc;
use tauri::State;
use tokio::sync::Notify;
use uuid::Uuid;

const MAX_TITLE: usize = 120;
const MAX_ANSWER: usize = 2000;
const FEEDBACK: usize = 400;
const CHECK: &str = include_str!("check.md");

fn invalid<T>() -> Result<T> {
    Err(TutorError::InvalidInput.into())
}

/// The item's data as `T`; `invalid_input` when it is not the right kind or was edited badly.
fn data_of<T: serde::de::DeserializeOwned>(item: &StudioItem, kind: Kind) -> Result<T> {
    if item.kind != kind {
        return invalid();
    }
    serde_json::from_value(item.data.clone()).or_else(|_| invalid())
}

// ---------------------------------------------------------------- flashcards

/// Turns the chosen cards into concepts: the title is the front, the definition the back and
/// the anchors are the passages the card cites. Cards without a citation (or whose passages
/// are gone) are skipped. The cards that became concepts are added to `progress.kept`.
/// Call inside `blocking`.
pub fn keep(lib: &Library, notebook: Uuid, item_id: &str, indexes: &[u32]) -> Result<Vec<Concept>> {
    let vault = vault_of(lib)?;
    let item = store::load(&vault, notebook, item_id)?;
    let cards: Cards = data_of(&item, Kind::Flashcards)?;
    let mut chosen: Vec<usize> = Vec::new();
    for index in indexes {
        match usize::try_from(*index) {
            Ok(i) if i < cards.cards.len() => {
                if !chosen.contains(&i) {
                    chosen.push(i);
                }
            }
            _ => return invalid(),
        }
    }
    // Per source document: its path and the anchors to add.
    let mut batches: Vec<(Uuid, String, Vec<AcceptedConcept>)> = Vec::new();
    let mut kept: Vec<usize> = Vec::new();
    for i in chosen {
        let card = &cards.cards[i];
        let title: String = card.front.split_whitespace().collect::<Vec<_>>().join(" ");
        let title: String = title.chars().take(MAX_TITLE).collect();
        if title.is_empty() {
            continue;
        }
        let mut anchored = false;
        for source in card
            .cites
            .iter()
            .filter_map(|n| item.sources.iter().find(|s| s.n == *n))
            .filter(|s| !s.quote.trim().is_empty() && s.start_utf16 < s.end_utf16)
        {
            let Some(path) = lib.note_path(source.document_id)? else {
                continue;
            };
            let anchor = AcceptedConcept {
                title: title.clone(),
                definition: card.back.clone(),
                quote: source.quote.clone(),
                start: source.start_utf16,
                end: source.end_utf16,
                requires: vec![],
                existing: None,
            };
            match batches.iter_mut().find(|b| b.0 == source.document_id) {
                Some(batch) => batch.2.push(anchor),
                None => batches.push((source.document_id, path, vec![anchor])),
            }
            anchored = true;
        }
        if anchored {
            kept.push(i);
        }
    }
    let mut saved: Vec<Concept> = Vec::new();
    for (document, path, anchors) in batches {
        for concept in concepts::store::save(&vault, document, &path, &anchors)? {
            // A later batch may add anchors to a concept an earlier one created.
            match saved.iter_mut().find(|c| c.id == concept.id) {
                Some(known) => *known = concept,
                None => saved.push(concept),
            }
        }
    }
    if !kept.is_empty() {
        let mut progress = item.progress.unwrap_or_else(|| json!({}));
        let mut all: Vec<u64> = progress["kept"]
            .as_array()
            .map(|a| a.iter().filter_map(Value::as_u64).collect())
            .unwrap_or_default();
        all.extend(kept.iter().map(|i| *i as u64));
        all.sort_unstable();
        all.dedup();
        progress["kept"] = json!(all);
        store::set_progress(&vault, notebook, item_id, progress)?;
    }
    Ok(saved)
}

#[tauri::command]
pub async fn keep_flashcards(
    app: tauri::AppHandle,
    notebook_id: Uuid,
    item_id: String,
    indexes: Vec<u32>,
) -> Result<Vec<Concept>> {
    crate::library::blocking(app, move |lib| {
        Ok(keep(lib, notebook_id, &item_id, &indexes))
    })
    .await?
}

// ---------------------------------------------------------------- quiz answers

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Checked {
    pub correct: bool,
    pub feedback: String,
}

/// The short-answer question `index` of a stored quiz. Call inside `blocking`.
pub fn question(lib: &Library, notebook: Uuid, item_id: &str, index: u32) -> Result<Question> {
    let item = store::load(&vault_of(lib)?, notebook, item_id)?;
    let quiz: Quiz = data_of(&item, Kind::Quiz)?;
    match usize::try_from(index)
        .ok()
        .and_then(|i| quiz.questions.into_iter().nth(i))
    {
        Some(q) if q.kind == QuestionKind::Short && q.answer.is_some() => Ok(q),
        _ => invalid(),
    }
}

/// The question, its reference and the student's answer, each in its data tag.
pub(super) fn user_message(boundary: &Boundary, question: &Question, answer: &str) -> String {
    let reference = format!(
        "Answer: {}\nExplanation: {}",
        question.answer.as_deref().unwrap_or_default(),
        question.explanation
    );
    format!(
        "{}\n{}\n\n{}\n\n{}",
        boundary.notice(),
        boundary.block("question", &question.prompt),
        boundary.block("reference", &reference),
        boundary.block("student_answer", answer)
    )
}

fn parse(answer: &str) -> Option<Checked> {
    let value = json_value(answer)?;
    Some(Checked {
        correct: value["correct"].as_bool()?,
        feedback: capped(&value["feedback"], FEEDBACK).unwrap_or_default(),
    })
}

/// Asks the default model whether `answer` matches the question's reference answer.
pub async fn check(engine: &Arc<Engine>, question: &Question, answer: &str) -> Result<Checked> {
    let answer = answer.trim();
    if answer.is_empty() || answer.chars().count() > MAX_ANSWER {
        return invalid();
    }
    let (provider, model) = engine
        .default_model()
        .map(|d| (d.provider, d.model))
        .ok_or(ai::Error::NoModel)?;
    let request_id = Uuid::new_v4().to_string();
    let cancel = Notify::new();
    let asker = concepts::extract::Model {
        engine,
        system: CHECK,
        provider: &provider,
        model: &model,
        request_id: &request_id,
        cancel: &cancel,
    };
    let message = user_message(&Boundary::new(), question, answer);
    match asker.ask(message, parse).await {
        Ok(checked) => Ok(checked),
        Err(concepts::extract::Stop::Failed(error)) => Err(Error::from(error)),
        // Nothing here cancels the request; only a stray `cancel_chat` could.
        Err(concepts::extract::Stop::Cancelled) => Err(ai::Error::Io.into()),
    }
}

/// Checks a short answer of a stored quiz with the model. Multiple-choice answers are checked
/// in the app.
#[tauri::command]
pub async fn check_quiz_answer(
    app: tauri::AppHandle,
    ai: State<'_, Arc<Engine>>,
    notebook_id: Uuid,
    item_id: String,
    index: u32,
    answer: String,
) -> Result<Checked> {
    if answer.trim().is_empty() || answer.chars().count() > MAX_ANSWER {
        return invalid();
    }
    let question = crate::library::blocking(app, move |lib| {
        Ok(question(lib, notebook_id, &item_id, index))
    })
    .await??;
    check(ai.inner(), &question, &answer).await
}
