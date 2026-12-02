import { invoke } from '@tauri-apps/api/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../locales/en/common.json';
import { entErrorKey, entRecordTime, entSession } from './ent';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn(), Channel: class {} }));

const tauri = window as unknown as { __TAURI_INTERNALS__?: object };

afterEach(() => {
  delete tauri.__TAURI_INTERNALS__;
  vi.mocked(invoke).mockReset();
});

describe('ENT exam calls', () => {
  it('does nothing in a plain browser', async () => {
    await expect(entSession('n')).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('sends screen time as whole, non-negative milliseconds', async () => {
    tauri.__TAURI_INTERNALS__ = {};
    await entRecordTime('n', 't', 1499.6);
    await entRecordTime('n', 't', -3);
    expect(vi.mocked(invoke).mock.calls.map(([, args]) => args)).toEqual([
      { notebookId: 'n', taskId: 't', elapsedMs: 1500 },
      { notebookId: 'n', taskId: 't', elapsedMs: 0 },
    ]);
  });

  it('has its own messages and falls back to the notebook ones', () => {
    for (const code of ['session_open', 'no_items'] as const) {
      expect(entErrorKey(code)).toBe(`ent.error.${code}`);
      expect(en.ent.error[code]).toBeTruthy();
    }
    expect(entErrorKey('invalid_input')).toBe('notebooks.error.invalid_input');
    expect(entErrorKey({})).toBe('notebooks.error.unknown');
  });
});
