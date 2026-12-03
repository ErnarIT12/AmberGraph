import { create } from 'zustand';
import {
  entCancel,
  entErrorKey,
  entGenerate,
  type EntGenerateArgs,
  type EntLang,
  type EntMedium,
  type EntSubject,
  type EntTopicRef,
} from '@/lib/api/ent';
import type { Settings } from '@/screens/notebooks/ent/setup';

/** What a composition was asked for. What it found missing says nothing about anything else. */
export interface EntJobScope {
  subject: EntSubject;
  lang: EntLang;
  medium: EntMedium;
  mode: Settings['mode'];
}

/** Composing a notebook's tasks. It runs on its own: leaving the screen does not stop it. */
export interface EntJob {
  requestId: string;
  notebookId: string;
  scope: EntJobScope;
  startedAt: number;
  status: 'running' | 'done' | 'failed';
  /** Cancel was pressed; the job has not ended yet. */
  stopping: boolean;
  /** Batches done, of `batches` (0 until the first one ends). */
  batch: number;
  batches: number;
  /** Items saved so far, and items that did not pass the checks. */
  accepted: number;
  dropped: number;
  /** Official topics the sources turned out not to cover. */
  missing: EntTopicRef[];
  cancelled: boolean;
  /** i18n key of why it failed. */
  error?: string;
}

interface JobsState {
  /** By notebook id: the core runs one job per notebook. */
  jobs: Record<string, EntJob>;
  start: (
    args: Omit<EntGenerateArgs, 'requestId'>,
    asked: Pick<EntJobScope, 'subject' | 'mode'>,
  ) => Promise<void>;
  cancel: (notebookId: string) => void;
  dismiss: (notebookId: string) => void;
}

let requestCount = 0;
const newRequestId = () => `ent-${Date.now().toString(36)}-${++requestCount}`;

export const useEntJobs = create<JobsState>((set, get) => {
  const patch = (notebookId: string, requestId: string, change: Partial<EntJob>) =>
    set((s) => {
      const job = s.jobs[notebookId];
      if (job?.requestId !== requestId) return s;
      return { jobs: { ...s.jobs, [notebookId]: { ...job, ...change } } };
    });

  return {
    jobs: {},

    start: async (args, asked) => {
      const { notebookId, lang, medium = 'native' } = args;
      if (get().jobs[notebookId]?.status === 'running') return;
      const requestId = newRequestId();
      const job: EntJob = {
        requestId,
        notebookId,
        scope: { ...asked, lang, medium },
        startedAt: Date.now(),
        status: 'running',
        stopping: false,
        batch: 0,
        batches: 0,
        accepted: 0,
        dropped: 0,
        missing: [],
        cancelled: false,
      };
      set((s) => ({ jobs: { ...s.jobs, [notebookId]: job } }));
      try {
        const report = await entGenerate({ ...args, requestId }, (progress) => {
          const dropped = (get().jobs[notebookId]?.dropped ?? 0) + progress.dropped.length;
          const { batch, batches, accepted, missing } = progress;
          patch(notebookId, requestId, { batch, batches, accepted, missing, dropped });
        });
        if (!report) {
          patch(notebookId, requestId, { status: 'failed', error: 'notebooks.unavailable' });
          return;
        }
        const { accepted, missing, cancelled } = report;
        const dropped = report.dropped.length;
        patch(notebookId, requestId, { status: 'done', accepted, missing, cancelled, dropped });
      } catch (error) {
        // Stopping is a choice, not a failure.
        if (error === 'cancelled') {
          patch(notebookId, requestId, { status: 'done', cancelled: true });
        } else {
          patch(notebookId, requestId, { status: 'failed', error: entErrorKey(error) });
        }
      }
    },

    cancel: (notebookId) => {
      const job = get().jobs[notebookId];
      if (job?.status !== 'running') return;
      patch(notebookId, job.requestId, { stopping: true });
      void entCancel(job.requestId).catch(() => undefined);
    },

    dismiss: (notebookId) =>
      set((s) => ({
        jobs: Object.fromEntries(Object.entries(s.jobs).filter(([id]) => id !== notebookId)),
      })),
  };
});
