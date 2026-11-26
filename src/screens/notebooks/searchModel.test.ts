import { mockIPC } from '@tauri-apps/api/mocks';
import type { Channel } from '@tauri-apps/api/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EmbeddingEvent, EmbeddingStatus } from '@/lib/api/notebooks';
import { resetTauri } from '@/test/tauri';
import { restingPhase, useSearchModelStore } from './searchModel';

const initial = useSearchModelStore.getState();
const STATUS: EmbeddingStatus = {
  model: 'e5',
  downloaded: false,
  bytes_total: 487_724_985,
  chunks_total: 1200,
  chunks_embedded: 340,
};

interface Internals {
  runCallback: (id: number, data: unknown) => void;
}

/** A backend whose status follows the commands, and which reports progress through channels. */
function fakeBackend(start: EmbeddingStatus, failDownload?: string) {
  const status = { ...start };
  const calls: string[] = [];
  const phases: string[] = [];
  const unsubscribe = useSearchModelStore.subscribe((s) => {
    if (phases.at(-1) !== s.phase) phases.push(s.phase);
  });
  mockIPC((cmd, rawArgs) => {
    calls.push(cmd);
    const args = rawArgs as { onProgress?: Channel<EmbeddingEvent> } | undefined;
    const internals = (window as unknown as { __TAURI_INTERNALS__: Internals }).__TAURI_INTERNALS__;
    const send = (message: EmbeddingEvent, index: number) =>
      internals.runCallback(args?.onProgress?.id ?? 0, { message, index });
    switch (cmd) {
      case 'embedding_status':
        return { ...status };
      case 'download_embedding_model':
        if (failDownload) throw failDownload;
        send({ type: 'progress', done: 100, total: 200 }, 0);
        status.downloaded = true;
        send({ type: 'done', cancelled: false }, 1);
        return null;
      case 'index_embeddings':
        send({ type: 'progress', done: 600, total: 1200 }, 0);
        status.chunks_embedded = status.chunks_total;
        send({ type: 'done', cancelled: false }, 1);
        return null;
      default:
        return null;
    }
  });
  return { calls, phases, stop: unsubscribe };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => useSearchModelStore.setState(initial, true));
afterEach(resetTauri);

describe('restingPhase', () => {
  it('is off without the model, partial with missing vectors, on when complete', () => {
    expect(restingPhase(STATUS)).toBe('off');
    expect(restingPhase({ ...STATUS, downloaded: true })).toBe('partial');
    expect(restingPhase({ ...STATUS, downloaded: true, chunks_embedded: 1200 })).toBe('on');
    expect(restingPhase({ ...STATUS, downloaded: true, chunks_total: 0, chunks_embedded: 0 })).toBe(
      'on',
    );
  });
});

describe('search model store', () => {
  it('refresh reads the status and leaves a missing model alone', async () => {
    const backend = fakeBackend(STATUS);
    await useSearchModelStore.getState().refresh();
    expect(useSearchModelStore.getState().phase).toBe('off');
    expect(useSearchModelStore.getState().bytes).toBe(487_724_985);
    expect(backend.calls).toEqual(['embedding_status']);
    backend.stop();
  });

  it('download goes through downloading and indexing to on', async () => {
    const backend = fakeBackend(STATUS);
    await useSearchModelStore.getState().download();
    await settle();
    expect(backend.phases).toEqual(['downloading', 'partial', 'indexing', 'on']);
    expect(backend.calls).toEqual([
      'download_embedding_model',
      'embedding_status',
      'index_embeddings',
      'embedding_status',
    ]);
    expect(useSearchModelStore.getState().error).toBeNull();
    backend.stop();
  });

  it('refresh resumes indexing when the model is there but chunks lack vectors', async () => {
    const backend = fakeBackend({ ...STATUS, downloaded: true });
    await useSearchModelStore.getState().refresh();
    await settle();
    expect(backend.calls).toContain('index_embeddings');
    expect(useSearchModelStore.getState().phase).toBe('on');
    backend.stop();
  });

  it('a failed download names the error and does not start indexing', async () => {
    const backend = fakeBackend(STATUS, 'download');
    await useSearchModelStore.getState().download();
    await settle();
    const s = useSearchModelStore.getState();
    expect(s.phase).toBe('off');
    expect(s.error).toBe('notebooks.error.download');
    expect(backend.calls).not.toContain('index_embeddings');
    backend.stop();
  });

  it('ignores a second run while one is active', async () => {
    const backend = fakeBackend(STATUS);
    await Promise.all([
      useSearchModelStore.getState().download(),
      useSearchModelStore.getState().download(),
    ]);
    await settle();
    expect(backend.calls.filter((c) => c === 'download_embedding_model')).toHaveLength(1);
    backend.stop();
  });
});
