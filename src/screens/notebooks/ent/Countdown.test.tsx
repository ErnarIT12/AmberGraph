import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/i18n';
import type { EntSessionView } from '@/lib/api/ent';
import { useEntStore } from '@/store/ent';
import { Countdown } from './Countdown';

const initial = useEntStore.getState();
const MINUTE = 60_000;
const expire = vi.fn(() => Promise.resolve());

const clock = (deadline: number | null, remaining_ms: number | null = null) => (
  <Countdown id="nb" session={{ deadline, remaining_ms } as EntSessionView} />
);
const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const warning = () => screen.queryByText(/minutes? left/)?.textContent ?? null;

beforeEach(() => {
  vi.useFakeTimers();
  useEntStore.setState({ ...initial, expire }, true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  expire.mockClear();
});

describe('countdown', () => {
  it('announces 15 and then 5 minutes', () => {
    render(clock(Date.now() + 15 * MINUTE + 500));
    expect(warning()).toBeNull();
    pass(1000);
    expect(warning()).toBe('15 minutes left');
    pass(10 * MINUTE);
    expect(warning()).toBe('5 minutes left');
  });

  it('warns of nothing when the time ran out while the computer slept, and asks the core', () => {
    render(clock(Date.now() + 20 * MINUTE));
    vi.setSystemTime(Date.now() + 30 * MINUTE);
    pass(250);
    expect(warning()).toBeNull();
    expect(screen.getByRole('timer')).toHaveTextContent('0:00');
    expect(expire).toHaveBeenCalledWith('nb');
  });

  it('shows no reading from before a pause', () => {
    const view = render(clock(Date.now() + 10 * MINUTE));
    view.rerender(clock(null, 10 * MINUTE));
    pass(60 * MINUTE);
    view.rerender(clock(Date.now() + 10 * MINUTE));
    // At once, not only after the next tick.
    expect(screen.getByRole('timer')).toHaveTextContent('10:00');
  });
});
