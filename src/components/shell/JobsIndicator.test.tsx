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
    fireEvent.click(screen.getByRole('button', { name: 'Background tasks' }));
    expect(screen.getByText('2 running')).toBeTruthy();
    expect(screen.getAllByText('Creating quiz…')).toHaveLength(2);
    fireEvent.keyDown(screen.getByText('Running in the background'), { key: 'Escape' });
    expect(screen.queryByText('Running in the background')).toBeNull();
  });
});
