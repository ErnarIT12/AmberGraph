use super::*;
use rusqlite::{Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::time::{SystemTime, UNIX_EPOCH};
use uuid::Uuid;

/// Largest Markdown a file may produce.
pub(super) const MAX_BYTES: u64 = 50 * 1024 * 1024;
/// Largest input file. Textbooks are mostly images (55-76 MB seen), so this is far above
/// `MAX_BYTES`; the text they produce is still held to that. It bounds the memory a read takes.
pub(super) const MAX_FILE_BYTES: u64 = 300 * 1024 * 1024;
const MAX_IMPORT_PATHS: usize = 1000;
/// Note kinds written by an import; other frontmatter is treated as a hand-written note.
pub(super) const KINDS: [&str; 15] = [
    "md", "txt", "pdf", "docx", "pptx", "web", "text", "html", "epub", "odt", "odp", "rtf",
    "table", "code", "youtube",
];

/// A converted file: its own title, if any, and its Markdown.
type Extracted = (Option<String>, String);

#[derive(Debug, Deserialize, Serialize)]
pub(super) struct Metadata {
    pub id: Uuid,
    pub title: String,
    /// Local files only; a web page or a downloaded textbook has `source_url` instead.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_path: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_url: Option<String>,
    pub source_sha256: String,
    pub imported_at: u64,
    pub kind: String,
}

#[derive(Debug, Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum Outcome {
    Imported { document_id: String },
    Existing { document_id: String },
    Failed { error: Error },
}

#[derive(Debug, Serialize)]
pub struct ImportResult {
    pub path: PathBuf,
    #[serde(flatten)]
    pub outcome: Outcome,
}

/// The text of a PDF. `bytes` are dropped once parsed, before the text is extracted.
fn pdf_text(bytes: Vec<u8>) -> Result<String> {
    pdf_text_within(bytes, MAX_BYTES as usize)
}

fn pdf_text_within(bytes: Vec<u8>, cap: usize) -> Result<String> {
    let doc = lopdf::Document::load_mem_with_options(
        &bytes,
        lopdf::LoadOptions::with_max_decompressed_size(cap),
    )
    .map_err(|_| Error::InvalidPdf)?;
    drop(bytes);
    if doc.is_encrypted() {
        return Err(Error::InvalidPdf);
    }
    let pages = doc.get_pages().into_keys().collect::<Vec<_>>();
    let mut sections = Vec::with_capacity(pages.len());
    let mut size = 0usize;
    for page in pages {
        // Each page gets only what the pages before it left of the budget.
        let left = cap.saturating_sub(size + 1);
        if left == 0 {
            return Err(Error::TooLarge);
        }
        let extracted = match doc.extract_text_with_limit(&[page], left) {
            Ok(text) => text,
            Err(lopdf::Error::Decompress(lopdf::DecompressError::MemoryLimitExceeded {
                ..
            })) => return Err(Error::TooLarge),
            Err(_) => return Err(Error::InvalidPdf),
        };
        size += extracted.len() + 1;
        if size > cap {
            return Err(Error::TooLarge);
        }
        sections.push(cleanup::join_words(&extracted.replace('\0', "")));
    }
    // Read the page numbers before they go with the running lines.
    let numbers: Vec<_> = sections.iter().map(|s| cleanup::edge_numbers(s)).collect();
    cleanup::drop_running_lines(&mut sections);
    let pages = cleanup::printed_pages(&numbers);
    // A page runs on into the next without a gap, so that a sentence over the two reads as one.
    let mut text = String::new();
    for (at, section) in sections.iter().enumerate() {
        let section = section.trim();
        if section.is_empty() {
            continue;
        }
        if !text.is_empty() {
            text.push('\n');
        }
        if let Some(page) = pages.as_ref().and_then(|pages| pages[at]) {
            text.push_str(&cleanup::marker(page));
            text.push('\n');
        }
        text.push_str(&cleanup::escape_markers(section));
    }
    if text.len() > cap {
        return Err(Error::TooLarge);
    }
    if text.is_empty() {
        return Err(Error::NoText);
    }
    Ok(text)
}

fn sources_dir(vault: &Path) -> Result<PathBuf> {
    // Never follow a redirected Sources directory, including Windows junctions.
    crate::mdfile::ensure_checked_dir(&vault.join("Sources"))
}

fn import_one(db: &mut Connection, vault: &Path, input: &Path) -> Result<Outcome> {
    validate_path(input)?;
    let path = input.canonicalize().map_err(|_| Error::InvalidPath)?;
    let meta = fs::metadata(&path)?;
    if !meta.is_file() {
        return Err(Error::InvalidPath);
    }
    let kind = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    import_file(db, vault, path, meta.len(), &kind, None)
}

/// A downloaded file's own title and place of origin, used instead of what the file says.
struct Download<'a> {
    title: &'a str,
    url: &'a str,
}

/// The file at `path` (`len` bytes), read as a file with extension `kind`.
fn import_file(
    db: &mut Connection,
    vault: &Path,
    path: PathBuf,
    len: u64,
    kind: &str,
    download: Option<Download>,
) -> Result<Outcome> {
    let note_kind = formats::kind(kind).ok_or(Error::UnsupportedFormat)?;
    let cap = input_cap(kind);
    let (digest, (title, text)) = if kind == "epub" {
        // A book can be mostly images: hash it as a stream and read only the text parts.
        let digest = hash_file(&path, len, cap)?;
        if let Some(outcome) = existing(db, &format!("{digest:x}"))? {
            return Ok(outcome);
        }
        (digest, finish(kind, epub_text(&path)?)?)
    } else {
        let bytes = read_limited(&path, len, cap)?;
        let digest = Sha256::digest(&bytes);
        if let Some(outcome) = existing(db, &format!("{digest:x}"))? {
            return Ok(outcome);
        }
        (digest, convert(kind, bytes)?)
    };
    let hash = format!("{digest:x}");
    let (title, origin) = match download {
        Some(from) => (from.title.to_owned(), Origin::Url(from.url.to_owned())),
        None => {
            let title = match title {
                Some(title) => title,
                None => path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .ok_or(Error::InvalidPath)?
                    .to_owned(),
            };
            (title, Origin::File(path))
        }
    };
    store(
        db,
        vault,
        &digest,
        hash,
        note_kind.into(),
        title,
        origin,
        &text,
    )
}

/// Largest input file of `ext`. Only books, mostly images, are much larger than the text they
/// hold; everything else is held to the size of its text.
fn input_cap(ext: &str) -> u64 {
    match ext {
        "pdf" | "epub" => MAX_FILE_BYTES,
        _ => MAX_BYTES,
    }
}

/// SHA-256 of the file, read in chunks; refuses one over `cap`, also if it grows meanwhile.
fn hash_file(path: &Path, len: u64, cap: u64) -> Result<sha2::digest::Output<Sha256>> {
    if len > cap {
        return Err(Error::TooLarge);
    }
    let mut file = File::open(path)?.take(cap + 1);
    let (mut hasher, mut chunk, mut total) = (Sha256::new(), vec![0u8; 1 << 16], 0u64);
    loop {
        let n = file.read(&mut chunk)?;
        if n == 0 {
            break;
        }
        total += n as u64;
        hasher.update(&chunk[..n]);
    }
    if total > cap {
        return Err(Error::TooLarge);
    }
    Ok(hasher.finalize())
}

/// An EPUB read from disk; a parser failure is this item's alone.
fn epub_text(path: &Path) -> Result<Extracted> {
    let file = File::open(path)?;
    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| epub::extract(file)))
        .map_err(|_| Error::InvalidDocument)?
}

/// The whole file, refusing one over `cap` (also if it grows while being read).
fn read_limited(path: &Path, len: u64, cap: u64) -> Result<Vec<u8>> {
    if len > cap {
        return Err(Error::TooLarge);
    }
    let mut bytes = Vec::with_capacity(len as usize);
    File::open(path)?.take(cap + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 > cap {
        return Err(Error::TooLarge);
    }
    Ok(bytes)
}

/// The title (if the file has one) and Markdown of a file with extension `ext`.
fn convert(ext: &str, bytes: Vec<u8>) -> Result<Extracted> {
    if ext == "pdf" {
        let text = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| pdf_text(bytes)))
            .map_err(|_| Error::InvalidPdf)??;
        return finish(ext, (None, text));
    }
    // Isolate parser failures to this batch item.
    let isolated = |f: fn(&[u8]) -> Result<Extracted>, error: Error| {
        std::panic::catch_unwind(|| f(&bytes)).map_err(|_| error)?
    };
    let (title, text) = match ext {
        "docx" => isolated(docx::extract, Error::InvalidDocument)?,
        "pptx" => isolated(pptx::extract, Error::InvalidDocument)?,
        "odt" | "odp" => isolated(opendoc::extract, Error::InvalidDocument)?,
        "rtf" => isolated(rtf::extract, Error::InvalidDocument)?,
        "csv" => table::extract(&bytes, None)?,
        "tsv" => table::extract(&bytes, Some('\t'))?,
        "xlsx" => isolated(xlsx::extract, Error::InvalidDocument)?,
        "html" | "htm" => isolated(html_file, Error::InvalidDocument)?,
        "md" | "txt" => {
            let text = String::from_utf8(bytes).map_err(|_| Error::InvalidText)?;
            (None, text)
        }
        _ => code::extract(&bytes, ext)?,
    };
    finish(ext, (title, text))
}

/// Strips NULs from extracted text and refuses a file with none.
fn finish(ext: &str, (title, text): Extracted) -> Result<Extracted> {
    // Extracted text may carry stray NULs; raw text files with one are not text.
    let raw = matches!(ext, "md" | "txt" | "csv" | "tsv") || formats::kind(ext) == Some("code");
    let text = if !text.contains('\0') {
        text
    } else if raw {
        return Err(Error::InvalidText);
    } else {
        text.replace('\0', "")
    };
    if !matches!(ext, "md" | "txt") && text.trim().is_empty() {
        return Err(Error::NoText);
    }
    Ok((title, text))
}

fn html_file(bytes: &[u8]) -> Result<Extracted> {
    html::to_markdown(&web::decode_bytes(bytes, None))
}

fn existing(db: &Connection, hash: &str) -> Result<Option<Outcome>> {
    Ok(db
        .query_row(
            "SELECT id FROM documents WHERE source_sha256=?1",
            [hash],
            |row| row.get::<_, String>(0),
        )
        .optional()?
        .map(|document_id| Outcome::Existing { document_id }))
}

enum Origin {
    File(PathBuf),
    Url(String),
    /// Pasted text has no source.
    Pasted,
}

/// A web page fetched by `web::fetch`, saved like any other source.
fn import_page(db: &mut Connection, vault: &Path, page: &web::Page) -> Result<Outcome> {
    let digest = Sha256::digest(&page.bytes);
    let hash = format!("{digest:x}");
    if let Some(outcome) = existing(db, &hash)? {
        return Ok(outcome);
    }
    let html = web::decode(page);
    let (title, text) = if page.plain {
        (None, html)
    } else {
        html::to_markdown(&html)?
    };
    if text.contains('\0') {
        return Err(Error::InvalidText);
    }
    if text.trim().is_empty() {
        return Err(Error::NoText);
    }
    let title = title.unwrap_or_else(|| page.url.host_str().unwrap_or("web").to_owned());
    let origin = Origin::Url(page.url.to_string());
    store(db, vault, &digest, hash, "web".into(), title, origin, &text)
}

/// A YouTube transcript from `youtube::fetch_transcript`, saved as a `youtube` source.
fn import_video(db: &mut Connection, vault: &Path, video: &youtube::Transcript) -> Result<Outcome> {
    let digest = Sha256::digest(&video.raw);
    let hash = format!("{digest:x}");
    if let Some(outcome) = existing(db, &hash)? {
        return Ok(outcome);
    }
    let origin = Origin::Url(youtube::watch_url(&video.id));
    let title = video.title.clone();
    store(
        db,
        vault,
        &digest,
        hash,
        "youtube".into(),
        title,
        origin,
        &video.markdown,
    )
}

const MAX_PASTED_BYTES: usize = 2 * 1024 * 1024;
pub(super) const MAX_TITLE_CHARS: usize = 200;
const DERIVED_TITLE_CHARS: usize = 80;

/// Pasted text saved as a source. Line endings are normalised before hashing, so the same
/// text pasted twice is one document.
fn import_pasted(db: &mut Connection, vault: &Path, title: &str, text: &str) -> Result<Outcome> {
    if text.len() > MAX_PASTED_BYTES {
        return Err(Error::TooLarge);
    }
    if text.contains('\0') {
        return Err(Error::InvalidText);
    }
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let text = text.trim();
    if text.is_empty() {
        return Err(Error::NoText);
    }
    let clean = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    let title = clean(title);
    let title = if title.is_empty() {
        let first = text.lines().map(clean).find(|l| !l.is_empty());
        first
            .unwrap_or_default()
            .chars()
            .take(DERIVED_TITLE_CHARS)
            .collect()
    } else if title.chars().count() > MAX_TITLE_CHARS {
        return Err(Error::TitleTooLong);
    } else {
        title
    };
    let digest = Sha256::digest(text.as_bytes());
    let hash = format!("{digest:x}");
    if let Some(outcome) = existing(db, &hash)? {
        return Ok(outcome);
    }
    store(
        db,
        vault,
        &digest,
        hash,
        "text".into(),
        title,
        Origin::Pasted,
        text,
    )
}

/// Count the UTF-8 bytes of the entire addition before growing the output buffer.
pub(super) fn append_markdown(out: &mut String, parts: &[&str], cap: u64) -> Result<()> {
    let added: u64 = parts.iter().map(|s| s.len() as u64).sum();
    if added > cap.saturating_sub(out.len() as u64) {
        return Err(Error::TooLarge);
    }
    for part in parts {
        out.push_str(part);
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn store(
    db: &mut Connection,
    vault: &Path,
    digest: &[u8],
    hash: String,
    kind: String,
    title: String,
    origin: Origin,
    text: &str,
) -> Result<Outcome> {
    let mut id_bytes = [0; 16];
    id_bytes.copy_from_slice(&digest[..16]);
    let (source_path, source_url) = match origin {
        Origin::File(path) => (Some(path), None),
        Origin::Url(url) => (None, Some(url)),
        Origin::Pasted => (None, None),
    };
    let meta = Metadata {
        id: uuid::Builder::from_custom_bytes(id_bytes).into_uuid(),
        title: title.chars().take(MAX_TITLE_CHARS).collect(),
        source_path,
        source_url,
        source_sha256: hash,
        kind,
        imported_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_err(|_| Error::Io)?
            .as_secs(),
    };
    let header = serde_yaml_ng::to_string(&meta).map_err(|_| Error::InvalidNote)?;
    let text = text.trim_start_matches('\u{feff}');
    let mut note = String::new();
    append_markdown(
        &mut note,
        &["---\n", &header, "---\n", text],
        scan::MAX_NOTE_BYTES,
    )?;
    let target = sources_dir(vault)?.join(format!("{}.md", meta.id));
    // The vault is authoritative. The persisted dirty flag covers a crash
    // between publishing the note and committing its derived rows.
    let tx = db.transaction()?;
    index::insert(&tx, vault, &target, &note, 0)?;
    atomic_write(&target, note.as_bytes(), false)?;
    tx.commit()?;
    Ok(Outcome::Imported {
        document_id: meta.id.to_string(),
    })
}

impl Library {
    pub(super) fn import(&self, paths: &[PathBuf]) -> Result<Vec<ImportResult>> {
        if paths.len() > MAX_IMPORT_PATHS {
            return Err(Error::InvalidPath);
        }
        let vault = self.vault()?;
        self.with_index(&vault, |db| {
            self.import_batch(&vault, db, paths, &|db, path| import_one(db, &vault, path))
        })
    }

    /// Saves a downloaded file of extension `kind` through the file pipeline, under `title` and
    /// with `url` as its source: the temporary `file` is not recorded.
    pub(super) fn import_download(
        &self,
        file: &Path,
        kind: &str,
        title: &str,
        url: &str,
    ) -> Result<ImportResult> {
        let vault = self.vault()?;
        let paths = [PathBuf::from(url)];
        let mut results = self.with_index(&vault, |db| {
            self.import_batch(&vault, db, &paths, &|db, _| {
                let len = fs::metadata(file)?.len();
                let from = Download { title, url };
                import_file(db, &vault, file.to_owned(), len, kind, Some(from))
            })
        })?;
        results.pop().ok_or(Error::Worker)
    }

    /// Saves an already fetched page; `url` is what the user asked for.
    pub(super) fn import_url(&self, url: &str, page: &web::Page) -> Result<ImportResult> {
        let vault = self.vault()?;
        let paths = [PathBuf::from(url)];
        let mut results = self.with_index(&vault, |db| {
            self.import_batch(&vault, db, &paths, &|db, _| import_page(db, &vault, page))
        })?;
        results.pop().ok_or(Error::Worker)
    }

    /// Saves a fetched YouTube transcript; `url` is what the user asked for.
    pub(super) fn import_transcript(
        &self,
        url: &str,
        video: &youtube::Transcript,
    ) -> Result<ImportResult> {
        let vault = self.vault()?;
        let paths = [PathBuf::from(url)];
        let mut results = self.with_index(&vault, |db| {
            self.import_batch(&vault, db, &paths, &|db, _| import_video(db, &vault, video))
        })?;
        results.pop().ok_or(Error::Worker)
    }

    /// Saves pasted text as a source.
    pub(super) fn import_text(&self, title: &str, text: &str) -> Result<ImportResult> {
        let vault = self.vault()?;
        let paths = [PathBuf::from(title)];
        let mut results = self.with_index(&vault, |db| {
            self.import_batch(&vault, db, &paths, &|db, _| {
                import_pasted(db, &vault, title, text)
            })
        })?;
        results.pop().ok_or(Error::Worker)
    }

    fn import_batch(
        &self,
        vault: &Path,
        mut db: Connection,
        paths: &[PathBuf],
        one: &dyn Fn(&mut Connection, &Path) -> Result<Outcome>,
    ) -> Result<Vec<ImportResult>> {
        // Notes can be moved, copied in, or removed by an external editor.
        if !index::inventory_matches(&db, vault)? {
            drop(db);
            self.rebuild(vault)?;
            db = self.connection(vault)?;
        }
        db.execute("UPDATE catalog SET dirty=1", [])?;
        let mut consistent = true;
        let results = paths
            .iter()
            .map(|path| {
                let outcome = match one(&mut db, path) {
                    Ok(outcome) => outcome,
                    Err(Error::CorruptIndex) => return Err(Error::CorruptIndex),
                    Err(error) => {
                        if matches!(error, Error::Io | Error::PermissionDenied | Error::Database) {
                            consistent = false;
                        }
                        Outcome::Failed { error }
                    }
                };
                Ok(ImportResult {
                    path: path.clone(),
                    outcome,
                })
            })
            .collect::<Result<Vec<_>>>()?;
        if consistent {
            db.execute("UPDATE catalog SET dirty=0", [])?;
        }
        Ok(results)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A PDF with one page per entry; each page's lines are `(y, bytes)` in Helvetica.
    fn pdf_of(pages: &[Vec<(i64, &[u8])>]) -> Vec<u8> {
        use lopdf::content::{Content, Operation};
        use lopdf::{dictionary, Document, Object, Stream};
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font = doc.add_object(dictionary! {
            "Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica",
            "Encoding" => "WinAnsiEncoding",
        });
        let resources = doc.add_object(dictionary! { "Font" => dictionary! { "F1" => font } });
        let mut kids = Vec::new();
        for lines in pages {
            let mut ops = Vec::new();
            for (y, text) in lines {
                ops.push(Operation::new("BT", vec![]));
                ops.push(Operation::new("Tf", vec!["F1".into(), 12.into()]));
                ops.push(Operation::new("Td", vec![50.into(), (*y).into()]));
                ops.push(Operation::new("Tj", vec![Object::string_literal(*text)]));
                ops.push(Operation::new("ET", vec![]));
            }
            let content = Content { operations: ops }.encode().unwrap();
            let content = doc.add_object(Stream::new(dictionary! {}, content));
            let page = doc.add_object(
                dictionary! { "Type" => "Page", "Parent" => pages_id, "Contents" => content },
            );
            kids.push(page.into());
        }
        let count = kids.len() as i64;
        doc.objects.insert(
            pages_id,
            dictionary! {
                "Type" => "Pages", "Kids" => kids, "Count" => count, "Resources" => resources,
                "MediaBox" => vec![0.into(), 0.into(), 595.into(), 842.into()],
            }
            .into(),
        );
        let catalog = doc.add_object(dictionary! { "Type" => "Catalog", "Pages" => pages_id });
        doc.trailer.set("Root", catalog);
        let mut bytes = Vec::new();
        doc.save_to(&mut bytes).unwrap();
        bytes
    }

    #[test]
    fn pdf_text_loses_hyphenation_and_running_headers() {
        let pages: Vec<Vec<(i64, &[u8])>> = [
            (
                &b"Topic one: spect-"[..],
                &b"rum of light, north-west, Altyn-Orda."[..],
                &b"1"[..],
            ),
            (b"Topic two: Pas- cal law", b"is about pressure", b"2"),
            (b"Topic three: galvano-", b"plating", b"3"),
        ]
        .into_iter()
        .map(|(a, b, n)| {
            vec![
                (800, &b"Physics Grade 8"[..]),
                (700, a),
                (680, b),
                (660, &b"Answer: 12"[..]),
                (640, &b"x = 5"[..]),
                (620, &b"1991"[..]),
                (600, &b"Solution."[..]),
                (50, n),
            ]
        })
        .collect();
        let text = pdf_text(pdf_of(&pages)).unwrap();
        assert!(
            !text.contains("Physics") && !text.contains('\u{ad}'),
            "{text}"
        );
        for word in [
            "spectrum of light",
            "north-west",
            "Altyn-Orda",
            "Pascal law",
        ] {
            assert!(text.contains(word), "{word}: {text}");
        }
        assert!(text.contains("galvanoplating"), "{text}");
        assert!(
            !text.lines().any(|l| matches!(l.trim(), "1" | "2" | "3")),
            "{text}"
        );
        // Body lines that repeat on every page are not headers.
        for line in ["Answer: 12", "x = 5", "1991", "Solution."] {
            assert_eq!(text.matches(line).count(), 3, "{line}: {text}");
        }
    }

    /// A book of `pages` physical pages with five lines of text and, where `number` gives one,
    /// a number at the foot.
    fn numbered_pdf(pages: usize, number: impl Fn(usize) -> Option<String>) -> Vec<u8> {
        let pages: Vec<Vec<(i64, Vec<u8>)>> = (1..=pages)
            .map(|page| {
                let body = (0..5).map(|line| {
                    let text = format!("Sheet {page} line {line} of the book");
                    (700 - 20 * line, text.into_bytes())
                });
                let foot = number(page).map(|n| (50, n.into_bytes()));
                body.chain(foot).collect()
            })
            .collect();
        let borrowed: Vec<Vec<(i64, &[u8])>> = pages
            .iter()
            .map(|p| p.iter().map(|(y, t)| (*y, t.as_slice())).collect())
            .collect();
        pdf_of(&borrowed)
    }

    /// The page numbers of the marker lines, and the sheet each one stands before.
    fn marked_sheets(text: &str) -> Vec<(u32, u32)> {
        let lines: Vec<&str> = text.lines().collect();
        lines
            .windows(2)
            .filter_map(|pair| {
                let page = cleanup::page_number(cleanup::marker_label(pair[0])?)?;
                let sheet = pair[1].strip_prefix("Sheet ")?.split(' ').next()?;
                Some((page, sheet.parse().ok()?))
            })
            .collect()
    }

    #[test]
    fn pdf_pages_are_marked_with_their_printed_numbers() {
        // Two covers; sheet 5 shows no number.
        let bytes = numbered_pdf(8, |sheet| {
            (sheet > 2 && sheet != 5).then(|| (sheet - 2).to_string())
        });
        let text = pdf_text(bytes).unwrap();
        assert_eq!(
            marked_sheets(&text),
            [(1, 3), (2, 4), (3, 5), (4, 6), (5, 7), (6, 8)]
        );
        // The covers have no page, and a page runs on into the next without a gap.
        assert!(text.starts_with("Sheet 1 line 0"), "{text}");
        assert!(
            text.contains("of the book\n<!-- page 2 -->\nSheet 4 line 0"),
            "{text}"
        );
    }

    #[test]
    fn a_pdf_without_agreeing_numbers_is_marked_by_physical_page() {
        let text = pdf_text(numbered_pdf(3, |_| None)).unwrap();
        assert_eq!(marked_sheets(&text), [(1, 1), (2, 2), (3, 3)]);
    }

    #[test]
    fn a_pdf_page_keeps_a_first_line_that_looks_like_an_empty_list_item() {
        for first in ["1.", "-", ">"] {
            let pages: Vec<Vec<(i64, Vec<u8>)>> = (1..=4)
                .map(|sheet| {
                    let top = (sheet == 3).then(|| (720, first.as_bytes().to_vec()));
                    let body = format!("Sheet {sheet} of the book").into_bytes();
                    top.into_iter().chain([(700, body)]).collect()
                })
                .collect();
            let borrowed: Vec<Vec<(i64, &[u8])>> = pages
                .iter()
                .map(|p| p.iter().map(|(y, t)| (*y, t.as_slice())).collect())
                .collect();
            let text = pdf_text(pdf_of(&borrowed)).unwrap();
            assert!(
                text.contains(&format!("<!-- page 3 -->\n{first}\nSheet 3")),
                "{text}"
            );
        }
    }

    #[test]
    fn a_pdf_whose_numbers_contradict_each_other_gets_no_markers() {
        let bytes = numbered_pdf(8, |sheet| Some(((sheet - 1) % 4 + 1).to_string()));
        let text = pdf_text(bytes).unwrap();
        assert!(!text.contains("<!--"), "{text}");
        assert!(text.contains("Sheet 8 line 4"), "{text}");
    }

    #[test]
    fn page_markers_count_toward_the_text_limit_and_never_make_text() {
        // One long line a page, so that the markers weigh more than the page streams do.
        let line = [b'a'; 200];
        let page = vec![(700, &line[..])];
        let bytes = pdf_of(&[page.clone(), page.clone(), page.clone(), page.clone(), page]);
        let text = pdf_text(bytes.clone()).unwrap();
        assert_eq!(text.matches("<!-- page").count(), 5);
        assert_eq!(
            pdf_text_within(bytes.clone(), text.len()).unwrap().len(),
            text.len()
        );
        assert_eq!(pdf_text_within(bytes, text.len() - 1), Err(Error::TooLarge));
        // A scan: pages without text are not text for their markers' sake.
        let scan = pdf_of(&[vec![], vec![], vec![]]);
        assert_eq!(pdf_text(scan), Err(Error::NoText));
    }

    #[test]
    fn an_imported_pdf_keeps_its_markers_out_of_search() {
        let bytes = numbered_pdf(4, |sheet| Some((sheet + 44).to_string()));
        let (_temp, lib, outcome) = super::super::import_tests::import_file("book.pdf", &bytes);
        let note = super::super::import_tests::note_of(&lib, &outcome);
        assert!(note.contains("<!-- page 45 -->\nSheet 1"), "{note}");
        let db = lib.connection(&lib.vault().unwrap()).unwrap();
        let hits = super::super::search::find(&db, "sheet", 5).unwrap();
        assert_eq!((hits[0].page, hits[0].page_end), (Some(45), Some(48)));
        assert!(!hits[0].snippet.contains("page"));
        assert!(super::super::search::find(&db, "page", 5)
            .unwrap()
            .is_empty());
    }

    #[test]
    fn a_downloaded_textbook_gets_page_numbers_too() {
        let (temp, lib) = super::super::tests::setup();
        let bytes = numbered_pdf(4, |sheet| Some(sheet.to_string()));
        let file = super::super::tests::write(temp.path(), "download.part", &bytes);
        let result = lib
            .import_download(&file, "pdf", "Физика 10", "https://example.org/b.pdf")
            .unwrap();
        let note = super::super::import_tests::note_of(&lib, &result.outcome);
        assert!(note.contains("<!-- page 4 -->\nSheet 4"), "{note}");
    }

    #[test]
    fn each_pdf_page_gets_only_the_budget_that_is_left() {
        // Page two's content stream is larger than what page one left of the cap, though its
        // text would still fit: it is refused as soon as it is read.
        let line = [b'a'; 10];
        let big: Vec<(i64, &[u8])> = (0..10).map(|i| (700 - 10 * i, &line[..])).collect();
        let first = [b'b'; 300];
        let pages = vec![vec![(700, &first[..])], big];
        let bytes = pdf_of(&pages);
        assert!(pdf_text_within(bytes.clone(), 100_000).is_ok());
        assert_eq!(pdf_text_within(bytes, 700), Err(Error::TooLarge));
    }

    #[test]
    fn input_files_are_read_up_to_the_cap_only() {
        let tmp = tempfile::tempdir().unwrap();
        let path = tmp.path().join("a.bin");
        fs::write(&path, [7u8; 10]).unwrap();
        assert_eq!(read_limited(&path, 10, 10).unwrap(), vec![7u8; 10]);
        assert_eq!(read_limited(&path, 10, 9), Err(Error::TooLarge));
        // A file that grew after its length was taken is still stopped.
        assert_eq!(read_limited(&path, 5, 9), Err(Error::TooLarge));
        assert_eq!(hash_file(&path, 10, 10).unwrap(), Sha256::digest([7u8; 10]));
        assert_eq!(hash_file(&path, 10, 9), Err(Error::TooLarge));
        assert_eq!(hash_file(&path, 5, 9), Err(Error::TooLarge));
        for ext in ["pdf", "epub"] {
            assert_eq!(input_cap(ext), MAX_FILE_BYTES, "{ext}");
        }
        for ext in ["md", "txt", "html", "csv", "rs", "docx", "xlsx"] {
            assert_eq!(input_cap(ext), MAX_BYTES, "{ext}");
        }
    }

    #[test]
    fn a_redirected_sources_folder_is_refused() {
        let tmp = tempfile::tempdir().unwrap();
        let vault = tmp.path().canonicalize().unwrap();
        let elsewhere = vault.join("elsewhere");
        fs::create_dir(&elsewhere).unwrap();
        crate::mdfile::link_dir(&elsewhere, &vault.join("Sources"));
        assert_eq!(sources_dir(&vault), Err(Error::InvalidPath));
        assert_eq!(fs::read_dir(&elsewhere).unwrap().count(), 0);
    }

    #[test]
    fn sources_in_another_case_keep_working() {
        let tmp = tempfile::tempdir().unwrap();
        let vault = tmp.path().canonicalize().unwrap();
        fs::create_dir(vault.join("sources")).unwrap();
        assert!(sources_dir(&vault).is_ok());
    }

    #[test]
    fn serialized_note_limit_includes_frontmatter() {
        let (_tmp, lib) = super::super::tests::setup();
        let vault = lib.vault().unwrap();
        let mut db = Connection::open_in_memory().unwrap();
        let text = "x".repeat(scan::MAX_NOTE_BYTES as usize);
        let result = store(
            &mut db,
            &vault,
            &[0; 32],
            String::new(),
            "text".into(),
            "title".into(),
            Origin::Pasted,
            &text,
        );
        assert!(matches!(result, Err(Error::TooLarge)));
    }

    #[test]
    fn imported_metadata_titles_share_the_pasted_title_limit() {
        let title = "я".repeat(MAX_TITLE_CHARS + 8);
        let doc = super::super::office::tests::zip_of(&[
            (
                "docProps/core.xml",
                &super::super::office::tests::core_xml(&title),
            ),
            (
                "word/document.xml",
                "<document><p><r><t>word</t></r></p></document>",
            ),
        ]);
        let (_tmp, lib, outcome) = super::super::import_tests::import_file("note.docx", &doc);
        let text = super::super::import_tests::note_of(&lib, &outcome);
        assert!(text.contains(&"я".repeat(MAX_TITLE_CHARS)));
        assert!(!text.contains(&"я".repeat(MAX_TITLE_CHARS + 1)));
    }
}
