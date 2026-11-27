import { mockIPC } from '@tauri-apps/api/mocks';
import type { Channel } from '@tauri-apps/api/core';
import type { ChatEvent, ModelInfo, ProviderInfo, Selection } from '@/lib/api/ai';

interface Internals {
  runCallback: (id: number, data: unknown) => void;
}

const KINDS: Record<string, 'api_key' | 'local'> = { ollama: 'local', lmstudio: 'local' };
const IDS = [
  'openai',
  'anthropic',
  'gemini',
  'xai',
  'deepseek',
  'openrouter',
  'ollama',
  'lmstudio',
];

export const FAKE_MODELS: Record<string, ModelInfo[]> = {
  openai: [
    { id: 'gpt-4o', name: 'gpt-4o', recommended: false },
    { id: 'o3-mini', name: 'o3-mini', recommended: false },
  ],
  anthropic: [
    { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', recommended: true },
    { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', recommended: true },
  ],
  ollama: [{ id: 'llama3.2:3b', name: 'llama3.2:3b', recommended: false }],
};

export interface FakeAiOptions {
  /** Providers that already have a key (or, for local ones, are enabled). */
  connected?: string[];
  selection?: Selection | null;
  /** `list_providers` reports the system keychain as unavailable. */
  keychainUnavailable?: boolean;
  /** Provider id to the error code its `test_provider` and `list_models` reject with. */
  failing?: Record<string, string>;
  /** Events delivered through the channel of `chat_stream`. */
  chat?: ChatEvent[];
}

export interface FakeAiCall {
  cmd: string;
  args: Record<string, unknown> | undefined;
}

/** Stands in for the Rust AI commands. Keys stay inside this closure, as they do in Rust. */
export function fakeAiBackend(options: FakeAiOptions = {}) {
  const connected = new Set(options.connected ?? []);
  let selection = options.selection ?? null;
  const baseUrls: Record<string, string> = {};
  const calls: FakeAiCall[] = [];

  const defaultBase = (id: string) =>
    id === 'lmstudio' ? 'http://localhost:1234/v1' : 'http://localhost:11434/v1';
  const info = (id: string): ProviderInfo => {
    const kind = KINDS[id] ?? 'api_key';
    return {
      id,
      name: id,
      kind,
      protocol: id === 'anthropic' ? 'anthropic' : 'openai_compatible',
      default_base_url: defaultBase(id),
      key_url: `https://keys.example/${id}`,
      key_required: kind === 'api_key',
      has_key: kind === 'api_key' && connected.has(id),
      base_url: baseUrls[id] ?? defaultBase(id),
      enabled: connected.has(id),
    };
  };

  mockIPC((cmd, rawArgs) => {
    const args = rawArgs as Record<string, unknown> | undefined;
    calls.push({ cmd, args });
    const provider = args?.provider as string;
    switch (cmd) {
      case 'list_providers':
        return {
          keychain: options.keychainUnavailable ? 'unavailable' : 'ok',
          providers: IDS.map(info),
        };
      case 'plugin:opener|open_url':
        return null;
      case 'get_default_model':
        return selection;
      case 'set_api_key':
        if (String(args?.key).trim().length < 8) throw 'invalid_key_format';
        connected.add(provider);
        return null;
      case 'delete_api_key':
        connected.delete(provider);
        if (selection?.provider === provider) selection = null;
        return null;
      case 'set_base_url':
        baseUrls[provider] = String(args?.baseUrl);
        connected.delete(provider);
        return baseUrls[provider];
      case 'test_provider':
      case 'list_models': {
        const failure = options.failing?.[provider];
        if (failure) throw failure;
        const models = FAKE_MODELS[provider] ?? [];
        if (cmd === 'list_models') return models;
        if (KINDS[provider]) connected.add(provider);
        return { models: models.length };
      }
      case 'set_default_model':
        selection = { provider, model: String(args?.model) };
        return null;
      case 'chat_stream': {
        const channel = args?.onEvent as Channel<ChatEvent>;
        const internals = (window as unknown as { __TAURI_INTERNALS__: Internals })
          .__TAURI_INTERNALS__;
        (options.chat ?? []).forEach((message, index) => {
          queueMicrotask(() => internals.runCallback(channel.id, { message, index }));
        });
        return 'req-1';
      }
      default:
        return null;
    }
  });
  return { calls, callsTo: (cmd: string) => calls.filter((c) => c.cmd === cmd) };
}
