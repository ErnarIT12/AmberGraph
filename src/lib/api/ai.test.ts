import { afterEach, describe, expect, it } from 'vitest';
import { fakeAiBackend } from '@/test/aiBackend';
import { resetTauri } from '@/test/tauri';
import {
  cancelChat,
  chatStream,
  listProviders,
  openKeyPage,
  setApiKey,
  toAiError,
  type ChatEvent,
} from './ai';

afterEach(resetTauri);

describe('toAiError', () => {
  it('keeps known codes and maps anything else to unknown', () => {
    expect(toAiError('invalid_key')).toBe('invalid_key');
    expect(toAiError('keychain_unavailable')).toBe('keychain_unavailable');
    expect(toAiError('nope')).toBe('unknown');
    expect(toAiError(new Error('x'))).toBe('unknown');
    expect(toAiError(undefined)).toBe('unknown');
  });
});

describe('outside Tauri', () => {
  it('wrappers resolve null instead of calling invoke', async () => {
    expect(await listProviders()).toBeNull();
    expect(await setApiKey('openai', 'sk-secret-secret')).toBeNull();
    expect(await cancelChat('r1')).toBeNull();
    expect(await openKeyPage('https://platform.openai.com/api-keys')).toBe(false);
    expect(await chatStream({ messages: [] }, () => undefined)).toBeNull();
  });
});

describe('chatStream', () => {
  it('returns the request id and delivers channel events in order', async () => {
    const events: ChatEvent[] = [
      { type: 'delta', text: 'Сәлем, ' },
      { type: 'delta', text: 'мир' },
      { type: 'done', usage: { input_tokens: 3, output_tokens: 2 }, stop_reason: 'end_turn' },
    ];
    const backend = fakeAiBackend({ chat: events });
    const received: ChatEvent[] = [];
    const request = { messages: [{ role: 'user' as const, content: 'Привет' }] };
    const id = await chatStream(request, (event) => received.push(event));
    await Promise.resolve();
    expect(id).toBe('req-1');
    expect(received).toEqual(events);
    const sent = backend.callsTo('chat_stream')[0]?.args;
    expect(sent?.request).toEqual(request);
  });

  it('cancelChat sends the request id', async () => {
    const backend = fakeAiBackend();
    await cancelChat('req-9');
    expect(backend.callsTo('cancel_chat')[0]?.args).toEqual({ requestId: 'req-9' });
  });
});

describe('openKeyPage', () => {
  it('hands the exact URL to the opener plugin', async () => {
    const backend = fakeAiBackend();
    expect(await openKeyPage('https://platform.openai.com/api-keys')).toBe(true);
    expect(backend.callsTo('plugin:opener|open_url')[0]?.args).toMatchObject({
      url: 'https://platform.openai.com/api-keys',
    });
  });
});
