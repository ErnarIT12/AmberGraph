import type { Channel } from '@tauri-apps/api/core';
import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EntProgress, EntReport } from '@/lib/api/ent';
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
const ASKED = { subject: 'mathematics' as const, mode: 'drill' as const };
const start = () => useEntJobs.getState().start(ARGS, ASKED);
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
    /** Sends progress down the channel of the last `ent_generate`. */
    progress: (value: EntProgress) => {
      const sent = calls.filter(([cmd]) => cmd === 'ent_generate').at(-1)?.[1];
      (sent?.onEvent as Channel<EntProgress>).onmessage(value);
    },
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
    const running = start();
    void start();
    expect(job()).toMatchObject({
      status: 'running',
      notebookId: 'nb',
      scope: { ...ASKED, lang: 'ru', medium: 'native' },
    });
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

  it('follows the batches, adding up what was dropped, until the report settles it', async () => {
    const core = backend();
    const running = start();
    await vi.waitFor(() => expect(core.calls).toHaveLength(1));
    const dropped = REPORT.dropped;
    core.progress({ batch: 1, batches: 3, accepted: 1, dropped, missing: [] });
    expect(job()).toMatchObject({ batch: 1, batches: 3, accepted: 1, dropped: 1 });
    core.progress({ batch: 2, batches: 3, accepted: 2, dropped, missing: REPORT.missing });
    expect(job()).toMatchObject({ batch: 2, accepted: 2, dropped: 2, missing: REPORT.missing });
    core.resolve(REPORT);
    await running;
    expect(job()).toMatchObject({ status: 'done', dropped: 1 });
  });

  it('takes nothing from a job that was dismissed and started anew', async () => {
    const core = backend();
    void start();
    await vi.waitFor(() => expect(core.calls).toHaveLength(1));
    const stale = core.calls[0][1].onEvent as Channel<EntProgress>;
    useEntJobs.getState().dismiss('nb');
    void start();
    stale.onmessage({ batch: 3, batches: 3, accepted: 9, dropped: [], missing: [] });
    expect(job()).toMatchObject({ batch: 0, accepted: 0 });
  });

  it('cancels by request id and ends as stopped, not failed', async () => {
    const core = backend();
    const running = start();
    useEntJobs.getState().cancel('nb');
    expect(job().stopping).toBe(true);
    await vi.waitFor(() => expect(core.calls.map(([c]) => c)).toContain('ent_cancel'));
    core.reject('cancelled');
    await running;
    expect(job()).toMatchObject({ status: 'done', cancelled: true });
  });

  it.each([
    ['no_model', 'settings.ai.error.no_model'],
    ['no_passages', 'notebooks.error.no_passages'],
    ['something new', 'notebooks.error.unknown'],
  ])('says why it failed on %s, keeps what was saved, and can be dismissed', async (code, key) => {
    const core = backend();
    const running = start();
    await vi.waitFor(() => expect(core.calls).toHaveLength(1));
    core.progress({ batch: 1, batches: 2, accepted: 4, dropped: [], missing: [] });
    core.reject(code);
    await running;
    expect(job()).toMatchObject({ status: 'failed', error: key, accepted: 4 });
    useEntJobs.getState().dismiss('nb');
    expect(job()).toBeUndefined();
  });

  it('fails outside the desktop app', async () => {
    await start();
    expect(job()).toMatchObject({ status: 'failed', error: 'notebooks.unavailable' });
  });
});
