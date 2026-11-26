import { create } from 'zustand';
import {
  downloadEmbeddingModel,
  embeddingStatus,
  indexEmbeddings,
  notebookErrorKey,
  type EmbeddingEvent,
  type EmbeddingStatus,
} from '@/lib/api/notebooks';

/**
 * `off`: model not downloaded. `partial`: downloaded, some chunks lack vectors, nothing runs.
 * `on`: every chunk is embedded.
 */
export type SearchPhase = 'unknown' | 'off' | 'downloading' | 'indexing' | 'partial' | 'on';

/** The resting phase for what is on disk. */
export function restingPhase(status: EmbeddingStatus): SearchPhase {
  if (!status.downloaded) return 'off';
  return status.chunks_embedded < status.chunks_total ? 'partial' : 'on';
}

interface SearchModelState {
  phase: SearchPhase;
  /** Bytes while downloading, chunks while indexing. */
  done: number;
  total: number;
  /** Size of the model in bytes, for the download button. */
  bytes: number;
  /** i18n key of the last failure. */
  error: string | null;
  /** Reads the status; resumes indexing when chunks lack vectors. No-op while a run is active. */
  refresh: () => Promise<void>;
  download: () => Promise<void>;
  index: () => Promise<void>;
}

let running = false;

export const useSearchModelStore = create<SearchModelState>((set, get) => {
  const track = (event: EmbeddingEvent) => {
    if (event.type === 'progress') set({ done: event.done, total: event.total });
  };

  /** Runs one long job; the phase falls back to what is on disk when it ends. */
  async function run(phase: 'downloading' | 'indexing', job: () => Promise<unknown>) {
    if (running) return;
    running = true;
    set({ phase, done: 0, total: 0, error: null });
    let failure: string | null = null;
    try {
      await job();
    } catch (error) {
      failure = notebookErrorKey(error);
    }
    running = false;
    try {
      const status = await embeddingStatus();
      if (status) set({ phase: restingPhase(status), bytes: status.bytes_total });
    } catch {
      set({ phase: 'unknown' });
    }
    set({ error: failure });
    // Downloaded: index what is there. A failed run is not retried on its own.
    if (!failure && get().phase === 'partial') void get().index();
  }

  return {
    phase: 'unknown',
    done: 0,
    total: 0,
    bytes: 0,
    error: null,
    refresh: async () => {
      if (running) return;
      try {
        const status = await embeddingStatus();
        if (!status || running) return;
        set({ phase: restingPhase(status), bytes: status.bytes_total });
        if (get().phase === 'partial' && !get().error) void get().index();
      } catch (error) {
        set({ error: notebookErrorKey(error) });
      }
    },
    download: () => run('downloading', () => downloadEmbeddingModel(track)),
    index: () => run('indexing', () => indexEmbeddings(track)),
  };
});
