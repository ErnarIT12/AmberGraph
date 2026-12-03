import { focusNext } from '@/screens/notebooks/ent/focusNext';
import { leaveView } from '@/screens/notebooks/ent/leaveView';
import { useAppStore } from '@/store/app';
import { useEntStore } from '@/store/ent';
import { useEntJobs } from '@/store/entJobs';
import { useNotebooksStore } from '@/store/notebooks';
import { runningJobs, useStudioJobs } from '@/store/studioJobs';

/** One row of the top bar's list: a Studio generation, or ENT tasks being composed. */
export interface BackgroundJob {
  requestId: string;
  notebookId: string;
  startedAt: number;
  failed: boolean;
  /** i18n key of what it is doing, or failed to do. */
  task: string;
  /** Takes the student to where the job shows. */
  open: () => void;
}

function openNotebook(id: string) {
  useAppStore.getState().navigate('notebooks');
  void useNotebooksStore.getState().open(id);
}

function openStudio(id: string) {
  openNotebook(id);
  // An ENT view would cover Studio. A running test goes on, and its tile leads back to it.
  if (useEntStore.getState().exams[id]?.visible) {
    useEntStore.getState().hide(id);
    leaveView();
  }
}

function openEnt(id: string) {
  openNotebook(id);
  useEntStore.getState().show(id);
  focusNext('[data-screen-heading]', '#ent-title');
}

/** The running jobs, oldest first, then the failed ones. */
export function useBackgroundJobs(): BackgroundJob[] {
  const studio = useStudioJobs((s) => s.jobs);
  const ent = useEntJobs((s) => s.jobs);
  const all: BackgroundJob[] = [
    ...[...runningJobs(studio), ...Object.values(studio).filter((j) => j.status === 'failed')].map(
      (job) => {
        const failed = job.status === 'failed';
        const { requestId, notebookId, startedAt, kind } = job;
        const task = `notebooks.studio.${failed ? 'failedKind' : 'creating'}.${kind}`;
        return {
          requestId,
          notebookId,
          startedAt,
          failed,
          task,
          open: () => openStudio(notebookId),
        };
      },
    ),
    ...Object.values(ent)
      .filter((job) => job.status !== 'done')
      .map((job) => {
        const failed = job.status === 'failed';
        const { requestId, notebookId, startedAt } = job;
        const task = `jobs.ent.${failed ? 'failed' : 'running'}`;
        return { requestId, notebookId, startedAt, failed, task, open: () => openEnt(notebookId) };
      }),
  ];
  return all.sort((a, b) => Number(a.failed) - Number(b.failed) || a.startedAt - b.startedAt);
}
