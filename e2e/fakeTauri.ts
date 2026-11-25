import type { Page } from '@playwright/test';

export interface FakeOptions {
  /** Notes already in the library when the app starts. */
  skipped?: Array<{ path: string; error: string }>;
  seeded?: boolean;
  /** The AI commands. Omit for a fresh install with nothing connected. */
  ai?: {
    /** Providers that already have a key (or, for local ones, answered once). */
    connected?: string[];
    /** The stream stops after its first chunk until `cancel_chat` arrives. */
    holdStream?: boolean;
    /** Provider id to the error code its connection test fails with. */
    failing?: Record<string, string>;
    /** `list_providers` reports the system keychain as unavailable. */
    keychainUnavailable?: boolean;
  };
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

    const ai = opts.ai ?? {};
    const aiConnected = new Set(ai.connected ?? []);
    let aiDefault: { provider: string; model: string } | null = null;
    const aiBases: Record<string, string> = {};
    const cancelled = new Set<string>();
    let nextChat = 1;
    const aiProviders: Array<[string, string, 'api_key' | 'local']> = [
      ['openai', 'OpenAI', 'api_key'],
      ['anthropic', 'Anthropic', 'api_key'],
      ['gemini', 'Google Gemini', 'api_key'],
      ['xai', 'xAI Grok', 'api_key'],
      ['deepseek', 'DeepSeek', 'api_key'],
      ['openrouter', 'OpenRouter', 'api_key'],
      ['ollama', 'Ollama', 'local'],
      ['lmstudio', 'LM Studio', 'local'],
    ];
    const aiModels: Record<string, string[]> = {
      openai: ['gpt-4o', 'o3-mini'],
      anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
      ollama: ['llama3.2:3b'],
    };
    const claudeNames: Record<string, string> = {
      'claude-opus-5-5': 'Claude Opus 5.5',
      'claude-sonnet-5-5': 'Claude Sonnet 5.5',
      'claude-haiku-5-5': 'Claude Haiku 5.5',
    };
    const aiModelList = (id: string) =>
      (aiModels[id] ?? ['model-1']).map((model) => ({
        id: model,
        name: claudeNames[model] ?? model,
        recommended: id === 'anthropic',
      }));
    const aiInfo = ([id, name, kind]: (typeof aiProviders)[number]) => ({
      id,
      name,
      kind,
      protocol: id === 'anthropic' ? 'anthropic' : 'openai_compatible',
      default_base_url: 'http://localhost:11434/v1',
      key_url: `https://keys.example/${id}`,
      key_required: kind === 'api_key',
      has_key: kind === 'api_key' && aiConnected.has(id),
      base_url: aiBases[id] ?? 'http://localhost:11434/v1',
      enabled: aiConnected.has(id),
    });
    const aiStream = async (args: Record<string, unknown>) => {
      const channel = args.onEvent as { id: number };
      const id = `req-${nextChat++}`;
      const events: unknown[] = ['Hello ', 'from ', 'Amber.'].map((text) => ({
        type: 'delta',
        text,
      }));
      void (async () => {
        let index = 0;
        const send = (message: unknown) => callbacks.get(channel.id)?.({ message, index: index++ });
        for (const event of events) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          if (cancelled.has(id)) break;
          send(event);
          while (ai.holdStream && !cancelled.has(id)) {
            await new Promise((resolve) => setTimeout(resolve, 20));
          }
        }
        const stop = cancelled.has(id) ? 'cancelled' : 'end_turn';
        send({ type: 'done', usage: null, stop_reason: stop });
      })();
      return id;
    };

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
        case 'list_providers':
          return {
            keychain: ai.keychainUnavailable ? 'unavailable' : 'ok',
            providers: aiProviders.map(aiInfo),
          };
        case 'plugin:opener|open_url':
          return null;
        case 'set_api_key': {
          if (String(args.key).trim().length < 8) throw 'invalid_key_format';
          aiConnected.add(args.provider as string);
          return null;
        }
        case 'delete_api_key':
          aiConnected.delete(args.provider as string);
          if (aiDefault?.provider === args.provider) aiDefault = null;
          return null;
        case 'set_base_url':
          aiBases[args.provider as string] = args.baseUrl as string;
          return args.baseUrl;
        case 'test_provider':
        case 'list_models': {
          const provider = args.provider as string;
          if (ai.failing?.[provider]) throw ai.failing[provider];
          const models = aiModelList(provider);
          if (cmd === 'list_models') return models;
          if (aiProviders.find(([id]) => id === provider)?.[2] === 'local')
            aiConnected.add(provider);
          return { models: models.length };
        }
        case 'get_default_model':
          return aiDefault;
        case 'set_default_model':
          aiDefault = { provider: args.provider as string, model: args.model as string };
          return null;
        case 'chat_stream':
          if (!aiDefault) throw 'no_model';
          return aiStream(args);
        case 'cancel_chat':
          cancelled.add(args.requestId as string);
          return null;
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
