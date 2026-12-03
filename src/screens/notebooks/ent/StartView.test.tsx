import { mockIPC } from '@tauri-apps/api/mocks';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import { TooltipProvider } from '@/components/ui/Tooltip';
import type { Notebook } from '@/lib/api/notebooks';
import { useEntStore } from '@/store/ent';
import { useEntJobs, type EntJob } from '@/store/entJobs';
import { resetTauri } from '@/test/tauri';
import { EntView } from './EntView';

const initial = useEntStore.getState();
const notebook = {
  id: 'nb',
  ent_subject: 'kazakh_language',
  sources: ['a'],
  excluded_sources: [],
} as unknown as Notebook;

const job = (change: Partial<EntJob>): EntJob => ({
  requestId: 'r',
  notebookId: 'nb',
  scope: { subject: 'kazakh_language', lang: 'ru', medium: 'native', mode: 'drill' },
  startedAt: 0,
  status: 'done',
  stopping: false,
  batch: 1,
  batches: 1,
  accepted: 0,
  dropped: 0,
  missing: [{ id: '2', title: 'Not in the sources' }],
  cancelled: false,
  ...change,
});

let calls: [string, Record<string, unknown>][] = [];
const sent = (command: string) => calls.filter(([c]) => c === command).map(([, args]) => args);
const last = (command: string) => sent(command).at(-1);

function view(of: Notebook = notebook) {
  return (
    <TooltipProvider>
      <EntView notebook={of} />
    </TooltipProvider>
  );
}

beforeEach(async () => {
  useEntStore.setState(initial, true);
  calls = [];
  mockIPC((cmd, args) => {
    calls.push([cmd, args as Record<string, unknown>]);
    if (cmd === 'ent_session') return { state: 'none' };
    if (cmd === 'ent_subject_info') {
      return { topics: [], tasks: 40, types: [{ kind: 'single', tasks: 40 }] };
    }
    if (cmd === 'ent_preview_test') {
      return {
        subject: 'kazakh_language',
        items: 1,
        tasks: 1,
        maximum: 1,
        unverified: 0,
        limit_ms: null,
        full: false,
        types: [{ kind: 'single', items: 1, tasks: 1, missing: 39 }],
        missing_topics: [{ id: '9', title: 'Without a ready task' }],
        missing_ids: [],
      };
    }
    return new Promise(() => {});
  });
  await useEntStore.getState().load('nb');
  useEntStore.getState().show('nb');
});
afterEach(() => {
  cleanup();
  useEntJobs.setState({ jobs: {} });
  resetTauri();
});

describe('start screen', () => {
  it('asks everything of the second topic list once it is switched on', async () => {
    render(view());
    await screen.findByRole('button', { name: 'Compose the test' });
    expect(last('ent_subject_info')).toMatchObject({ medium: 'native' });
    fireEvent.click(screen.getByRole('switch', { name: 'School taught in another language' }));
    await vi.waitFor(() =>
      expect(last('ent_preview_test')).toMatchObject({ request: { medium: 'second' } }),
    );
    expect(last('ent_subject_info')).toMatchObject({ medium: 'second' });
    fireEvent.click(await screen.findByRole('button', { name: 'Compose the test' }));
    await vi.waitFor(() => expect(last('ent_estimate')).toMatchObject({ medium: 'second' }));
  });

  it('shows what a composition found missing only for what it was asked', async () => {
    useEntJobs.setState({ jobs: { nb: job({}) } });
    render(view());
    expect(await screen.findByText('Not in the sources')).toBeVisible();
    fireEvent.change(screen.getByRole('combobox', { name: 'Test language' }), {
      target: { value: 'kk' },
    });
    expect(screen.queryByText('Not in the sources')).toBeNull();
    expect(await screen.findByText('Without a ready task')).toBeVisible();
  });

  it('keeps the subject while tasks are being composed', async () => {
    useEntJobs.setState({ jobs: { nb: job({ status: 'running', missing: [] }) } });
    render(view());
    expect(screen.getByRole('combobox', { name: 'Subject' })).toBeDisabled();
    act(() => useEntJobs.setState({ jobs: {} }));
    expect(screen.getByRole('combobox', { name: 'Subject' })).toBeEnabled();
  });

  it('looks again at what is ready when the sources of the notebook change', async () => {
    const shown = render(view());
    await vi.waitFor(() => expect(sent('ent_preview_test')).toHaveLength(1));
    shown.rerender(view({ ...notebook, excluded_sources: ['a'] }));
    await vi.waitFor(() => expect(sent('ent_preview_test')).toHaveLength(2));
  });
});
