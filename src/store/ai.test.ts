import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeAiBackend } from '@/test/aiBackend';
import { resetTauri } from '@/test/tauri';
import { isConnected, useAiStore } from './ai';

const initial = useAiStore.getState();
const KEY = 'sk-test-0123456789abcdef';

beforeEach(() => useAiStore.setState(initial, true));
afterEach(resetTauri);

describe('ai store', () => {
  it('load lists providers, checks the connected ones and counts their models', async () => {
    fakeAiBackend({
      connected: ['openai', 'ollama'],
      selection: { provider: 'openai', model: 'gpt-4o' },
    });
    const pending = useAiStore.getState().load();
    await pending;
    const s = useAiStore.getState();
    expect(s.loaded).toBe(true);
    expect(s.providers.filter(isConnected).map((p) => p.id)).toEqual(['openai', 'ollama']);
    expect(s.checks.openai).toEqual({ status: 'ok', models: 2 });
    expect(s.checks.ollama).toEqual({ status: 'ok', models: 1 });
    expect(s.checks.anthropic).toBeUndefined();
    expect(s.selection).toEqual({ provider: 'openai', model: 'gpt-4o' });
    expect(s.models.openai?.map((m) => m.id)).toEqual(['gpt-4o', 'o3-mini']);
  });

  it('a failing provider shows its typed error without breaking the others', async () => {
    fakeAiBackend({ connected: ['openai', 'anthropic'], failing: { openai: 'invalid_key' } });
    await useAiStore.getState().load();
    const { checks } = useAiStore.getState();
    expect(checks.openai).toEqual({ status: 'error', error: 'invalid_key' });
    expect(checks.anthropic).toEqual({ status: 'ok', models: 2 });
  });

  it('saveKey stores the key, tests it, and never keeps the key in state', async () => {
    const backend = fakeAiBackend();
    await useAiStore.getState().load();
    expect(useAiStore.getState().providers.find((p) => p.id === 'openai')?.has_key).toBe(false);

    const before = backend.calls.length;
    const failure = await useAiStore.getState().saveKey('openai', KEY);
    expect(failure).toBeNull();
    expect(backend.calls.slice(before).map((c) => c.cmd)).toEqual([
      'set_api_key',
      'list_providers',
      'get_default_model',
      'test_provider',
      'list_models',
    ]);
    const withKey = backend.calls.filter((c) => JSON.stringify(c.args ?? {}).includes(KEY));
    expect(withKey.map((c) => c.cmd)).toEqual(['set_api_key']);

    const state = useAiStore.getState();
    expect(JSON.stringify(state)).not.toContain(KEY);
    expect(state.providers.find((p) => p.id === 'openai')?.has_key).toBe(true);
    expect(state.checks.openai).toEqual({ status: 'ok', models: 2 });
  });

  it('a rejected key shape never reaches the test and returns its code', async () => {
    const backend = fakeAiBackend();
    expect(await useAiStore.getState().saveKey('openai', 'x')).toBe('invalid_key_format');
    expect(backend.callsTo('test_provider')).toHaveLength(0);
  });

  it('a failed test keeps the stored key (no automatic delete) and reports the code', async () => {
    const backend = fakeAiBackend({ failing: { anthropic: 'invalid_key' } });
    await useAiStore.getState().load();
    expect(await useAiStore.getState().saveKey('anthropic', KEY)).toBe('invalid_key');
    expect(backend.callsTo('delete_api_key')).toHaveLength(0);
    const state = useAiStore.getState();
    expect(state.providers.find((p) => p.id === 'anthropic')?.has_key).toBe(true);
    expect(state.checks.anthropic).toEqual({ status: 'error', error: 'invalid_key' });
  });

  it('removeKey forgets the provider, its models and the default', async () => {
    fakeAiBackend({ connected: ['openai'], selection: { provider: 'openai', model: 'gpt-4o' } });
    await useAiStore.getState().load();
    expect(await useAiStore.getState().removeKey('openai')).toBeNull();
    const s = useAiStore.getState();
    expect(s.providers.find((p) => p.id === 'openai')?.has_key).toBe(false);
    expect(s.models.openai).toBeUndefined();
    expect(s.checks.openai).toBeUndefined();
    expect(s.selection).toBeNull();
  });

  it('checkProvider saves a changed address first, then connects the local server', async () => {
    const backend = fakeAiBackend();
    await useAiStore.getState().load();
    expect(
      await useAiStore.getState().checkProvider('ollama', 'http://localhost:9999/v1'),
    ).toBeNull();
    const order = backend.calls.map((c) => c.cmd);
    expect(order.indexOf('set_base_url')).toBeLessThan(order.indexOf('test_provider'));
    expect(backend.callsTo('set_base_url')[0]?.args).toEqual({
      provider: 'ollama',
      baseUrl: 'http://localhost:9999/v1',
    });
    expect(useAiStore.getState().checks.ollama).toEqual({ status: 'ok', models: 1 });
    expect(useAiStore.getState().providers.find((p) => p.id === 'ollama')?.enabled).toBe(true);
  });

  it('checkProvider leaves the address alone when it is unchanged', async () => {
    const backend = fakeAiBackend();
    await useAiStore.getState().load();
    await useAiStore.getState().checkProvider('ollama', 'http://localhost:11434/v1');
    expect(backend.callsTo('set_base_url')).toHaveLength(0);
  });

  it('checkProvider reports an unreachable server', async () => {
    fakeAiBackend({ failing: { lmstudio: 'offline' } });
    await useAiStore.getState().load();
    expect(await useAiStore.getState().checkProvider('lmstudio')).toBe('offline');
    expect(useAiStore.getState().checks.lmstudio).toEqual({ status: 'error', error: 'offline' });
  });

  it('chooseDefault stores the selection', async () => {
    const backend = fakeAiBackend({ connected: ['anthropic'] });
    await useAiStore.getState().load();
    await useAiStore.getState().chooseDefault('anthropic', 'claude-opus-5-5');
    expect(useAiStore.getState().selection).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
    });
    expect(backend.callsTo('set_default_model')[0]?.args).toEqual({
      provider: 'anthropic',
      model: 'claude-opus-5-5',
    });
  });

  it('records an unavailable keychain without hiding it behind has_key', async () => {
    fakeAiBackend({ keychainUnavailable: true });
    await useAiStore.getState().load();
    expect(useAiStore.getState().keychain).toBe('unavailable');
    expect(useAiStore.getState().providers).toHaveLength(8);
  });

  it('outside Tauri the store stays empty', async () => {
    await useAiStore.getState().load();
    expect(useAiStore.getState().loaded).toBe(true);
    expect(useAiStore.getState().providers).toEqual([]);
  });
});
