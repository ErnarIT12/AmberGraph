import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resetTauri } from '@/test/tauri';
import type { ImportResult, LibraryDocument, SearchHit } from '@/lib/api/library';
import { useAppStore } from './app';
import { summarizeImport, useLibraryStore } from './library';

const initial = useLibraryStore.getState();

const DOC_A: LibraryDocument = { id: 'a', title: 'Alpha', path: 'Sources/a.md', kind: 'md' };
const DOC_B: LibraryDocument = { id: 'b', title: 'Бета', path: 'Sources/b.pdf', kind: 'pdf' };

const HIT: SearchHit = {
  document_id: 'a',
  title: 'Alpha',
  chunk_id: 'a#0',
  snippet: 'the ⟦match⟧ here',
  start: 10,
  end: 15,
  start_utf16: 8,
  end_utf16: 13,
};

type Handler = (args: Record<string, unknown> | undefined) => unknown;

/** Fakes the Rust side: each command is a canned value or a function; a thrown value rejects. */
function fakeBackend(handlers: Record<string, unknown | Handler>) {
  const calls: Array<{ cmd: string; args: Record<string, unknown> | undefined }> = [];
  mockIPC((cmd, args) => {
    calls.push({ cmd, args: args as Record<string, unknown> | undefined });
    const handler = handlers[cmd];
    return typeof handler === 'function'
      ? (handler as Handler)(args as Record<string, unknown> | undefined)
      : handler;
  });
  return calls;
}

beforeEach(() => {
  useLibraryStore.setState(initial, true);
  useAppStore.setState({ route: 'notebooks' });
});
afterEach(resetTauri);

describe('summarizeImport', () => {
  it('counts each status and keeps failures', () => {
    const results: ImportResult[] = [
      { path: '/a.md', status: 'imported', document_id: 'a' },
      { path: '/b.md', status: 'existing', document_id: 'b' },
      { path: '/c.pdf', status: 'failed', error: 'no_text' },
    ];
    expect(summarizeImport(results)).toEqual({
      imported: 1,
      existing: 1,
      failed: [{ path: '/c.pdf', error: 'no_text' }],
    });
  });
});

describe('library store', () => {
  it('load reads the vault, documents and skipped notes', async () => {
    fakeBackend({
      get_vault: '/vault',
      list_documents: [DOC_A],
      list_skipped: [{ path: 'x.md', error: 'invalid_text' }],
    });
    await useLibraryStore.getState().load();
    const state = useLibraryStore.getState();
    expect(state.vault).toBe('/vault');
    expect(state.documents).toEqual([DOC_A]);
    expect(state.skipped).toEqual([{ path: 'x.md', error: 'invalid_text' }]);
    expect(state.loaded).toBe(true);
  });

  it('load reports a backend error code', async () => {
    fakeBackend({
      get_vault: () => {
        throw 'no_default_vault';
      },
    });
    await useLibraryStore.getState().load();
    expect(useLibraryStore.getState().vaultError).toBe('no_default_vault');
    expect(useLibraryStore.getState().loaded).toBe(true);
  });

  it('import summarises results and reloads documents and skipped', async () => {
    let imported = false;
    const calls = fakeBackend({
      import_files: () => {
        imported = true;
        return [
          { path: '/a.md', status: 'imported', document_id: 'a' },
          { path: '/b.pdf', status: 'imported', document_id: 'b' },
          { path: '/c.md', status: 'existing', document_id: 'a' },
          { path: '/d.pdf', status: 'failed', error: 'no_text' },
        ];
      },
      list_documents: () => (imported ? [DOC_A, DOC_B] : []),
      list_skipped: [{ path: 'old.md', error: 'conflicting_id' }],
    });
    await useLibraryStore.getState().importPaths(['/a.md', '/b.pdf', '/c.md', '/d.pdf']);
    const state = useLibraryStore.getState();
    expect(calls[0]).toEqual({
      cmd: 'import_files',
      args: { paths: ['/a.md', '/b.pdf', '/c.md', '/d.pdf'] },
    });
    expect(state.lastImport).toEqual({
      imported: 2,
      existing: 1,
      failed: [{ path: '/d.pdf', error: 'no_text' }],
    });
    expect(state.documents).toEqual([DOC_A, DOC_B]);
    expect(state.skipped).toHaveLength(1);
    expect(state.importing).toBe(false);
  });

  it('import skips the backend when only unsupported items were dropped', async () => {
    const calls = fakeBackend({});
    await useLibraryStore.getState().importPaths([], 2);
    expect(calls).toHaveLength(0);
    expect(useLibraryStore.getState().rejected).toBe(2);

    fakeBackend({ import_files: [], list_documents: [], list_skipped: [] });
    await useLibraryStore.getState().importPaths(['/a.md'], 1);
    expect(useLibraryStore.getState().rejected).toBe(1);
    await useLibraryStore.getState().importPaths(['/a.md']);
    expect(useLibraryStore.getState().rejected).toBe(0);
  });

  it('importUrl sends the link, refreshes the index and reports the result', async () => {
    let added = false;
    const calls = fakeBackend({
      import_url: () => {
        added = true;
        return { path: 'https://example.com/a', status: 'imported', document_id: 'a' };
      },
      list_documents: () => (added ? [DOC_A] : []),
      list_skipped: [],
    });
    await expect(useLibraryStore.getState().importUrl('https://example.com/a')).resolves.toBe(true);
    expect(calls[0]).toEqual({
      cmd: 'import_url',
      args: { url: 'https://example.com/a', lang: expect.any(String) },
    });
    const state = useLibraryStore.getState();
    expect(state.lastImport).toEqual({ imported: 1, existing: 0, failed: [] });
    expect(state.documents).toEqual([DOC_A]);
    expect(state.importing).toBe(false);
  });

  it('importUrl keeps an inline failure and a command-level error apart', async () => {
    fakeBackend({
      import_url: { path: 'https://example.com/a', status: 'failed', error: 'invalid_url' },
      list_documents: [],
      list_skipped: [],
    });
    await expect(useLibraryStore.getState().importUrl('https://example.com/a')).resolves.toBe(
      false,
    );
    expect(useLibraryStore.getState().lastImport?.failed).toEqual([
      { path: 'https://example.com/a', error: 'invalid_url' },
    ]);

    fakeBackend({
      import_url: () => {
        throw 'worker';
      },
    });
    await expect(useLibraryStore.getState().importUrl('https://example.com/b')).resolves.toBe(
      false,
    );
    expect(useLibraryStore.getState().importError).toBe('worker');
    expect(useLibraryStore.getState().importing).toBe(false);
  });

  it('importText sends title and text, refreshes the index and reports the result', async () => {
    let added = false;
    const calls = fakeBackend({
      import_text: () => {
        added = true;
        return { path: 'Notes', status: 'imported', document_id: 'a' };
      },
      list_documents: () => (added ? [DOC_A] : []),
      list_skipped: [],
    });
    await expect(useLibraryStore.getState().importText('Notes', 'Hello')).resolves.toBe(true);
    expect(calls[0]).toEqual({ cmd: 'import_text', args: { title: 'Notes', text: 'Hello' } });
    const state = useLibraryStore.getState();
    expect(state.lastImport).toEqual({ imported: 1, existing: 0, failed: [] });
    expect(state.documents).toEqual([DOC_A]);
    expect(state.importing).toBe(false);
  });

  it('importText keeps an inline failure and a command-level error apart', async () => {
    fakeBackend({
      import_text: { path: 'Notes', status: 'failed', error: 'no_text' },
      list_documents: [],
      list_skipped: [],
    });
    await expect(useLibraryStore.getState().importText('Notes', ' ')).resolves.toBe(false);
    expect(useLibraryStore.getState().lastImport?.failed).toEqual([
      { path: 'Notes', error: 'no_text' },
    ]);

    fakeBackend({
      import_text: () => {
        throw 'too_large';
      },
    });
    await expect(useLibraryStore.getState().importText('', 'x')).resolves.toBe(false);
    expect(useLibraryStore.getState().importError).toBe('too_large');
    expect(useLibraryStore.getState().importing).toBe(false);
  });

  it('importText says it needs the desktop app in a plain browser', async () => {
    await expect(useLibraryStore.getState().importText('a', 'b')).resolves.toBe(false);
    expect(useLibraryStore.getState().unavailable).toBe(true);
  });

  it('importUrl says it needs the desktop app in a plain browser', async () => {
    await expect(useLibraryStore.getState().importUrl('https://example.com/a')).resolves.toBe(
      false,
    );
    expect(useLibraryStore.getState().unavailable).toBe(true);
  });

  it('import keeps a command-level error', async () => {
    fakeBackend({
      import_files: () => {
        throw 'permission_denied';
      },
    });
    await useLibraryStore.getState().importPaths(['/a.md']);
    expect(useLibraryStore.getState().importError).toBe('permission_denied');
    expect(useLibraryStore.getState().importing).toBe(false);
  });

  it('import outside Tauri only flags that it is unavailable', async () => {
    await useLibraryStore.getState().importPaths(['/a.md']);
    expect(useLibraryStore.getState().unavailable).toBe(true);
    expect(useLibraryStore.getState().lastImport).toBeNull();
    await useLibraryStore.getState().pickAndImport();
    expect(useLibraryStore.getState().unavailable).toBe(true);
  });

  it('pickAndImport imports what the dialog returns and ignores a cancel', async () => {
    const dialog: { result: string[] | null } = { result: ['/p/one.md', '/p/two.txt'] };
    const calls = fakeBackend({
      'plugin:dialog|open': () => dialog.result,
      import_files: [],
      list_documents: [],
      list_skipped: [],
    });
    await useLibraryStore.getState().pickAndImport();
    expect(calls.find((c) => c.cmd === 'import_files')?.args).toEqual({
      paths: ['/p/one.md', '/p/two.txt'],
    });

    dialog.result = null;
    const before = calls.length;
    await useLibraryStore.getState().pickAndImport();
    expect(calls.slice(before).map((c) => c.cmd)).toEqual(['plugin:dialog|open']);
  });

  it('changeVault picks a folder, sets it and reloads', async () => {
    const calls = fakeBackend({
      'plugin:dialog|open': '/new/vault',
      set_vault: (args: Record<string, unknown> | undefined) => args?.path,
      list_documents: [DOC_B],
      list_skipped: [],
    });
    useLibraryStore.setState({ vault: '/old', documents: [DOC_A], query: 'x', hits: [HIT] });
    await useLibraryStore.getState().changeVault();
    const state = useLibraryStore.getState();
    expect(calls.find((c) => c.cmd === 'set_vault')?.args).toEqual({ path: '/new/vault' });
    expect(state.vault).toBe('/new/vault');
    expect(state.documents).toEqual([DOC_B]);
    expect(state.hits).toBeNull();
  });

  it('changeVault keeps the old vault and reports a rejected folder', async () => {
    fakeBackend({
      'plugin:dialog|open': '/',
      set_vault: () => {
        throw 'invalid_path';
      },
    });
    useLibraryStore.setState({ vault: '/old' });
    await useLibraryStore.getState().changeVault();
    expect(useLibraryStore.getState().vault).toBe('/old');
    expect(useLibraryStore.getState().vaultError).toBe('invalid_path');
  });

  it('search stores hits, clears on an empty query and ignores stale answers', async () => {
    const calls = fakeBackend({ search: [HIT] });
    await useLibraryStore.getState().search('  match ');
    expect(calls[0]).toEqual({ cmd: 'search', args: { query: 'match', limit: 50 } });
    expect(useLibraryStore.getState().hits).toEqual([HIT]);

    await useLibraryStore.getState().search('   ');
    expect(useLibraryStore.getState().hits).toBeNull();
    expect(calls).toHaveLength(1);

    let release: (hits: SearchHit[]) => void = () => undefined;
    const slow = new Promise<SearchHit[]>((resolve) => (release = resolve));
    fakeBackend({ search: () => slow });
    const first = useLibraryStore.getState().search('slow');
    await useLibraryStore.getState().search('');
    release([HIT]);
    await first;
    expect(useLibraryStore.getState().hits).toBeNull();
  });

  it('search surfaces a backend error as no hits', async () => {
    fakeBackend({
      search: () => {
        throw 'invalid_query';
      },
    });
    await useLibraryStore.getState().search('"');
    expect(useLibraryStore.getState().hits).toEqual([]);
    expect(useLibraryStore.getState().searchError).toBe('invalid_query');
  });

  it('openNote reads the text and keeps the citation from a hit', async () => {
    const calls = fakeBackend({ read_note: '---\nid: a\n---\nthe match here' });
    useLibraryStore.setState({ documents: [DOC_A] });
    await useLibraryStore.getState().openNote('a', HIT);
    expect(calls[0]).toEqual({ cmd: 'read_note', args: { documentId: 'a' } });
    expect(useLibraryStore.getState().note).toEqual({
      id: 'a',
      title: 'Alpha',
      text: '---\nid: a\n---\nthe match here',
      citation: { start: 8, end: 13 },
      error: null,
    });
    expect(useAppStore.getState().route).toBe('library');

    useLibraryStore.getState().closeNote();
    expect(useLibraryStore.getState().note).toBeNull();
  });

  it('navigating to the Library again closes the open note', async () => {
    fakeBackend({ read_note: 'text' });
    await useLibraryStore.getState().openNote('a');
    expect(useLibraryStore.getState().note).not.toBeNull();
    useAppStore.getState().navigate('library');
    expect(useLibraryStore.getState().note).toBeNull();

    await useLibraryStore.getState().openNote('a');
    useAppStore.getState().navigate('graph');
    expect(useLibraryStore.getState().note).not.toBeNull();
  });

  it('openNote reports a missing note', async () => {
    fakeBackend({
      read_note: () => {
        throw 'not_found';
      },
    });
    await useLibraryStore.getState().openNote('gone');
    expect(useLibraryStore.getState().note?.error).toBe('not_found');
  });
});
