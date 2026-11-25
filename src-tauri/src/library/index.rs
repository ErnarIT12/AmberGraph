use super::*;
use notes::Metadata;
use rusqlite::{params, Connection, Transaction};
use sha2::{Digest, Sha256};

const SCHEMA: &str = "
CREATE TABLE catalog(vault TEXT NOT NULL, dirty INTEGER NOT NULL);
CREATE TABLE documents(id TEXT PRIMARY KEY, title TEXT NOT NULL, path TEXT NOT NULL UNIQUE,
 kind TEXT NOT NULL, source_sha256 TEXT);
CREATE TABLE skipped_paths(path TEXT PRIMARY KEY);
CREATE INDEX documents_sha ON documents(source_sha256);
CREATE TABLE chunks(id INTEGER PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents,
 start INTEGER NOT NULL, end INTEGER NOT NULL, lang TEXT NOT NULL, text TEXT NOT NULL);
CREATE VIRTUAL TABLE terms USING fts5(ru, kk, other, tokenize='unicode61 remove_diacritics 0');";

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

pub(super) fn insert(tx: &Transaction, vault: &Path, file: &Path, note: &str) -> Result<()> {
    let path = file
        .strip_prefix(vault)
        .map_err(|_| Error::InvalidPath)?
        .components()
        .map(|c| c.as_os_str().to_str().ok_or(Error::InvalidPath))
        .collect::<Result<Vec<_>>>()?
        .join("/");
    let (header, start) = frontmatter(note).unwrap_or(("", 0));
    let (id, title, kind, sha, body_start) = match serde_yaml_ng::from_str::<Metadata>(header) {
        Ok(meta) if matches!(meta.kind.as_str(), "md" | "txt" | "pdf") => (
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
    let mut chunk =
        tx.prepare("INSERT INTO chunks(document_id,start,end,lang,text) VALUES (?,?,?,?,?)")?;
    let mut terms = tx.prepare("INSERT INTO terms(rowid,ru,kk,other) VALUES (?,?,?,?)")?;
    let stemmer = search::russian();
    for (from, to) in search::chunks(&note[body_start..]) {
        let (from, to) = (body_start + from, body_start + to);
        let text = &note[from..to];
        let (lang, tokens) = search::analyze(text, &stemmer);
        chunk.execute(params![id, from as i64, to as i64, lang, text])?;
        let mut fields = ["", "", ""];
        fields[match lang {
            "ru" => 0,
            "kk" => 1,
            _ => 2,
        }] = &tokens;
        terms.execute(params![
            tx.last_insert_rowid(),
            fields[0],
            fields[1],
            fields[2]
        ])?;
    }
    Ok(())
}

fn markdown_files(vault: &Path) -> Result<Vec<PathBuf>> {
    let mut dirs = vec![vault.to_owned()];
    let mut files = Vec::new();
    while let Some(dir) = dirs.pop() {
        for entry in fs::read_dir(dir)? {
            let entry = entry?;
            let kind = entry.file_type()?;
            let path = entry.path();
            if kind.is_symlink() || (!kind.is_file() && !kind.is_dir()) {
                continue;
            }
            // A Windows junction may present as a directory.
            if path.canonicalize()? != path {
                continue;
            }
            if kind.is_dir() {
                dirs.push(path);
            } else if path
                .extension()
                .is_some_and(|s| s.eq_ignore_ascii_case("md"))
            {
                files.push(path);
            }
        }
    }
    files.sort();
    Ok(files)
}

pub(super) fn inventory_matches(db: &Connection, vault: &Path) -> Result<bool> {
    let mut paths =
        db.prepare("SELECT path FROM documents UNION ALL SELECT path FROM skipped_paths")?;
    let expected = paths
        .query_map([], |row| Ok(vault.join(row.get::<_, String>(0)?)))?
        .collect::<rusqlite::Result<std::collections::BTreeSet<_>>>()?;
    Ok(markdown_files(vault)?.into_iter().eq(expected))
}

impl Library {
    pub(super) fn rebuild(&self, vault: &Path) -> Result<()> {
        ensure_dir(&self.cache)?;
        let temp = NamedTempFile::new_in(&self.cache)?;
        let mut db = Connection::open(temp.path())?;
        let tx = db.transaction()?;
        tx.execute_batch(SCHEMA)?;
        tx.execute(
            "INSERT INTO catalog VALUES (?,0)",
            [vault.to_str().ok_or(Error::InvalidPath)?],
        )?;
        for file in markdown_files(vault)? {
            let note = match fs::read_to_string(&file) {
                Ok(note) => note,
                Err(e) if e.kind() == io::ErrorKind::InvalidData => {
                    // A binary file with a Markdown extension is not a note.
                    // Keep its path in the inventory without indexing its bytes.
                    let relative = file.strip_prefix(vault).map_err(|_| Error::InvalidPath)?;
                    tx.execute(
                        "INSERT INTO skipped_paths VALUES (?)",
                        [relative.to_str().ok_or(Error::InvalidPath)?],
                    )?;
                    continue;
                }
                Err(e) => return Err(e.into()),
            };
            insert(&tx, vault, &file, &note)?;
        }
        tx.commit()?;
        db.close().map_err(|_| Error::Database)?;
        temp.as_file().sync_all()?;
        temp.persist(self.cache.join("index.sqlite"))
            .map_err(|e| e.error)?;
        sync_dir(&self.cache)
    }

    pub(super) fn connection(&self, vault: &Path) -> Result<Connection> {
        let path = self.cache.join("index.sqlite");
        if path.try_exists()? {
            let db = Connection::open(&path)?;
            let valid = db.query_row(
                "SELECT vault=? AND dirty=0 FROM catalog",
                [vault.to_str().ok_or(Error::InvalidPath)?],
                |row| row.get::<_, bool>(0),
            )?;
            if valid {
                return Ok(db);
            }
        }
        self.rebuild(vault)?;
        Ok(Connection::open(path)?)
    }
}
