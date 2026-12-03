import { Channel, invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';
import type { EntSubject } from './ent';

export type LibraryError =
  | 'no_default_vault'
  | 'not_found'
  | 'permission_denied'
  | 'invalid_path'
  | 'unsupported_format'
  | 'too_large'
  | 'invalid_text'
  | 'title_too_long'
  | 'invalid_pdf'
  | 'invalid_document'
  | 'invalid_url'
  | 'fetch'
  | 'no_text'
  | 'no_transcript'
  | 'invalid_note'
  | 'conflicting_id'
  | 'io'
  | 'corrupt_index'
  | 'database'
  | 'invalid_query'
  | 'worker'
  | 'busy'
  | 'unreachable'
  | 'dead_link'
  | 'bad_status'
  | 'wrong_format'
  | 'vault_changed';

export interface LibraryDocument {
  id: string;
  title: string;
  path: string;
  kind:
    | 'md'
    | 'txt'
    | 'pdf'
    | 'docx'
    | 'pptx'
    | 'web'
    | 'text'
    | 'html'
    | 'epub'
    | 'odt'
    | 'odp'
    | 'rtf'
    | 'table'
    | 'code'
    | 'youtube';
}

export type ImportResult = { path: string } & (
  | { status: 'imported' | 'existing'; document_id: string }
  | { status: 'failed'; error: LibraryError }
);

export interface SearchHit {
  document_id: string;
  title: string;
  /** The pages of a book on which the passage starts and ends, where its note marks them. */
  page?: number;
  page_end?: number;
  chunk_id: string;
  snippet: string;
  /** UTF-8 byte offsets into the file bytes (a BOM, if present, is counted). */
  start: number;
  end: number;
  /** UTF-16 offsets into the text from `readNote` (BOM stripped, frontmatter included). */
  start_utf16: number;
  end_utf16: number;
}

export interface SkippedNote {
  path: string;
  error: LibraryError;
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const getVault = () => call<string>('get_vault');
export const setVault = (path: string) => call<string>('set_vault', { path });
export const importFiles = (paths: string[]) => call<ImportResult[]>('import_files', { paths });
/** Downloads a web page (or a YouTube transcript, in `lang` when offered) and saves it as a source. Failures come back inline, like files. */
export const importUrl = (url: string, lang: string) =>
  call<ImportResult>('import_url', { url, lang });
/** Saves pasted text as a source. An empty title is allowed; the backend uses the first line. */
export const importText = (title: string, text: string) =>
  call<ImportResult>('import_text', { title, text });
export const listDocuments = () => call<LibraryDocument[]>('list_documents');
export const search = (query: string, limit = 20) => call<SearchHit[]>('search', { query, limit });
export const rebuildIndex = () => call<SkippedNote[]>('rebuild_index');
export const listSkipped = () => call<SkippedNote[]>('list_skipped');
/** Full note text without BOM; slice with `start_utf16`/`end_utf16` from search hits. */
export const readNote = (id: string) => call<string>('read_note', { documentId: id });

export type TextbookLanguage = 'ru' | 'kk';

/** An official free textbook of grades 7 to 11, as listed by the backend. */
export interface Textbook {
  id: string;
  title: string;
  grade: 7 | 8 | 9 | 10 | 11;
  language: TextbookLanguage;
  /** The ENT subjects the book serves. */
  subjects: EntSubject[];
  publisher: string;
  year: number | null;
  /** The publisher's page that offers the file. */
  page_url: string;
  /** What an import downloads. */
  file_url: string;
  format: 'epub' | 'pdf';
  size_bytes: number | null;
}

/** Bytes received of the bytes expected; `total` is 0 while unknown. */
export interface TextbookProgress {
  done: number;
  total: number;
}

export const listTextbooks = (subject?: EntSubject, language?: TextbookLanguage) =>
  call<Textbook[]>('list_textbooks', { subject, language });

/**
 * Downloads a listed textbook from its publisher and imports it. Failures come back inline, like
 * files; rejects with `busy` while another textbook import runs, and with `vault_changed` when
 * another vault was chosen during the download. Null when cancelled.
 */
export async function importTextbook(
  id: string,
  onProgress: (progress: TextbookProgress) => void,
): Promise<ImportResult | null> {
  if (!isTauri()) return null;
  const channel = new Channel<TextbookProgress>();
  channel.onmessage = onProgress;
  return invoke<ImportResult | null>('import_textbook', { id, onProgress: channel });
}

export const cancelTextbookImport = () => call<null>('cancel_textbook_import');
