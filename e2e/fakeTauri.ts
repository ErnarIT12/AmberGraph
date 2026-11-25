import type { Page } from '@playwright/test';

export interface FakeOptions {
  /** Notes already in the library when the app starts. */
  skipped?: Array<{ path: string; error: string }>;
  seeded?: boolean;
}

interface FakeWindow {
  __TAURI_INTERNALS__?: unknown;
  __TAURI_EVENT_PLUGIN_INTERNALS__?: unknown;
  __fakeEmit?: (event: string, payload: unknown) => void;
  __fakeCalls?: Array<{ cmd: string; args: unknown }>;
}

/**
 * Stands in for the Rust side: a tiny in-memory library behind `__TAURI_INTERNALS__.invoke`,
 * enough for the screens to run in plain Chromium. `window.__fakeEmit` delivers native events
 * (drag and drop); `window.__fakeCalls` records every command.
 */
export async function installFakeTauri(page: Page, options: FakeOptions = {}) {
  await page.addInitScript((opts: FakeOptions) => {
    const w = globalThis as unknown as FakeWindow;
    const NOTE_A =
      '---\nid: calc\ntitle: Calculus notes\nkind: md\n---\n' +
      'Limits 😀 and continuity.\n\nThe derivative measures how fast a function changes. ' +
      'It is the slope of the tangent line.\n';
    const NOTE_B = 'Лекция о производной: скорость изменения функции.\n';
    const catalogue = [
      {
        id: 'calc',
        title: 'Calculus notes',
        path: 'Sources/calc.md',
        kind: 'md',
        text: NOTE_A,
        source: '/Users/demo/Course/calculus.md',
      },
      {
        id: 'lec',
        title: 'Лекция 2',
        path: 'Sources/lec.txt',
        kind: 'txt',
        text: NOTE_B,
        source: '/Users/demo/Course/lecture.txt',
      },
    ];
    let documents = opts.seeded ? [...catalogue] : [];
    let vault = '/Users/demo/Documents/Amber';
    const calls: Array<{ cmd: string; args: unknown }> = [];
    const callbacks = new Map<number, (message: unknown) => void>();
    const listeners = new Map<string, number>();
    let nextId = 1;

    w.__fakeCalls = calls;
    w.__fakeEmit = (event, payload) => {
      const id = listeners.get(event);
      if (id !== undefined) callbacks.get(id)?.({ event, id, payload });
    };
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };

    const strip = ({ id, title, path, kind }: (typeof catalogue)[number]) => ({
      id,
      title,
      path,
      kind,
    });

    const invoke = async (cmd: string, args: Record<string, unknown> = {}): Promise<unknown> => {
      calls.push({ cmd, args });
      switch (cmd) {
        case 'plugin:event|listen':
          listeners.set(args.event as string, args.handler as number);
          return args.handler;
        case 'plugin:event|unlisten':
          return undefined;
        case 'plugin:dialog|open': {
          const dialog = args.options as { directory?: boolean };
          return dialog.directory
            ? '/Users/demo/Notes'
            : ['/Users/demo/Course/calculus.md', '/Users/demo/Course/lecture.txt'];
        }
        case 'get_vault':
          return vault;
        case 'set_vault':
          vault = args.path as string;
          return vault;
        case 'list_documents':
          return documents.map(strip);
        case 'list_skipped':
          return opts.skipped ?? [];
        case 'import_files': {
          const paths = args.paths as string[];
          return paths.map((path) => {
            const doc = catalogue.find((d) => d.source === path);
            if (!doc) return { path, status: 'failed', error: 'no_text' };
            const existing = documents.some((d) => d.id === doc.id);
            if (!existing) documents = [...documents, doc];
            return { path, status: existing ? 'existing' : 'imported', document_id: doc.id };
          });
        }
        case 'search': {
          const query = String(args.query).toLowerCase();
          return documents.flatMap((doc) => {
            const at = doc.text.toLowerCase().indexOf(query);
            if (at < 0) return [];
            const end = at + query.length;
            const from = Math.max(at - 20, 0);
            const snippet = `${doc.text.slice(from, at)}⟦${doc.text.slice(at, end)}⟧${doc.text.slice(end, end + 30)}`;
            return [
              {
                document_id: doc.id,
                title: doc.title,
                chunk_id: `${doc.id}#0`,
                snippet,
                start: at,
                end,
                start_utf16: at,
                end_utf16: end,
              },
            ];
          });
        }
        case 'read_note': {
          const doc = documents.find((d) => d.id === args.documentId);
          if (!doc) throw 'not_found';
          return doc.text;
        }
        default:
          return undefined;
      }
    };

    w.__TAURI_INTERNALS__ = {
      invoke,
      transformCallback: (callback: (message: unknown) => void) => {
        callbacks.set(nextId, callback);
        return nextId++;
      },
      unregisterCallback: () => undefined,
      convertFileSrc: (path: string) => path,
      metadata: {
        currentWindow: { label: 'main' },
        currentWebview: { windowLabel: 'main', label: 'main' },
      },
    };
  }, options);
}

/** Delivers a native event (for example a drag-drop) to the app's listeners. */
export async function emitNative(page: Page, event: string, payload: unknown) {
  await page.waitForFunction(() => '__fakeEmit' in globalThis);
  await page.evaluate(
    ([name, data]) => (globalThis as unknown as FakeWindow).__fakeEmit?.(name as string, data),
    [event, payload],
  );
}

/** Arguments of every call to one command, in order. */
export async function callsTo(page: Page, command: string): Promise<unknown[]> {
  return page.evaluate(
    (cmd) =>
      ((globalThis as unknown as FakeWindow).__fakeCalls ?? [])
        .filter((call) => call.cmd === cmd)
        .map((call) => call.args),
    command,
  );
}
