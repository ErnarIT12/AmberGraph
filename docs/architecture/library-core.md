# Library core

Amber resolves Documents/Amber only when there is no saved vault. If Documents is unavailable, get_vault returns no_default_vault and set_vault can select an existing folder. An explicitly selected vault must be an existing absolute directory. Its canonical path is persisted in the app config directory in `vault.json`. Root, home, and folders overlapping Amber config or cache directories are rejected, as are relative paths and parent components. Windows paths must be on a filesystem drive.

Imported notes live in `Sources/<uuid>.md`. Their UTF-8 YAML header contains `id`, `title`, `source_path`, `source_sha256`, `imported_at` (UTC Unix seconds) and `kind` (md, txt or pdf). SHA-256 covers the original bytes. Identical inputs share one document even across filenames.

The disposable SQLite database lives under app-local data at `index-v2/index.sqlite`. The documents and chunks tables contain metadata, vault-relative paths, original text and half-open UTF-8 byte and UTF-16 code-unit ranges into the complete saved note. The FTS5 table indexes normalized terms. Headings start new chunks; long sections split around paragraphs or words at about 800–1,200 characters.

Rebuild recursively reads Markdown files, ignores linked entries, dot directories, and node_modules, and atomically replaces the completed index. Plain notes get stable path-derived IDs. Rebuild after editing files externally to refresh citations. Rebuild returns skipped paths with typed reasons for duplicates, invalid names/text, read failures, and Markdown larger than 51 MiB (including frontmatter). Managed originals take priority over copies. Skipped notes are stored in the index (`skipped_paths.error`), so automatic rebuilds keep them visible. When duplicate IDs exist outside `Sources/`, the oldest file (created, then modified, then path) wins. An unreadable vault root fails with permission_denied. Only SQLITE_CORRUPT, SQLITE_NOTADB or a missing/invalid catalog table mean a corrupt cache, which is rebuilt from the vault; other SQLite errors return database. Older cache directories (index-v1) are ignored and rebuilt, never migrated. Back up the vault to preserve Library data.

## Tauri commands

| Command | Result |
| --- | --- |
| `get_vault()` | Canonical path; creates the default folder on first use. |
| `set_vault({ path })` | Persisted canonical path. The next index operation selects this vault. |
| `import_files({ paths })` | Ordered results with path and status. Imported/existing results contain document_id; failed items contain a typed error. |
| `list_documents()` | Documents sorted by title and path, with id, title, path and kind. |
| `search({ query, limit })` | Ranked document_id, title, chunk_id, snippet and offsets. Offset contract: start_utf16/end_utf16 index into the text returned by read_note (UTF-8 BOM stripped, frontmatter included); start/end are byte offsets into the file bytes (BOM counted). Snippet is plain text with ⟦match⟧ markers. Limit caps at 100. |
| `hybrid_search({ query, documentIds?, limit })` | Same hit shape as `search` plus `score` (reciprocal rank fusion). Limit at most 50, at most 500 document ids, query at most 2048 bytes; otherwise `invalid_query`. See Search. |
| `embedding_status()` | `{ model, downloaded, bytes_total, chunks_total, chunks_embedded }`. |
| `download_embedding_model({ onProgress })` | Downloads and verifies the model files; Channel events `{type:"progress", done, total}` in bytes, then `{type:"done"}`. A second call while one runs gives `busy`. |
| `index_embeddings({ onProgress })` / `cancel_embeddings()` | Embeds chunks without a vector in batches of 16; progress counts chunks, ends with `{type:"done", cancelled}`. Resumable: call again after a cancel or rebuild. |
| `read_note({ documentId })` | Full note text, BOM stripped. Path is canonicalised and must stay inside the vault; same size cap as rebuild; unknown id or missing file gives not_found. |
| `list_skipped()` | Array of {path, error} stored by the last rebuild (same shape as rebuild_index). |
| `rebuild_index()` | Returns an array of {path, error} after publishing the replacement database. Paths are vault-relative; invalid filenames are displayed lossily. |

Import accepts UTF-8 MD/TXT and text-bearing PDF up to 50 MiB each. Scans without a text layer return `no_text`. Russian terms use Snowball stems. Kazakh-specific letters select Kazakh tokenization with prefix matching and preserved diacritics. Multiple query words combine with AND.
The guarded TypeScript wrappers return null outside Tauri. Native command failures reject with a LibraryError code. File-specific import failures are returned inline.

## Search

`search` is lexical only (FTS5, every word must match). `hybrid_search` and the crate-visible `library::hybrid::retrieve(lib, query, doc_ids, limit)` (returns the chunk text too, for the tutor) fuse two rankings with reciprocal rank fusion, `score = sum 1/(60 + rank)`:

- **Lexical:** top 50 from FTS5 where any query word may match (bm25 ranks), so a long natural-language question still finds passages. At most 32 distinct words are used.
- **Semantic:** top 50 by cosine over the `vectors` table, brute force over the restricted set (measured fine to about 200k chunks; add an ANN index beyond that).
- Both are restricted to `documentIds` when given. With no vectors, no model or a failing model, the lexical ranking is returned alone. Vectors of another dimension are ignored.

**Embedding runtime (decision).** `candle` (core, nn, transformers: MIT or Apache-2.0) plus `tokenizers` (Apache-2.0, `fancy-regex` backend, no `onig`, no C++ `esaxx`) running `intfloat/multilingual-e5-small` (MIT, 384 dimensions, RU/KK/EN) on the CPU. It is pure Rust, so it builds on Windows, macOS and Linux CI with no system library and no native binary fetched at build time. `fastembed`/`ort` were rejected: `ort` downloads or links ONNX Runtime binaries. Texts get the `query: ` / `passage: ` prefixes, are truncated to 512 tokens, mean-pooled over the attention mask and L2-normalised. Trade-off: candle on CPU is slower than ONNX Runtime; embedding runs in the background and search stays lexical until vectors exist.

**Model files.** `config.json`, `tokenizer.json` and `model.safetensors` (about 470 MB) are downloaded on first use over HTTPS from huggingface.co into `<app local data>/models/multilingual-e5-small/`, streamed to a `.part` file, hashed and renamed into place only if the SHA-256 matches the pinned list in `library/model.rs`. A mismatch deletes the partial file; an entry with an empty pin is refused, so a build never downloads unverified bytes. Nothing is downloaded at build time. The model is loaded once per process (memory-mapped weights).

**Vectors.** `vectors(chunk_id PRIMARY KEY, dim, data BLOB)` holds f32 little-endian, L2-normalised vectors in the disposable index. A rebuild copies the vector of every chunk whose document id and text are unchanged from the previous index and drops the rest, so changed chunks are embedded again by the next `index_embeddings`. Storing a vector checks the chunk text, so a rebuild that happens between reading and storing a batch cannot attach a vector to the wrong chunk. The library lock is taken per step (read a batch, store a batch), never while the model runs. Older caches without the table are rebuilt automatically.

Licences: candle-core, candle-nn, candle-transformers (MIT OR Apache-2.0); tokenizers, safetensors (Apache-2.0); model weights (MIT). All 54 new transitive crates are MIT or Apache-2.0 (some dual-licensed with Zlib or CC0), checked with `cargo metadata`.
Release binary size (unstripped, Linux, default release profile): 32.8 MB before, 41.9 MB after (+9.1 MB).
