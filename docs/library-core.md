# Library core

The default vault is the user's Documents/Amber. An explicitly selected vault must be an existing absolute directory. Its canonical path is persisted in the app config directory in `vault.json`. Relative paths and parent components are rejected. Windows paths must be on a filesystem drive.

Imported notes live in `Sources/<uuid>.md`. Their UTF-8 YAML header contains `id`, `title`, `source_path`, `source_sha256`, `imported_at` (UTC Unix seconds) and `kind` (md, txt or pdf). SHA-256 covers the original bytes. Identical inputs share one document even across filenames.

The disposable SQLite database lives under app-local data at `index-v1/index.sqlite`. The documents and chunks tables contain metadata, vault-relative paths, original text and half-open UTF-8 byte ranges into the complete saved note. The FTS5 table indexes normalized terms. Headings start new chunks; long sections split around paragraphs or words at about 800–1,200 characters.

Rebuild recursively reads Markdown files, skips linked entries and non-UTF-8 files, and atomically replaces the completed index. Plain notes get stable path-derived IDs. Rebuild after editing files externally to refresh citations. Duplicate document IDs produce a typed conflict and preserve the previous index. Back up the vault to preserve Library data.

## Tauri commands

| Command | Result |
| --- | --- |
| `get_vault()` | Canonical path; creates the default folder on first use. |
| `set_vault({ path })` | Persisted canonical path. The next index operation selects this vault. |
| `import_files({ paths })` | Ordered results with path and status. Imported/existing results contain document_id; failed items contain a typed error. |
| `list_documents()` | Documents sorted by title and path, with id, title, path and kind. |
| `search({ query, limit })` | Ranked document_id, title, chunk_id, snippet, start, end. Snippet is plain text with ⟦match⟧ markers. Limit caps at 100. |
| `rebuild_index()` | Completes after publishing the replacement database. |

Import accepts UTF-8 MD/TXT and text-bearing PDF up to 50 MiB each. Scans without a text layer return `no_text`. Russian terms use Snowball stems. Kazakh-specific letters select Kazakh tokenization with prefix matching and preserved diacritics. Multiple query words combine with AND.
The guarded TypeScript wrappers return null outside Tauri. Native command failures reject with a LibraryError code. File-specific import failures are returned inline.
