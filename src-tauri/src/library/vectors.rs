//! Chunk vectors in the index: storage, resumable bookkeeping and brute-force cosine search.
use super::embed::{decode, dot, encode};
use super::*;
use rusqlite::{params, params_from_iter, Connection};

/// Chunks that still need a vector, oldest first.
pub(super) fn missing(db: &Connection, limit: usize) -> Result<Vec<(i64, String)>> {
    let mut statement = db.prepare(
        "SELECT c.id,c.text FROM chunks c LEFT JOIN vectors v ON v.chunk_id=c.id
         WHERE v.chunk_id IS NULL ORDER BY c.id LIMIT ?",
    )?;
    let rows = statement.query_map([limit as i64], |r| Ok((r.get(0)?, r.get(1)?)))?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

/// Stores vectors for `(chunk id, text the vector was made from)`. A chunk that was rebuilt or
/// edited meanwhile no longer matches its text and is skipped, so it is embedded again later.
pub(super) fn store(
    db: &mut Connection,
    rows: &[(i64, String)],
    vectors: &[Vec<f32>],
) -> Result<()> {
    let tx = db.transaction()?;
    {
        let mut insert = tx.prepare(
            "INSERT OR REPLACE INTO vectors(chunk_id,dim,data)
             SELECT id,?,? FROM chunks WHERE id=? AND text=?",
        )?;
        for ((id, text), v) in rows.iter().zip(vectors) {
            insert.execute(params![v.len() as i64, encode(v), id, text])?;
        }
    }
    Ok(tx.commit()?)
}

/// `(chunks, chunks with a vector)`.
pub(super) fn counts(db: &Connection) -> Result<(u64, u64)> {
    Ok(db.query_row(
        "SELECT (SELECT COUNT(*) FROM chunks),(SELECT COUNT(*) FROM vectors)",
        [],
        |r| Ok((r.get::<_, i64>(0)? as u64, r.get::<_, i64>(1)? as u64)),
    )?)
}

/// Chunk ids by descending cosine to `query`, optionally only inside `docs`.
/// shortcut: brute force over every vector, fine to ~200k chunks; add an ANN index beyond that.
pub(super) fn nearest(
    db: &Connection,
    query: &[f32],
    docs: Option<&[String]>,
    limit: usize,
) -> Result<Vec<i64>> {
    let filter = docs.map_or(String::new(), |d| {
        format!(
            " JOIN chunks c ON c.id=v.chunk_id WHERE c.document_id IN ({})",
            vec!["?"; d.len()].join(",")
        )
    });
    let mut statement = db.prepare(&format!("SELECT v.chunk_id,v.data FROM vectors v{filter}"))?;
    let mut rows = statement.query(params_from_iter(docs.unwrap_or(&[])))?;
    let mut scored = Vec::new();
    while let Some(row) = rows.next()? {
        let data: Vec<u8> = row.get(1)?;
        match decode(&data) {
            Some(v) if v.len() == query.len() => {
                scored.push((dot(query, &v), row.get::<_, i64>(0)?))
            }
            _ => (), // another model's vectors: ignored until re-embedded
        }
    }
    scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
    Ok(scored.into_iter().take(limit).map(|s| s.1).collect())
}

/// Copies vectors of unchanged chunks (same document, same text) from the previous index, so a
/// rebuild does not throw away hours of embedding. Best effort: any failure drops them.
pub(super) fn carry(db: &Connection, old: &Path) {
    let Some(old) = old.to_str().filter(|_| old.is_file()) else {
        return;
    };
    let _ = db.execute("ATTACH DATABASE ? AS old", [old]).and_then(|_| {
        db.execute(
            "INSERT OR IGNORE INTO vectors(chunk_id,dim,data)
             SELECT n.id,v.dim,v.data FROM old.vectors v
             JOIN old.chunks o ON o.id=v.chunk_id
             JOIN chunks n ON n.document_id=o.document_id AND n.text=o.text",
            [],
        )
    });
    let _ = db.execute("DETACH DATABASE old", []);
}
