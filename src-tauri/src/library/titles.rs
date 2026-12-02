use super::{Library, Result};
use rusqlite::params_from_iter;
use std::collections::HashMap;
use uuid::Uuid;

impl Library {
    /// Indexed titles keyed by document ID. Missing documents are omitted. Call inside blocking.
    pub(crate) fn document_titles(&self, ids: &[Uuid]) -> Result<HashMap<String, String>> {
        if ids.is_empty() {
            return Ok(HashMap::new());
        }
        self.with_index(&self.vault()?, |db| {
            let mut titles = HashMap::new();
            for chunk in ids.chunks(500) {
                let placeholders = vec!["?"; chunk.len()].join(",");
                let mut statement = db.prepare(&format!(
                    "SELECT id, title FROM documents WHERE id IN ({placeholders})"
                ))?;
                let rows = statement
                    .query_map(params_from_iter(chunk.iter().map(Uuid::to_string)), |row| {
                        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
                    })?;
                for row in rows {
                    let (id, title) = row?;
                    titles.insert(id, title);
                }
            }
            Ok(titles)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::tests::{indexed_vault, setup};

    #[test]
    fn empty_selection_does_not_open_the_index() {
        let (_temp, lib) = setup();
        assert!(lib.document_titles(&[]).unwrap().is_empty());
        assert!(!lib.cache.exists());
    }

    #[test]
    fn missing_documents_are_omitted() {
        let (_temp, lib, _) = indexed_vault(&[("Other.md", "Some text")]);
        assert!(lib.document_titles(&[Uuid::nil()]).unwrap().is_empty());
    }

    #[test]
    fn titles_on_both_sides_of_the_sqlite_parameter_limit_are_returned() {
        let (_temp, lib, docs) = indexed_vault(&[("A.md", "Alpha"), ("B.md", "Bravo")]);
        // Bundled SQLite permits 32,766 parameters per statement.
        let mut ids = vec![Uuid::nil(); 32_768];
        ids[0] = docs[0].1;
        ids[32_767] = docs[1].1;
        let expected = docs
            .into_iter()
            .map(|(title, id)| (id.to_string(), title))
            .collect();
        assert_eq!(lib.document_titles(&ids).unwrap(), expected);
    }
}
