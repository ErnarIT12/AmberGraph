//! Chunk vectors in the index: storage, resumable bookkeeping and brute-force cosine search.
use super::embed::{decode, dot, encode};
use super::*;
use rusqlite::{params, Connection};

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

/// Packed SQLite rows of the query's dimension. No database handle or transaction
/// survives the read, so imports and index replacement can run during scoring.
pub(super) struct Snapshot {
    ids: Vec<i64>,
    data: Vec<u8>,
    width: usize,
}

pub(super) struct Neighbor<'a> {
    pub id: i64,
    pub cosine: f32,
    pub bytes: &'a [u8],
}

/// Whether any chunk of `docs` (any chunk when `None`) has a vector.
pub(super) fn any(db: &Connection, docs: Option<&[String]>) -> Result<bool> {
    let mut sql = String::from("SELECT EXISTS(SELECT 1 FROM vectors v");
    if let Some(docs) = docs {
        sql.push_str(&format!(
            " JOIN chunks c ON c.id=v.chunk_id WHERE c.document_id IN ({})",
            vec!["?"; docs.len()].join(",")
        ));
    }
    sql.push(')');
    Ok(db.query_row(
        &sql,
        rusqlite::params_from_iter(docs.unwrap_or_default()),
        |r| r.get(0),
    )?)
}

impl Snapshot {
    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    pub fn read(db: &Connection, dim: usize, docs: Option<&[String]>) -> Result<Self> {
        let width = dim.checked_mul(4).filter(|&n| n > 0).ok_or(Error::Model)?;
        let mut sql = String::from("SELECT v.chunk_id, v.data FROM vectors v");
        if docs.is_some() {
            sql.push_str(" JOIN chunks c ON c.id=v.chunk_id");
        }
        sql.push_str(" WHERE v.dim=?1 AND length(v.data)=?2");
        if let Some(docs) = docs {
            sql.push_str(&format!(
                " AND c.document_id IN ({})",
                vec!["?"; docs.len()].join(",")
            ));
        }
        let mut statement = db.prepare(&sql)?;
        statement.raw_bind_parameter(1, dim as i64)?;
        statement.raw_bind_parameter(2, width as i64)?;
        for (i, doc) in docs.unwrap_or_default().iter().enumerate() {
            statement.raw_bind_parameter(i + 3, doc)?;
        }
        let mut rows = statement.raw_query();
        let mut snapshot = Self {
            ids: Vec::new(),
            data: Vec::new(),
            width,
        };
        while let Some(row) = rows.next()? {
            snapshot.ids.push(row.get(0)?);
            snapshot
                .data
                .extend_from_slice(row.get_ref(1)?.as_blob().map_err(|_| Error::Database)?);
        }
        Ok(snapshot)
    }

    /// The `limit` best chunks, best first. A query of another width than the snapshot's has
    /// no neighbours.
    pub fn nearest(&self, query: &[f32], limit: usize) -> Vec<Neighbor<'_>> {
        if query.is_empty() || query.len() * 4 != self.width {
            return Vec::new();
        }
        let mut scored = Vec::with_capacity(self.ids.len());
        // Decode contiguous blocks, keeping scratch space bounded and avoiding an
        // allocation for each chunk. Dot products use the same order as the codec.
        for (block, ids) in self.data.chunks(self.width * 128).zip(self.ids.chunks(128)) {
            let values = decode(block).expect("validated f32 vector width");
            for ((vector, bytes), &id) in values
                .chunks_exact(query.len())
                .zip(block.chunks_exact(self.width))
                .zip(ids)
            {
                scored.push(Neighbor {
                    id,
                    cosine: dot(query, vector),
                    bytes,
                });
            }
        }
        let order =
            |a: &Neighbor, b: &Neighbor| b.cosine.total_cmp(&a.cosine).then(a.id.cmp(&b.id));
        if scored.len() > limit {
            scored.select_nth_unstable_by(limit, order);
            scored.truncate(limit);
        }
        scored.sort_unstable_by(order);
        scored
    }
}

/// Copies vectors of unchanged chunks (same document, same text) from the previous index, so a
/// rebuild does not throw away hours of embedding. A busy or locked database and a full disk
/// fail the rebuild, which keeps the previous index for the next try; any other failure (a
/// damaged index, one without vectors) drops them.
pub(super) fn carry(db: &Connection, old: &Path) -> Result<()> {
    use rusqlite::ErrorCode::{DatabaseBusy, DatabaseLocked, DiskFull};
    let Some(old) = old.to_str().filter(|_| old.is_file()) else {
        return Ok(());
    };
    let copied = db.execute("ATTACH DATABASE ? AS old", [old]).and_then(|_| {
        db.execute(
            // The unary + keeps SQLite off `chunks_document_start`, which would compare each
            // old vector with every chunk of its document; it indexes the texts instead.
            "INSERT OR IGNORE INTO vectors(chunk_id,dim,data)
             SELECT n.id,v.dim,v.data FROM old.vectors v
             JOIN old.chunks o ON o.id=v.chunk_id
             JOIN chunks n ON +n.document_id=o.document_id AND n.text=o.text",
            [],
        )
    });
    let _ = db.execute("DETACH DATABASE old", []);
    match copied {
        Err(error)
            if matches!(
                error.sqlite_error_code(),
                Some(DatabaseBusy | DatabaseLocked | DiskFull)
            ) =>
        {
            Err(error.into())
        }
        _ => Ok(()),
    }
}
