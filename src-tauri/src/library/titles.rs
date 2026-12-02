use super::{Library, Result};
use rusqlite::params_from_iter;
use std::collections::HashMap;
use uuid::Uuid;

impl Library {
    /// Indexed titles keyed by document ID. Missing documents are omitted.
    pub(crate) fn document_titles(&self, ids: &[Uuid]) -> Result<HashMap<String, String>> {
        self.with_index(&self.vault()?, |db| {
            let placeholders = vec!["?"; ids.len()].join(",");
            let mut statement = db.prepare(&format!(
                "SELECT id, title FROM documents WHERE id IN ({placeholders})"
            ))?;
            let rows = statement
                .query_map(params_from_iter(ids.iter().map(Uuid::to_string)), |row| {
                    Ok((row.get(0)?, row.get(1)?))
                })?;
            Ok(rows.collect::<rusqlite::Result<_>>()?)
        })
    }
}
