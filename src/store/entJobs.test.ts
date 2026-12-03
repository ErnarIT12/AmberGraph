import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntReport } from '@/lib/api/ent';
import { resetTauri } from '@/test/tauri';
import { useEntJobs } from './entJobs';

const initial = useEntJobs.getState();
const ARGS = {
  notebookId: 'nb',
  request: { mode: 'full' as const },
  lang: 'ru' as const,
  provider: 'ollama',
  model: 'm',
};
const REPORT: EntReport = {
  requested: 3,
  planned: 3,
  accepted: 2,
  dropped: [{ topic: '1', kind: 'single', reason: 'citation' }],
  missing: [{ id: '4', title: 'Limits' }],
  cancelled: false,
};

/** A core whose generation ends when the test says. */
function backend() {
  const calls: [string, Record<string, unknown>][] = [];
  let end: { resolve: (value: unknown) => void; reject: (error: unknown) => void } | undefined;
  mockIPC((cmd, args) => {
    calls.push([cmd, args as Record<string, unknown>]);
    if (cmd === 'ent_generate') {
      return new Promise((resolve, reject) => (end = { resolve, reject }));
    }
    return null;
  });
  return {
    calls,
    resolve: (value: unknown) => end?.resolve(value),
    reject: (error: unknown) => end?.reject(error),
  };
}

const job = () => useEntJobs.getState().jobs.nb;

beforeEach(() => {
  useEntJobs.setState(initial, true);
});
afterEach(() => {
  resetTauri();
});

describe('composing jobs', () => {
  it('runs one job per notebook with the estimated model, and keeps its report', async () => {
    const core = backend();
    const running = useEntJobs.getState().start(ARGS);
    void useEntJobs.getState().start(ARGS);
    expect(job().status).toBe('running');
    await vi.waitFor(() => expect(core.calls).toHaveLength(1));
    expect(core.calls[0][1]).toMatchObject({
      provider: 'ollama',
      model: 'm',
      requestId: job().requestId,
    });
    core.resolve(REPORT);
    await running;
    expect(job()).toMatchObject({ status: 'done', accepted: 2, dropped: 1, cancelled: false });
    expect(job().missing).toEqual(REPORT.missing);
  });

  it('cancels by request id and ends as stopped, not failed', async () => {
    const core = backend();
    const running = useEntJobs.getState().start(ARGS);
    useEntJobs.getState().cancel('nb');
    expect(job().stopping).toBe(true);
    await vi.waitFor(() => expect(core.calls.map(([c]) => c)).toContain('ent_cancel'));
    core.reject('cancelled');
    await running;
    expect(job()).toMatchObject({ status: 'done', cancelled: true });
  });

  it('says why it failed, and can be dismissed', async () => {
    const core = backend();
    const running = useEntJobs.getState().start(ARGS);
    await vi.waitFor(() => expect(core.calls).toHaveLength(1));
    core.reject('no_model');
    await running;
    expect(job().status).toBe('failed');
    expect(job().error).toBeTruthy();
    useEntJobs.getState().dismiss('nb');
    expect(job()).toBeUndefined();
  });

  it('fails outside the desktop app', async () => {
    await useEntJobs.getState().start(ARGS);
    expect(job()).toMatchObject({ status: 'failed', error: 'notebooks.unavailable' });
  });
});
