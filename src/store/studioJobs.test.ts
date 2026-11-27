import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudioItem } from '@/lib/api/studio';
import { resetTauri } from '@/test/tauri';
import { runningJobs, useStudioJobs } from './studioJobs';

const initial = useStudioJobs.getState();

const item = (id: string): StudioItem => ({
  id,
  kind: 'quiz',
  title: `Quiz ${id}`,
  topic: null,
  created: '2026-11-25T10:00',
  sources: [],
  data: { questions: [] },
  progress: null,
});

type Call = { cmd: string; args: Record<string, unknown> | undefined };

/** Each studio_generate waits until `finish(notebookId, result)` settles it. */
function backend() {
  const calls: Call[] = [];
  const waiting = new Map<string, (result: StudioItem | string) => void>();
  mockIPC((cmd, rawArgs) => {
    const args = rawArgs as Record<string, unknown> | undefined;
    calls.push({ cmd, args });
    if (cmd === 'studio_generate') {
      return new Promise((resolve, reject) =>
        waiting.set(args?.notebookId as string, (r) =>
          typeof r === 'string' ? reject(r) : resolve(r),
        ),
      );
    }
    return null;
  });
  return { calls, finish: (nb: string, result: StudioItem | string) => waiting.get(nb)?.(result) };
}

beforeEach(() => useStudioJobs.setState(initial, true));
afterEach(() => resetTauri());

describe('studio jobs', () => {
  it('runs a job and keeps what it made', async () => {
    const { calls, finish } = backend();
    const done = useStudioJobs.getState().start('a', 'quiz', ' Limits ', 5);
    const [job] = runningJobs(useStudioJobs.getState().jobs);
    expect(job).toMatchObject({
      notebookId: 'a',
      kind: 'quiz',
      topic: 'Limits',
      status: 'running',
    });
    expect(calls.find((c) => c.cmd === 'studio_generate')?.args).toMatchObject({
      notebookId: 'a',
      topic: 'Limits',
      count: 5,
      requestId: job?.requestId,
    });
    finish('a', item('x'));
    expect(await done).toMatchObject({ status: 'done', itemId: 'x', summary: { title: 'Quiz x' } });
    expect(runningJobs(useStudioJobs.getState().jobs)).toEqual([]);
  });

  it('runs jobs of several notebooks at once', async () => {
    const { finish } = backend();
    const one = useStudioJobs.getState().start('a', 'quiz');
    const two = useStudioJobs.getState().start('b', 'plan');
    expect(runningJobs(useStudioJobs.getState().jobs).map((j) => j.notebookId)).toEqual(['a', 'b']);
    finish('b', item('y'));
    await two;
    expect(runningJobs(useStudioJobs.getState().jobs).map((j) => j.notebookId)).toEqual(['a']);
    finish('a', item('x'));
    await one;
    expect(Object.values(useStudioJobs.getState().jobs).map((j) => j.status)).toEqual([
      'done',
      'done',
    ]);
  });

  it('cancel stops the request and removes the job without an error', async () => {
    const { calls, finish } = backend();
    const run = useStudioJobs.getState().start('a', 'quiz');
    const [job] = runningJobs(useStudioJobs.getState().jobs);
    useStudioJobs.getState().cancel(job?.requestId ?? '');
    await Promise.resolve();
    expect(calls.find((c) => c.cmd === 'cancel_chat')?.args).toEqual({ requestId: job?.requestId });
    finish('a', 'cancelled');
    expect(await run).toBeNull();
    expect(useStudioJobs.getState().jobs).toEqual({});
  });

  it('keeps a failed job until it is dismissed, and retry starts it again', async () => {
    const { finish } = backend();
    const run = useStudioJobs.getState().start('a', 'flashcards', 'Limits', 10);
    finish('a', 'no_model');
    const failed = await run;
    expect(failed).toMatchObject({ status: 'failed', error: 'settings.ai.error.no_model' });

    const again = useStudioJobs.getState().retry(failed?.requestId ?? '');
    expect(useStudioJobs.getState().jobs[failed?.requestId ?? '']).toBeUndefined();
    expect(runningJobs(useStudioJobs.getState().jobs)[0]).toMatchObject({
      kind: 'flashcards',
      topic: 'Limits',
      count: 10,
    });
    finish('a', 'timeout');
    const second = await again;
    useStudioJobs.getState().dismiss(second?.requestId ?? '');
    expect(useStudioJobs.getState().jobs).toEqual({});
  });
});
