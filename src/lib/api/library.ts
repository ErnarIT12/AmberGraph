import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';

export type LibraryError =
  | 'no_default_vault'
  | 'permission_denied'
  | 'invalid_path'
  | 'unsupported_format'
  | 'too_large'
  | 'invalid_text'
  | 'invalid_pdf'
  | 'no_text'
  | 'invalid_note'
  | 'conflicting_id'
  | 'io'
  | 'corrupt_index'
  | 'database'
  | 'invalid_query'
  | 'worker';

export interface LibraryDocument {
  id: string;
  title: string;
  path: string;
  kind: 'md' | 'txt' | 'pdf';
}

export type ImportResult = { path: string } & (
  | { status: 'imported' | 'existing'; document_id: string }
  | { status: 'failed'; error: LibraryError }
);

export interface SearchHit {
  document_id: string;
  title: string;
  chunk_id: string;
  snippet: string;
  /** UTF-8 bytes from the start of the entire saved note (including frontmatter). */
  start: number;
  end: number;
  /** Use note.slice(start_utf16, end_utf16) on the complete decoded file. */
  start_utf16: number;
  end_utf16: number;
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const getVault = () => call<string>('get_vault');
export const setVault = (path: string) => call<string>('set_vault', { path });
export const importFiles = (paths: string[]) => call<ImportResult[]>('import_files', { paths });
export const listDocuments = () => call<LibraryDocument[]>('list_documents');
export const search = (query: string, limit = 20) => call<SearchHit[]>('search', { query, limit });
export const rebuildIndex = () => call<{ path: string; error: LibraryError }[]>('rebuild_index');
