import { create } from 'zustand';
import { pickFiles, pickFolder } from '@/lib/api/dialog';
import { toErrorCode, type ErrorCode } from '@/lib/api/errors';
import {
  getVault,
  importFiles,
  importText as importPastedText,
  importUrl as importPage,
  listDocuments,
  listSkipped,
  readNote,
  search as searchLibrary,
  setVault,
  type ImportResult,
  type LibraryDocument,
  type LibraryError,
  type SearchHit,
  type SkippedNote,
} from '@/lib/api/library';
import i18n from '@/i18n';
import { isTauri } from '@/lib/tauri';
import type { TextRange } from '@/lib/noteText';
import { useAppStore } from './app';

const SEARCH_LIMIT = 50;

export interface ImportFailure {
  path: string;
  error: LibraryError;
}

export interface ImportSummary {
  imported: number;
  existing: number;
  failed: ImportFailure[];
}

/** Where in a note to highlight when it opens: a search hit, or a concept's anchor. */
export interface NoteCitation {
  title?: string;
  /** UTF-16 offsets into the full text from `readNote`. */
  start_utf16: number;
  end_utf16: number;
}

export interface OpenNote {
  id: string;
  title: string;
  /** Full note text including frontmatter; null while loading. */
  text: string | null;
  /** Citation in full-text UTF-16 offsets. */
  citation: TextRange | null;
  error: ErrorCode | null;
}

interface LibraryState {
  vault: string | null;
  documents: LibraryDocument[];
  skipped: SkippedNote[];
  /** The first load has finished (immediately outside Tauri). */
  loaded: boolean;
  importing: boolean;
  /** Import was asked for outside the desktop app. */
  unavailable: boolean;
  lastImport: ImportSummary | null;
  /** Dropped items that cannot be imported (other file types, folders). */
  rejected: number;
  importError: ErrorCode | null;
  vaultError: ErrorCode | null;
  query: string;
  /** Null while no query is active. */
  hits: SearchHit[] | null;
  searchError: ErrorCode | null;
  note: OpenNote | null;
  load: () => Promise<void>;
  importPaths: (paths: string[], rejected?: number) => Promise<void>;
  /** Resolves true when the page is now in the library. */
  importUrl: (url: string) => Promise<boolean>;
  /** Resolves true when the pasted text is now in the library. */
  importText: (title: string, text: string) => Promise<boolean>;
  pickAndImport: () => Promise<void>;
  changeVault: () => Promise<void>;
  search: (query: string) => Promise<void>;
  openNote: (id: string, citation?: NoteCitation) => Promise<void>;
  closeNote: () => void;
  dismissImport: () => void;
}

export function summarizeImport(results: ImportResult[]): ImportSummary {
  const summary: ImportSummary = { imported: 0, existing: 0, failed: [] };
  for (const result of results) {
    if (result.status === 'failed') summary.failed.push({ path: result.path, error: result.error });
    else if (result.status === 'imported') summary.imported += 1;
    else summary.existing += 1;
  }
  return summary;
}

let searchSeq = 0;
let noteSeq = 0;

export const useLibraryStore = create<LibraryState>((set, get) => {
  /** Documents and skipped notes come from the same index; refresh them together. */
  async function refreshIndex() {
    const [documents, skipped] = await Promise.all([listDocuments(), listSkipped()]);
    set({ documents: documents ?? [], skipped: skipped ?? [] });
  }

  return {
    vault: null,
    documents: [],
    skipped: [],
    loaded: false,
    importing: false,
    unavailable: false,
    lastImport: null,
    rejected: 0,
    importError: null,
    vaultError: null,
    query: '',
    hits: null,
    searchError: null,
    note: null,

    load: async () => {
      try {
        const vault = await getVault();
        set({ vault, vaultError: null });
        await refreshIndex();
      } catch (error) {
        set({ vaultError: toErrorCode(error) });
      } finally {
        set({ loaded: true });
      }
    },

    importPaths: async (paths, rejected = 0) => {
      if (get().importing || (paths.length === 0 && rejected === 0)) return;
      if (!isTauri()) {
        set({ unavailable: true, lastImport: null, importError: null });
        return;
      }
      set({ unavailable: false, lastImport: null, importError: null, rejected });
      if (paths.length === 0) return;
      set({ importing: true });
      try {
        const results = await importFiles(paths);
        await refreshIndex();
        set({ lastImport: summarizeImport(results ?? []) });
      } catch (error) {
        set({ importError: toErrorCode(error) });
      } finally {
        set({ importing: false });
      }
    },

    importUrl: async (url) => {
      if (get().importing) return false;
      if (!isTauri()) {
        set({ unavailable: true, lastImport: null, importError: null });
        return false;
      }
      set({
        unavailable: false,
        lastImport: null,
        importError: null,
        rejected: 0,
        importing: true,
      });
      try {
        const result = await importPage(url, i18n.language);
        await refreshIndex();
        const summary = summarizeImport(result ? [result] : []);
        set({ lastImport: summary });
        return summary.imported + summary.existing > 0;
      } catch (error) {
        set({ importError: toErrorCode(error) });
        return false;
      } finally {
        set({ importing: false });
      }
    },

    importText: async (title, text) => {
      if (get().importing) return false;
      if (!isTauri()) {
        set({ unavailable: true, lastImport: null, importError: null });
        return false;
      }
      set({
        unavailable: false,
        lastImport: null,
        importError: null,
        rejected: 0,
        importing: true,
      });
      try {
        const result = await importPastedText(title, text);
        await refreshIndex();
        const summary = summarizeImport(result ? [result] : []);
        set({ lastImport: summary });
        return summary.imported + summary.existing > 0;
      } catch (error) {
        set({ importError: toErrorCode(error) });
        return false;
      } finally {
        set({ importing: false });
      }
    },

    pickAndImport: async () => {
      if (!isTauri()) {
        set({ unavailable: true, lastImport: null, importError: null });
        return;
      }
      try {
        await get().importPaths(await pickFiles());
      } catch (error) {
        set({ importError: toErrorCode(error) });
      }
    },

    changeVault: async () => {
      try {
        const folder = await pickFolder();
        if (!folder) return;
        const vault = await setVault(folder);
        set({ vault, vaultError: null, query: '', hits: null, lastImport: null });
        await refreshIndex();
      } catch (error) {
        set({ vaultError: toErrorCode(error) });
      }
    },

    search: async (query) => {
      const seq = ++searchSeq;
      const trimmed = query.trim();
      set({ query, searchError: null });
      if (!trimmed) {
        set({ hits: null });
        return;
      }
      try {
        const hits = await searchLibrary(trimmed, SEARCH_LIMIT);
        if (seq === searchSeq) set({ hits: hits ?? [] });
      } catch (error) {
        if (seq === searchSeq) set({ hits: [], searchError: toErrorCode(error) });
      }
    },

    openNote: async (id, from) => {
      const seq = ++noteSeq;
      const title = from?.title ?? get().documents.find((doc) => doc.id === id)?.title ?? '';
      const citation = from ? { start: from.start_utf16, end: from.end_utf16 } : null;
      set({ note: { id, title, text: null, citation, error: null } });
      useAppStore.setState({ route: 'library' });
      try {
        const text = await readNote(id);
        if (seq === noteSeq) set({ note: { id, title, text, citation, error: null } });
      } catch (error) {
        if (seq === noteSeq) {
          set({ note: { id, title, text: null, citation, error: toErrorCode(error) } });
        }
      }
    },

    closeNote: () => {
      noteSeq += 1;
      set({ note: null });
    },

    dismissImport: () =>
      set({ lastImport: null, importError: null, unavailable: false, rejected: 0 }),
  };
});

// Choosing Library again (sidebar, palette) while reading returns to the list.
useAppStore.subscribe((state, previous) => {
  if (state.navCount !== previous.navCount && state.route === 'library') {
    useLibraryStore.getState().closeNote();
  }
});
