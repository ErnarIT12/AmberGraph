import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createForceEngine,
  DEFAULT_FORCE,
  useForceLayout,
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

describe('force layout', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('converges to finite, spread-out positions', () => {
    const engine = createForceEngine(ring(12), chain(12), still);
    const points = [...engine.positions.values()];
    expect(points).toHaveLength(12);
    for (const p of points) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    const near = (a: (typeof points)[0], b: (typeof points)[0]) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const [i, a] of points.entries())
      for (const b of points.slice(i + 1)) expect(near(a, b)).toBeGreaterThan(20);
    const box = engine.bounds();
    expect(box.width).toBeGreaterThan(0);
    expect(box.height).toBeGreaterThan(0);
  });

  it('is deterministic', () => {
    const a = createForceEngine(ring(8), chain(8), still).positions;
    const b = createForceEngine(ring(8), chain(8), still).positions;
    expect([...a]).toEqual([...b]);
  });

  it('copes with no nodes, unknown and self links', () => {
    expect(createForceEngine([], [], still).bounds().width).toBeGreaterThan(0);
    const engine = createForceEngine(
      ring(2),
      [
        { from: 'n0', to: 'ghost' },
        { from: 'n1', to: 'n1' },
      ],
      still,
    );
    expect(engine.positions.size).toBe(2);
  });

  it('keeps a dragged node under the pointer without moving the others under reduced motion', () => {
    const engine = createForceEngine(ring(5), chain(5), still);
    const before = engine.positions.get('n3')!;
    engine.dragStart('n0', { x: 500, y: 500 });
    engine.dragMove('n0', { x: 520, y: 510 });
    expect(engine.positions.get('n0')).toEqual({ x: 520, y: 510 });
    expect(engine.positions.get('n3')).toEqual(before);
    engine.dragEnd('n0');
    expect(engine.positions.get('n0')).toEqual({ x: 520, y: 510 });
  });

  it('animates a reheat frame by frame and stops once it has cooled', () => {
    let frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const engine = createForceEngine(ring(6), chain(6), { ...DEFAULT_FORCE, reducedMotion: false });
    expect(frames).toHaveLength(0); // the warm-up needs no frames
    engine.update(ring(6), { ...DEFAULT_FORCE, reducedMotion: false, repulsion: 900 });
    expect(frames).toHaveLength(1);
    const first = engine.positions;
    let guard = 0;
    while (frames.length && guard++ < 1000) {
      const run = frames;
      frames = [];
      run.forEach((cb) => cb(0));
    }
    expect(guard).toBeLessThan(1000);
    expect(engine.positions).not.toBe(first);
    for (const p of engine.positions.values()) expect(Number.isFinite(p.x)).toBe(true);
  });

  it('a dropped node springs its neighbour and the loop ends after the drop', () => {
    let frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const engine = createForceEngine(ring(4), chain(4), { ...DEFAULT_FORCE, reducedMotion: false });
    const neighbour = engine.positions.get('n1')!;
    engine.dragStart('n0', engine.positions.get('n0')!);
    engine.dragMove('n0', { x: 400, y: 400 });
    for (let i = 0; i < 20; i++) {
      const run = frames;
      frames = [];
      run.forEach((cb) => cb(0));
    }
    expect(engine.positions.get('n1')).not.toEqual(neighbour);
    engine.dragEnd('n0');
    let guard = 0;
    while (frames.length && guard++ < 1000) {
      const run = frames;
      frames = [];
      run.forEach((cb) => cb(0));
    }
    expect(frames).toHaveLength(0);
  });

  it('cancels the pending frame on destroy', () => {
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => 7);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const engine = createForceEngine(ring(3), chain(3), { ...DEFAULT_FORCE, reducedMotion: false });
    engine.update(ring(3), { ...DEFAULT_FORCE, reducedMotion: false, repulsion: 800 });
    engine.destroy();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});

describe('useForceLayout', () => {
  it('renders the settled positions at once under reduced motion', () => {
    const nodes = ring(6);
    const links = chain(6);
    const { result } = renderHook(() => useForceLayout(nodes, links, still));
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
    const before = result.current.positions.get('n0')!;
    act(() => rerender({ nodes: all.slice(0, 5) }));
    expect(result.current.positions.size).toBe(5);
    const after = result.current.positions.get('n0')!;
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(120);
    expect(() => unmount()).not.toThrow();
  });
});
