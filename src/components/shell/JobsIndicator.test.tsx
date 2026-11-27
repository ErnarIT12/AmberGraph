import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import '@/i18n';
import { useStudioJobs } from '@/store/studioJobs';
import { formatElapsed, JobsIndicator } from './JobsIndicator';

const job = (requestId: string, startedAt: number) => ({
  requestId,
  notebookId: 'nb',
  kind: 'quiz' as const,
  topic: null,
  count: null,
  sourceIds: null,
  startedAt,
  status: 'running' as const,
});

afterEach(() => useStudioJobs.setState({ jobs: {} }));

describe('JobsIndicator', () => {
  it('formats elapsed time', () => {
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(-5)).toBe('0:00');
  });

  it('is absent without jobs, counts running ones, and lists them in a popover', () => {
    render(<JobsIndicator />);
    expect(screen.queryByRole('button')).toBeNull();
    act(() =>
      useStudioJobs.setState({ jobs: { a: job('a', Date.now()), b: job('b', Date.now()) } }),
    );
    const pill = screen.getByRole('button', { name: 'Background tasks' });
    fireEvent.click(pill);
    expect(screen.getAllByText('2 running').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Creating quiz…')).toHaveLength(2);
    screen.getAllByRole('button', { name: /Open notebook/ })[0]?.focus();
    fireEvent.keyDown(document.activeElement ?? pill, { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Background tasks' })).toBeNull();
    expect(document.activeElement).toBe(pill);
  });

  it('stays as a failure marker until the failed job is dismissed, and closes with the last job', () => {
    render(<JobsIndicator />);
    act(() =>
      useStudioJobs.setState({
        jobs: { a: { ...job('a', Date.now()), status: 'failed', error: 'x' } },
      }),
    );
    expect(screen.getAllByText('1 failed').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Background tasks' }));
    expect(screen.getByText('Couldn’t create the quiz')).toBeTruthy();
    act(() => useStudioJobs.setState({ jobs: {} }));
    expect(screen.queryByRole('button')).toBeNull();
    act(() => useStudioJobs.setState({ jobs: { b: job('b', Date.now()) } }));
    expect(screen.queryByRole('group', { name: 'Background tasks' })).toBeNull();
  });
});
