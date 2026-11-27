import { create } from 'zustand';
import { cancelChat } from '@/lib/api/ai';
import { notebookErrorKey } from '@/lib/api/notebooks';
import { studioGenerate, type StudioKind, type StudioSummary } from '@/lib/api/studio';

/** A Studio generation. It runs on its own: leaving the notebook does not stop it. */
export interface StudioJob {
  requestId: string;
  notebookId: string;
  kind: StudioKind;
  topic: string | null;
  count: number | null;
  sourceIds: string[] | null;
  startedAt: number;
  status: 'running' | 'done' | 'failed';
  /** i18n key of why it failed. */
  error?: string;
  itemId?: string;
  /** What the finished job made, for the list. */
  summary?: StudioSummary;
}

interface JobsState {
  jobs: Record<string, StudioJob>;
  /** Resolves with the finished job; a stopped job is removed and resolves with null. Done jobs are dropped as soon as they have been announced. */
  start: (
    notebookId: string,
    kind: StudioKind,
    topic?: string | null,
    count?: number | null,
    sourceIds?: string[] | null,
  ) => Promise<StudioJob | null>;
  cancel: (requestId: string) => void;
  dismiss: (requestId: string) => void;
  /** Starts a failed job again with the same settings. */
  retry: (requestId: string) => Promise<StudioJob | null>;
}

let requestCount = 0;
const newRequestId = () => `studio-${Date.now().toString(36)}-${++requestCount}`;

export const useStudioJobs = create<JobsState>((set, get) => {
  const patch = (requestId: string, change: Partial<StudioJob>) =>
    set((s) => {
      const job = s.jobs[requestId];
      return job ? { jobs: { ...s.jobs, [requestId]: { ...job, ...change } } } : s;
    });
  const remove = (requestId: string) =>
    set((s) => ({
      jobs: Object.fromEntries(Object.entries(s.jobs).filter(([id]) => id !== requestId)),
    }));

  return {
    jobs: {},

    start: async (notebookId, kind, topic = null, count = null, sourceIds = null) => {
      const requestId = newRequestId();
      const clean = topic?.trim() || null;
      const job: StudioJob = {
        requestId,
        notebookId,
        kind,
        topic: clean,
        count,
        sourceIds,
        startedAt: Date.now(),
        status: 'running',
      };
      set((s) => ({ jobs: { ...s.jobs, [requestId]: job } }));
      try {
        const item = await studioGenerate({
          notebookId,
          kind,
          topic: clean,
          count,
          sourceIds,
          requestId,
        });
        if (!item) {
          patch(requestId, { status: 'failed', error: 'notebooks.unavailable' });
        } else {
          const { id, title, created } = item;
          const done: StudioJob = {
            ...job,
            status: 'done',
            itemId: id,
            summary: { id, kind, title, created },
          };
          // Whoever listens (the studio list) sees `done` once; the job is not kept after that.
          set((s) => ({ jobs: { ...s.jobs, [requestId]: done } }));
          remove(requestId);
          return done;
        }
      } catch (error) {
        // Stopping is a choice, not a failure.
        if (error === 'cancelled') {
          remove(requestId);
          return null;
        }
        patch(requestId, { status: 'failed', error: notebookErrorKey(error) });
      }
      return get().jobs[requestId] ?? null;
    },

    cancel: (requestId) => {
      if (get().jobs[requestId]?.status === 'running') {
        void cancelChat(requestId).catch(() => undefined);
      }
    },

    dismiss: remove,

    retry: (requestId) => {
      const job = get().jobs[requestId];
      if (!job || job.status !== 'failed') return Promise.resolve(null);
      remove(requestId);
      return get().start(job.notebookId, job.kind, job.topic, job.count, job.sourceIds);
    },
  };
});

/** The running jobs, oldest first. */
export const runningJobs = (jobs: Record<string, StudioJob>): StudioJob[] =>
  Object.values(jobs)
    .filter((j) => j.status === 'running')
    .sort((a, b) => a.startedAt - b.startedAt);
