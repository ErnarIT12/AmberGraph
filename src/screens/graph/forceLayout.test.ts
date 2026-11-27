import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createForceEngine,
  DEFAULT_FORCE,
  useForceLayout,
  warmTicks,
  type ForceEngine,
  type ForceLinkInput,
  type ForceNodeInput,
} from './forceLayout';

const ring = (count: number): ForceNodeInput[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `n${i}`,
    x: i * 40,
    y: (i % 3) * 30,
    radius: 30,
  }));
const chain = (count: number): ForceLinkInput[] =>
  Array.from({ length: count - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` }));
const still = { ...DEFAULT_FORCE, reducedMotion: true };
const moving = { ...DEFAULT_FORCE, reducedMotion: false };

let frames: FrameRequestCallback[] = [];
/** Runs queued animation frames until none is left; returns how many ran. */
const flush = (limit = 5000) => {
  let ran = 0;
  while (frames.length && ran < limit) {
    const run = frames;
    frames = [];
    run.forEach((cb) => cb(0));
    ran += 1;
  }
  return ran;
};
const settled = (...args: Parameters<typeof createForceEngine>) => {
  const engine = createForceEngine(...args);
  flush();
  return engine;
};

beforeEach(() => {
  frames = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    // ids are 1-based positions in the queue of the moment; cancelling drops everything pending
    if (id > 0) frames = [];
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('warmTicks', () => {
  it('is 300 up to 300 nodes, shrinks with size and never drops below 60', () => {
    expect(warmTicks(0)).toBe(300);
    expect(warmTicks(300)).toBe(300);
    expect(warmTicks(600)).toBe(150);
    expect(warmTicks(1000)).toBe(90);
    expect(warmTicks(100000)).toBe(60);
  });
});

describe('force layout', () => {
  it('shows seeds until the warm-up is done, then converges to finite, spread-out positions', () => {
    const engine = createForceEngine(ring(12), chain(12), still);
    expect(engine.ready).toBe(false);
    expect(engine.positions.get('n1')).toEqual({ x: 40, y: 30 });
    flush();
    expect(engine.ready).toBe(true);
    const points = [...engine.positions.values()];
    expect(points).toHaveLength(12);
    for (const p of points) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
    }
    expect(engine.bounds().width).toBeGreaterThan(0);
  });

  it('spends at most about one 8 ms budget per frame and exactly the tick budget overall', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 9));
    const engine = createForceEngine(ring(10), chain(10), still);
    const ran = flush();
    // every chunk exceeds the budget after one tick, so one tick per frame
    expect(ran).toBeGreaterThanOrEqual(warmTicks(10));
    expect(ran).toBeLessThanOrEqual(warmTicks(10) + 2);
    expect(engine.ready).toBe(true);
    vi.restoreAllMocks();
  });

  it('a larger graph warms up with fewer ticks', () => {
    let clock = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (clock += 9));
    createForceEngine(ring(900), [], still);
    expect(flush()).toBeLessThan(warmTicks(300));
    vi.restoreAllMocks();
  });

  it('is deterministic', () => {
    const a = settled(ring(8), chain(8), still).positions;
    const b = settled(ring(8), chain(8), still).positions;
    expect([...a]).toEqual([...b]);
  });

  it('copes with no nodes, unknown and self links', () => {
    expect(settled([], [], still).bounds().width).toBeGreaterThan(0);
    const engine = settled(
      ring(2),
      [
        { from: 'n0', to: 'ghost' },
        { from: 'n1', to: 'n1' },
      ],
      still,
    );
    expect(engine.positions.size).toBe(2);
  });

  it('a rebuild with known places starts cool, so surviving nodes stay roughly in place', () => {
    const first = settled(ring(10), chain(10), still);
    const kept = settled(ring(9), chain(9), still, first.positions);
    const away = (engine: ForceEngine) =>
      Math.hypot(
        engine.positions.get('n4')!.x - first.positions.get('n4')!.x,
        engine.positions.get('n4')!.y - first.positions.get('n4')!.y,
      );
    expect(away(kept)).toBeLessThan(80);
  });

  it('keeps a dragged node under the pointer without moving the others under reduced motion', () => {
    const engine = settled(ring(5), chain(5), still);
    const before = engine.positions.get('n3')!;
    engine.dragStart('n0', { x: 500, y: 500 });
    engine.dragMove('n0', { x: 520, y: 510 });
    expect(engine.positions.get('n0')).toEqual({ x: 520, y: 510 });
    expect(engine.positions.get('n3')).toEqual(before);
    engine.dragEnd('n0');
    expect(engine.positions.get('n0')).toEqual({ x: 520, y: 510 });
  });

  it('settings changes under reduced motion are debounced into one chunked settle', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const engine = settled(ring(6), chain(6), still);
    const before = engine.positions;
    for (const repulsion of [300, 500, 800]) engine.update(ring(6), { ...still, repulsion });
    expect(frames).toHaveLength(0); // nothing runs per event
    vi.advanceTimersByTime(149);
    expect(frames).toHaveLength(0);
    vi.advanceTimersByTime(2);
    expect(frames.length).toBeGreaterThan(0);
    flush();
    expect(engine.positions).not.toBe(before);
  });

  it('animates a reheat frame by frame and stops once it has cooled', () => {
    const engine = settled(ring(6), chain(6), moving);
    engine.update(ring(6), { ...moving, repulsion: 900 });
    expect(frames).toHaveLength(1);
    const first = engine.positions;
    expect(flush()).toBeLessThan(1000);
    expect(engine.positions).not.toBe(first);
    for (const p of engine.positions.values()) expect(Number.isFinite(p.x)).toBe(true);
  });

  it('a dropped node springs its neighbour and the loop ends after the drop', () => {
    const engine = settled(ring(4), chain(4), moving);
    const neighbour = engine.positions.get('n1')!;
    engine.dragStart('n0', engine.positions.get('n0')!);
    engine.dragMove('n0', { x: 400, y: 400 });
    for (let i = 0; i < 20; i++) flush(1);
    expect(engine.positions.get('n1')).not.toEqual(neighbour);
    engine.dragEnd('n0');
    expect(flush()).toBeLessThan(1000);
    expect(frames).toHaveLength(0);
  });

  it('cancels the pending frame on destroy', () => {
    const cancel = vi.fn();
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const engine = createForceEngine(ring(3), chain(3), moving);
    engine.destroy();
    expect(cancel).toHaveBeenCalled();
  });
});

describe('useForceLayout', () => {
  it('is settling until the warm-up is done, then renders the settled positions', () => {
    const nodes = ring(6);
    const links = chain(6);
    const { result } = renderHook(() => useForceLayout(nodes, links, still));
    expect(result.current.settling).toBe(true);
    act(() => void flush());
    expect(result.current.settling).toBe(false);
    expect(result.current.positions.size).toBe(6);
    for (const p of result.current.positions.values()) expect(Number.isFinite(p.x)).toBe(true);
  });

  it('keeps the nodes that stay when the node set changes, and unmounts cleanly', () => {
    const links = chain(6);
    const all = ring(6);
    const { result, rerender, unmount } = renderHook(
      ({ nodes }) => useForceLayout(nodes, links, still),
      { initialProps: { nodes: all } },
    );
    act(() => void flush());
    const before = result.current.positions.get('n0')!;
    act(() => rerender({ nodes: all.slice(0, 5) }));
    act(() => void flush());
    expect(result.current.positions.size).toBe(5);
    const after = result.current.positions.get('n0')!;
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(120);
    expect(() => unmount()).not.toThrow();
  });
});
