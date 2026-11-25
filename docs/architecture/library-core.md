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
| `read_note({ documentId })` | Full note text, BOM stripped. Path is canonicalised and must stay inside the vault; same size cap as rebuild; unknown id or missing file gives not_found. |
| `list_skipped()` | Array of {path, error} stored by the last rebuild (same shape as rebuild_index). |
| `rebuild_index()` | Returns an array of {path, error} after publishing the replacement database. Paths are vault-relative; invalid filenames are displayed lossily. |

Import accepts UTF-8 MD/TXT and text-bearing PDF up to 50 MiB each. Scans without a text layer return `no_text`. Russian terms use Snowball stems. Kazakh-specific letters select Kazakh tokenization with prefix matching and preserved diacritics. Multiple query words combine with AND.
The guarded TypeScript wrappers return null outside Tauri. Native command failures reject with a LibraryError code. File-specific import failures are returned inline.
