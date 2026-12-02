import { Channel, invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { isTauri } from '../tauri';

export const AI_ERRORS = [
  'unknown_provider',
  'invalid_input',
  'invalid_key_format',
  'invalid_url',
  'keychain_unavailable',
  'missing_key',
  'no_model',
  'invalid_key',
  'billing',
  'model_not_found',
  'rate_limited',
  'provider_unavailable',
  'bad_request',
  'bad_response',
  'offline',
  'timeout',
  'io',
] as const;
export type AiError = (typeof AI_ERRORS)[number];

/** A backend code, or `unknown` for anything else. Each maps to `settings.ai.error.<code>`. */
export type AiErrorCode = AiError | 'unknown';

export function toAiError(error: unknown): AiErrorCode {
  return typeof error === 'string' && (AI_ERRORS as readonly string[]).includes(error)
    ? (error as AiError)
    : 'unknown';
}

export interface ProviderInfo {
  id: string;
  name: string;
  kind: 'api_key' | 'local';
  protocol: 'openai_compatible' | 'anthropic';
  default_base_url: string;
  /** Where the user creates a key (or downloads the local server). */
  key_url: string;
  key_required: boolean;
  /** The key itself never reaches the frontend. */
  has_key: boolean;
  base_url: string;
  enabled: boolean;
}

export interface ProviderList {
  /** `unavailable`: keys cannot be stored or read, so `has_key` is false for every provider. */
  keychain: 'ok' | 'unavailable';
  providers: ProviderInfo[];
}

export interface ModelInfo {
  id: string;
  name: string;
  /** Pinned first in pickers. */
  recommended: boolean;
}

export interface Selection {
  provider: string;
  model: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Optional JSON output: any object, or one that follows a JSON Schema. */
export type ResponseFormat = { type: 'json_object' } | { type: 'json_schema'; schema: object };

export interface ChatRequest {
  provider?: string;
  model?: string;
  messages: ChatMessage[];
  system?: string;
  response_format?: ResponseFormat;
  temperature?: number;
  max_tokens?: number;
}

export type StopReason = 'end_turn' | 'max_tokens' | 'refused' | 'cancelled' | 'other';

export interface Usage {
  input_tokens: number | null;
  output_tokens: number | null;
}

export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; usage: Usage | null; stop_reason: StopReason }
  | { type: 'error'; error: AiError };

function call<T>(command: string, args?: Record<string, unknown>): Promise<T | null> {
  return isTauri() ? invoke<T>(command, args) : Promise.resolve(null);
}

export const listProviders = () => call<ProviderList>('list_providers');
/** Write-only: the key is stored in the OS keychain and never read back. */
export const setApiKey = (provider: string, key: string) =>
  call<null>('set_api_key', { provider, key });
export const deleteApiKey = (provider: string) => call<null>('delete_api_key', { provider });
/** Local providers only. An empty string restores the default. Returns the URL now in use. */
export const setBaseUrl = (provider: string, baseUrl: string) =>
  call<string>('set_base_url', { provider, baseUrl });
export const testProvider = (provider: string) =>
  call<{ models: number }>('test_provider', { provider });
export const listModels = (provider: string) => call<ModelInfo[]>('list_models', { provider });
export const setDefaultModel = (provider: string, model: string) =>
  call<null>('set_default_model', { provider, model });
export const getDefaultModel = () => call<Selection | null>('get_default_model');
export const cancelChat = (requestId: string) => call<null>('cancel_chat', { requestId });

/**
 * Streams a chat answer. Resolves with the request id (for `cancelChat`) once the backend has
 * accepted the request; events keep arriving through `onEvent` until `done` or `error`.
 * Rejects with a typed code if the request is refused before streaming starts.
 */
export async function chatStream(
  request: ChatRequest,
  onEvent: (event: ChatEvent) => void,
): Promise<string | null> {
  if (!isTauri()) return null;
  const channel = new Channel<ChatEvent>();
  channel.onmessage = onEvent;
  return invoke<string>('chat_stream', { request, onEvent: channel });
}

/**
 * Opens a provider's key page in the default browser. The capability scope allows only https
 * pages on the registry's hosts. Resolves false outside Tauri, where the caller shows the URL.
 */
export async function openKeyPage(url: string): Promise<boolean> {
  if (!isTauri()) return false;
  await openUrl(url);
  return true;
}
