//! STUB: replaced by the concept store (Markdown files in `<vault>/Concepts`).

use super::{AcceptedConcept, Concept, ConceptError, ConceptMark, Result};
use std::path::Path;
use uuid::Uuid;

/// All confirmed concepts in the vault.
pub fn load_all(_vault: &Path) -> Result<Vec<Concept>> {
    Ok(vec![])
}

#[tauri::command]
pub async fn list_concepts(_app: tauri::AppHandle) -> Result<Vec<Concept>> {
    Ok(vec![])
}

#[tauri::command]
pub async fn concept_marks(_app: tauri::AppHandle, _document_id: Uuid) -> Result<Vec<ConceptMark>> {
    Ok(vec![])
}

#[tauri::command]
pub async fn delete_concept(_app: tauri::AppHandle, _concept_id: Uuid) -> Result<()> {
    Err(ConceptError::NotFound.into())
}

#[tauri::command]
pub async fn save_concepts(
    _app: tauri::AppHandle,
    _document_id: Uuid,
    _concepts: Vec<AcceptedConcept>,
) -> Result<Vec<Concept>> {
    Err(ConceptError::NotFound.into())
}
