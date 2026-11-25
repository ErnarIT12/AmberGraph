import { invoke } from '@tauri-apps/api/core';
import { isTauri } from '../tauri';

export type LibraryError =
  | 'invalid_path'
  | 'unsupported_format'
  | 'too_large'
  | 'invalid_text'
  | 'invalid_pdf'
  | 'no_text'
  | 'invalid_note'
  | 'conflicting_id'
  | 'io'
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
  start: number;
  end: number;
}

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const getVault = () => call<string>('get_vault');
export const setVault = (path: string) => call<string>('set_vault', { path });
export const importFiles = (paths: string[]) => call<ImportResult[]>('import_files', { paths });
export const listDocuments = () => call<LibraryDocument[]>('list_documents');
export const search = (query: string, limit = 20) => call<SearchHit[]>('search', { query, limit });
export const rebuildIndex = () => call<null>('rebuild_index');
