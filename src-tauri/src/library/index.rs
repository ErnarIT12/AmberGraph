use super::*;
use notes::Metadata;
use rusqlite::{params, Connection, OptionalExtension, Transaction};
use sha2::{Digest, Sha256};
use std::{borrow::Cow, ops::Range};

const SCHEMA_VERSION: i64 = 4;
const SCHEMA: &str = "
CREATE TABLE catalog(vault TEXT NOT NULL, dirty INTEGER NOT NULL);
CREATE TABLE documents(id TEXT PRIMARY KEY, title TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
 kind TEXT NOT NULL, source_sha256 TEXT);
CREATE TABLE skipped_paths(path TEXT NOT NULL, error TEXT NOT NULL);
CREATE INDEX documents_sha ON documents(source_sha256);
CREATE TABLE chunks(id INTEGER PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents,
 start INTEGER NOT NULL, end INTEGER NOT NULL, start_utf16 INTEGER NOT NULL,end_utf16 INTEGER NOT NULL, text TEXT NOT NULL,
 page INTEGER, page_end INTEGER);
CREATE INDEX chunks_document_start ON chunks(document_id,start);
CREATE TABLE vectors(chunk_id INTEGER PRIMARY KEY, dim INTEGER NOT NULL, data BLOB NOT NULL);
CREATE VIRTUAL TABLE terms USING fts5(tokens, tokenize='unicode61 remove_diacritics 0');";

#[derive(Debug, PartialEq, Serialize)]
pub struct Document {
    pub id: String,
    pub title: String,
    pub path: String,
    pub kind: String,
}

pub fn list(db: &Connection) -> Result<Vec<Document>> {
    let mut statement =
        db.prepare("SELECT id,title,path,kind FROM documents ORDER BY title,path")?;
    let rows = statement.query_map([], |r| {
        Ok(Document {
            id: r.get(0)?,
            title: r.get(1)?,
            path: r.get(2)?,
            kind: r.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<_>>()?)
}

pub fn skipped(db: &Connection) -> Result<Vec<scan::Skipped>> {
    let mut statement = db.prepare("SELECT path,error FROM skipped_paths ORDER BY path")?;
    let rows = statement.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    rows.map(|row| {
        let (path, error) = row?;
        let error = serde_json::from_str(&error).map_err(|_| Error::CorruptIndex)?;
        Ok(scan::Skipped { path, error })
    })
    .collect()
}

pub fn path(db: &Connection, id: &str) -> Result<Option<String>> {
    Ok(db
        .query_row("SELECT path FROM documents WHERE id=?", [id], |r| r.get(0))
        .optional()?)
}

// Return the header and the absolute byte position of the first body character.
fn frontmatter(note: &str) -> Option<(&str, usize)> {
    let mut lines = note.split_inclusive('\n');
    let opening = lines.next()?;
    if opening.trim_end() != "---" {
        return None;
    }
    let mut offset = opening.len();
    for line in lines {
        if line.trim_end() == "---" {
            return Some((&note[opening.len()..offset], offset + line.len()));
        }
        offset += line.len();
    }
    None
}

/// Kinds of imported notes whose page markers are read.
fn has_pages(kind: &str) -> bool {
    matches!(kind, "pdf" | "epub")
}

/// A note as search, embeddings and models read it: the page marker lines of an imported book
/// left out, with the way back to places in the saved note. Any other note reads as it is.
pub(crate) struct BookText<'a> {
    text: Cow<'a, str>,
    cuts: Vec<Cut>,
}

/// One marker line left out.
struct Cut {
    /// Where it was in the text without markers, in bytes and in UTF-16 units.
    byte: usize,
    unit: usize,
    /// How much is left out up to and including this line.
    bytes: usize,
    units: usize,
    /// The page that starts here, if the line says.
    page: Option<u32>,
}

impl<'a> BookText<'a> {
    /// Reads a full note: markers count only under Amber's frontmatter of a PDF or EPUB.
    pub fn from_note(note: &'a str) -> Self {
        let body = frontmatter(note).and_then(|(header, body)| {
            let meta: Metadata = serde_yaml_ng::from_str(header).ok()?;
            has_pages(&meta.kind).then_some(body)
        });
        Self::new(note, body)
    }

    /// `body`: where the markers may start, or `None` for a note without pages.
    fn new(note: &'a str, body: Option<usize>) -> Self {
        let (mut clean, mut cuts) = (String::new(), Vec::<Cut>::new());
        // Where the last marker ended, and where the next line starts.
        let (mut kept, mut at) = (0, body.unwrap_or(note.len()));
        let (mut unit, mut bytes, mut units) = (0, 0, 0);
        let (mut last, mut backwards) = (0, false);
        for line in note[at..].split_inclusive('\n') {
            let start = at;
            at += line.len();
            let Some(label) = cleanup::marker_label(line) else {
                continue;
            };
            let page = cleanup::page_number(label);
            if let Some(page) = page {
                backwards |= page < last;
                last = page;
            }
            clean.push_str(&note[kept..start]);
            unit += note[kept..start].encode_utf16().count();
            bytes += line.len();
            units += line.encode_utf16().count();
            cuts.push(Cut {
                byte: clean.len(),
                unit,
                bytes,
                units,
                page,
            });
            kept = at;
        }
        if cuts.is_empty() {
            return Self {
                text: note.into(),
                cuts,
            };
        }
        // Numbers that run backwards were changed by hand: none of them can be trusted.
        if backwards {
            cuts.iter_mut().for_each(|cut| cut.page = None);
        }
        clean.push_str(&note[kept..]);
        Self {
            text: clean.into(),
            cuts,
        }
    }

    /// The note without its marker lines.
    pub fn text(&self) -> &str {
        &self.text
    }

    /// The pages on which the passage at bytes `range` of `text` starts and ends.
    pub fn pages(&self, range: Range<usize>) -> (Option<u32>, Option<u32>) {
        let page = |cuts: usize| self.cuts[..cuts].last().and_then(|cut| cut.page);
        (
            page(self.cuts.partition_point(|cut| cut.byte <= range.start)),
            page(self.cuts.partition_point(|cut| cut.byte < range.end)),
        )
    }

    /// The bytes of the saved note that hold the passage at bytes `range` of `text`: markers
    /// within it are included, one just before or after it is not.
    pub fn raw_bytes(&self, range: Range<usize>) -> Range<usize> {
        let left_out = |cuts: usize| self.cuts[..cuts].last().map_or(0, |cut| cut.bytes);
        let start = self.cuts.partition_point(|cut| cut.byte <= range.start);
        let end = self.cuts.partition_point(|cut| cut.byte < range.end);
        let from = range.start + left_out(start);
        from..(range.end + left_out(end)).max(from)
    }

    /// Where the passage at UTF-16 offsets `raw` of the saved note is in `text`, in UTF-16
    /// units. `None` when an end falls inside a marker line.
    pub fn clean_units(&self, raw: Range<u32>) -> Option<Range<usize>> {
        let clean = |raw: u32| {
            let raw = raw as usize;
            let before = self.cuts.partition_point(|cut| cut.unit + cut.units <= raw);
            let at = raw - self.cuts[..before].last().map_or(0, |cut| cut.units);
            let inside = self.cuts.get(before).is_some_and(|cut| at > cut.unit);
            (!inside).then_some(at)
        };
        Some(clean(raw.start)?..clean(raw.end)?)
    }
}

pub(super) fn insert(
    tx: &Transaction,
    vault: &Path,
    file: &Path,
    note: &str,
    bom: usize,
) -> Result<()> {
    let path = file
        .strip_prefix(vault)
        .map_err(|_| Error::InvalidPath)?
        .components()
        .map(|c| c.as_os_str().to_str().ok_or(Error::InvalidPath))
        .collect::<Result<Vec<_>>>()?
        .join("/");
    let (header, start) = frontmatter(note).unwrap_or(("", 0));
    let (id, title, kind, sha, body_start) = match serde_yaml_ng::from_str::<Metadata>(header) {
        Ok(meta) if notes::KINDS.contains(&meta.kind.as_str()) => (
            meta.id,
            meta.title,
            meta.kind,
            Some(meta.source_sha256),
            start,
        ),
        _ => {
            let mut bytes = [0; 16];
            bytes.copy_from_slice(&Sha256::digest(path.as_bytes())[..16]);
            let title = file
                .file_stem()
                .and_then(|s| s.to_str())
                .ok_or(Error::InvalidPath)?;
            (
                uuid::Builder::from_custom_bytes(bytes).into_uuid(),
                title.to_owned(),
                "md".into(),
                None,
                if serde_yaml_ng::from_str::<serde_yaml_ng::Mapping>(header).is_ok() {
                    start
                } else {
                    0
                },
            )
        }
    };
    let id = id.to_string();
    let inserted = tx.execute("INSERT INTO documents(id,title,path,kind,source_sha256) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
        params![id,title,path,kind,sha])?;
    if inserted == 0 {
        return Err(Error::ConflictingId);
    }
    let mut chunk = tx.prepare(
        "INSERT INTO chunks(document_id,start,end,start_utf16,end_utf16,text,page,page_end) VALUES (?,?,?,?,?,?,?,?)",
    )?;
    let mut terms = tx.prepare("INSERT INTO terms(rowid,tokens) VALUES (?,?)")?;
    let stemmer = search::russian();
    let (mut previous_byte, mut previous_utf16) = (0, 0);
    let book = BookText::new(note, has_pages(&kind).then_some(body_start));
    // The frontmatter holds no markers, so the body starts at the same place without them.
    for (from, to) in search::chunks(&book.text()[body_start..]) {
        let clean = body_start + from..body_start + to;
        let text = &book.text()[clean.clone()];
        let (page, page_end) = book.pages(clean.clone());
        let Range {
            start: from,
            end: to,
        } = book.raw_bytes(clean);
        let tokens = search::analyze(text, &stemmer);
        let start_utf16 = previous_utf16 + note[previous_byte..from].encode_utf16().count();
        let end_utf16 = start_utf16 + note[from..to].encode_utf16().count();
        chunk.execute(params![
            id,
            (bom + from) as i64,
            (bom + to) as i64,
            start_utf16 as i64,
            end_utf16 as i64,
            text,
            page,
            page_end
        ])?;
        previous_byte = to;
        previous_utf16 = end_utf16;
        terms.execute(params![tx.last_insert_rowid(), tokens])?;
    }
    Ok(())
}

pub(super) fn inventory_matches(db: &Connection, vault: &Path) -> Result<bool> {
    use std::collections::BTreeSet;
    let mut paths =
        db.prepare("SELECT path FROM documents UNION ALL SELECT path FROM skipped_paths")?;
    let expected = paths
        .query_map([], |row| Ok(vault.join(row.get::<_, String>(0)?)))?
        .collect::<rusqlite::Result<BTreeSet<_>>>()?;
    let scan = scan::markdown(vault);
    let actual = scan
        .files
        .into_iter()
        .chain(scan.skipped.into_iter().map(|s| vault.join(s.path)))
        .collect::<BTreeSet<_>>();
    Ok(actual == expected)
}

// A missing or malformed catalog table means the cache is unusable.
fn cached_connection(path: &Path, vault: &Path) -> Result<Option<Connection>> {
    let db = Connection::open(path)?;
    let version: i64 = db.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    if version != SCHEMA_VERSION {
        return Ok(None);
    }
    let valid = db
        .query_row(
            "SELECT vault=? AND dirty=0 FROM catalog",
            [vault.to_str()],
            |r| r.get::<_, bool>(0),
        )
        .map_err(|e| match e.sqlite_error_code() {
            Some(rusqlite::ErrorCode::Unknown) | None => Error::CorruptIndex,
            Some(_) => Error::from(e),
        })?;
    let tables: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE name IN
             ('catalog','documents','skipped_paths','chunks','terms','vectors')",
            [],
            |r| r.get(0),
        )
        .map_err(Error::from)?;
    if tables != 6 {
        return Err(Error::CorruptIndex);
    }
    Ok(valid.then_some(db))
}

impl Library {
    pub(super) fn rebuild(&self, vault: &Path) -> Result<Vec<scan::Skipped>> {
        // An unreadable root must fail, not become a skipped "" path.
        fs::read_dir(vault)?;
        ensure_dir(&self.cache)?;
        let temp = NamedTempFile::new_in(&self.cache)?;
        let mut db = Connection::open(temp.path())?;
        let tx = db.transaction()?;
        tx.execute_batch(SCHEMA)?;
        tx.pragma_update(None, "user_version", SCHEMA_VERSION)?;
        tx.execute(
            "INSERT INTO catalog VALUES (?,0)",
            [vault.to_str().ok_or(Error::InvalidPath)?],
        )?;
        let mut scan = scan::markdown(vault);
        for file in std::mem::take(&mut scan.files) {
            match scan::read_note(&file)
                .and_then(|(note, bom)| insert(&tx, vault, &file, &note, bom))
            {
                Ok(()) => (),
                Err(error @ (Error::Database | Error::CorruptIndex)) => return Err(error),
                Err(error) => scan.skip(vault, &file, error),
            }
        }
        scan.skipped.sort_by(|a, b| a.path.cmp(&b.path));
        for item in &scan.skipped {
            let reason = serde_json::to_string(&item.error).map_err(|_| Error::Database)?;
            tx.execute(
                "INSERT INTO skipped_paths(path,error) VALUES (?,?)",
                params![item.path, reason],
            )?;
        }
        tx.commit()?;
        vectors::carry(&db, &self.cache.join("index.sqlite"))?;
        db.close().map_err(|_| Error::Database)?;
        temp.as_file().sync_all()?;
        temp.persist(self.cache.join("index.sqlite"))
            .map_err(|e| e.error)?;
        sync_dir(&self.cache)?;
        Ok(scan.skipped)
    }

    // A damaged data/FTS page may only be read after the catalog check.
    pub(super) fn with_index<T>(
        &self,
        vault: &Path,
        operation: impl Fn(Connection) -> Result<T>,
    ) -> Result<T> {
        match operation(self.connection(vault)?) {
            Err(Error::CorruptIndex) => {
                self.rebuild(vault)?;
                operation(self.connection(vault)?)
            }
            result => result,
        }
    }

    pub(super) fn connection(&self, vault: &Path) -> Result<Connection> {
        let path = self.cache.join("index.sqlite");
        if path.try_exists()? {
            match cached_connection(&path, vault) {
                Ok(Some(db)) => return Ok(db),
                Ok(None) | Err(Error::CorruptIndex) => (),
                Err(error) => return Err(error),
            }
        }
        self.rebuild(vault)?;
        Ok(Connection::open(path)?)
    }
}

impl Library {
    pub(super) fn read(&self, id: uuid::Uuid) -> Result<String> {
        let vault = self.vault()?;
        let id = id.to_string();
        let relative = self
            .with_index(&vault, |db| index::path(&db, &id))?
            .ok_or(Error::NotFound)?;
        let real = vault.join(relative).canonicalize().map_err(|e| {
            if e.kind() == io::ErrorKind::NotFound {
                Error::NotFound
            } else {
                e.into()
            }
        })?;
        if !real.starts_with(&vault) {
            return Err(Error::InvalidPath);
        }
        Ok(scan::read_note(&real)?.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::tests::indexed_vault;

    #[test]
    fn v2_cache_rebuilds_mixed_terms_and_carries_matching_vectors() {
        let (_temp, lib, _) = indexed_vault(&[("mixed.md", "Законов Қазақстан")]);
        let vault = lib.vault().unwrap();
        let mut old = lib.connection(&vault).unwrap();
        let chunks = vectors::missing(&old, 1).unwrap();
        vectors::store(&mut old, &chunks, &[vec![1.0, -2.5]]).unwrap();
        let bytes = |db: &Connection| -> Vec<u8> {
            db.query_row("SELECT data FROM vectors", [], |r| r.get(0))
                .unwrap()
        };
        let stored = bytes(&old);
        old.execute_batch(
            "DROP TABLE terms;
            ALTER TABLE chunks ADD COLUMN lang TEXT NOT NULL DEFAULT 'kk';
            CREATE VIRTUAL TABLE terms USING fts5(ru, kk, other);
            INSERT INTO terms(rowid,kk) SELECT id,lower(text) FROM chunks;
            PRAGMA user_version=2;",
        )
        .unwrap();
        drop(old);

        let db = lib.connection(&vault).unwrap();
        assert_eq!(
            db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            SCHEMA_VERSION
        );
        assert_eq!(vectors::counts(&db).unwrap(), (1, 1));
        assert_eq!(bytes(&db), stored);
        assert_eq!(
            search::find(&db, "законы", 5).unwrap()[0].snippet,
            "⟦Законов⟧ Қазақстан"
        );
    }

    #[test]
    fn v1_cache_without_vectors_rebuilds() {
        let (_temp, lib, _) = indexed_vault(&[("note.md", "Законов")]);
        let vault = lib.vault().unwrap();
        lib.connection(&vault)
            .unwrap()
            .execute_batch(
                "DROP TABLE vectors; DROP TABLE terms;
                CREATE VIRTUAL TABLE terms USING fts5(ru, kk, other);
                PRAGMA user_version=1;",
            )
            .unwrap();

        let db = lib.connection(&vault).unwrap();
        assert_eq!(vectors::counts(&db).unwrap(), (1, 0));
        assert_eq!(search::find(&db, "законы", 5).unwrap().len(), 1);
    }
}
