//! STUB: replaced by the extraction engine.

use super::{ConceptError, Draft, ExtractEvent, ExtractionPlan, Result};
use std::sync::Arc;
use tauri::{ipc::Channel, State};
use uuid::Uuid;

#[tauri::command]
pub async fn plan_extraction(_app: tauri::AppHandle, _document_id: Uuid) -> Result<ExtractionPlan> {
    Err(ConceptError::NotFound.into())
}

#[tauri::command]
pub async fn extract_concepts(
    _app: tauri::AppHandle,
    _ai: State<'_, Arc<crate::ai::Engine>>,
    _document_id: Uuid,
    _request_id: String,
    _on_event: Channel<ExtractEvent>,
) -> Result<Draft> {
    Err(ConceptError::NotFound.into())
}

#[tauri::command]
pub async fn cancel_extraction(_request_id: String) {}

#[tauri::command]
pub async fn load_concept_draft(app: tauri::AppHandle, document_id: Uuid) -> Result<Option<Draft>> {
    super::draft::load(&super::draft::dir(&app)?, document_id)
}

#[tauri::command]
pub async fn discard_concept_draft(app: tauri::AppHandle, document_id: Uuid) -> Result<()> {
    super::draft::remove(&super::draft::dir(&app)?, document_id)
}
