import { mockIPC } from '@tauri-apps/api/mocks';
import { afterEach, expect, it, vi } from 'vitest';
import { resetTauri } from '@/test/tauri';
import { studioGenerate } from './studio';

afterEach(() => {
  resetTauri();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('sends the local day for a plan just after midnight in Almaty', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T19:05:00Z'));
  // Supply UTC+5 local calendar fields independently of the machine running Vitest.
  vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2027);
  vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(0);
  vi.spyOn(Date.prototype, 'getDate').mockReturnValue(1);
  const ipc = vi.fn(() => null);
  mockIPC(ipc);
  await studioGenerate({
    notebookId: 'math',
    requestId: 'r',
    kind: 'plan',
    topic: null,
    count: null,
    sourceIds: null,
  });
  expect(ipc).toHaveBeenCalledWith(
    'studio_generate',
    expect.objectContaining({ today: '2027-01-01' }),
  );
});
